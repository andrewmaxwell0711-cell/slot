// Host-side stability harness: headless Chrome (SwiftShader GL), mobile emulation, CPU throttle.
// Usage: node stress.mjs [loops] [cpuThrottle] [viewportW] [viewportH]
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const LOOPS = +(process.argv[2] || 3), THROTTLE = +(process.argv[3] || 4);
const W = +(process.argv[4] || 360), H = +(process.argv[5] || 780);
const ORIGIN = 'http://localhost:18471', API = 'https://slot-yqoa.onrender.com';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--js-flags=--expose-gc'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const p = await ctx.newPage(); p.setDefaultTimeout(30000);
await p.addInitScript(() => {
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {} };
  window.__gl = { created: 0, lost: 0, restored: 0, list: [] };
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...a) {
    const c = orig.call(this, t, ...a);
    if (c && /webgl/.test(t) && !this.__tracked) { this.__tracked = 1; window.__gl.created++; window.__gl.list.push(new WeakRef(this));
      this.addEventListener('webglcontextlost', () => window.__gl.lost++); this.addEventListener('webglcontextrestored', () => window.__gl.restored++); }
    return c;
  };
});
const errs = [], warns = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 300)));
p.on('console', (m) => { const t = m.text(); if (m.type() === 'error') errs.push('console.error: ' + t.slice(0, 300)); else if (m.type()==='warning') warns.push(t.slice(0,200)); });
p.on('requestfailed', (r) => errs.push('requestfailed: ' + r.url().slice(0, 120) + ' ' + (r.failure()||{}).errorText));
await p.route(API + '/**', async (r) => { const rq = r.request(); const u = new URL(rq.url());
  const h = { ...rq.headers() }; delete h.host; if (global.ck) h.cookie = global.ck;
  const res = await fetch('http://localhost:5067' + u.pathname + u.search, { method: rq.method(), headers: h, body: ['GET','HEAD','OPTIONS'].includes(rq.method()) ? undefined : rq.postData() });
  const sc = res.headers.getSetCookie(); if (sc.length) global.ck = sc.map((c) => c.split(';')[0]).join('; ');
  const hd = {}; res.headers.forEach((v, k) => { if (!['content-encoding','content-length','set-cookie'].includes(k)) hd[k] = v; });
  hd['access-control-allow-origin'] = ORIGIN; hd['access-control-allow-credentials'] = 'true';
  r.fulfill({ status: res.status, headers: hd, body: Buffer.from(await res.arrayBuffer()) }); });
const cdp = await ctx.newCDPSession(p);
await cdp.send('Performance.enable');
if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
const metrics = async () => { await cdp.send('HeapProfiler.collectGarbage').catch(()=>{}); const { metrics } = await cdp.send('Performance.getMetrics'); const o = {}; metrics.forEach((m) => (o[m.name] = m.value));
  const gl = await p.evaluate(() => { const live = window.__gl.list.map((w) => w.deref()).filter((c) => c && c.isConnected).length; return { created: window.__gl.created, liveConnected: live, lost: window.__gl.lost, restored: window.__gl.restored }; });
  return { heapMB: +(o.JSHeapUsedSize / 1048576).toFixed(1), nodes: o.Nodes, listeners: o.JSEventListeners, docs: o.Documents, ...gl }; };
const rows = []; const log = (label, extra = {}) => metrics().then((m) => { const row = { label, ...m, ...extra }; rows.push(row); console.log(JSON.stringify(row)); });
await p.goto(ORIGIN + '/index.html'); await p.waitForTimeout(2500);
const gate = p.locator('#age-yes'); console.log('age gate visible:', await gate.isVisible());
await p.screenshot({ path: 'shot-gate.png' });
await gate.click().catch(()=>{}); await p.waitForTimeout(1500);
await p.getByRole('button', { name: 'Skip' }).click().catch(() => {});
await log('home');
const ROUTES = ['/lobby','/slots','/roulette','/blackjack','/war','/highcard','/mines','/scratch','/dice','/videopoker','/threecard','/baccarat','/keno','/poker/video','/poker/three','/profile','/clubs','/season','/events','/home'];
const go = async (r) => { await p.evaluate((x) => { location.hash = '#' + x; }, r); await p.waitForTimeout(1800 * Math.min(THROTTLE, 3)); };
for (let i = 1; i <= LOOPS; i++) {
  for (const r of ROUTES) { const t0 = Date.now(); await go(r); if (/slots|roulette|lobby/.test(r)) await p.screenshot({ path: `shot-${r.replace(/\W/g,'')}-${i}.png` }).catch(()=>{}); await log(`loop${i} ${r}`, { ms: Date.now() - t0 }); }
}
// spins on slots to trigger showcase
await go('/slots');
for (let i = 0; i < 12; i++) { await p.locator('#btn-spin').first().click({ force: true, timeout: 5000 }).catch(() => {}); await p.waitForTimeout(2500); }
await log('after-12-spins', { showcaseHidden: await p.evaluate(() => { const e = document.getElementById('slot-gem-showcase'); return e && e.hidden; }) });
await p.screenshot({ path: 'shot-slots-spins.png' });
// roulette spin
await go('/roulette');
await p.screenshot({ path: 'shot-roulette.png' });
// WebGL context loss and restore on every live canvas
const lost = await p.evaluate(async () => { const out = []; for (const w of window.__gl.list) { const c = w.deref(); if (!c || !c.isConnected) continue; const gl = c.getContext('webgl2') || c.getContext('webgl'); const e = gl && gl.getExtension('WEBGL_lose_context'); if (e) { e.loseContext(); out.push(c.id || c.className || 'canvas'); } } return out; });
await p.waitForTimeout(4000); await log('after-context-loss', { canvases: lost });
await p.evaluate(() => { for (const w of window.__gl.list) { const c = w.deref(); if (!c) continue; const gl = c.getContext('webgl2') || c.getContext('webgl'); const e = gl && gl.getExtension('WEBGL_lose_context'); if (e && gl.isContextLost()) e.restoreContext(); } });
await p.waitForTimeout(5000); await log('after-context-restore'); await p.screenshot({ path: 'shot-restored.png' });
await go('/lobby'); await log('lobby-after-restore'); await p.screenshot({ path: 'shot-lobby-after-restore.png' });
// settings -> Low graphics
await p.locator('#btn-settings').click().catch(()=>{}); await p.waitForTimeout(800);
await p.selectOption('#set-graphics', 'low').catch(e => console.log('sel',e.message.slice(0,80))); await p.waitForTimeout(1500);
await p.locator('[data-close="settings"]').first().click({ force: true }).catch(()=>{}); await p.waitForTimeout(500);
await go('/roulette'); await log('roulette-low'); await go('/lobby'); await log('lobby-low'); await go('/slots'); await log('slots-low');
console.log('ERRORS', JSON.stringify([...new Set(errs)].slice(0, 40), null, 1));
console.log('WARNINGS', JSON.stringify([...new Set(warns)].slice(0, 15), null, 1));
writeFileSync(`stress-w${W}-t${THROTTLE}.json`, JSON.stringify({ rows, errs: [...new Set(errs)], warns: [...new Set(warns)] }, null, 1));
await b.close();
