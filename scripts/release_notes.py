"""Validate versioned, user-facing Google Play release notes before publication."""
import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAY_LOCALES = ("en-US", "es-ES", "de-DE", "fr-FR", "it-IT", "ja-JP", "th")
MAX_LENGTH = 500


class ReleaseNotesError(ValueError):
    pass


def _unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ReleaseNotesError(f"Duplicate release notes key: {key}")
        result[key] = value
    return result


def load_release_notes(version, *, root=ROOT):
    """Return Android Publisher localized texts for exactly this release."""
    if not isinstance(version, str) or not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ReleaseNotesError("Invalid release notes version.")
    path = root / "release-notes" / f"{version}.json"
    try:
        changelog = (root / "CHANGELOG.md").read_text(encoding="utf-8")
        if not re.search(rf"^## {re.escape(version)}\s*$", changelog, re.MULTILINE):
            raise ReleaseNotesError(f"Missing CHANGELOG.md entry for {version}.")
        notes = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=_unique_keys)
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise ReleaseNotesError(f"Missing or invalid UTF-8 release notes: release-notes/{version}.json") from error

    if not isinstance(notes, dict):
        raise ReleaseNotesError("Release notes must be a JSON object keyed by Play locale.")
    missing = set(PLAY_LOCALES) - notes.keys()
    unexpected = notes.keys() - set(PLAY_LOCALES)
    if missing or unexpected:
        raise ReleaseNotesError(
            f"Release notes locales for {version}: missing={sorted(missing)}, unexpected={sorted(unexpected)}."
        )
    localized = []
    for language in PLAY_LOCALES:
        value = notes[language]
        if not isinstance(value, str) or not value.strip() or value != value.strip():
            raise ReleaseNotesError(f"Release notes for {language} must be a non-empty, trimmed string.")
        if len(value) > MAX_LENGTH:
            raise ReleaseNotesError(f"Release notes for {language} exceed {MAX_LENGTH} characters.")
        try:
            value.encode("utf-8")
        except UnicodeError as error:
            raise ReleaseNotesError(f"Release notes for {language} contain invalid Unicode.") from error
        localized.append({"language": language, "text": value})
    return localized


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", help="Version to validate (defaults to package.json)")
    args = parser.parse_args()
    version = args.version or json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    notes = load_release_notes(version)
    print(f"Release notes {version}: {len(notes)} locales validated ({', '.join(PLAY_LOCALES)}).")


if __name__ == "__main__":
    try:
        main()
    except ReleaseNotesError as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
