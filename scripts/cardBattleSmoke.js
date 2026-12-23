import assert from "node:assert/strict";
import { CARD_BATTLE, validateCardDeck, openingDeck, momentumGain, energyCost } from "../shared/engine/match/CardBattleState.js";
import { GameMatch } from "../shared/engine/match/GameMatch.js";
import { championDB } from "../shared/data/championDB.js";
import { getClaimPoints } from "../shared/engine/combat/claim.js";
import { TurnResolver } from "../shared/engine/combat/TurnResolver.js";

const base=championDB.kai;
const catalog={};
const ids=[];
for (let i=0;i<10;i++){const id="test_champ_"+i;ids.push(id);catalog[id]={...base,name:id,unreleased:false,selectable:true,cardType:"champion",passive:null,skills:base.skills.map(s=>({...s,energyCost:s.key==="quick_hook"?1:3}))};}
for (let i=0;i<5;i++){const id="test_support_"+i;ids.push(id);catalog[id]={...base,name:id,unreleased:false,selectable:true,cardType:"supporter",entityType:"minion",passive:null,skills:base.skills};}
catalog.test_tactic={cardType:"tactic"};
assert(validateCardDeck(ids,catalog,ids[0]).ok);
assert(!validateCardDeck(ids,catalog).ok);
assert(!validateCardDeck(ids,catalog,ids[10]).ok);
assert(!validateCardDeck(ids,catalog,"missing").ok);
assert(!validateCardDeck([...ids.slice(0,14),"test_tactic"],catalog,"test_tactic").ok);
assert(!validateCardDeck(ids.slice(0,14),catalog,ids[0]).ok);
assert(!validateCardDeck([...ids.slice(0,14),ids[0]],catalog,ids[0]).ok);
assert(!validateCardDeck([...ids.slice(0,14),"missing"],catalog,ids[0]).ok);
assert(validateCardDeck([...ids.slice(0,14),"test_tactic"],catalog,ids[0]).ok);
assert.equal(energyCost({key:"basic_strike"}),0);
assert.equal(energyCost({key:"not_adapted_yet"}),Infinity);
let seed=31;const rng=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
for(let i=0;i<500;i++){
  const {hand,deck}=openingDeck(ids,catalog,ids[7],rng);
  assert.equal(hand.length,3);assert.equal(deck.length,12);
  assert(hand.includes(ids[7]));assert(!deck.includes(ids[7]));
  assert.equal(new Set([...hand,...deck]).size,15);
}
assert.deepEqual([1,2,3,4,5].map(momentumGain),[15,20,25,25,25]);
console.log("PASS 500 shuffles, validation and resource curve");

const match=new GameMatch({cardBattle:{catalog,rng}});
const b=match.cardBattle;
b.setDeck(1,ids,ids[0]); b.setDeck(2,ids,ids[1]);
assert(!("hand" in b.view(1).teams[1]));assert(!("leaderId" in b.view(1).teams[1]));assert.equal(b.view(1).teams[0].leaderId,ids[0]);
const first=team=>b.seat(team).leaderId;
const c1=b.summon(1,first(1),{opening:true});
const c2=b.summon(2,first(2),{opening:true});
assert(c1&&c2);
assert.equal(b.momentum[0],0);
assert.throws(()=>b.summon(1,b.seat(1).hand[0],{opening:true}));
match.startCombat();
assert.equal(b.turn,1);assert.deepEqual(b.momentum,[15,15]);
assert.equal(b.seat(1).hand.length,3);assert.equal(b.seat(1).deck.length,11);
assert.equal(b.beginTurn(1),false);assert.equal(b.momentum[0],15);
assert.equal(b.attachEnergy(1,c1.id),1);
assert.equal(b.momentum[0],0);
assert.throws(()=>b.attachEnergy(1,c1.id));
assert.throws(()=>b.attachEnergy(2,c1.id));
assert.equal(getClaimPoints(c1,1),2);
const quick=c1.skills.find(s=>s.key==="quick_hook");
const action={userId:c1.id,skillKey:"quick_hook",targetIds:{enemy:c2.id},momentumCost:55,turn:1};
const r=new TurnResolver(match,{});
const denied=r.executeSkillAction({...action,userId:c2.id,targetIds:{enemy:c1.id}},new Map(),r.createBaseContext({sourceId:c2.id}));
assert.equal(denied.reason,"insufficient_energy");
const beforeEnergy=c1.runtime.cardEnergy,beforePool=b.momentum[0];
const executed=r.executeSkillAction(action,new Map(),r.createBaseContext({sourceId:c1.id}));
assert.equal(executed.executed,true);
assert.equal(c1.runtime.cardEnergy,beforeEnergy);
assert.equal(b.momentum[0],beforePool);
console.log("PASS actual skill resolution checks Energy and does not spend it or Momentum");

