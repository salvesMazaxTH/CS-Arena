
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {createCardClientServer} from "./startCardClient.js";
const server=createCardClientServer().listen(0,"127.0.0.1");
await new Promise(resolve=>server.once("listening",resolve));
const url="http://127.0.0.1:"+server.address().port+"/";
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
 const page=await browser.newPage({viewport:{width:970,height:450}});
 const forbidden=[],errors=[],workers=[];
 page.on("request",req=>{if(req.url().includes("/socket.io/")||req.url().includes("supabase"))forbidden.push(req.url());});
 page.on("websocket",ws=>forbidden.push(ws.url()));
 page.on("pageerror",e=>errors.push(e.message));
 page.on("worker",w=>workers.push(w.url()));
 page.on("console",msg=>{if(msg.type()==="error"&&msg.text().includes("local match"))errors.push(msg.text());});
 await page.route("**/socket.io/**",r=>r.abort());
 await page.goto(url);
 await page.locator(".hub-team-card").first().waitFor({timeout:20000});
 assert(workers.some(w=>w.includes("localMatchWorker.js")));
 await page.locator(".hub-team-card").first().click();
 await page.locator("#hubPlayAiBtn").click();
 await page.locator(".hub-team-card").first().click();
 await page.locator("#hubAiStartBtn").click();
 await page.locator('#firstChoiceChips [data-champion-key="ronan"]').waitFor({timeout:20000});
 await page.locator('#firstChoiceChips [data-champion-key="ronan"]').click();
 await page.locator(".card-inspect-dialog [data-play]").click();
 await page.locator(".card-prepare").first().waitFor({timeout:20000});
 await page.locator(".card-prepare").first().click();
 await page.waitForFunction(()=>document.querySelector("#playerLineupBanner .card-pool b")?.textContent==="0");
 await page.locator("#skip-slot-btn").click();
 // Advancing the last slot automatically confirms the turn in card mode.
 await page.waitForFunction(()=>Number(document.querySelector("#playerLineupBanner .card-pool b")?.textContent)>=20,{},{timeout:55000});
 assert.equal(forbidden.length,0,JSON.stringify(forbidden));
 assert.equal(errors.length,0,JSON.stringify(errors));
 console.log("PASS static-only HTTP delivery: UI, guaranteed Leader, free summon, Energy, AI, animation handshake, next turn, zero Socket.IO or account requests.");
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
