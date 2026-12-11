// Crystal V23 quality hook (hand-merged in V25). Adapted: the app already has a Graphics quality
// setting (Settings > Graphics quality, CrystalSettings), so this does NOT add a second selector or a
// second localStorage key. It mirrors the resolved preset onto <html data-crystal-quality> for
// assets/v23/quality.css, and loads the V22 dealer. It does not import V17 integrate.mjs (not installed)
// or V19 roulette.mjs (already loaded by index.html; a second copy would run twice).
const root=document.documentElement;
function fallback(){const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;const nc=navigator.connection;const constrained=reduce||(nc&&nc.saveData)||(navigator.deviceMemory||8)<=4;return constrained?'low':matchMedia('(pointer: coarse)').matches?'medium':'high';}
function current(){try{const S=window.CrystalSettings;if(S&&S.resolveGraphics){const st=S.load?S.load():{};return S.resolveGraphics(st.graphics||'auto');}}catch{}return fallback();}
function apply(q){const v=q||current();root.dataset.crystalQuality=(v==='ultra'?'high':v);}
apply();
window.addEventListener('crystal:graphics',e=>apply(e.detail&&e.detail.quality));
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>apply(),{once:true});
// No top-level await: Android System WebView 83 (API 30 images) rejects it and the module would not run.
import('../v22/dealer.mjs?v=25').catch(error=>{console.warn('Crystal dealer enhancement unavailable',error);});