assert(b.canUseSkill(1,c1.id,quick));assert(!b.canUseSkill(2,c1.id,quick));
assert(!b.canUseSkill(1,c1.id,{key:"ult",energyCost:2}));
const resolver=new TurnResolver(match,{});
const before=[...b.momentum];
resolver.applyGlobalMomentumRegen(c1,{});
resolver.applyMomentumFromContext({user:c1,context:{visual:{damageEvents:[]}}});
assert.deepEqual(b.momentum,before);
match.nextTurn();
assert.equal(b.turn,2);assert.equal(b.momentum[0],20);assert.equal(b.seat(1).hand.length,4);
assert.equal(b.attachEnergy(1,c1.id),2);
assert.equal(b.momentum[0],5);
assert.equal(getClaimPoints(c1,2),4);
b.changeMomentum(1,100);assert.equal(b.momentum[0],60);assert.equal(c1.momentum,60);
while(b.living(1).length<4){
  const id=b.seat(1).hand.find(i=>i.startsWith("test_"));
  assert(id);b.summon(1,id);
}
const old=b.momentum[0];assert.throws(()=>b.summon(1,b.seat(1).hand[0]));assert.equal(b.momentum[0],old);
assert(!match.combat.canSpawnOnTeam(1,Infinity,{entityType:"minion"}));
const supporter= b.living(1).find(u=>u.entityType==="minion");
if(supporter){supporter.runtime.cardEnergy=4;assert.equal(getClaimPoints(supporter,2),4);}
const two=new GameMatch({cardBattle:{catalog,rng}}),twoB=two.cardBattle;
twoB.setDeck(1,ids,ids[0]);twoB.setDeck(2,ids,ids[1]);for(const team of [1,2]){const s=twoB.seat(team);const pick=s.hand.find(id=>catalog[id].cardType==="champion");twoB.summon(team,pick,{opening:true});}
two.startCombat();
const supportId=twoB.seat(1).hand.find(id=>catalog[id].cardType==="supporter")??twoB.seat(1).deck.find(id=>catalog[id].cardType==="supporter");
if(!twoB.seat(1).hand.includes(supportId)){twoB.seat(1).deck.splice(twoB.seat(1).deck.indexOf(supportId),1);twoB.seat(1).hand.push(supportId);}
const sup=twoB.summon(1,supportId);assert.equal(twoB.momentum[0],15);assert.equal(sup.entityType,"minion");twoB.changeMomentum(1,15);assert.equal(twoB.attachEnergy(1,sup.id),1);assert.equal(twoB.momentum[0],15);assert.throws(()=>twoB.attachEnergy(1,sup.id));sup.runtime.cardEnergy=4;assert.equal(getClaimPoints(sup,1),4);
for(const team of [1,2]) {for(const u of twoB.living(team))two.combat.removeChampion(u.id);twoB.seat(team).hand.length=0;twoB.seat(team).deck.length=0;}
assert.equal(two.checkGameEnd().winnerSlot,null);
assert.equal(b.checkFatigue(),null);
for(const u of b.living(1)){match.combat.removeChampion(u.id);}
assert.equal(c1.runtime.cardEnergy,0);assert(!b.seat(1).hand.includes(ids[0]));assert(!b.seat(1).deck.includes(ids[0]));
assert.equal(b.checkFatigue(),null); // cards remain in hand/deck
b.seat(1).deck.length=0;
assert.equal(b.draw(1),null); // no fatal empty draw with cards still in hand
assert.equal(b.checkFatigue(),null);
b.seat(1).hand.length=0;
assert.deepEqual(match.checkGameEnd(),{ended:true,winnerSlot:1,reason:"fatigue",lostTeams:[1]});
console.log("PASS combat integration, initial/free deployment, shared pool, cap, Energy, CLAIM, fatigue and hidden information");
const legacy=new GameMatch();
assert(!legacy.cardBattle);
assert(legacy.combat.canSpawnOnTeam(1,3,{entityType:"champion"}));
console.log("PASS legacy arena remains intact");
const free=new GameMatch({cardBattle:{catalog,rng}}),fb=free.cardBattle;
for(const team of [1,2]) {
  fb.setDeck(team,ids,ids[0]);
  let seat=fb.seat(team);
  while(!seat.hand.includes(ids[10])){fb.setDeck(team,ids,ids[0]);seat=fb.seat(team);}
}
for(const team of [1,2]){fb.summon(team,ids[10],{opening:true});assert(fb.seat(team).hand.includes(ids[0]));assert.equal(fb.momentum[team-1],0);}
free.startCombat();
console.log("PASS free first summon may be a supporter, leaving Leader in hand");
const emblemCatalog={...catalog,emblem_a:{cardType:"tactic",subtype:"emblem"},emblem_b:{cardType:"tactic",subtype:"emblem"}};
const em=new GameMatch({cardBattle:{catalog:emblemCatalog,rng}}),eb=em.cardBattle;
const ed=[...ids.slice(0,13),"emblem_a","emblem_b"];
eb.setDeck(1,ed,ids[0]);eb.setDeck(2,ed,ids[1]);
for(const team of [1,2])eb.summon(team,eb.seat(team).hand.find(k=>emblemCatalog[k].cardType==="champion"),{opening:true});
em.startCombat();eb.changeMomentum(1,45);
for(const id of ["emblem_a","emblem_b"]){
 const seat=eb.seat(1);if(!seat.hand.includes(id)){seat.deck.splice(seat.deck.indexOf(id),1);seat.hand.push(id);}
}
const aliveBefore=eb.living(1).length;
eb.playEmblem(1,"emblem_a");assert.equal(eb.momentum[0],40);
eb.playEmblem(1,"emblem_b");assert.equal(eb.momentum[0],20);
assert.equal(eb.seat(1).activeEmblem,"emblem_b");assert(eb.seat(1).hand.includes("emblem_a"));assert(!eb.seat(1).discard.includes("emblem_a"));
assert.equal(eb.living(1).length,aliveBefore);assert.equal(eb.view(2).teams[0].activeEmblem,"emblem_b");
console.log("PASS emblem pays 20, returns previous to hand, occupies no combatant slot and is public");

// Six-card hand: no burning, no fatigue, and normal draws resume once space opens.
while(fb.seat(1).hand.length<CARD_BATTLE.HAND_CAP)assert(fb.draw(1));
const fullDeck=[...fb.seat(1).deck],fullHand=[...fb.seat(1).hand];
assert.equal(fb.view(1).handCap,6);assert.equal(fb.draw(1),null);assert.deepEqual(fb.seat(1).deck,fullDeck);assert.deepEqual(fb.seat(1).hand,fullHand);
free.nextTurn();assert.deepEqual(fb.seat(1).deck,fullDeck);assert.deepEqual(fb.seat(1).hand,fullHand);assert.equal(fb.checkFatigue(),null);
fb.summon(1,ids[0]);assert.equal(fb.seat(1).hand.length,5);free.nextTurn();assert.equal(fb.seat(1).hand.length,6);assert.equal(fb.seat(1).hand.at(-1),fullDeck[0]);assert.deepEqual(fb.seat(1).deck,fullDeck.slice(1));
console.log("PASS six-card hand cap: full draws preserve the top card; next draw resumes after playing.");
