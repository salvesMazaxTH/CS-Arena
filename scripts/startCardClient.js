// Static dev delivery only: no GameMatch, no Socket.IO, no account services.
// Stage 2 will package these same web assets into the Android client.
import express from "express";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
export function createCardClientServer(){
  const app=express();
  app.get("/config.js",(_req,res)=>res.type("application/javascript").send("window.CSA_CONFIG={cardArena:true,localPlay:true};"));
  app.use("/shared",express.static(path.join(root,"shared")));
  app.use(express.static(path.join(root,"public")));
  return app;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT)||3519;
  createCardClientServer().listen(port,"0.0.0.0",()=>console.log("Card client (static delivery only): "+port));
}
