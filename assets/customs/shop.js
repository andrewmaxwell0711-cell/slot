(() => {
"use strict";
const names={classic:"Classic Crystal",royal:"Royal Gold",cyber:"Cyber Casino",dragon:"Imperial Dragon",diamond:"Diamond Palace",vintage:"Vintage Vegas",obsidian:"Midnight Obsidian",emerald:"Emerald Vault",sapphire:"Sapphire Welcome",frost:"Frost Crystal"};
const colors={classic:"#a56bff",royal:"#d5ad56",cyber:"#00c8ee",dragon:"#ed5555",diamond:"#9edfff",vintage:"#f3a34a",obsidian:"#b6b9d4",emerald:"#44d6a1",sapphire:"#649aff",frost:"#c3eaff"};
const host=()=>window.CrystalCasino;
let state=null,busy=false,refreshing=null;
const missingArt=new Set();
const dialog=document.createElement("dialog");
dialog.className="customs-dialog";
const heading=document.createElement("h2");heading.textContent="Crystal Customs";
const close=document.createElement("button");close.textContent="Close";close.onclick=()=>dialog.close();
const status=document.createElement("p");status.setAttribute("role","status");
const grid=document.createElement("div");grid.className="customs-grid";
dialog.append(heading,close,status,grid);document.body.append(dialog);
function render(){
 grid.replaceChildren();
 status.textContent=state.coins.toLocaleString()+" virtual coins · Cosmetics only";
 for(const [id,price] of Object.entries(state.catalog)){
  const card=document.createElement("article");card.className="customs-card";card.style.setProperty("--skin",colors[id]);
  const art=document.createElement("div");art.className="customs-art";art.textContent="◆ ◆ ◆";
  if(!missingArt.has(id)){const img=document.createElement("img");img.alt=names[id]+" cabinet";img.loading="lazy";img.decoding="async";img.onload=()=>art.replaceChildren(img);img.onerror=()=>missingArt.add(id);img.src="/assets/customs/"+id+".webp";}
  const title=document.createElement("h3");title.textContent=names[id];
  const button=document.createElement("button");
  const owned=state.owned.includes(id),equipped=state.equipped===id;
  button.textContent=equipped?"Equipped":owned?"Equip":price===null?(id==="sapphire"?"Claim free welcome reward":id==="frost"?"Claim seasonal gift":"Claim achievement"): "Buy · "+price.toLocaleString();
  button.disabled=equipped||busy;
  button.onclick=async()=>{
   if(busy)return;
   if(!owned&&price!==null&&!confirm("Spend "+price.toLocaleString()+" virtual coins?"))return;
   busy=true;grid.querySelectorAll("button").forEach(b=>b.disabled=true);
   try{
    state=await host().api("/api/customs",{method:"POST",body:JSON.stringify({skin:id,action:owned?"equip":price===null?"claim":"buy"})});
    document.documentElement.dataset.customPreview=state.equipped;
    host().applySnapshot(await host().api("/api/balance"));
   }catch(e){host().toast(e.message||"Customisation unavailable",true);}
   finally{busy=false;if(dialog.open)render();}
  };
  card.append(art,title,button);grid.append(card);
 }
}
async function refresh(){if(refreshing)return refreshing;refreshing=(async()=>{state=await host().api("/api/customs");document.documentElement.dataset.customPreview=state.equipped;if(dialog.open)render();})();try{await refreshing;}finally{refreshing=null;}}
const trigger=document.createElement("button");trigger.type="button";trigger.className="btn btn-outline";trigger.textContent="Customs";
trigger.onclick=async()=>{dialog.showModal();status.textContent="Loading…";try{await refresh();}catch(e){status.textContent="Customs unavailable. Please try again later.";}};
function mountTrigger(){const mount=document.querySelector("#lobby .lobby-head-actions");if(mount&&!trigger.isConnected)mount.append(trigger);}
mountTrigger();
window.addEventListener("load",mountTrigger,{once:true});
window.addEventListener("pageshow",mountTrigger);
let lastRestore=0;
async function restore(){if(busy||!host()||document.hidden||Date.now()-lastRestore<30000)return;try{await refresh();lastRestore=Date.now();}catch(e){/* preserve last confirmed skin */}}
window.addEventListener("focus",restore);
window.addEventListener("pageshow",restore);
if(document.readyState==="complete")restore();else window.addEventListener("load",restore,{once:true});
dialog.addEventListener("close",()=>{grid.replaceChildren();});
})();