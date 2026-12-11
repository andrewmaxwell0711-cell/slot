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
