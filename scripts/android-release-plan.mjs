import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readReleaseMetadata } from './release-metadata.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

const compareVersions = (left, right) => {
  const a = left.split('.').map(BigInt), b = right.split('.').map(BigInt);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  }
  return 0;
};

// A merge is a release only when BOTH the marketing version and the Android
// versionCode increase. Changes unrelated to a new version cannot re-upload it.
export function shouldBuildMainRelease(previous, current) {
  const versionOrder = compareVersions(current.version, previous.version);
  if (versionOrder === 0 && current.versionCode === previous.versionCode) return false;
  if (versionOrder <= 0 || current.versionCode <= previous.versionCode) {
    throw new Error('Main releases must increase both version and versionCode; use manual build for a test-only artifact.');
  }
  return true;
}

export function getPreviousMetadata(before, directory = root) {
  if (!/^[a-f0-9]{40,64}$/.test(before ?? '') || /^0+$/.test(before)) {
    throw new Error('Cannot determine the previous main commit. Review and dispatch a manual release instead.');
  }
  return readReleaseMetadata(path => execFileSync('git', ['show', before + ':' + path], {
    cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }));
}

export function planRelease({ event, ref, before, refType, refName }, directory = root) {
  const metadata = readReleaseMetadata(path => readFileSync(resolve(directory, path), 'utf8'),
    refType === 'tag' ? refName : '');
  if (event === 'push' && ref === 'refs/heads/main') {
    return shouldBuildMainRelease(getPreviousMetadata(before, directory), metadata);
  }
  if (event === 'workflow_dispatch' || (event === 'push' && refType === 'tag')) return true;
  throw new Error('Unsupported Android release trigger.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const build = planRelease({
      event: process.env.GITHUB_EVENT_NAME,
      ref: process.env.GITHUB_REF,
      before: process.env.RELEASE_BEFORE_SHA,
      refType: process.env.GITHUB_REF_TYPE,
      refName: process.env.GITHUB_REF_NAME,
    });
    console.log(build ? 'New or explicitly requested Android build.' : 'Version unchanged; no Android build or publication.');
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `build=${build}\n`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
