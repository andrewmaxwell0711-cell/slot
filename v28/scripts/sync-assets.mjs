import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const base=fileURLToPath(new URL('../',import.meta.url));
const root=path.resolve(base,'..');
for(const name of ['assets','css']){
 const src=path.join(root,name), dest=path.join(base,'www',name);
 if(!fs.statSync(src).isDirectory()) throw Error('Missing '+src);
 fs.cpSync(src,dest,{recursive:true});
}
console.log('Existing repository assets staged. Backend and native billing still required.');
