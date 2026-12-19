// Removes the built-in MANAGER/ADMIN runtime menu fallbacks (ui-common#171, ui-common#180); preflight every payload.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),patch=require('../patches/manager-menu-fallback.json'),changes=[];
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
for(const file of patch.files){
 const moduleRoot=path.join(root,'node_modules',file.package);
 if(JSON.parse(fs.readFileSync(path.join(moduleRoot,'package.json'))).version!==file.version)
  throw Error('Dependency changed; review the menu fallback overlay.');
 const target=path.join(moduleRoot,file.file),current=hash(fs.readFileSync(target,'utf8').replace(/\r\n/g,'\n'));
 const payload=fs.readFileSync(path.join(root,'patches',file.payload));
 if(hash(payload)!==file.after){console.warn('Menu fallback payload skip');continue;}
 if(current===file.after)continue;
 if(current!==file.before){console.warn('Menu fallback unrelated skip');continue;}
 changes.push({target,payload});
}
for(const {target,payload} of changes)fs.writeFileSync(target,payload);
