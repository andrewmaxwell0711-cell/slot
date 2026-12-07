// Decorative, bounded Canvas 2D particles; no payout or balance changes.
export function burst(host,{count=32,duration=650}={}){
 if(!host||matchMedia('(prefers-reduced-motion: reduce)').matches)return ()=>{};
 const canvas=document.createElement('canvas');canvas.className='cc13-particles';canvas.setAttribute('aria-hidden','true');host.append(canvas);
 const rect=host.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.max(1,rect.width*dpr);canvas.height=Math.max(1,rect.height*dpr);const ctx=canvas.getContext('2d');if(!ctx){canvas.remove();return ()=>{};}ctx.scale(dpr,dpr);
 const dots=Array.from({length:Math.max(0,Math.min(64,count))},(_,i)=>({a:i*2.39996,s:30+Math.random()*100,r:1+Math.random()*3}));let frame,start; const life=Math.max(100,Math.min(1500,duration));
 function stop(){cancelAnimationFrame(frame);canvas.remove();}
 function tick(now){if(start==null)start=now;const t=(now-start)/life;if(t>=1||!host.isConnected||document.hidden){stop();return;}ctx.clearRect(0,0,rect.width,rect.height);ctx.globalAlpha=1-t;ctx.fillStyle='#e5c477';for(const p of dots){ctx.beginPath();ctx.arc(rect.width/2+Math.cos(p.a)*p.s*t,rect.height/2+Math.sin(p.a)*p.s*t+35*t*t,p.r,0,Math.PI*2);ctx.fill();}frame=requestAnimationFrame(tick);}frame=requestAnimationFrame(tick);return stop;
}
