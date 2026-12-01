import test from 'node:test';
import assert from 'node:assert/strict';
import { isIPhoneDevice } from '../src/lib/device.ts';

test('isIPhoneDevice detects iPhone Safari and Chrome accurately', () => {
  const iphoneSafari =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const iphoneChrome =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.108 Mobile/15E148 Safari/604.1';
  const iphoneFirefox =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15';

  assert.equal(isIPhoneDevice(iphoneSafari, 'iPhone'), true);
  assert.equal(isIPhoneDevice(iphoneChrome, 'iPhone'), true);
  assert.equal(isIPhoneDevice(iphoneFirefox, 'iPhone'), true);
  assert.equal(isIPhoneDevice(iphoneSafari, ''), true);
});

test('isIPhoneDevice returns false for MacBook, iPad, Android, and desktop viewports', () => {
  const macSafari =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
  const macChrome =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const ipadSafari =
    'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const androidChrome =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
  const windowsPhoneSpoof =
    'Mozilla/5.0 (Windows Phone 10.0; Android 6.0.1; Microsoft; Lumia 950) AppleWebKit/537.36 Chrome/52.0.2743.116 Mobile Safari/537.36 Edge/15.15063 like iPhone OS 7_0_3';

  assert.equal(isIPhoneDevice(macSafari, 'MacIntel'), false);
  assert.equal(isIPhoneDevice(macChrome, 'MacIntel'), false);
  assert.equal(isIPhoneDevice(ipadSafari, 'iPad'), false);
  assert.equal(isIPhoneDevice(androidChrome, 'Linux armv8l'), false);
  assert.equal(isIPhoneDevice(windowsPhoneSpoof, 'Win32'), false);
  assert.equal(isIPhoneDevice('', ''), false);
});
