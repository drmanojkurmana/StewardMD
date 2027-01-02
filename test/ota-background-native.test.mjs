// Background app-update download (owner 2026-12-19: "Background download that never stops", answer 4 A).
// The change lives in a patch-package patch on @capgo/capacitor-updater plus the app's own AppDelegate and manifest.
// CI has no Xcode or Android SDK, so this guards that each piece is present and wired together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const lock = JSON.parse(read('package-lock.json'));
const ver = lock.packages['node_modules/@capgo/capacitor-updater'].version;
const patch = read(`patches/@capgo+capacitor-updater+${ver}.patch`);

test('the patch matches the installed plugin version and patch-package runs on install', () => {
  assert.ok(patch.length > 1000, `patches/@capgo+capacitor-updater+${ver}.patch exists`);
  assert.match(read('package.json'), /"postinstall":\s*"patch-package"/);
});

test('iOS: a background URLSession downloader in ranged parts, used for a fresh bundle download', () => {
  assert.match(patch, /new file mode[\s\S]*SmdOtaDownloader\.swift/);
  assert.match(patch, /^\+@objc\(SmdOtaDownloader\)/m);
  assert.match(patch, /URLSessionConfiguration\.background\(withIdentifier: Self\.identifier\)/);
  assert.match(patch, /"in\.stewardmd\.ota\.download"/);
  assert.match(patch, /^\+.*sessionSendsLaunchEvents = true/m);
  assert.match(patch, /^\+.*"bytes=\\\(r\.0\)-\\\(r\.1\)"/m);
  assert.match(patch, /^\+.*smdBackgroundDownload\(url: url, version: version, id: id\)/m);
  assert.match(patch, /^\+.*@objc public static func wakeForBackgroundEvents\(\)/m);
  assert.match(patch, /^\+.*SMDBackgroundURLSessionDone/m);
  // a renewed signature on the same zip must not throw away parts already downloaded
  assert.match(patch, /^\+.*c\.query = nil/m);
  assert.match(patch, /^\+.*m\.url != Self\.stable\(url\)/m);
});

test('iOS: AppDelegate hands background events for the update session to SmdOtaDownloader', () => {
  const ad = read('ios/App/App/AppDelegate.swift');
  assert.match(ad, /identifier == "in\.stewardmd\.ota\.download"/);
  assert.match(ad, /NSClassFromString\("SmdOtaDownloader"\)/);
});

test('Android: the download runs as dataSync foreground work with a progress notification', () => {
  assert.match(patch, /^\+import androidx\.work\.ForegroundInfo;/m);
  assert.match(patch, /^\+.*FOREGROUND_SERVICE_TYPE_DATA_SYNC/m);
  assert.match(patch, /^\+\s*smdPromote\(\);/m);
  const mf = read('android/app/src/main/AndroidManifest.xml');
  assert.match(mf, /android\.permission\.FOREGROUND_SERVICE_DATA_SYNC/);
  assert.match(mf, /androidx\.work\.impl\.foreground\.SystemForegroundService"\s+android:foregroundServiceType="dataSync"\s+tools:node="merge"/);
});
