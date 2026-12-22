
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
const exe=path.join(root,process.env.CSA_DESKTOP_ARTIFACT==="preview"?"Jogar-atualizado.exe":"Jogar.exe");
await fs.access(exe);
const scratch=await fs.mkdtemp(path.join(os.tmpdir(),"csa-desktop-test-"));
const report=path.join(scratch,"report.json");
const child=spawn(exe,[],{cwd:root,env:{...process.env,CSA_DESKTOP_SMOKE_RESULT:report},windowsHide:true,stdio:"ignore"});
let error;
child.on("error",e=>{error=e;});
const start=Date.now();
try{
  for(;;){
   if(error)throw error;
   try{
     const result=JSON.parse(await fs.readFile(report,"utf8"));
     assert.equal(result.ok,true,JSON.stringify(result));
     assert.equal(result.result.three,"160");
     assert.equal(result.result.origin,"csa://game");
     assert.equal(result.result.nativeCloseIntercepted,true);
     assert.equal(result.result.clientSource,process.env.CSA_DESKTOP_SMOKE_LIVE==="1"?"local-project":"embedded");
     assert.equal(result.externalRequests.length,0);
     console.log("PASS portable Jogar.exe: native game window, bundled assets, local AI and turn, no HTTP requests.",result.result);
     break;
   }catch(e){if(e.code!=="ENOENT")throw e;}
   if(Date.now()-start>120000)throw new Error("Desktop smoke timed out");
   await new Promise(r=>setTimeout(r,250));
  }
} finally {
  if(child.exitCode===null)child.unref();
}
