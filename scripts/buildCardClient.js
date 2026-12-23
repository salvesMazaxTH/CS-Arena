
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {prepareClientVendor} from "./prepareClientVendor.js";
const root=fileURLToPath(new URL("../",import.meta.url));
const outputName=process.env.CSA_CLIENT_OUTPUT||"client";
if(!["client","desktop-live-client","android-client"].includes(outputName))throw Error("Invalid client output");
export const clientBuildDir=path.join(root,"dist",outputName);

async function list(dir){
 const files=[];
 for(const entry of await fs.readdir(dir,{withFileTypes:true})){
  const p=path.join(dir,entry.name);
  if(entry.isDirectory())files.push(...await list(p));
  else if(entry.isFile())files.push(p);
 }
 return files;
}
async function clearOutput(){
 const rootReal=await fs.realpath(root);
 const dist=path.join(root,"dist");
 await fs.mkdir(dist,{recursive:true});
 const distReal=await fs.realpath(dist);
 if(!distReal.startsWith(rootReal+path.sep))throw new Error("Build directory outside repository");
 const stat=await fs.lstat(clientBuildDir).catch(e=>e.code==="ENOENT"?null:Promise.reject(e));
 if(stat){
  const actual=await fs.realpath(clientBuildDir);
  if(stat.isSymbolicLink()||actual!==path.join(distReal,outputName)||!actual.startsWith(rootReal+path.sep))
    throw new Error("Refusing to clear unexpected build destination: "+actual);
  await fs.rm(clientBuildDir,{recursive:true,force:true});
 }
}
export async function buildCardClient(){
 const vendor=await prepareClientVendor();
 await clearOutput();
 await fs.cp(path.join(root,"public"),clientBuildDir,{recursive:true});
 const shared=path.join(root,"shared");
 const nodeOnly=path.join(shared,"data","champions","promoteScheduledReleases.js");
 await fs.cp(shared,path.join(clientBuildDir,"shared"),{recursive:true,filter:source=>source!==nodeOnly});
 // The packaged client never needs the Express /config.js endpoint, nor any
 // key/token. A remote multiplayer endpoint will be configured in Stage 3.
 const onlineServerUrl=process.env.CSA_ONLINE_SERVER_URL||"";
 if(onlineServerUrl){const url=new URL(onlineServerUrl);if(!["http:","https:"].includes(url.protocol)||url.pathname!=="/"||url.search||url.hash||url.username||url.password)throw Error("Use uma origem HTTP(S) vÃ¡lida para CSA_ONLINE_SERVER_URL");}
 const supabaseUrl=process.env.CSA_PUBLIC_SUPABASE_URL||"",supabaseAnonKey=process.env.CSA_PUBLIC_SUPABASE_ANON_KEY||"";
 const config={cardArena:true,localPlay:!supabaseUrl||!supabaseAnonKey,standalone:true,onlineServerUrl,onlineServerPort:onlineServerUrl||outputName==="android-client"?null:3521,supabaseUrl,supabaseAnonKey};
 await fs.writeFile(path.join(clientBuildDir,"config.js"),"window.CSA_CONFIG=Object.freeze("+JSON.stringify(config)+");\n","utf8");
 const files=(await list(clientBuildDir)).sort();
 const entries=[];
 let totalBytes=0;
 for(const f of files){
   const bytes=await fs.readFile(f);totalBytes+=bytes.length;
   entries.push({path:path.relative(clientBuildDir,f).split(path.sep).join("/"),bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});
 }
 const manifest={schemaVersion:1,entry:"index.html",vendor:vendor.versions,files:entries,totalBytes};
 await fs.writeFile(path.join(clientBuildDir,"client-manifest.json"),JSON.stringify(manifest,null,2)+"\n","utf8");
 return {directory:clientBuildDir,fileCount:entries.length,totalBytes};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 console.log("Standalone card client:",await buildCardClient());
}
