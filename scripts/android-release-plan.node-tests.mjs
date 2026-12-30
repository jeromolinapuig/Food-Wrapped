import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { shouldBuildMainRelease, getPreviousMetadata, planRelease } from './android-release-plan.mjs';

const meta = (version, versionCode) => ({ version, versionCode });

test('automatic main releases require both versions to increase', () => {
  assert.equal(shouldBuildMainRelease(meta('1.17.0', 5), meta('1.17.0', 5)), false);
  assert.equal(shouldBuildMainRelease(meta('1.9.9', 5), meta('1.10.0', 6)), true);
  assert.equal(shouldBuildMainRelease(meta('1.16.3', 4), meta('1.18.0', 7)), true);
  for (const [previous, current] of [
    [meta('1.17.0', 5), meta('1.18.0', 5)],
    [meta('1.17.0', 5), meta('1.17.0', 6)],
    [meta('1.17.0', 5), meta('1.16.0', 6)],
    [meta('1.17.0', 5), meta('1.18.0', 4)],
  ]) assert.throws(() => shouldBuildMainRelease(previous, current), /increase both/);
});

test('release plan compares the actual before commit and leaves explicit builds available', () => {
  const repo = mkdtempSync(join(tmpdir(), 'bw-release-plan-'));
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const writeVersion = (version, code) => {
    writeFileSync(join(repo,'package.json'), JSON.stringify({version}));
    writeFileSync(join(repo,'package-lock.json'), JSON.stringify({version,packages:{'':{version}}}));
    writeFileSync(join(repo,'android/app/build.gradle'), `versionName "${version}"\nversionCode ${code}\n`);
    writeFileSync(join(repo,'ios/App/App.xcodeproj/project.pbxproj'), `MARKETING_VERSION = ${version};\nCURRENT_PROJECT_VERSION = ${code};`);
  };
  try {
    mkdirSync(join(repo,'android/app'), { recursive: true });
    mkdirSync(join(repo,'ios/App/App.xcodeproj'), { recursive: true });
    git('init'); git('config','user.email','release-test@example.invalid'); git('config','user.name','Release test');
    writeVersion('1.17.0',5); git('add','.'); git('commit','-m','previous');
    const before = git('rev-parse','HEAD');
    const main = { event:'push',ref:'refs/heads/main',refType:'branch',before };
    assert.deepEqual(getPreviousMetadata(before,repo),meta('1.17.0',5));
    assert.equal(planRelease(main,repo),false);
    writeVersion('1.18.0',6); assert.equal(planRelease(main,repo),true);
    assert.throws(() => planRelease({...main,before:'0'.repeat(40)},repo),/previous main commit/);
    assert.equal(planRelease({event:'workflow_dispatch',ref:'refs/heads/test',refType:'branch'},repo),true);
    assert.equal(planRelease({event:'push',ref:'refs/tags/v1.18.0',refType:'tag',refName:'v1.18.0'},repo),true);
    assert.throws(() => planRelease({event:'push',ref:'refs/tags/v1.19.0',refType:'tag',refName:'v1.19.0'},repo),/tag/);
    assert.throws(() => planRelease({event:'push',ref:'refs/heads/test',refType:'branch'},repo),/Unsupported/);
  } finally { rmSync(repo,{recursive:true,force:true}); }
});
