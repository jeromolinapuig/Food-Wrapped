import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getReleaseMetadata, validatePublicBackend, validateNativePushConfig } from './android-release.mjs';

test('repository release metadata is synchronized', () => {
  const { version, versionCode } = getReleaseMetadata();
  assert.ok(versionCode >= 1);
  assert.deepEqual(getReleaseMetadata(undefined, 'v' + version), { version, versionCode });
  assert.throws(() => getReleaseMetadata(undefined, 'v0.0.0'), /tag/);
});

test('rejects mismatched native versions and version codes', () => {
  const repo = mkdtempSync(join(tmpdir(), 'bw-release-test-'));
  try {
    mkdirSync(join(repo, 'android/app'), { recursive: true });
    mkdirSync(join(repo, 'ios/App/App.xcodeproj'), { recursive: true });
    writeFileSync(join(repo, 'package.json'), '{"version":"2.0.0"}');
    writeFileSync(join(repo, 'package-lock.json'), '{"version":"2.0.0","packages":{"":{"version":"2.0.0"}}}');
    writeFileSync(join(repo, 'android/app/build.gradle'), 'versionName "2.0.0"\nversionCode 10\n');
    const ios = join(repo, 'ios/App/App.xcodeproj/project.pbxproj');
    writeFileSync(ios, 'MARKETING_VERSION = 2.0.0;\nCURRENT_PROJECT_VERSION = 10;');
    assert.deepEqual(getReleaseMetadata(repo), { version: '2.0.0', versionCode: 10 });
    writeFileSync(ios, 'MARKETING_VERSION = 2.0.0;\nCURRENT_PROJECT_VERSION = 9;');
    assert.throws(() => getReleaseMetadata(repo), /match/);
    writeFileSync(ios, 'MARKETING_VERSION = 2.0.1;\nCURRENT_PROJECT_VERSION = 10;');
    assert.throws(() => getReleaseMetadata(repo), /match/);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('only accepts real HTTPS backend and public client key types', () => {
  const url = 'https://test.supabase.co';
  const jwt = role => 'header.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.signature';
  assert.doesNotThrow(() => validatePublicBackend({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: jwt('anon') }));
  assert.doesNotThrow(() => validatePublicBackend({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: 'sb_publishable_fake-test-key' }));
  for (const key of ['', 'ci-test-placeholder', 'sb_secret_abc', jwt('service_role')]) {
    assert.throws(() => validatePublicBackend({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key }), /public/);
  }
  assert.throws(() => validatePublicBackend({ VITE_SUPABASE_URL: 'https://example.invalid', VITE_SUPABASE_ANON_KEY: jwt('anon') }));
  assert.throws(() => validatePublicBackend({ VITE_SUPABASE_URL: 'http://test.supabase.co', VITE_SUPABASE_ANON_KEY: jwt('anon') }));
});

test('requires a matching Firebase Android config only for enabled native push builds', () => {
  const repo = mkdtempSync(join(tmpdir(), 'bw-firebase-test-'));
  try {
    mkdirSync(join(repo,'android/app'), { recursive: true });
    assert.doesNotThrow(() => validateNativePushConfig({}, repo));
    const env = { VITE_NATIVE_PUSH_ENABLED: 'true' };
    assert.throws(() => validateNativePushConfig(env, repo), /google-services/);
    const file = join(repo,'android/app/google-services.json');
    writeFileSync(file, JSON.stringify({ project_info: { project_id: 'test' }, client: [{ client_info: { android_client_info: { package_name: 'invalid' } } }] }));
    assert.throws(() => validateNativePushConfig(env, repo), /match/);
    writeFileSync(file, JSON.stringify({ project_info: { project_id: 'test' }, client: [{ client_info: { android_client_info: { package_name: 'es.burgerwrapped.app' } } }] }));
    assert.doesNotThrow(() => validateNativePushConfig(env, repo));
  } finally { rmSync(repo, { recursive: true, force: true }); }
});
