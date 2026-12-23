import assert from "node:assert/strict";
import {GameMatch} from "../shared/engine/match/GameMatch.js";
import {TurnResolver} from "../shared/engine/combat/TurnResolver.js";
import {SpawnProtection} from "../shared/engine/combat/spawnProtection.js";
import {emitCombatEvent} from "../shared/engine/combat/combatEvents.js";
import {makeTestArenaCatalog} from "./testArenaCatalog.js";
import {makeCardArenaCatalog,cardArenaDecks} from "../shared/data/cardArenaCatalog.js";
import {CARD_BATTLE,validateCardDeck} from "../shared/engine/match/CardBattleState.js";

const key="jeff_the_death",actual=makeCardArenaCatalog(),catalog=makeTestArenaCatalog();
assert.equal(actual[key].unreleased,false);
assert.deepEqual(actual[key].domains,["trevas"]);
assert.deepEqual(actual[key].skills.filter(s=>!["basic_strike","total_block"].includes(s.key)).map(s=>s.energyCost),[2,2,3]);
const deck=cardArenaDecks(catalog)[0].champions.map(id=>id==="kai"?key:id);
// Domain-normalized test fixture: the real Trevas pool is not yet 15 cards.
assert(validateCardDeck(deck,catalog,key).ok);
function fresh(){
 const match=new GameMatch({cardBattle:{catalog,rng:()=>0.5}}),b=match.cardBattle;
 b.setDeck(1,deck,key);b.setDeck(2,deck,"ronan");
 const jeff=b.summon(1,key,{opening:true}),enemy=b.summon(2,"ronan",{opening:true});
 match.startCombat();const r=new TurnResolver(match,{});
 return {match,b,jeff,enemy,r,ctx:()=>r.createBaseContext({sourceId:jeff.id})};
}
function kill(target,r,ctx){
 target.HP=0;target.alive=false;
 const result=r.processChampionDeaths(ctx);
 assert.equal(result.length,1);return result[0];
}
{
 const {match,b,jeff,enemy,r,ctx}=fresh(),s=b.seat(1);
 // A modest separate persistent bonus triggers for either team.
 const minion=match.combat.spawnChampion({championKey:"guerreiro_igneo",team:2,asEntityType:"minion",spawnProtection:false});
 kill(minion,r,ctx());assert.equal(jeff.Attack,210);assert.equal(jeff.Defense,95);
 const ally=match.combat.spawnChampion({championKey:"guerreiro_igneo",team:1,asEntityType:"minion",spawnProtection:false});
 kill(ally,r,ctx());assert.equal(jeff.Attack,220);assert.equal(jeff.Defense,100);
 assert.equal(jeff.runtime.deathCounter,0);
 assert.equal(jeff.runtime.otherDeathCounter,2);
 assert.equal(s.cardDeathCounts.has(key),false);
 let unit=jeff;
 for(let i=1;i<=3;i++){
  unit.runtime.cardEnergy=4;unit.Attack+=55;unit.Defense+=50;unit.HP=1;
  const score=match.combat.playerScores[1],id=unit.id,dc=ctx(),beforeOwnDeath=[unit.Attack,unit.Defense];
  assert.equal(kill(unit,r,dc).killPoints,4);
  assert.equal(match.combat.playerScores[1],score+4);
  assert.deepEqual([unit.Attack,unit.Defense],beforeOwnDeath,"own death must not add the 5% field bonus");
  assert.equal(s.deck[0],key);assert(!s.hand.includes(key));assert.equal(unit.runtime.cardEnergy,0);
  assert.equal(s.cardDeathCounts.get(key),Math.min(i,2));
  assert.equal(s.cardOtherDeathCounts.get(key),2);
  assert.equal(match.combat.scheduledEffects.length,0);
  assert.equal(r.processChampionDeaths(ctx()).length,0);
  b.recordDeath(unit);assert.equal(s.deck.filter(k=>k===key).length,1);
  assert(dc.visual.globalDialogs.some(d=>JSON.stringify(d).includes("topo do baralho")));
  assert.equal(b.checkFatigue(),null);
  match.nextTurn();
  assert(s.hand.includes(key));assert(!s.deck.includes(key));assert(!b.living(1).some(u=>u.championKey===key));
  b.changeMomentum(1,60);unit=b.summon(1,key);
  assert.notEqual(unit.id,id);assert.equal(unit.HP,350);assert.equal(unit.runtime.cardEnergy,0);
  assert(SpawnProtection.isActive(unit));
  assert.equal(unit.Attack,i===1?250:280);
  assert.equal(unit.Defense,i===1?115:125); // engine rounds modifiers to multiples of 5
  assert.equal(unit.runtime.deathCounter,Math.min(i,2));
  assert.equal(unit.runtime.otherDeathCounter,2);
  const restored=[unit.Attack,unit.Defense];
  emitCombatEvent("onChampionAdded",{champion:unit,context:ctx()},[unit]);
  assert.deepEqual([unit.Attack,unit.Defense],restored,"entry growth must not apply twice");
  assert(unit.serialize().passive.description.pt.includes(Math.min(i,2)+"/2"));
  SpawnProtection.clear(unit);
 }
 // Full hand preserves returned top card. Rotation isn't a death.
 while(s.hand.length<CARD_BATTLE.HAND_CAP)assert(b.draw(1));
 kill(unit,r,ctx());const top=s.deck[0];assert.equal(top,key);
 assert.equal(b.draw(1),null);assert.equal(s.deck[0],key);
 assert.equal(s.cardDeathCounts.get(key),2);
}
{
 const {match,b,jeff,r,ctx}=fresh(),s=b.seat(1);
 const victim=match.combat.spawnChampion({championKey:"guerreiro_igneo",team:2,asEntityType:"minion",spawnProtection:false});
 kill(victim,r,ctx());
 kill(jeff,r,ctx());
 const absentVictim=match.combat.spawnChampion({championKey:"guerreiro_igneo",team:2,asEntityType:"minion",spawnProtection:false});
 kill(absentVictim,r,ctx());
 match.nextTurn();b.changeMomentum(1,60);
 const revived=b.summon(1,key),bring=id=>{
  if(!s.hand.includes(id)){s.deck.splice(s.deck.indexOf(id),1);s.hand.push(id);}
 };
 bring("ralia");bring("vael");
 b.summon(1,"ralia");match.nextTurn();
 for(const u of b.living(1))SpawnProtection.clear(u);
 b.changeMomentum(1,60);
 b.reserveRotation(1,revived.id,"vael");
 assert(b.resolveRotation(1,revived.id));
 assert.equal(s.deck.at(-1),key);assert.equal(s.cardDeathCounts.get(key),1);
 assert.equal(match.combat.playerScores[1],4);
 assert.equal(s.cardOtherDeathCounts.get(key),1);
 assert(!b.seat(2).cardDeathCounts.has(key));
 s.deck.splice(s.deck.indexOf(key),1);s.hand.push(key);
 const returned=b.summon(1,key);assert.equal(returned.runtime.deathCounter,1);
 assert.equal(returned.runtime.otherDeathCounter,1);
 assert.equal(returned.Attack,240);assert.equal(returned.Defense,110);assert.equal(returned.runtime.cardEnergy,0);
}
console.log("PASS persistent other-death buff (both teams, no gain while absent, no duplicate entry), own-death cap, fixed kill points, top deck, capped growth, no scheduled revival, fresh Energy/HP and full-hand safety");

