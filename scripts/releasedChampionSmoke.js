import {makeTestArenaCatalog} from "./testArenaCatalog.js";
import assert from "node:assert/strict";
import { makeCardArenaCatalog, cardArenaDecks, championKeys } from "../shared/data/cardArenaCatalog.js";
import { GameMatch } from "../shared/engine/match/GameMatch.js";
import { TurnResolver } from "../shared/engine/combat/TurnResolver.js";
import { DamageEvent } from "../shared/engine/combat/DamageEvent.js";
import { emitCombatEvent } from "../shared/engine/combat/combatEvents.js";
import { decayShields } from "../shared/core/championCombat.js";

const catalog=makeTestArenaCatalog(),deck={champions:["kai","ralia","tharox","vael","voltexz","akane","zophirox","ronan","sentinela_coral","guerreiro_igneo","naja_cobradora","formiga_orbital","conversao_de_reserva","emblem_fire_lord","emblem_rising_inferno"]};
for(const key of championKeys){
 const data=catalog[key];
 assert(data.passive);
 for(const skill of data.skills){
  const desc=skill.mechanicsDescription??skill.description;
  const text=typeof desc==="function"?desc.call(skill):desc;
  assert(text?.pt&&text?.en,key+" "+skill.key);
  assert(!/Momentum/.test(text.pt),key+" "+skill.key+" legacy cost");
  assert(Number.isInteger(skill.energyCost),key+" "+skill.key+" Energy");
 }
}
console.log("PASS all released Champion kits have bilingual descriptions and Energy requirements");

function fresh(){
 const match=new GameMatch({cardBattle:{catalog}}),b=match.cardBattle;
 b.setDeck(1,deck.champions,"tharox");b.setDeck(2,deck.champions,"ronan");
 const user=b.summon(1,"tharox",{opening:true}),enemy=b.summon(2,"ronan",{opening:true});
 match.startCombat();
 const r=new TurnResolver(match,{});
 return {match,b,user,enemy,r,ctx:()=>r.createBaseContext({sourceId:user.id})};
}
for(const starting of [0,1,3,5]){
 for(const score of [0,39,45]){
  const {match,b,enemy}=fresh();
  const supporter=match.combat.spawnChampion({championKey:"guerreiro_igneo",team:2,asEntityType:"minion",spawnProtection:false});
  supporter.runtime.cardEnergy=starting;
  match.combat.playerScores=[score,score+15];
  const r=match.combat.removeChampionFromGame(supporter.id);
  assert.equal(r.killPoints,2);assert.equal(r.comebackBonus,0);
  enemy.runtime.cardEnergy=starting;
  assert.equal(match.combat.removeChampionFromGame(enemy.id).killPoints,4);
 }
}
{
 const {match}=fresh();
 const minion=match.combat.spawnChampion({championKey:"ronan",team:2,asEntityType:"minion",spawnProtection:false});
 minion.runtime.cardEnergy=5;
 assert.equal(match.combat.removeChampionFromGame(minion.id).killPoints,1);
}
console.log("PASS fixed kill points 1/2/4 across energy, deficits and threshold");
{
 const {user,enemy,r,ctx}=fresh();
 user.HP=100;user.runtime.cardEnergy=4;
 const result=r.executeSkillAction({userId:user.id,skillKey:"apotheosis_of_the_monolith",targetIds:{self:user.id},turn:1,momentumCost:0},new Map(),ctx());
 assert(result.executed);assert.equal(user.runtime.cardEnergy,3);
 assert.equal(user.HP,120);assert.equal(user.Defense,user.baseDefense+20);
 const hit=new DamageEvent({attacker:enemy,defender:user,skill:{key:"test",cannotMiss:true},baseDamage:100,type:"physical",context:ctx(),allChampions:ctx().allChampions}).execute();
 assert(hit.shieldBlocked);assert.equal(user.HP,125);
 assert.equal(user.runtime.apotheosisOfTheMonolith.active,false);
 assert(!user.runtime.shields.some(s=>s.type==="supreme"));
}
{
 const {user,r,ctx,match}=fresh();
 user.HP=100;user.runtime.cardEnergy=3;
 r.executeSkillAction({userId:user.id,skillKey:"apotheosis_of_the_monolith",targetIds:{self:user.id},turn:1,momentumCost:0},new Map(),ctx());
 match.combat.currentTurn=3;decayShields(user,3);
 emitCombatEvent("onTurnStart",{context:ctx()},match.combat.activeChampions);
 assert.equal(user.HP,125);
}
{
 const {user,enemy,ctx}=fresh();const skill=user.skills.find(x=>x.key==="primeval_taunt");
 const random=Math.random;
 try{
  Math.random=()=>0.99;skill.resolve({user,context:ctx()});
  assert.equal(user.runtime.tauntStreak,1);assert(enemy.tauntEffects.some(e=>e.taunterId===user.id));
  skill.resolve({user,context:ctx()});assert.equal(user.runtime.tauntStreak,0);
  assert(user.damageReductionModifiers.length>0);
 }finally{Math.random=random;}
}
console.log("PASS Tharox Taunt, Energy discard, Supreme Shield break and natural expiration");

