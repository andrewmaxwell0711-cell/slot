import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
for(const name of fs.readdirSync('www').filter(x=>x.endsWith('.js'))){
 const r=spawnSync(process.execPath,['--check','www/'+name],{stdio:'inherit'});
 assert.equal(r.status,0,name);console.log('PASS',name);
}
const config=JSON.parse(fs.readFileSync('capacitor.config.json','utf8'));
assert.equal(config.appId,'com.crystalcasino.game');
assert.equal(config.android.allowMixedContent,false);
assert.ok(fs.readFileSync('www/index.html','utf8').includes('social-api-config.js'));
console.log('PASS Android configuration');
