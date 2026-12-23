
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
 // During collection migration the starter may temporarily be illegal.
 if(await page.locator(".hub-team-card.is-invalid").first().count() && !(await page.locator(".hub-team-card:not(.is-invalid)").count())){
   assert(await page.locator("#hubPlayAiBtn").isDisabled());
   await page.locator(".hub-team-card").first().click();
   await page.getByText("Montar deck",{exact:true}).click();
   const panel=page.locator(".card-deck-editor");
   await panel.waitFor();
   assert(await panel.locator("[data-save]").isDisabled());
   assert.equal(await panel.locator("[data-domain]").count(),2);
   const illegal=panel.locator(".domain-incompatible").first();
   assert(await illegal.count());const id=await illegal.getAttribute("data-id");await illegal.click();
   assert(await panel.locator('[data-id="'+id+'"]').isDisabled());
   await panel.locator("[data-close]").click();
   assert.equal(errors.length,0,JSON.stringify(errors));
   console.log("PASS illegal starter cannot start a game; third-domain cards rejected in builder.");
 }else{
 // Collection and deck editor work offline and the chosen Leader persists on reload.
 await page.locator(".hub-team-card").first().click();
 await page.getByText("Montar deck",{exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll(".card-editor-catalog img").length>=15&&Array.from(document.querySelectorAll(".card-editor-catalog img")).every(i=>i.complete&&i.naturalWidth>0));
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
 // Exercise actual stage stacking with a buff overlapping the central dialog.
 const layers=await page.evaluate(()=>{
   const portrait=document.querySelector(".arena .champion .portrait"),dialog=document.querySelector("#combat-dialog");
   const stage=document.querySelector("#match-stage"),badge=document.createElement("span");
   badge.className="status-indicator status-indicator-buff";badge.textContent="↑";portrait.append(badge);
   const originalClass=dialog.className,originalStyle=dialog.getAttribute("style");
   try{
     const b=badge.getBoundingClientRect(),s=stage.getBoundingClientRect();
     dialog.classList.remove("hidden","active","leaving");
     const x=(b.left+b.right)/2,y=(b.top+b.bottom)/2;
     const normalPointer=getComputedStyle(dialog).pointerEvents;
     dialog.style.left=((x-s.left)/s.width*100)+"%";
     dialog.style.top=((y-s.top)/s.height*100)+"%";
     // Temporarily enable hit testing to validate actual paint order.
     dialog.style.pointerEvents="auto";
     return {above:dialog.contains(document.elementFromPoint(x,y)),normalPointer};
   }finally{
     dialog.className=originalClass;
     if(originalStyle===null)dialog.removeAttribute("style");else dialog.setAttribute("style",originalStyle);
     badge.remove();
   }
 });
 assert.deepEqual(layers,{above:true,normalPointer:"none"});
 console.log("PASS central combat dialog paints above overlapping field buff indicators.");
 // The new compact action bar must retain complete skill names without
 // horizontally overflowing, including a real scaled phone-landscape viewport.
 const actionBar=page.locator(".action-bar");
 const assertActionBar=async()=>{
   const layout=await actionBar.evaluate(bar=>{
     const row=bar.querySelector(".action-bar-skills"),r=row.getBoundingClientRect();
     const buttons=[...row.querySelectorAll("button")];
     return {
       count:buttons.length,
       bounds:buttons.every(b=>{const t=b.getBoundingClientRect();return t.left>=r.left-1&&t.right<=r.right+1&&t.height>0;}),
       names:buttons.filter(b=>b.classList.contains("action-named")).map(b=>{
         const n=b.querySelector(".action-bar-name");
         return {label:n.textContent,visible:n.scrollWidth<=n.clientWidth+1,ellipsis:getComputedStyle(n).textOverflow==="ellipsis",cost:b.querySelector(".action-bar-cost").textContent};
       }),
       glyphs:buttons.filter(b=>b.classList.contains("action-basic")).map(b=>({key:b.dataset.skillKey,svg:!!b.querySelector("svg"),label:b.getAttribute("aria-label")})),
       claim:row.querySelector(".action-claim .action-bar-key").textContent,
       points:row.querySelector(".action-bar-claim-points").textContent,
       ult:row.querySelector(".action-ult .action-bar-key").textContent,
       ultimateLabel:row.querySelector(".action-ult").getAttribute("aria-label")
     };
   });
   assert.equal(layout.count,7);assert(layout.bounds,JSON.stringify(layout));
   assert.deepEqual(layout.names.map(x=>x.label),["Twin Lightnings","Static Shock"]);
   assert(layout.names.every(x=>x.visible&&!x.ellipsis&&x.cost==="2⚡"),JSON.stringify(layout));
   assert.deepEqual(layout.glyphs.map(x=>x.key).sort(),["basic_shot","total_block"]);
   assert(layout.glyphs.every(x=>x.svg&&x.label));
   assert.equal(layout.claim,"C");assert.equal(layout.points,"2");
   assert.equal(layout.ult,"ULT");assert.match(layout.ultimateLabel,/Cataclysmic Discharge/);
 };
 await assertActionBar();
 await page.setViewportSize({width:844,height:390});
 await page.waitForTimeout(250);
 await assertActionBar();
 await actionBar.locator(".action-ult").hover();
 await page.locator(".skill-hover-overlay.active .skill-overlay-title").waitFor();
 assert.equal(await page.locator(".skill-hover-overlay.active .skill-overlay-title").innerText(),"Cataclysmic Discharge");
 await page.mouse.move(0,0);
 const basicShot=actionBar.locator('[data-skill-key="basic_shot"]');
 await basicShot.dispatchEvent("pointerdown",{pointerType:"touch",clientX:20,clientY:20});
 await page.waitForTimeout(500);
 await page.locator(".skill-hover-overlay.active .skill-overlay-title").waitFor();
 assert.match(await page.locator(".skill-hover-overlay.active .skill-overlay-title").innerText(),/Basic Shot/);
 await basicShot.dispatchEvent("pointerup",{pointerType:"touch",clientX:20,clientY:20});
 await basicShot.dispatchEvent("click",{bubbles:true,cancelable:true});
 await page.waitForTimeout(300);
 assert.equal(await page.locator(".targetSelectionOverlay.active").count(),0,"long press must not select a target");
 assert(await actionBar.isVisible(),"long press did not use the skill");
 await basicShot.dispatchEvent("mouseleave");
 await page.locator(".skill-hover-overlay").waitFor({state:"detached"});
 // Read-only accordion on an allied portrait, using the 844x390 mobile layout.
 await page.locator(".arena .team-1 .champion .portrait").first().click();
 const inspect=page.locator(".portrait-overlay.active");
 await inspect.waitFor();
 const inspectRows=inspect.locator(".portrait-skill-disclosure");
 assert.equal(await inspectRows.count(),6);
 assert.equal(await inspect.locator(".portrait-skill-disclosure[open]").count(),0);
 const ultimateRead=inspect.locator('[data-skill-key="cataclysmic_discharge"]');
 assert.match(await ultimateRead.locator("summary").innerText(),/Cataclysmic Discharge.*4 (?:Energia|Energy)/s);
 await ultimateRead.locator("summary").click();
 await ultimateRead.locator(".skill-overlay-desc").waitFor();
 assert.match(await ultimateRead.locator(".skill-overlay-desc").innerText(),/Energia|Energy/i);
 const staticRead=inspect.locator('[data-skill-key="static_shock"]');
 await staticRead.locator("summary").click();
 await page.waitForFunction(()=>document.querySelectorAll(".portrait-skill-disclosure[open]").length===1);
 assert.equal(await ultimateRead.getAttribute("open"),null);
 await staticRead.locator("summary").click();
 assert.equal(await inspect.locator(".portrait-skill-disclosure[open]").count(),0);
 assert.equal(await page.locator(".targetSelectionOverlay.active").count(),0);
 await page.keyboard.press("Escape");
 await page.locator(".portrait-overlay").waitFor({state:"detached"});
 await page.setViewportSize({width:970,height:450});
 await page.waitForTimeout(250);
 console.log("PASS compact action bar: seven actions, complete names, icons, costs, CLAIM and ULT; hover and touch hold preserve full description.");


 await page.evaluate(()=>{window.__testHandCard=document.querySelector("#playerLineupChips .arena-cardface");});
 await page.locator(".card-prepare").first().click();
 await page.waitForFunction(()=>document.querySelector("#playerLineupBanner .card-pool b")?.textContent==="0");
 assert(await page.evaluate(()=>window.__testHandCard===document.querySelector("#playerLineupChips .arena-cardface")&&window.__testHandCard?.isConnected));
 assert.equal(await page.locator("#playerLineupChips .arena-cardface").first().evaluate(el=>getComputedStyle(el).flexBasis),"128px");
 console.log("PASS Momentum-only update retains card nodes and 10% larger hand.");
 await page.locator("#skip-slot-btn").click();
 // If any planning action is still legal, ending the turn is a manual choice.
 if(await page.locator("#end-turn-btn").isVisible()&&await page.locator("#end-turn-btn").isEnabled())await page.locator("#end-turn-btn").click();
 await page.waitForFunction(()=>Number(document.querySelector("#playerLineupBanner .card-pool b")?.textContent)>=20,{},{timeout:55000});
 // Verify the hand stays in its rail without a frame and has physical overlap.
 const hand=page.locator("#playerLineupBanner .card-arena-hand");
 const styling=await hand.evaluate(el=>{
   const cards=[...el.querySelectorAll(".arena-cardface")];
   return {frame:getComputedStyle(el.parentElement).borderTopWidth,angles:cards.map(c=>getComputedStyle(c).transform),overlap:cards.slice(1).map(c=>getComputedStyle(c).marginInlineStart)};
 });
 assert.equal(styling.frame,"0px");assert(styling.overlap.every(x=>Number.parseFloat(x)<0));
 // Only playable cards receive UCLA's exact green; no continuous animation.
 const glow=await hand.evaluate(el=>{
   const card=el.querySelector(".arena-cardface");const prior=card.dataset.playable;
   try{
     card.dataset.playable="true";
     const active=getComputedStyle(card).boxShadow;
     card.dataset.playable="false";
     const inactive=getComputedStyle(card).boxShadow;
     return {active,inactive};
   } finally {card.dataset.playable=prior;}
 });
 assert.match(glow.active,/77, 255, 136/);
 assert.doesNotMatch(glow.inactive,/77, 255, 136/);
 console.log("PASS playable hand card uses UCLA green glow only when available.");
 // Run the actual contact prelude against real field portraits. The moving
 // copy must not render oversized status indicators; the original survives.
 const lunge=await page.evaluate(async()=>{
   const [user,target]=[".arena .team-1 .champion",".arena .team-2 .champion"].map(sel=>document.querySelector(sel));
   if(!user||!target)return {missing:true};
   const wrapper=user.querySelector(".portrait-wrapper"),badge=document.createElement("span");
   badge.className="status-indicator status-indicator-buff";badge.textContent="↑";
   wrapper.querySelector(".portrait").append(badge);
   try{
     const {playContactLungePrelude}=await import("/js/animation/effects/contactLungeAnimation.js");
     const promise=playContactLungePrelude({userEl:user,targetEl:target});
     const clone=[...document.body.children].find(x=>x.classList.contains("champion")&&x.style.zIndex==="998");
     const during={clone:!!clone,badges:clone?.querySelectorAll(".status-indicator").length,opacity:wrapper.style.opacity};
     await promise;
     if(clone)await Promise.allSettled(clone.getAnimations().map(a=>a.finished));
     await new Promise(requestAnimationFrame);
     return {during,restored:wrapper.style.opacity===""&&badge.isConnected&&!clone?.isConnected};
   }finally{badge.remove();}
 });
 assert.deepEqual(lunge,{during:{clone:true,badges:0,opacity:"0"},restored:true});
 console.log("PASS lunge hides status indicators on moving copy and restores original.");
 // Save enough team Momentum for a paid summon and an Energy attachment.
 await page.locator("#skip-slot-btn").click();
 if(await page.locator("#end-turn-btn").isVisible()&&await page.locator("#end-turn-btn").isEnabled())await page.locator("#end-turn-btn").click();
 await page.waitForFunction(()=>Number(document.querySelector("#playerLineupBanner .card-pool b")?.textContent)>=35,{},{timeout:55000});
 const oldIds=await page.locator(".arena .team-1 .champion").evaluateAll(els=>els.map(x=>x.dataset.championId));
 const candidates=page.locator("#playerLineupChips button[data-playable=true]");
 const count=await candidates.count();
 let chosen=false;
 for(let i=0;i<count;i++){
   await candidates.nth(i).click();
   const pane=page.locator(".card-inspect-dialog");
   if(await pane.locator("[data-play]").count()){
     const label=await pane.locator("[data-play]").innerText();
     if(/Invocar/i.test(label)){await pane.locator("[data-play]").click();chosen=true;break;}
   }
   await pane.locator("[data-close]").click();
 }
 assert(chosen,"No summonable combatant");
 await page.waitForFunction(old=>[...document.querySelectorAll(".arena .team-1 .champion")].some(el=>!old.includes(el.dataset.championId)),oldIds,{timeout:20000});
 const newId=await page.locator(".arena .team-1 .champion").evaluateAll((els,old)=>els.find(el=>!old.includes(el.dataset.championId)).dataset.championId,oldIds);
 const newborn=page.locator('.champion[data-champion-id="'+newId+'"]');
 const poolBefore=Number(await page.locator("#playerLineupBanner .card-pool b").innerText());
 assert(poolBefore>=15);
 await newborn.locator(".portrait").click();
 const prepare=page.locator(".portrait-overlay.active .portrait-prepare-energy");
 await prepare.waitFor();assert(await prepare.isEnabled());
 await prepare.click();
 await page.waitForFunction(before=>Number(document.querySelector("#playerLineupBanner .card-pool b")?.textContent)===before-15,poolBefore);
 // Reopening the newborn's portrait: the second paid attachment is unavailable.
 await newborn.locator(".portrait").click();
 await page.locator(".portrait-overlay.active .portrait-prepare-energy").waitFor();
 assert(await page.locator(".portrait-overlay.active .portrait-prepare-energy").isDisabled());
 assert.equal(await page.locator('.action-bar .card-prepare[data-champion-id="'+newId+'"]').count(),0);
 const newbornRead=page.locator(".portrait-overlay.active .portrait-skill-disclosure").first();
 await newbornRead.locator("summary").click();
 await newbornRead.locator(".portrait-skill-body").waitFor();
 assert((await newbornRead.locator(".portrait-skill-body").innerText()).trim().length>0);
 assert.equal(await page.locator(".targetSelectionOverlay.active").count(),0);
 await page.keyboard.press("Escape");
 await page.locator(".portrait-overlay").waitFor({state:"detached"});
 console.log("PASS passive field inspection includes collapsible skills independently of action eligibility.");
 console.log("PASS protected new arrival can prepare Energy without getting its own combat action bar; one attachment per turn.");
 assert.equal(forbidden.length,0,JSON.stringify(forbidden));
 assert.equal(errors.length,0,JSON.stringify(errors));
 assert.equal(failedAssets.length,0,JSON.stringify(failedAssets));
 console.log("PASS packaged standalone client: all local dependencies, fonts, collection, saved deck, guaranteed Leader, AI round, no internet or backend requests.");
 }
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
