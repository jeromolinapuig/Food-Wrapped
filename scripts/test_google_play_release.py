import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from google_play_release import BASE, UPLOAD, ReleaseError, publish
from release_notes import PLAY_LOCALES, ReleaseNotesError, load_release_notes


class FakeAPI:
    def __init__(self, tracks=None, codes=None, upload_code=4, fail_commit=False):
        self.tracks = tracks if tracks is not None else [{"track": "internal", "releases": [{"status": "completed", "versionCodes": ["3"]}]}]
        self.codes = codes or [3]
        self.upload_code = upload_code
        self.fail_commit = fail_commit
        self.calls = []

    def request(self, method, url, **kwargs):
        self.calls.append((method, url, {k: v for k, v in kwargs.items() if k != "data"}))
        if method == "POST" and url == BASE:
            return {"id": "test-edit"}
        if url.endswith("/tracks"):
            return {"tracks": self.tracks}
        if method == "GET" and url.endswith("/bundles"):
            return {"bundles": [{"versionCode": code} for code in self.codes]}
        if method == "POST" and url.startswith(UPLOAD):
            return {"versionCode": self.upload_code, "sha256": hashlib.sha256(kwargs["data"].read()).hexdigest()}
        if url.endswith(":commit") and self.fail_commit:
            raise ReleaseError("review already in progress")
        return {}


class PublishTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.bundle = Path(self.directory.name) / "app.aab"
        self.bundle.write_bytes(b"test-bundle")

    def tearDown(self):
        self.directory.cleanup()

    def test_successful_upload_validates_and_commits_one_edit(self):
        api = FakeAPI()
        publish(api, self.bundle, "1.18.0", 4, "internal")
        update = next(call for call in api.calls if call[0] == "PUT")
        self.assertEqual(update[2]["json"]["releases"], [{"name": "1.18.0", "versionCodes": ["4"], "status": "completed",
                                                        "releaseNotes": load_release_notes("1.18.0")}])
        self.assertEqual([note["language"] for note in update[2]["json"]["releases"][0]["releaseNotes"]], list(PLAY_LOCALES))
        self.assertTrue(api.calls[-2][1].endswith(":validate"))
        self.assertTrue(api.calls[-1][1].endswith(":commit"))
        self.assertEqual(api.calls[-1][2]["params"], {"changesInReviewBehavior": "ERROR_IF_IN_REVIEW"})

    def test_refuses_duplicate_or_lower_code_on_any_track(self):
        for api in [FakeAPI(codes=[4]), FakeAPI(tracks=[
            {"track": "internal", "releases": []},
            {"track": "production", "releases": [{"status": "completed", "versionCodes": ["5"]}]},
        ])]:
            with self.assertRaisesRegex(ReleaseError, "versionCode"):
                publish(api, self.bundle, "1.18.0", 4, "internal")
            self.assertFalse(any(url.startswith(UPLOAD) for _, url, _ in api.calls))
            self.assertEqual(api.calls[-1][0], "DELETE")

    def test_refuses_missing_track_and_pending_release(self):
        for tracks in [[], [{"track": "internal", "releases": [{"status": "inProgress", "versionCodes": ["3"]}]}],
                       [{"track": "internal", "releases": [{"status": "draft", "versionCodes": ["3"]}]}]]:
            api = FakeAPI(tracks=tracks)
            with self.assertRaises(ReleaseError):
                publish(api, self.bundle, "1.18.0", 4, "internal")
            self.assertFalse(any(url.startswith(UPLOAD) for _, url, _ in api.calls))

    def test_upload_mismatch_never_commits(self):
        api = FakeAPI(upload_code=5)
        with self.assertRaisesRegex(ReleaseError, "does not match"):
            publish(api, self.bundle, "1.18.0", 4, "internal")
        self.assertFalse(any(url.endswith(":commit") for _, url, _ in api.calls))
        self.assertEqual(api.calls[-1][0], "DELETE")

    def test_commit_failure_is_not_retried(self):
        api = FakeAPI(fail_commit=True)
        with self.assertRaises(ReleaseError):
            publish(api, self.bundle, "1.18.0", 4, "internal")
        self.assertEqual(sum(url.endswith(":commit") for _, url, _ in api.calls), 1)
        self.assertEqual(api.calls[-1][0], "DELETE")

    def test_missing_notes_do_not_open_an_edit(self):
        api = FakeAPI()
        with self.assertRaisesRegex(ReleaseError, "Missing CHANGELOG"):
            publish(api, self.bundle, "999.999.999", 4, "internal")
        self.assertEqual(api.calls, [])


class ReleaseNotesTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        (self.root / "CHANGELOG.md").write_text("## 2.0.0\n\n- A new feature.\n", encoding="utf-8")
        (self.root / "release-notes").mkdir()
        self.path = self.root / "release-notes" / "2.0.0.json"
        self.notes = {language: f"Update {language}" for language in PLAY_LOCALES}

    def tearDown(self):
        self.directory.cleanup()

    def load(self, notes):
        self.path.write_text(json.dumps(notes, ensure_ascii=False), encoding="utf-8")
        return load_release_notes("2.0.0", root=self.root)

    def test_exact_localized_payload_and_unicode_boundary(self):
        self.notes["ja-JP"] = "新" * 500
        self.assertEqual(self.load(self.notes), [
            {"language": language, "text": self.notes[language]} for language in PLAY_LOCALES
        ])

    def test_rejects_missing_or_extra_languages(self):
        for notes in [{k: v for k, v in self.notes.items() if k != "th"},
                      {**self.notes, "en-GB": "Extra"}]:
            with self.assertRaisesRegex(ReleaseNotesError, "locales"):
                self.load(notes)

    def test_rejects_blank_invalid_or_too_long_text(self):
        for value in ["", "  ", " note ", None, 42, "新" * 501]:
            with self.subTest(value=value), self.assertRaises(ReleaseNotesError):
                self.load({**self.notes, "ja-JP": value})

    def test_rejects_missing_file_and_invalid_json(self):
        with self.assertRaises(ReleaseNotesError):
            load_release_notes("2.0.0", root=self.root)
        self.path.write_text("{", encoding="utf-8")
        with self.assertRaises(ReleaseNotesError):
            load_release_notes("2.0.0", root=self.root)

    def test_rejects_duplicate_keys(self):
        self.path.write_text('{"en-US": "one", "en-US": "two"}', encoding="utf-8")
        with self.assertRaisesRegex(ReleaseNotesError, "Duplicate"):
            load_release_notes("2.0.0", root=self.root)

    def test_requires_matching_changelog_version(self):
        (self.root / "CHANGELOG.md").write_text("## 2.0.1\n", encoding="utf-8")
        with self.assertRaisesRegex(ReleaseNotesError, "CHANGELOG"):
            self.load(self.notes)


if __name__ == "__main__":
    unittest.main()
