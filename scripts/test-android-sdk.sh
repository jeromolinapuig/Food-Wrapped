#!/usr/bin/env bash
set -euo pipefail
script="$(dirname "${BASH_SOURCE[0]}")/setup-android-sdk.sh"
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
export MOCK_LOG="$root/mock.log" MOCK_MANAGER="$root/manager"
cat > "$MOCK_MANAGER" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$MOCK_LOG"
case "$*" in *--licenses*) read -r line || true; exit "${MOCK_LICENSE_FAIL:-0}";; esac
MOCK
chmod +x "$MOCK_MANAGER"
# Existing tools outside PATH.
mkdir -p "$root/preinstalled/cmdline-tools/19.0/bin" "$root/temp"
cp "$MOCK_MANAGER" "$root/preinstalled/cmdline-tools/19.0/bin/sdkmanager"
export RUNNER_TEMP="$root/temp" ANDROID_HOME="$root/preinstalled" GITHUB_ENV="$root/env" GITHUB_PATH="$root/path"
bash "$script"
grep -Fx 'ANDROID_HOME='"$ANDROID_HOME" "$GITHUB_ENV"
grep -F -- '--install platform-tools platforms;android-36 build-tools;35.0.0' "$MOCK_LOG"
grep -Fx "$ANDROID_HOME/cmdline-tools/19.0/bin" "$GITHUB_PATH"
# Missing sdkmanager / fallback bootstrapping, with isolated mocked network and zip.
mkdir -p "$root/mock-bin"
cat > "$root/mock-bin/curl" <<'MOCK'
#!/usr/bin/env bash
set -eu
while [[ "$#" -gt 0 ]]; do
  case "$1" in -o) printf 'mock zip' > "$2"; shift;; https://*) printf 'download %s\n' "$1" >> "$MOCK_LOG";; esac
  shift
done
MOCK
cat > "$root/mock-bin/sha256sum" <<'MOCK'
#!/usr/bin/env bash
set -eu
read -r line
[[ "$line" == 4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583* ]]
exit "${MOCK_CHECKSUM_FAIL:-0}"
MOCK
cat > "$root/mock-bin/unzip" <<'MOCK'
#!/usr/bin/env bash
set -eu
while [[ "$1" != -d ]]; do shift; done
mkdir -p "$2/cmdline-tools/bin"
cp "$MOCK_MANAGER" "$2/cmdline-tools/bin/sdkmanager"
MOCK
chmod +x "$root/mock-bin/"*
export PATH="$root/mock-bin:$PATH" ANDROID_HOME="$root/new-sdk" GITHUB_ENV="$root/env-new" GITHUB_PATH="$root/path-new"
bash "$script"
grep -F -- 'download https://dl.google.com/android/repository/commandlinetools-linux-15859902_latest.zip' "$MOCK_LOG"
grep -Fx "$ANDROID_HOME/cmdline-tools/22.0/bin" "$GITHUB_PATH"
# License errors fail rather than continuing to package installation.
export ANDROID_HOME="$root/preinstalled" MOCK_LICENSE_FAIL=42
if bash "$script"; then echo 'Expected license failure' >&2; exit 1; fi
unset MOCK_LICENSE_FAIL
# Invalid checksums fail before extraction or license handling.
export ANDROID_HOME="$root/bad-sdk" MOCK_CHECKSUM_FAIL=1
if bash "$script"; then echo 'Expected checksum failure' >&2; exit 1; fi
[[ ! -e "$ANDROID_HOME/cmdline-tools/22.0" ]]
echo 'All four mocked SDK setup checks passed.'
