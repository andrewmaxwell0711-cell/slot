// Presentation only. Never generates game outcomes.
export function createAnimations({motion=true}={}) {
 const active=new Set(); let disposed=false;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 function animate(el,frames,options={}) {
  if(disposed||!el) return Promise.resolve();
  const a=el.animate(frames,{...options,duration:motion&&!reduced.matches?(options.duration??350):0,fill:'none'});
  active.add(a); return a.finished.catch(()=>{}).finally(()=>active.delete(a));
 }
 async function reels(elements,renderFinal){
  const nodes=Array.from(elements); await Promise.all(nodes.map((el,i)=>animate(el,[{transform:'translateY(-12%)',filter:'blur(0px)'},{transform:'translateY(12%)',filter:'blur(5px)'},{transform:'translateY(0)',filter:'blur(0px)'}],{duration:650+i*120,iterations:1,easing:'ease-out'})));
  if(!disposed) renderFinal();
 }
 async function deal(card,renderFace){await animate(card,[{opacity:0,transform:'translate(0,-35px) rotate(-8deg)'},{opacity:1,transform:'none'}],{duration:280}); await animate(card,[{transform:'rotateY(0deg)'},{transform:'rotateY(90deg)'}],{duration:150}); if(disposed)return; renderFace(); await animate(card,[{transform:'rotateY(90deg)'},{transform:'rotateY(0deg)'}],{duration:150});}
 async function chip(source,target){if(!source||!target||disposed)return; const a=source.getBoundingClientRect(),b=target.getBoundingClientRect(); const clone=source.cloneNode(true); clone.removeAttribute('id'); clone.setAttribute('aria-hidden','true'); clone.inert=true; Object.assign(clone.style,{position:'fixed',left:a.left+'px',top:a.top+'px',width:a.width+'px',height:a.height+'px',margin:0,zIndex:9999,pointerEvents:'none'}); document.body.append(clone); try{await animate(clone,[{transform:'translate(0,0)'},{transform:`translate(${b.left+b.width/2-a.left-a.width/2}px,${b.top+b.height/2-a.top-a.height/2}px) scale(.7)`,opacity:.5}],{duration:380,easing:'cubic-bezier(.2,.8,.2,1)'});}finally{clone.remove();}}
 const transition=el=>animate(el,[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:300});
 const gem=el=>animate(el,[{transform:'perspective(500px) rotateY(0deg)'},{transform:'perspective(500px) rotateY(180deg)'},{transform:'perspective(500px) rotateY(360deg)'}],{duration:900,easing:'ease-in-out'});
 return {reels,deal,chip,transition,gem,animate,dispose(){disposed=true;active.forEach(a=>a.cancel());active.clear();}};
}
