import assert from "node:assert/strict";
import { makeCardArenaCatalog } from "../shared/data/cardArenaCatalog.js";
import { Champion } from "../shared/core/Champion.js";
import { getClaimInspectionSkill } from "../shared/engine/combat/claim.js";
import { descriptionParts, narrativeMarkup, installDescriptionMode } from "../public/js/ui/descriptionMode.js";

let entries=0;
for(const [key,card] of Object.entries(makeCardArenaCatalog())){
 const unit=card.cardType==="tactic"?null:Champion.fromBaseData(card,key,1);
 if(unit) unit.runtime.cardBattle=true;
 const inspectable=unit?[unit.passive,...unit.skills,getClaimInspectionSkill(unit)]:[card];
 for(const entry of inspectable){
  for(const locale of ["pt","en"]){
   const {mechanics,flavor}=descriptionParts(entry,unit,locale);
   assert(mechanics && flavor, key+" "+entry.key+" "+locale);
   assert(!mechanics.includes("undefined"), key+" invalid dynamic text");
   assert(narrativeMarkup(flavor).includes(" hidden>"));
  }
  entries++;
 }
 if(key==="jeff_the_death"){
  unit.runtime.deathCounter=2;unit.runtime.otherDeathCounter=7;
  const {mechanics,flavor}=descriptionParts(unit.passive,unit,"pt");
  assert.match(mechanics,/Mortes próprias: 2\/2. Mortes alheias: 7/);
  assert.equal(flavor,"A Morte não comparece ao próprio funeral.");
 }
}
assert.deepEqual(descriptionParts({description:{pt:"Regra legada"}},null,"pt"),{mechanics:"Regra legada",flavor:""});
assert(!narrativeMarkup("<script>").includes("<script>"));
const flavors=[{hidden:false},{hidden:false}];
const toolbar={prepend(button){this.button=button;}};
globalThis.document={createElement:()=>({setAttribute(name,value){this[name]=value;},addEventListener(_name,listener){this.click=listener;}})};
const button=installDescriptionMode({querySelectorAll:()=>flavors},toolbar,"pt");
assert.equal(button.textContent,"TÉCNICO");assert(flavors.every(f=>f.hidden));
button.click();assert.equal(button.textContent,"COMPLETO");assert(flavors.every(f=>!f.hidden));
button.click();assert(flavors.every(f=>f.hidden));
assert(!installDescriptionMode({querySelectorAll:()=>[]},toolbar));
console.log("PASS",entries,"released inspection entries in both languages; live counters, legacy fallback, escaping, toggle/reset and no empty toggle");
