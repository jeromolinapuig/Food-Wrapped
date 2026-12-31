"""Upload a signed Burger Wrapped AAB through Google's Android Publisher API."""
import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import quote
from release_notes import ReleaseNotesError, load_release_notes

PACKAGE = "es.burgerwrapped.app"
SCOPE = "https://www.googleapis.com/auth/androidpublisher"
BASE = f"https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{PACKAGE}/edits"
UPLOAD = f"https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/{PACKAGE}/edits"


class ReleaseError(Exception):
    pass


class PlayAPI:
    def __init__(self, session):
        self.session = session

    def request(self, method, url, **kwargs):
        response = self.session.request(method, url, timeout=(15, 180), **kwargs)
        if not response.ok:
            # Print only status/reason, not headers, credentials, or raw HTTP bodies.
            try:
                error = response.json().get("error", {})
                reason = error.get("status", "")
                if not re.fullmatch(r"[A-Z_]{1,60}", reason):
                    reason = ""
                if any(isinstance(item, dict) and item.get("reason") == "CHANGES_ALREADY_IN_REVIEW"
                       for item in error.get("details", [])):
                    reason = "CHANGES_ALREADY_IN_REVIEW"
            except (ValueError, AttributeError, TypeError):
                reason = ""
            raise ReleaseError(f"Google Play rejected {method}: HTTP {response.status_code} {reason}. Check Play Console.")
        return response.json() if response.content else {}


def publish(api, bundle, version, version_code, track):
    if not re.fullmatch(r"[a-zA-Z0-9._-]{1,100}", track):
        raise ReleaseError("Use a valid existing Google Play track ID.")
    if not re.fullmatch(r"\d+\.\d+\.\d+", version) or not 1 <= version_code <= 2100000000:
        raise ReleaseError("Invalid release metadata.")
    if not bundle.is_file() or bundle.suffix != ".aab":
        raise ReleaseError("Signed AAB file not found.")

    # Fail before touching Google Play if any localized note is missing or invalid.
    try:
        release_notes = load_release_notes(version)
    except ReleaseNotesError as error:
        raise ReleaseError(str(error)) from error

    # Use one edit transaction, and do not replace active draft/staged releases.
    edit = api.request("POST", BASE, json={})
    edit_id = edit.get("id")
    if not edit_id:
        raise ReleaseError("Google Play did not return an edit ID.")
    edit_url = f"{BASE}/{quote(edit_id, safe='')}"
    committed = False
    try:
        tracks = api.request("GET", edit_url + "/tracks").get("tracks", [])
        selected = next((item for item in tracks if item.get("track") == track), None)
        if selected is None:
            raise ReleaseError(f"Track {track} does not exist. Create it in Play Console first.")
        if any(release.get("status") in {"draft", "inProgress", "halted"}
               for release in selected.get("releases", [])):
            raise ReleaseError("The chosen track has a draft, staged or halted release. Resolve it in Play Console first.")
        # Include every track and uploaded bundle, not just the destination track.
        codes = [int(c) for item in tracks for release in item.get("releases", [])
                 for c in release.get("versionCodes", [])]
        codes.extend(int(item["versionCode"]) for item in
                     api.request("GET", edit_url + "/bundles").get("bundles", []))
        if codes and version_code <= max(codes):
            raise ReleaseError("versionCode is already used or not greater than all Play versions. Check Play Console and increment it.")

        with bundle.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
            stream.seek(0)
            uploaded = api.request("POST", f"{UPLOAD}/{quote(edit_id, safe='')}/bundles",
                                   params={"uploadType": "media"},
                                   headers={"Content-Type": "application/octet-stream"},
                                   data=stream)
        if int(uploaded.get("versionCode", -1)) != version_code:
            raise ReleaseError("Uploaded bundle versionCode does not match the repository.")
        if uploaded.get("sha256") and uploaded["sha256"].lower() != digest:
            raise ReleaseError("Uploaded bundle checksum does not match the release artifact.")

        api.request("PUT", edit_url + "/tracks/" + quote(track, safe=""),
                    json={"track": track, "releases": [{
                        "name": version,
                        "versionCodes": [str(version_code)],
                        "status": "completed",
                        "releaseNotes": release_notes,
                    }]})
        api.request("POST", edit_url + ":validate")
        # Do not cancel an ongoing review just to start a new one.
        api.request("POST", edit_url + ":commit",
                    params={"changesInReviewBehavior": "ERROR_IF_IN_REVIEW"})
        committed = True
        print(f"Google Play accepted {version} ({version_code}) for {track}. Check review/publication status in Play Console.")
    finally:
        if not committed:
            try:
                api.request("DELETE", edit_url)
            except Exception:
                # Best effort; no retry of commit when its result is uncertain.
                pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--version-code", type=int, required=True)
    parser.add_argument("--track", required=True)
    args = parser.parse_args()
    secret = os.environ.get("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON", "")
    if not secret:
        raise ReleaseError("Configure GOOGLE_PLAY_SERVICE_ACCOUNT_JSON in the google-play environment.")
    from google.oauth2 import service_account
    from google.auth.transport.requests import AuthorizedSession
    try:
        credentials = service_account.Credentials.from_service_account_info(json.loads(secret), scopes=[SCOPE])
    except (ValueError, TypeError, KeyError) as exc:
        raise ReleaseError("Google Play service account credentials are invalid.") from exc
    with AuthorizedSession(credentials) as session:
        publish(PlayAPI(session), args.bundle, args.version, args.version_code, args.track)


if __name__ == "__main__":
    try:
        main()
    except ReleaseError as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
    except Exception as error:
        # Keep unexpected network/auth errors free of potentially sensitive payloads.
        print(f"Publication failed ({type(error).__name__}). Check Play Console before retrying.", file=sys.stderr)
        sys.exit(1)
