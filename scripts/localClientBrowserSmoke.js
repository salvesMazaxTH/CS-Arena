
import {chromium} from "playwright";
import assert from "node:assert/strict";
import express from "express";
import path from "node:path";
import fs from "node:fs";
import {createCardClientServer} from "./startCardClient.js";
import {buildCardClient} from "./buildCardClient.js";
const androidAssets=process.env.CSA_TEST_ANDROID_ASSETS==="1";
let app;
if(androidAssets){
 const dir=path.resolve("android/app/src/main/assets/public");
 assert(fs.existsSync(path.join(dir,"client-manifest.json")),"Execute cap sync android primeiro");
 app=express().use(express.static(dir,{index:"index.html"}));
}else{
 await buildCardClient();app=createCardClientServer();
}
const server=app.listen(0,"127.0.0.1");
await new Promise(resolve=>server.once("listening",resolve));
const url="http://127.0.0.1:"+server.address().port+"/";
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
 const page=await browser.newPage({viewport:{width:970,height:450},...(androidAssets?{isMobile:true,hasTouch:true}: {})});
 const forbidden=[],errors=[],workers=[],failedAssets=[];
 page.on("request",req=>{if(req.url().includes("/socket.io/"))forbidden.push(req.url());});
 page.on("response",res=>{if(res.status()>=400&&!res.url().endsWith("/favicon.ico"))failedAssets.push(res.status()+" "+res.url());});
 page.on("websocket",ws=>forbidden.push(ws.url()));
 page.on("pageerror",e=>errors.push(e.message));
 page.on("worker",w=>workers.push(w.url()));
 page.on("console",msg=>{if(msg.type()==="error"&&msg.text().includes("local match"))errors.push(msg.text());});
 const localOrigin=new URL(url).origin;
 await page.context().route("**/*",r=>{
   const requested=r.request().url();
   if(/^https?:/.test(requested)&&new URL(requested).origin!==localOrigin){forbidden.push(requested);return r.abort();}
   if(requested.includes("/socket.io/")){forbidden.push(requested);return r.abort();}
   return r.continue();
 });
 await page.goto(url);
 await page.locator(".hub-team-card").first().waitFor({timeout:20000});
 assert(workers.some(w=>w.includes("localMatchWorker.js")));
 assert.equal(await page.locator(".hub-team-card").first().locator(".card-deck-strip img").count(),15);
 // All UI fonts and Three.js (including the bloom addon graph) must be served locally.
 const localLibraries=await page.evaluate(async()=>{
   await document.fonts.load('600 16px "Chakra Petch"');
   await document.fonts.load('600 16px "Montserrat"');
   await document.fonts.load('16px "boxicons"');
   const bloom=await import("three/addons/postprocessing/UnrealBloomPass.js");
   return {three:window.THREE?.REVISION,bloom:typeof bloom.UnrealBloomPass,fonts:[...document.fonts].filter(f=>f.status==="loaded").map(f=>f.family)};
 });
 assert.equal(localLibraries.three,"160");
 assert.equal(localLibraries.bloom,"function");
 for(const font of ["Chakra Petch","Montserrat","boxicons"])assert(localLibraries.fonts.some(f=>f.toLowerCase().includes(font.toLowerCase())),JSON.stringify(localLibraries));
 // Collection and deck editor work offline and the chosen Leader persists on reload.
 await page.locator(".hub-team-card").first().click();
 await page.getByText("Montar deck",{exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll(".card-editor-catalog img").length===15&&Array.from(document.querySelectorAll(".card-editor-catalog img")).every(i=>i.complete&&i.naturalWidth>0));
 await page.locator(".card-editor-leader select").selectOption("voltexz");
 await page.locator(".card-deck-editor [data-save]").click();
 await page.reload();
 await page.locator(".hub-team-card").first().waitFor({timeout:20000});
 assert((await page.locator(".hub-team-card").count())>=2);
 await page.locator(".hub-team-card.selected").waitFor();
 assert((await page.locator(".hub-team-card.selected").innerText()).includes("Voltexz"));
 await page.locator(".hub-team-card.selected").click();
 await page.locator("#hubPlayAiBtn").click();
 await page.locator(".hub-team-card").first().click();
 await page.locator("#hubAiStartBtn").click();
 await page.locator('#firstChoiceChips [data-champion-key="voltexz"]').waitFor({timeout:20000});
 await page.locator('#firstChoiceChips [data-champion-key="voltexz"]').click();
 assert((await page.locator(".card-inspect-dialog").innerText()).includes("Entra em campo com 1 de Energia."));
 await page.locator(".card-inspect-dialog [data-play]").click();
 await page.locator(".card-prepare").first().waitFor({timeout:20000});
 await page.locator(".card-prepare").first().click();
 await page.waitForFunction(()=>document.querySelector("#playerLineupBanner .card-pool b")?.textContent==="0");
 await page.locator("#skip-slot-btn").click();
 // Advancing the last slot automatically confirms the turn in card mode.
 await page.waitForFunction(()=>Number(document.querySelector("#playerLineupBanner .card-pool b")?.textContent)>=20,{},{timeout:55000});
 assert.equal(forbidden.length,0,JSON.stringify(forbidden));
 assert.equal(errors.length,0,JSON.stringify(errors));
 assert.equal(failedAssets.length,0,JSON.stringify(failedAssets));
 console.log("PASS packaged standalone client: all local dependencies, fonts, collection, saved deck, guaranteed Leader, AI round, no internet or backend requests.");
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
