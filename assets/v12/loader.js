const base = '/assets/v12/';
export const assetURL = path => base + path;
export async function preloadAssets(paths, onProgress = () => {}) {
 let done = 0;
 return Promise.allSettled(paths.map(path => new Promise((resolve,reject) => {
  const img = new Image();
  img.onload = () => resolve(img); img.onerror = () => reject(new Error(path));
  img.src = assetURL(path);
 }).finally(() => onProgress(++done,paths.length))));
}
export function mountLoadingScreen(host) {
 const el = document.createElement('section'); el.className='crystal-v12-loading';
 el.innerHTML='<img alt="" src="/assets/v12/icons/icon-192.png"><strong>CRYSTAL CASINO</strong><progress max="1" value="0" aria-label="' + (window.t ? window.t("assets.loading_graphics") : "Loading graphics") + '"></progress>';
 host.append(el);
 return { progress(done,total){el.querySelector('progress').value=total?done/total:1;}, dispose(){el.remove();} };
}
