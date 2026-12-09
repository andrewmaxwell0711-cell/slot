import assert from 'node:assert/strict';
const base='https://slot-yqoa.onrender.com';
const origin='https://localhost';
let cookie='';
async function get(path){
 const r=await fetch(base+path,{headers:{Origin:origin,...(cookie?{Cookie:cookie}:{})},redirect:'error',signal:AbortSignal.timeout(90000)});
 assert.equal(r.status,200,path);
 assert.equal(r.headers.get('access-control-allow-origin'),origin,path+' CORS');
 assert.equal(r.headers.get('access-control-allow-credentials'),'true');
 const cookies=r.headers.getSetCookie();
 if(cookies.length) cookie=cookies.map(x=>x.split(';')[0]).join('; ');
 const data=await r.json(); assert.ok(data && typeof data==='object');
 console.log('PASS',path); return data;
}
await get('/api/config');
const a=await get('/api/balance');
assert.equal(typeof a.coins,'number');
assert.ok(cookie,'Guest cookie missing');
const b=await get('/api/balance');
assert.equal(a.coins,b.coins,'Balance changed between read-only requests');
const pre=await fetch(base+'/api/spin',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,x-csrf-token'},signal:AbortSignal.timeout(30000)});
assert.ok(pre.ok);assert.equal(pre.headers.get('access-control-allow-origin'),origin);
console.log('PASS native preflight and balance continuity; no bets or purchases submitted');