for(const key of Object.keys(catalog).filter(k=>catalog[k].cardType==="supporter")){
 const {match,b,user,enemy,r,ctx}=fresh();
 if(!b.seat(1).hand.includes(key)){
  b.seat(1).deck.splice(b.seat(1).deck.indexOf(key),1);b.seat(1).hand.push(key);
 }
 const supporter=b.summon(1,key);
 assert.equal(supporter.runtime.takingTheField,true,key);
 const action={userId:supporter.id,skillKey:supporter.skills.find(s=>["basic_strike","basic_shot"].includes(s.key)).key,targetIds:{enemy:enemy.id},turn:1,momentumCost:0};
 const result=r.executeSkillAction(action,new Map(),ctx());
 assert.equal(result.reason,"denied",key);
 delete supporter.runtime.takingTheField;
 assert.equal(r.executeSkillAction(action,new Map(),ctx()).executed,true,key);
}
console.log("PASS all paid supporter arrivals wait a turn, act afterwards");

import {Action} from "../shared/engine/combat/Action.js";
{
 const {match,user,enemy}=fresh();
 const claim=new Action({userId:user.id,skillKey:"claim",targetIds:{}});
 const strike=new Action({userId:enemy.id,skillKey:"basic_strike",targetIds:{enemy:user.id}});
 const block=new Action({userId:enemy.id,skillKey:"total_block",targetIds:{self:enemy.id}});
 assert.equal(claim.getPriority(match),1);
 assert(claim.getPriority(match)>strike.getPriority(match));
 assert(claim.getPriority(match)<block.getPriority(match));
}
console.log("PASS CLAIM +1 resolves before priority-zero attacks and after Total Block");

{
 const {match,b}=fresh();
 const give=(team,key)=>{
  const s=b.seat(team);
  if(!s.hand.includes(key)){s.deck.splice(s.deck.indexOf(key),1);s.hand.push(key);}
 };
 give(1,"formiga_orbital");give(1,"vael");
 assert.equal(b.summonCost(1,"formiga_orbital"),0);
 assert.equal(b.summonCost(1,"vael"),5);
 assert.equal(b.summonCost(2,"vael"),5);
 assert.throws(()=>b.summon(1,"nonexistent"));
 assert(b.summonDiscountAvailable(1));
 b.summon(1,"formiga_orbital");assert.equal(b.momentum[0],15);
 assert(!b.summonDiscountAvailable(1));assert(b.summonDiscountAvailable(2));
 assert.equal(b.summonCost(1,"vael"),15);b.summon(1,"vael");assert.equal(b.momentum[0],0);
 assert(!("summonDiscountAvailable" in b.view(2).teams[0]));
 match.nextTurn();
 assert(b.summonDiscountAvailable(1));assert.equal(b.summonCost(1,"akane"),5);
 assert.equal(b.summonCost(1,"formiga_orbital"),0);
}
console.log("PASS discount once per team per turn, free supporter, 5-cost champion, resets and hidden from opponent");

{
 const deckIds=deck.champions.map(id=>id==="tharox"?"node_sparckina_07":id);
 const match=new GameMatch({cardBattle:{catalog}}),b=match.cardBattle;
 b.setDeck(1,deckIds,"node_sparckina_07");b.setDeck(2,deckIds,"ronan");
 const node=b.summon(1,"node_sparckina_07",{opening:true}),enemy=b.summon(2,"ronan",{opening:true});
 match.startCombat();const r=new TurnResolver(match,{});
 const action=(skillKey,targetIds)=>({userId:node.id,skillKey,targetIds,turn:1,momentumCost:0});
 const run=(skillKey,targetIds)=>r.executeSkillAction(action(skillKey,targetIds),new Map(),r.createBaseContext({sourceId:node.id}));
 assert.equal(run("radiant_burst",{enemy:enemy.id}).reason,"insufficient_energy");
 node.runtime.cardEnergy=2;
 const beforeSpeed=node.Speed,beforeEvasion=node.Evasion;
 assert(run("radiant_rush",{self:node.id}).executed);
 assert(node.Speed>=beforeSpeed+10);assert(node.Evasion>beforeEvasion);
 assert(run("claim",{}).executed);
 assert(node.runtime.groundingCycleUntilTurn>1);
 node.runtime.cardEnergy=4;enemy.Evasion=0;
 assert(run("radiant_burst",{enemy:enemy.id}).executed);
 assert.equal(node.runtime.cardEnergy,4);
 assert(enemy.hasStatusEffect("paralyzed")||!enemy.alive);
}
console.log("PASS Node Energy requirements, Rush permanent buffs, CLAIM charge and Radiant Burst paralysis");
