import fs from 'node:fs';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const read=p=>fs.readFileSync(p,'utf8');
const config=JSON.parse(read('capacitor.config.json'));
assert.equal(config.appId,'com.crystalcasino.app');
assert.match(read('android/app/build.gradle'),/applicationId "com\.crystalcasino\.app"/);
assert.match(read('server/play_billing.py'),/or "com\.crystalcasino\.app"/);
assert.match(read('app.js'),/PLAY_PACKAGE = "com\.crystalcasino\.app"/);
for(const f of fs.readdirSync('.').filter(f=>f.endsWith('.js'))){
 assert.equal(spawnSync(process.execPath,['--check',f],{stdio:'inherit'}).status,0,f);
}
for(const f of ['dist/index.html','dist/native-shell.js','dist/app.js','dist/assets','dist/css']) assert.ok(fs.existsSync(f),f);
assert.ok(read('dist/index.html').includes('native-shell.js'));
assert.ok(!fs.existsSync('dist/sw.js'));
console.log('PASS source syntax, package identity and native bundle checks');

 // V46: release configuration regression checks (source-level, not Play certification).
const manifest=read('android/app/src/main/AndroidManifest.xml');
assert.match(manifest,/android:allowBackup="false"/);
assert.match(manifest,/<provider\b[^>]*android:exported="false"/s);
assert.match(manifest,/android:name="android.permission.SCHEDULE_EXACT_ALARM"\s+tools:node="remove"/);
assert.ok(!/android:usesCleartextTraffic="true"/.test(manifest));
assert.match(read('android/variables.gradle'),/targetSdkVersion\s*=\s*36\b/);
const gradle=read('android/app/build.gradle');
assert.match(gradle,/minifyEnabled\s+true/);
assert.match(gradle,/shrinkResources\s+true/);
assert.ok(!config.server?.url,'Native bundle must not load a remote shell');
assert.ok(!config.server?.cleartext,'Cleartext server configuration prohibited');
console.log('PASS release configuration source checks');
