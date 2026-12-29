#!/usr/bin/env bash
# Provision the Android SDK without assuming sdkmanager is installed by the runner image.
set -euo pipefail

: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
sdk_root="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$RUNNER_TEMP/android-sdk}}"
if ! mkdir -p "$sdk_root" || [[ ! -w "$sdk_root" ]]; then
  sdk_root="$RUNNER_TEMP/android-sdk"
  mkdir -p "$sdk_root"
fi
if [[ -d "$sdk_root/cmdline-tools" && ! -w "$sdk_root/cmdline-tools" ]]; then
  sdk_root="$RUNNER_TEMP/android-sdk"
  mkdir -p "$sdk_root"
fi
export ANDROID_HOME="$sdk_root" ANDROID_SDK_ROOT="$sdk_root"

# Reuse an existing SDK manager under this SDK root, including versioned installations
# that are not on PATH. Otherwise use a pinned, checksum-verified Google distribution.
manager=""
for candidate in "$sdk_root/cmdline-tools/latest/bin/sdkmanager" "$sdk_root"/cmdline-tools/*/bin/sdkmanager; do
  if [[ -x "$candidate" ]]; then
    manager="$candidate"
    break
  fi
done
if [[ -z "$manager" ]]; then
  tools_version=15859902
  tools_sha256=4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583
  destination="$sdk_root/cmdline-tools/22.0"
  if [[ -e "$destination" ]]; then
    echo 'Incomplete Android command-line tools installation; refusing to overwrite it.' >&2
    exit 1
  fi
  # Official command-line tools and published SHA-256: https://developer.android.com/studio#command-line-tools-only
  temp_dir=$(mktemp -d "$RUNNER_TEMP/bw-android-tools.XXXXXX")
  trap 'rm -rf -- "$temp_dir"' EXIT
  archive="$temp_dir/command-line-tools.zip"
  curl --fail --silent --show-error --location --retry 3 \
    "https://dl.google.com/android/repository/commandlinetools-linux-${tools_version}_latest.zip" -o "$archive"
  printf '%s  %s\n' "$tools_sha256" "$archive" | sha256sum --check --strict
  unzip -q "$archive" -d "$temp_dir"
  mkdir -p "$sdk_root/cmdline-tools"
  mv "$temp_dir/cmdline-tools" "$destination"
  manager="$destination/bin/sdkmanager"
fi
[[ -x "$manager" ]] || { echo 'Android sdkmanager is missing or not executable.' >&2; exit 1; }

# sdkmanager can close stdin once all licenses are accepted, so ignore SIGPIPE
# from yes, but propagate sdkmanager's own non-zero exit status.
if ! (set +o pipefail; yes 2>/dev/null | "$manager" --sdk_root="$sdk_root" --licenses > "$RUNNER_TEMP/android-sdk-licenses.log" 2>&1); then
  tail -n 25 "$RUNNER_TEMP/android-sdk-licenses.log" >&2
  exit 1
fi
"$manager" --sdk_root="$sdk_root" --install 'platform-tools' 'platforms;android-36' 'build-tools;35.0.0'

# GitHub Actions uses these files to expose variables and PATH in subsequent steps.
printf 'ANDROID_HOME=%s\nANDROID_SDK_ROOT=%s\n' "$sdk_root" "$sdk_root" >> "${GITHUB_ENV:?GITHUB_ENV is required}"
printf '%s\n%s\n' "$(dirname "$manager")" "$sdk_root/platform-tools" >> "${GITHUB_PATH:?GITHUB_PATH is required}"
echo "Android SDK ready: $sdk_root"
