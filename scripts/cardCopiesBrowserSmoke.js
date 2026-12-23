import assert from "node:assert/strict";
import {chromium} from "playwright";
import express from "express";
import path from "node:path";
import fs from "node:fs";
const convId="conversao_de_reserva",emblemId="emblem_fire_lord",infernoId="emblem_rising_inferno";
const app=express();
app.get("/config.js",(_req,res)=>res.type("application/javascript").send("window.CSA_CONFIG=Object.freeze({cardArena:true,localPlay:true,standalone:true,onlineServerUrl:''});"));
app.get("/js/local/localMatchWorker.js",(_req,res)=>res.type("js").send("Math.random=()=>0.999999;\n"+fs.readFileSync(path.resolve("public/js/local/localMatchWorker.js"),"utf8")));
app.use("/shared",express.static(path.resolve("shared")));
app.use(express.static(path.resolve("public")));
const server=app.listen(0,"127.0.0.1");
await new Promise(resolve=>server.once("listening",resolve));
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
 const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:"+server.address().port+"/");
 await page.locator(".hub-team-card").first().waitFor({timeout:20000});await page.locator(".hub-team-card").first().click();
 await page.getByText("Montar deck",{exact:true}).click();
 let panel=page.locator(".card-deck-editor");
 await panel.waitFor();
 const plus=id=>panel.locator('[data-add-copy="'+id+'"]'),minus=id=>panel.locator('[data-remove-copy="'+id+'"]');
 const count=id=>plus(id).locator("..").locator(".card-editor-copy-count");
 assert.equal(await count(convId).innerText(),"1/2"); assert(await plus(convId).isDisabled()); // 15 slots
 await panel.locator('[data-id="kai"]').click();
 await plus(convId).click();assert.equal(await count(convId).innerText(),"2/2");assert(await plus(convId).isDisabled());
 await minus(convId).click();assert.equal(await count(convId).innerText(),"1/2");
 await plus(convId).click();
 await panel.locator('[data-id="ralia"]').click();await plus(emblemId).click();
 assert.equal(await count(emblemId).innerText(),"2/2");
 assert.equal(await panel.locator(".card-editor-status").innerText(),"15/15 · 10/5 Apoiadores/Táticas");
 await panel.locator(".card-editor-name").fill("Cópias smoke");
 assert(await panel.locator("[data-save]").isEnabled());await panel.locator("[data-save]").click();
 await page.reload();
 const saved=page.locator(".hub-team-card").filter({hasText:"Cópias smoke"});
 await saved.waitFor({timeout:20000});assert.equal(await saved.locator(".card-deck-strip img").count(),15);
 assert.equal(await saved.locator('.card-deck-strip img[alt="Conversão de Recursos"]').count(),2);
 assert.equal(await saved.locator('.card-deck-strip img[alt="Emblema do Senhor do Fogo"]').count(),2);
 await saved.click();await page.getByText("Montar deck",{exact:true}).click();
 await panel.waitFor();assert.equal(await count(convId).innerText(),"2/2");assert.equal(await count(emblemId).innerText(),"2/2");
 await panel.locator("[data-close]").click();
 // Only reorder the already-saved copies (without altering deck composition)
 // so the deterministic worker deals both Conversions on turn one.
 await page.evaluate(({convId,emblemId,infernoId})=>{
  const storage=JSON.parse(localStorage.getItem("csa.card.arena.decks")),deck=storage.custom.find(d=>d.name==="Cópias smoke");
  deck.champions.sort((a,b)=>(a===convId?0:a===emblemId?1:a===infernoId?2:3)-(b===convId?0:b===emblemId?1:b===infernoId?2:3));
  localStorage.setItem("csa.card.arena.decks",JSON.stringify(storage));
 },{convId,emblemId,infernoId});
 await page.reload();await saved.waitFor();await saved.click();
 await page.locator("#hubPlayAiBtn").click();await page.locator(".hub-team-card:not(.is-invalid)").first().click();await page.locator("#hubAiStartBtn").click();
 const leader=page.locator('#firstChoiceChips [data-champion-key="ronan"]');
 await leader.waitFor({timeout:20000});await leader.click();await page.locator(".card-inspect-dialog [data-play]").click();
 const hand=page.locator("#playerLineupChips"),conv=hand.locator('[data-id="'+convId+'"]');
 await page.waitForFunction(id=>[...document.querySelectorAll("#playerLineupChips [data-id]")].filter(el=>el.dataset.id===id&&el.dataset.playable==="true").length===2,convId,{timeout:20000});
 await conv.nth(1).click();await page.locator(".card-inspect-dialog [data-play]").click();
 const picker=page.locator(".target-selection-discard.active");await picker.waitFor();
 assert.equal(await picker.locator('[data-target-id="'+convId+'"]').count(),1);
 await picker.locator('[data-target-id="'+convId+'"]').click();
 const ally=page.locator(".target-selection-conversion.active");await ally.waitFor();await ally.locator(".target-candidate").first().click();
 await page.waitForFunction(id=>!document.querySelector('#playerLineupChips [data-id="'+id+'"]')&&document.querySelector("#playerLineupBanner .card-pool b")?.textContent==="10",convId,{timeout:20000});
 assert.equal(await hand.locator('[data-id="'+emblemId+'"]').count(),1);
 const end=page.locator("#end-turn-btn");
 for(const next of [2,3]){
   await end.click();
   await page.waitForFunction(next=>document.querySelector(".turn-display p")?.textContent.includes(String(next))&&!document.querySelector("#end-turn-btn")?.classList.contains("hidden"),next,{timeout:55000});
 }
 const emblem=hand.locator('[data-id="'+emblemId+'"]'),inferno=hand.locator('[data-id="'+infernoId+'"]');
 assert.equal(await emblem.count(),2);assert.equal(await inferno.count(),1);
 await emblem.nth(1).click();const inspection=page.locator(".card-inspect-dialog");
 assert.match(await inspection.innerText(),/anterior retorna à mão/);
 await inspection.locator("[data-play]").click();
 await page.waitForFunction(id=>[...document.querySelectorAll("#playerLineupChips [data-id]")].filter(card=>card.dataset.id===id).length===1,emblemId,{timeout:20000});
 assert.equal(await emblem.first().getAttribute("data-playable"),"false");
 await emblem.click();assert(await inspection.locator("[data-play]").isDisabled());await inspection.locator("[data-close]").click();
 await inferno.click();await inspection.locator("[data-play]").click();
 await page.waitForFunction(id=>[...document.querySelectorAll("#playerLineupChips [data-id]")].filter(card=>card.dataset.id===id).length===2,emblemId,{timeout:20000});
 assert.equal(await inferno.count(),0);
 assert.match(await page.locator("#playerLineupBanner .card-active-emblem").innerText(),/Inferno Ascendente/);
 assert.equal(errors.length,0,JSON.stringify(errors));
 console.log("PASS mobile browser: count controls, max 2, 15-card limit, save/reload, two physical Conversions, playing the second and discarding the other in two-stage targeting, Emblem identical blocked and replaced Emblem returns");
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
