import { beforeEach, describe, expect, it } from 'vitest';
import {
  ANDROID_PUSH_INSTALLATION_KEY, clearAndroidPushStatusCache,
  readAndroidPushStatusCache, writeAndroidPushStatusCache,
} from './androidPushStatusCache';

describe('Android push status cache', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(ANDROID_PUSH_INSTALLATION_KEY, 'install-a');
  });

  it('stores only the last status for the matching account and installation', () => {
    writeAndroidPushStatusCache('alice', { subscribed: true, permission: 'granted' });
    expect(readAndroidPushStatusCache('alice')).toEqual({ subscribed: true, permission: 'granted' });
    expect(readAndroidPushStatusCache('bob')).toBeNull();
    window.localStorage.setItem(ANDROID_PUSH_INSTALLATION_KEY, 'install-b');
    expect(readAndroidPushStatusCache('alice')).toBeNull();
  });

  it('ignores malformed data and discards status on removal', () => {
    window.localStorage.setItem('bw-android-push-status', 'not json');
    expect(readAndroidPushStatusCache('alice')).toBeNull();
    writeAndroidPushStatusCache('alice', { subscribed: true, permission: 'granted' });
    clearAndroidPushStatusCache();
    expect(readAndroidPushStatusCache('alice')).toBeNull();
  });
});
