// Static delivery of the built distributable, no GameMatch or Socket.IO.
import express from "express";
import path from "node:path";
import fs from "node:fs";
import {fileURLToPath} from "node:url";
import {buildCardClient,clientBuildDir} from "./buildCardClient.js";
export function createCardClientServer(){
  if(!fs.existsSync(path.join(clientBuildDir,"client-manifest.json"))){
    throw new Error("Execute npm run build:client primeiro.");
  }
  const app=express();
  app.get("/__csa_client",(_req,res)=>res.json({app:"csa-rpg-com-cartas",kind:"standalone-static"}));
  app.use(express.static(clientBuildDir,{index:"index.html"}));
  return app;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const built=await buildCardClient();
  const port=Number(process.env.PORT)||3519;
  createCardClientServer().listen(port,"0.0.0.0",()=>console.log("Cliente independente, somente arquivos locais: "+port+" ("+built.fileCount+" arquivos)"));
}
