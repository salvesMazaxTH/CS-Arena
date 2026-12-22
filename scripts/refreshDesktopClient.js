import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
const out=path.join(root,"dist","desktop-live-client");
const hash=createHash("sha256");
async function scan(dir){
 for(const entry of (await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   const p=path.join(dir,entry.name);
   if(p===path.join(root,"public","vendor"))continue;
   if(entry.isDirectory())await scan(p);
   else if(entry.isFile()){
      const s=await fs.stat(p);hash.update(path.relative(root,p)+":"+s.size+":"+s.mtimeMs+"\n");
   }
 }
}
await scan(path.join(root,"public"));await scan(path.join(root,"shared"));
for(const f of ["package-lock.json","package.json","scripts/prepareClientVendor.js","scripts/buildCardClient.js","scripts/refreshDesktopClient.js"]){
 const bytes=await fs.readFile(path.join(root,f));hash.update(bytes);
}
for(const key of ["CSA_ONLINE_SERVER_URL","CSA_PUBLIC_SUPABASE_URL","CSA_PUBLIC_SUPABASE_ANON_KEY"])hash.update(process.env[key]||"");
const fingerprint=hash.digest("hex"),stamp=path.join(out,".source-fingerprint");
const existing=await fs.readFile(stamp,"utf8").catch(()=>null);
if(existing===fingerprint && await fs.stat(path.join(out,"index.html")).catch(()=>null)){
 console.log("CSA client unchanged");process.exit(0);
}
process.env.CSA_CLIENT_OUTPUT="desktop-live-client";
const {buildCardClient}=await import("./buildCardClient.js");
await buildCardClient();
await fs.writeFile(stamp,fingerprint,"utf8");
console.log("CSA client refreshed");
