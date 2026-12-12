// Crystal V24 web install button (hand-merged in V25). No service worker here: the app keeps its own sw.js.
// Adapted: never shown inside the Android app (Capacitor) - Google Play installs it there - or when
// already running as an installed app.
const C=window.Capacitor;
const native=!!window.CC_NATIVE||!!(C&&((C.isNativePlatform&&C.isNativePlatform())||(C.getPlatform&&C.getPlatform()!=='web')));
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
if(!native&&!standalone){
let pending=null;
const button=document.createElement('button');
button.id='crystal-install';button.type='button';button.textContent=(window.t ? window.t("assets.install") : 'Install Crystal Casino');button.hidden=true;document.body.append(button);
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();pending=event;button.hidden=false;});
button.addEventListener('click',async()=>{if(!pending)return;const prompt=pending;pending=null;button.hidden=true;try{await prompt.prompt();await prompt.userChoice;}catch(error){console.warn('Install prompt unavailable',error);}});
window.addEventListener('appinstalled',()=>{pending=null;button.hidden=true;});
}