{
 const {match,b,jeff,enemy,r,ctx}=fresh();
 // Test actual resolver Energy restriction and the two independent skills.
 const action=skillKey=>({userId:jeff.id,skillKey,targetIds:{enemy:enemy.id},turn:b.turn,momentumCost:0});
 const run=skillKey=>r.executeSkillAction(action(skillKey),new Map(),ctx());
 jeff.runtime.cardEnergy=1;
 assert.equal(run("funeral_strike").reason,"insufficient_energy");
 assert.equal(run("deaths_embrace").reason,"insufficient_energy");
 jeff.runtime.cardEnergy=2;assert.equal(run("deaths_inevitability").reason,"insufficient_energy");
 enemy.Evasion=0;enemy.Defense=0;jeff.Critical=0;
 const neighbor=match.combat.spawnChampion({championKey:"guerreiro_igneo",team:2,combatSlot:1,asEntityType:"minion",spawnProtection:false});
 neighbor.Evasion=0;neighbor.Defense=0;
 const random=Math.random;Math.random=()=>0.5;
 try{
  let skill=jeff.skills.find(x=>x.key==="funeral_strike");
  const hp=neighbor.HP;skill.resolve({user:jeff,targets:[enemy],context:ctx()});assert.equal(neighbor.HP,hp);
  enemy.HP=enemy.maxHP;jeff.runtime.deathCounter=1;
  skill.resolve({user:jeff,targets:[enemy],context:ctx()});assert.equal(hp-neighbor.HP,60);
  enemy.HP=enemy.maxHP;
  skill=jeff.skills.find(x=>x.key==="deaths_embrace");
  skill.resolve({user:jeff,targets:[enemy],context:ctx()});
  skill.resolve({user:jeff,targets:[enemy],context:ctx()});
  assert.equal(enemy.runtime.hookEffects.filter(h=>h.key==="deaths_embrace_mark").length,1);
  for(let i=0;i<2;i++){
   match.nextTurn();const before=enemy.HP;emitCombatEvent("onTurnStart",{context:ctx()},match.combat.activeChampions);
   assert(enemy.HP<before);enemy.purgeExpiredHookEffects(b.turn);
  }
  assert(!enemy.runtime.markedByDeathsEmbrace);
  assert.equal(jeff.Attack,200);
 }finally{Math.random=random;}
}
console.log("PASS both skill Energy costs, 30% splash only after death and non-stacking two-turn mark");

for(const [threshold,shouldDie] of [[0.25,true],[0.30,false]]){
 const {match,b,jeff,enemy,r,ctx}=fresh();enemy.Evasion=0;enemy.Defense=0;jeff.Critical=0;
 const ult=jeff.skills.find(s=>s.key==="deaths_inevitability");
 const random=Math.random;try{
  Math.random=()=>0.5;ult.resolve({user:jeff,targets:[enemy],context:ctx()});
  assert(enemy.runtime.markedByDeathsInevitability);enemy.HP=enemy.maxHP*threshold;
  match.nextTurn();emitCombatEvent("onTurnStart",{context:ctx()},match.combat.activeChampions);
  assert.equal(enemy.alive,!shouldDie);
  assert(!enemy.runtime.markedByDeathsInevitability);
  enemy.purgeExpiredHookEffects(b.turn);
  assert(!enemy.runtime.hookEffects.some(h=>h.key==="death_claim_execution"));
  if(shouldDie)assert.equal(r.processChampionDeaths(ctx())[0].killPoints,4);
 }finally{Math.random=random;}
}
console.log("PASS ultimate checks <=25% once on the following turn, expires and awards normal kill points");
