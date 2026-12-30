export function readReleaseMetadata(read, tag = '') {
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
