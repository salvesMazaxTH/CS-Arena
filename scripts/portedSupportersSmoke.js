import assert from "node:assert/strict";
import {makeCardArenaCatalog} from "../shared/data/cardArenaCatalog.js";
import {GameMatch} from "../shared/engine/match/GameMatch.js";
import {TurnResolver} from "../shared/engine/combat/TurnResolver.js";
import {emitCombatEvent} from "../shared/engine/combat/combatEvents.js";
import {TargetFilter} from "../shared/engine/combat/targetFilter.js";

const catalog=makeCardArenaCatalog();
const keys=["cata_vento_ambulante","dragao_lanca_aerea","dragao_filhote"];
for(const key of keys) {
 const card=catalog[key];
 assert(card);
 assert.equal(card.cardType,"supporter");
 assert.equal(card.entityType,"minion");
 assert(card.skills.some(s=>s.key==="total_block"));
 assert(card.skills.some(s=>["basic_strike","basic_shot"].includes(s.key)));
 for(const item of [card.passive,...card.skills]){
  const str=item.mechanicsDescription??item.description;
  const desc=typeof str==="function"?str.call(item):str;
  assert(desc?.pt&&desc?.en,item.key);
 }
}
function fresh(key) {
 const match=new GameMatch({cardBattle:{catalog}}), b=match.cardBattle;
 function spawn(championKey,team=1) {
  const unit=match.combat.spawnChampion({championKey,team,asEntityType:catalog[championKey].entityType??"champion",spawnProtection:false});
  assert(unit,championKey);
  return unit;
 }
 const owner=spawn(key);
 const r=new TurnResolver(match,{});
 const ctx=()=>r.createBaseContext({sourceId:owner.id});
 return {match,b,owner,r,ctx,spawn};
}
{
 const {owner,match,spawn,ctx}=fresh(keys[0]);
 owner.momentum=0;
 const ally=spawn("dragao_lanca_aerea");
 assert.equal(owner.momentum,5);
 spawn("dragao_filhote");
 assert.equal(owner.momentum,5);
 spawn("ronan",2);
 assert.equal(owner.momentum,5);
 owner.momentum=15;owner.HP=100;
 const maxHP=owner.maxHP, attack=owner.Attack;
 emitCombatEvent("onTurnEnd",{context:ctx()},match.combat.activeChampions);
 assert.equal(owner.Attack,attack+10);
 assert.equal(owner.maxHP,maxHP+20);
 assert.equal(owner.HP,120);
 const skill=owner.skills.find(s=>s.key==="favorable_current");
 assert(!TargetFilter.accepts(skill.targetSpec[0],owner,owner));
 assert(TargetFilter.accepts(skill.targetSpec[0],owner,ally));
 skill.resolve({user:owner,targets:[ally],context:ctx()});
 assert.equal(ally.runtime.cardEnergy,1);
 assert.equal(owner.momentum,15);
}
{
 const {owner,spawn,match,ctx}=fresh(keys[1]);const enemy=spawn("ronan",2);
 const attack=owner.skills.find(s=>s.key==="aerial_lance_dive");
 owner.momentum=0;
 emitCombatEvent("onActionResolved",{actionSource:owner,skill:attack,context:ctx()},match.combat.activeChampions);
 assert.equal(owner.momentum,5);
 emitCombatEvent("onActionResolved",{actionSource:owner,skill:attack,context:ctx()},match.combat.activeChampions);
 assert.equal(owner.momentum,5);
 const random=Math.random;Math.random=()=>.99;
 try{
  const speed=enemy.Speed;
  attack.resolve({user:owner,targets:[enemy],context:ctx()});
  assert.equal(enemy.Speed,speed-10);
  assert(enemy.HP<enemy.maxHP);
 }finally{Math.random=random;}
}
{
 const {owner,spawn,ctx}=fresh(keys[2]);
 const ally=spawn(keys[1]);
 assert.equal(ally.runtime.shields.reduce((n,s)=>n+s.amount,0),15);
 const second=spawn(keys[1]);
 assert.equal(second.runtime.shields.length,0);
 const enemy=spawn("dragao_lanca_aerea",2);
 const random=Math.random;Math.random=()=>.99;
 try{
  const spark=owner.skills.find(s=>s.key==="piercing_spark");
  spark.resolve({user:owner,targets:[enemy],context:ctx()});
  assert(enemy.hasStatusEffect("burning"));
 }finally{Math.random=random;}
}
console.log("PASS three original supporter kits: bilingual text, basics, Momentum, growth, targeting, free Energy, slows, shield and Burning");
