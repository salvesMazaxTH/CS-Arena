
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {build,Platform,Arch} from "electron-builder";
import {buildCardClient,clientBuildDir} from "./buildCardClient.js";
const root=fileURLToPath(new URL("../",import.meta.url));
const dist=path.join(root,"dist"),stage=path.join(dist,"desktop-app"),out=path.join(dist,"desktop");
async function clearStage(){
 await fs.mkdir(dist,{recursive:true});
 const base=await fs.realpath(dist),rootReal=await fs.realpath(root);
 if(!base.startsWith(rootReal+path.sep))throw new Error("Unexpected dist directory");
 const info=await fs.lstat(stage).catch(e=>e.code==="ENOENT"?null:Promise.reject(e));
 if(info){const actual=await fs.realpath(stage);if(info.isSymbolicLink()||actual!==path.join(base,"desktop-app"))throw Error("Unexpected staging directory");await fs.rm(stage,{recursive:true,force:true});}
 await fs.mkdir(stage,{recursive:true});
}
await buildCardClient();
await clearStage();
await fs.cp(clientBuildDir,path.join(stage,"client"),{recursive:true});
await fs.copyFile(path.join(root,"desktop","main.cjs"),path.join(stage,"main.cjs"));
await fs.copyFile(path.join(root,"desktop","icon.ico"),path.join(stage,"icon.ico"));
await fs.writeFile(path.join(stage,"package.json"),JSON.stringify({name:"csa-rpg-com-cartas",version:"0.1.0",productName:"CSA RPG com Cartas",description:"CSA RPG com Cartas",author:"CSA",main:"main.cjs",private:true},null,2));
const electron=JSON.parse(await fs.readFile(path.join(root,"node_modules","electron","package.json"),"utf8")).version;
process.env.CSC_IDENTITY_AUTO_DISCOVERY="false";
await build({
  projectDir:stage,
  targets:Platform.WINDOWS.createTarget(["portable"],Arch.x64),
  config:{
    appId:"com.csa.rpg.cartas.desktop",productName:"CSA RPG com Cartas",
    electronVersion:electron,asar:true,npmRebuild:false,
    compression:process.env.CSA_DESKTOP_FAST_PACK==="1"?"store":"normal",
    directories:{output:out},
    files:["package.json","main.cjs","icon.ico","client/**/*"],
    win:{icon:path.join(stage,"icon.ico"),artifactName:"Jogar.exe",target:["portable"]},
    portable:{artifactName:"Jogar.exe"},
  }
});
const exe=path.join(out,"Jogar.exe");
const target=path.join(root,process.env.CSA_DESKTOP_ARTIFACT==="preview"?"Jogar-atualizado.exe":"Jogar.exe");
try {await fs.copyFile(exe,target);}catch(error){
 if(!["EBUSY","EPERM","EACCES"].includes(error.code))throw error;
 const alternate=path.join(root,"Jogar-atualizado.exe");
 if(target===alternate)throw error;
 await fs.copyFile(exe,alternate);console.log("Jogar.exe em uso, nova versão salva em "+alternate);
}
const bytes=(await fs.stat(exe)).size;
console.log("Portable Jogar.exe ready:",path.join(root,"Jogar.exe"),bytes,"bytes");
