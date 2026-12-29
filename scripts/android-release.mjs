import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const signingKeys = [
  'BW_ANDROID_KEYSTORE_PATH', 'BW_ANDROID_STORE_PASSWORD',
  'BW_ANDROID_KEY_ALIAS', 'BW_ANDROID_KEY_PASSWORD',
];

export function getReleaseMetadata(directory = root, tag = '') {
  const read = path => readFileSync(resolve(directory, path), 'utf8');
  const version = JSON.parse(read('package.json')).version;
  const lock = JSON.parse(read('package-lock.json'));
  const gradle = read('android/app/build.gradle');
  const ios = read('ios/App/App.xcodeproj/project.pbxproj');
  const versionName = gradle.match(/^\s*versionName\s+"([^"]+)"/m)?.[1];
  const versionCode = Number(gradle.match(/^\s*versionCode\s+(\d+)\s*$/m)?.[1]);
  const iosVersions = [...ios.matchAll(/MARKETING_VERSION\s*=\s*([^;]+);/g)].map(m => m[1].trim());
  const iosBuilds = [...ios.matchAll(/CURRENT_PROJECT_VERSION\s*=\s*(\d+);/g)].map(m => Number(m[1]));
  if (!/^\d+\.\d+\.\d+$/.test(version) || lock.version !== version ||
      lock.packages?.['']?.version !== version || versionName !== version ||
      !iosVersions.length || iosVersions.some(v => v !== version) ||
      !Number.isInteger(versionCode) || versionCode < 1 || versionCode > 2100000000 ||
      !iosBuilds.length || iosBuilds.some(v => v !== versionCode)) {
    throw new Error('Release versions must match package.json, package-lock.json, Android and iOS.');
  }
  if (tag && tag !== 'v' + version) throw new Error('Release tag must be v' + version + '.');
  return { version, versionCode };
}

export function validatePublicBackend(env) {
  let url;
  try { url = new URL(env.VITE_SUPABASE_URL); } catch { /* configuration error below */ }
  const key = env.VITE_SUPABASE_ANON_KEY ?? '';
  let isPublic = /^sb_publishable_[\w-]+$/.test(key);
  if (!isPublic) {
    try {
      isPublic = key.split('.').length === 3 && JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon';
    } catch { /* invalid key */ }
  }
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      url.hostname.endsWith('.invalid') || !isPublic) {
    throw new Error('Provide a real HTTPS VITE_SUPABASE_URL and a public Supabase anon/publishable key (not service_role or secret keys).');
  }
}

function run(command, args, cwd, quiet = false, environment = process.env) {
  const result = spawnSync(command, args, {
    cwd, env: environment, encoding: 'utf8',
    stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(command),
  });
  if (result.error || result.status !== 0) throw new Error(command + ' failed.');
  return result.stdout;
}

export function validateNativePushConfig(env, directory = root) {
  if (String(env.VITE_NATIVE_PUSH_ENABLED).toLowerCase() !== 'true') return;
  let config;
  try { config = JSON.parse(readFileSync(resolve(directory, 'android/app/google-services.json'), 'utf8')); }
  catch { throw new Error('Native push requires android/app/google-services.json.'); }
  if (!config.project_info?.project_id || !config.client?.some(client =>
    client.client_info?.android_client_info?.package_name === 'es.burgerwrapped.app')) {
    throw new Error('Firebase Android configuration must match es.burgerwrapped.app.');
  }
}
function buildBundle() {
  const env = { ...loadEnv('production', root, 'VITE_'), ...process.env };
  validatePublicBackend(env);
  validateNativePushConfig(env);
  if (signingKeys.some(key => !env[key]?.trim())) throw new Error('Four BW_ANDROID_* release signing variables are required.');
  env.BW_ANDROID_KEYSTORE_PATH = resolve(env.BW_ANDROID_KEYSTORE_PATH);
  if (!existsSync(env.BW_ANDROID_KEYSTORE_PATH) || !statSync(env.BW_ANDROID_KEYSTORE_PATH).isFile()) {
    throw new Error('BW_ANDROID_KEYSTORE_PATH must point to a keystore file.');
  }
  // Do not expose signing credentials to npm/Vite or to frontend build scripts.
  const webEnv = { ...env };
  for (const key of signingKeys) delete webEnv[key];
  run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'android:sync'], root, false, webEnv);

  const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  run(gradlew, ['--no-daemon', '--no-build-cache', ':app:bundleRelease'], resolve(root, 'android'), false, env);
  const aab = resolve(root, 'android/app/build/outputs/bundle/release/app-release.aab');
  // Validate the signed JAR and compare its signer to the upload key certificate.
  const javaBin = name => env.JAVA_HOME ? resolve(env.JAVA_HOME, 'bin', name + (process.platform === 'win32' ? '.exe' : '')) : name;
  run(javaBin('jarsigner'), ['-verify', aab], root);
  const expected = run(javaBin('keytool'), ['-exportcert', '-rfc', '-keystore', env.BW_ANDROID_KEYSTORE_PATH,
    '-alias', env.BW_ANDROID_KEY_ALIAS, '-storepass:env', 'BW_ANDROID_STORE_PASSWORD'], root, true, env);
  const actual = run(javaBin('keytool'), ['-printcert', '-rfc', '-jarfile', aab], root, true, env);
  const certificate = value => value?.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/)?.[0].replace(/\s/g, '');
  if (!certificate(expected) || certificate(expected) !== certificate(actual)) throw new Error('AAB signer does not match the upload key.');
  console.log('Verified signed Android App Bundle: ' + aab);
}

function main() {
  const tag = process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : '';
  const metadata = getReleaseMetadata(root, tag);
  console.log('Release: ' + metadata.version + ' (versionCode ' + metadata.versionCode + ')');
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `version=${metadata.version}\nversion_code=${metadata.versionCode}\n`);
  }
  if (process.argv[2] === '--build') buildBundle();
  else if (process.argv[2] !== '--check') throw new Error('Use --check or --build.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
