// V51 decorative rendering only. No game outcome or wallet access.
export function sceneBudget(quality, reduced, dpr=1) {
 const low=reduced||quality==='low';
 return {scale:Math.min(Math.max(1,dpr||1),low?1:quality==='medium'?1.5:2),animate:!low,fps:quality==='medium'?30:60};
}
export function mountScene(canvas, host) {
 const ctx=canvas.getContext('2d'); if(!ctx)return ()=>{};
 const media=matchMedia('(prefers-reduced-motion: reduce)');
 let frame=0,last=0,disposed=false;
 const budget=()=>sceneBudget(document.documentElement.dataset.crystalQuality,media.matches,devicePixelRatio);
 function paint(t=0){
  const b=budget(),w=canvas.width,h=canvas.height;
  const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,'#101022');g.addColorStop(.55,'#241a3b');g.addColorStop(1,'#090c17');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  for(let i=0;i<7;i++){const x=w*(i+.5)/7,y=h*(.45+.08*Math.sin(i+(b.animate?t/8000:0)));const r=Math.max(1,w/5);const glow=ctx.createRadialGradient(x,y,0,x,y,r);glow.addColorStop(0,'rgba(185,145,255,.16)');glow.addColorStop(1,'rgba(185,145,255,0)');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);}
 }
 function tick(t){frame=0;if(disposed||document.hidden||host.hidden)return;const b=budget();if(t-last>=1000/b.fps){paint(t);last=t;}if(b.animate)frame=requestAnimationFrame(tick);}
 function refresh(){cancelAnimationFrame(frame);frame=0;if(disposed||document.hidden||host.hidden)return;const b=budget(),rect=canvas.getBoundingClientRect();canvas.width=Math.max(1,Math.min(2048,Math.round(rect.width*b.scale)));canvas.height=Math.max(1,Math.min(1024,Math.round(rect.height*b.scale)));paint();if(b.animate)frame=requestAnimationFrame(tick);}
 const observer=new MutationObserver(refresh);observer.observe(host,{attributes:true,attributeFilter:['hidden']});
 window.addEventListener('resize',refresh);window.addEventListener('crystal:graphics',refresh);document.addEventListener('visibilitychange',refresh);if(media.addEventListener)media.addEventListener('change',refresh);else media.addListener(refresh);refresh();
 return ()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',refresh);window.removeEventListener('crystal:graphics',refresh);document.removeEventListener('visibilitychange',refresh);if(media.removeEventListener)media.removeEventListener('change',refresh);else media.removeListener(refresh);};
}
const lobby=typeof document!=='undefined'&&document.getElementById('lobby');
if(lobby){const canvas=document.createElement('canvas');canvas.className='nextgen-scene';canvas.setAttribute('aria-hidden','true');lobby.prepend(canvas);mountScene(canvas,lobby);}
