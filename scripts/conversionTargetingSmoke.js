import {chromium} from "playwright";
import assert from "node:assert/strict";
import express from "express";
import path from "node:path";
import fs from "node:fs";
import {makeCardArenaCatalog,cardArenaDecks} from "../shared/data/cardArenaCatalog.js";
import {validateCardDeck} from "../shared/engine/match/CardBattleState.js";
const CONVERSION="conversao_de_reserva";
const catalog=makeCardArenaCatalog();
const starter=cardArenaDecks(catalog)[0];
assert(validateCardDeck(starter.champions,catalog,starter.leaderId,starter.domains).ok);
const custom={...starter,id:"conversion-smoke",name:"Conversão teste",champions:[CONVERSION,...starter.champions.filter(id=>id!==CONVERSION)]};
const app=express();
app.get("/config.js",(_req,res)=>res.type("js").send("window.CSA_CONFIG=Object.freeze({cardArena:true,localPlay:true,standalone:true,onlineServerUrl:'',onlineServerPort:null,supabaseUrl:'',supabaseAnonKey:''});"));
app.get("/js/local/localMatchWorker.js",(_req,res)=>res.type("js").send("Math.random=()=>0.999999;\n"+fs.readFileSync(path.resolve("public/js/local/localMatchWorker.js"),"utf8")));
app.use("/shared",express.static(path.resolve("shared")));
app.use(express.static(path.resolve("public")));
const server=app.listen(0,"127.0.0.1");
await new Promise(resolve=>server.once("listening",resolve));
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
 const page=await browser.newPage({viewport:{width:970,height:450},hasTouch:true,isMobile:true,deviceScaleFactor:2.75});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(custom=>{
   localStorage.setItem("csa.card.arena.decks",JSON.stringify({custom:[custom],selectedId:custom.id}));
   window.__tacticCommands=[];
   const original=Worker.prototype.postMessage;
   Worker.prototype.postMessage=function(message,...args){
     if(message?.event==="playCardTactic")window.__tacticCommands.push(message.args[0]);
     return original.call(this,message,...args);
   };
 },custom);
 await page.goto("http://127.0.0.1:"+server.address().port+"/");
 const deck=page.locator(".hub-team-card").filter({hasText:"Conversão teste"});
 await deck.waitFor({timeout:20000});await deck.click();
 await page.locator("#hubPlayAiBtn").click();
 await page.locator(".hub-team-card:not(.is-invalid)").first().click();
 await page.locator("#hubAiStartBtn").click();
 const leader=page.locator('#firstChoiceChips [data-champion-key="'+custom.leaderId+'"]');
 await leader.waitFor({timeout:20000});await leader.click();
 await page.locator(".card-inspect-dialog [data-play]").click();
 const hand=page.locator("#playerLineupChips"),conv=hand.locator('[data-id="'+CONVERSION+'"]');
 await conv.waitFor({timeout:20000});
 await page.waitForFunction(()=>document.querySelector('#playerLineupChips [data-id="conversao_de_reserva"]')?.dataset.playable==="true",{},{timeout:20000});
 const state=()=>page.evaluate(()=>{
   const player=document.querySelector('.champion[data-team="1"]')??document.querySelector(".arena .team-1 .champion");
   return {momentum:Number(document.querySelector("#playerLineupBanner .card-pool b").textContent),
     ids:[...document.querySelectorAll("#playerLineupChips [data-id]")].map(x=>x.dataset.id),
     energy:player?.querySelector(".momentum")?.textContent,commands:[...window.__tacticCommands],
     target:player?.dataset.championId};
 });
 const initial=await state();assert(initial.ids.includes(CONVERSION)&&initial.ids.length>1&&initial.momentum>=5);
 async function begin(){
   await conv.click();const inspect=page.locator(".card-inspect-dialog");await inspect.waitFor();
   assert.equal(await inspect.locator("select").count(),0);
   await inspect.locator("[data-play]").click();
   const picker=page.locator(".target-selection-discard.active");await picker.waitFor();
   const cards=picker.locator(".target-discard-card");
   assert.equal(await cards.count(),initial.ids.length-1);
   assert.equal(await cards.locator(".csa-card-frame img").count(),initial.ids.length-1);
   assert.equal(await cards.locator('[data-target-id="'+CONVERSION+'"]').count(),0);
   return picker;
 }
 const first=await begin();await first.locator(".target-cancel").click();
 assert.deepEqual(await state(),initial,"Cancel stage 1 cannot spend or discard");
 const second=await begin();const discardBtn=second.locator(".target-discard-card").first();
 const discardId=await discardBtn.getAttribute("data-target-id");
 await discardBtn.click();
 const ally=page.locator(".target-selection-conversion.active");await ally.waitFor();
 assert.equal(await ally.locator(".target-candidate").count(),1);
 assert.equal(await ally.locator(".target-candidate").getAttribute("data-target-id"),initial.target);
 assert.deepEqual(await state(),initial,"Choosing discard must not spend or discard");
 await page.keyboard.press("Escape");
 await ally.waitFor({state:"detached"}).catch(()=>{});
 assert.deepEqual(await state(),initial,"Cancel stage 2 cannot spend or discard");
 const third=await begin();await third.locator('[data-target-id="'+discardId+'"]').click();await ally.waitFor();
 assert.deepEqual(await state(),initial);
 await ally.locator(".target-candidate").click();
 await page.waitForFunction(({momentum,discardId})=>Number(document.querySelector("#playerLineupBanner .card-pool b").textContent)===momentum-5&&!document.querySelector('#playerLineupChips [data-id="conversao_de_reserva"]')&&!document.querySelector('#playerLineupChips [data-id="'+discardId+'"]'),{momentum:initial.momentum,discardId},{timeout:20000});
 const final=await state();
 assert.deepEqual(final.ids.sort(),initial.ids.filter(id=>id!==CONVERSION&&id!==discardId).sort());
 assert.deepEqual(final.commands,[{cardId:CONVERSION,discardId,targetId:initial.target}]);
 assert.equal(Number(final.energy.match(/\d+/)?.[0]),Number(initial.energy.match(/\d+/)?.[0])+1);
 assert.equal(errors.length,0,JSON.stringify(errors));
 console.log("PASS full client/real worker: standard two-stage targeting, both cancellations atomic, exactly one authoritative command and correct Momentum/discard/energy");
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
