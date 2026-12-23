// Crystal V22 virtual dealer (hand-merged in V25). Presentation only: never reads or changes results.
// Adapted: card tables only (roulette keeps the V6 3D wheel / V15 hall dealers), the Hide/Show
// choice is remembered, and dealer.css hides the panel on phones (<=600px) to keep the table actions on screen.
const routes=new Set(['blackjack','baccarat','poker','videopoker','threecard','war','highcard']);
const art=new URL('./dealer.svg',import.meta.url).href;
const KEY='crystal.v22.dealer';
let panel, img, btn, timer, observer, stage, queued=false;
function route(){return location.hash.replace(/^#\/?/,'').split(/[/?]/)[0];}
function wantShown(){try{const v=localStorage.getItem(KEY);if(v==='show')return true;if(v==='hide')return false;}catch{}return true;}
function paint(){const show=wantShown();img.hidden=!show;btn.textContent=show?(window.t ? window.t("assets.hide_dealer") : 'Hide dealer'):(window.t ? window.t("assets.show_dealer") : 'Show dealer');btn.setAttribute('aria-pressed',String(show));}
function build(){panel=document.createElement('section');panel.className='cr22-dealer';panel.setAttribute('aria-label',(window.t ? window.t("assets.dealer_section") : 'Virtual dealer illustration'));img=document.createElement('img');img.src=art;img.alt=(window.t ? window.t("assets.dealer_alt") : 'Illustrated casino dealer');img.decoding='async';const p=document.createElement('p');p.textContent=(window.t ? window.t("assets.dealer_caption") : 'Virtual dealer');btn=document.createElement('button');btn.type='button';btn.addEventListener('click',()=>{const next=img.hidden;try{localStorage.setItem(KEY,next?'show':'hide');}catch{}paint();});panel.append(img,p,btn);paint();}
function sync(){queued=false;const target=document.querySelector('#stage-body');if(!target||!routes.has(route())||!target.querySelector('.felt-table')){if(panel&&panel.parentNode)panel.remove();return;}if(!panel)build();if(panel.parentNode!==target||target.firstElementChild!==panel)target.prepend(panel);}
function schedule(){if(!queued){queued=true;queueMicrotask(sync);}}
function start(){stage=document.querySelector('#stage-body');if(!stage)return;observer=new MutationObserver(schedule);observer.observe(stage,{childList:true});window.addEventListener('hashchange',schedule);schedule();}
export function dealerGesture(){if(!panel||!panel.isConnected)return;clearTimeout(timer);panel.dataset.state='active';timer=setTimeout(()=>{delete panel.dataset.state;},700);}
export function dispose(){if(observer)observer.disconnect();window.removeEventListener('hashchange',schedule);clearTimeout(timer);if(panel)panel.remove();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
