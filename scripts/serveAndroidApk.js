import express from "express";
import path from "node:path";
import fs from "node:fs";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url)),dir=path.join(root,"dist");

const lan=address=>/^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(String(address??"").replace(/^::ffff:/,""));
export function createUpdateServer({directory=dir}={}){
 const manifestPath=path.join(directory,"arcanexo-update.json");
 const app=express();app.disable("x-powered-by");
 app.use((req,res,next)=>lan(req.socket.remoteAddress)?next():res.sendStatus(403));
 function release(){
   try{
     const m=JSON.parse(fs.readFileSync(manifestPath,"utf8"));
     if(m.package!=="com.csa.rpg.cartas"||!Number.isSafeInteger(m.version_code)||m.version_code<1||
        !/^[a-zA-Z0-9._-]+\.apk$/.test(m.file)||!/^[a-f0-9]{64}$/.test(m.sha256))return null;
     const file=path.join(directory,m.file),st=fs.statSync(file);
     if(!st.isFile()||st.size!==m.bytes||st.mtimeMs!==m.mtime_ms)return null;
     return {file,metadata:{package:m.package,version_code:m.version_code,version:m.version,bytes:m.bytes,sha256:m.sha256}};
   }catch{return null;}
 }
 app.get("/update.json",(_req,res)=>{const r=release();if(!r)return res.status(503).json({error:"Nenhuma versão verificada disponível."});res.set("Cache-Control","no-store").json(r.metadata);});
 app.get("/latest.apk",(_req,res)=>{const r=release();if(!r)return res.sendStatus(503);res.set("Cache-Control","no-store").type("application/vnd.android.package-archive").download(r.file,path.basename(r.file));});
 // Preserve prior explicit links and first-install workflow; never serve arbitrary files.
 const oldNames=["CSA-RPG-com-Cartas-0.1.0.apk","Arcanexo-0.1.1.apk","Arcanexo-0.1.2.apk"];
 app.get("/",(_req,res)=>{const r=release();if(r)return res.redirect("/latest.apk");const old=oldNames.slice().reverse().find(n=>fs.existsSync(path.join(directory,n)));return old?res.redirect("/"+old):res.sendStatus(503);});
 for(const name of oldNames)app.get("/"+name,(_req,res)=>{const f=path.join(directory,name);if(!fs.existsSync(f))return res.sendStatus(404);res.type("application/vnd.android.package-archive").download(f,name);});
 return app;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT)||8072;
 createUpdateServer().listen(port,"0.0.0.0",()=>console.log("Atualizações Arcanexo na rede local: "+port));
}
