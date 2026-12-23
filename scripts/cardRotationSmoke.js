import assert from "node:assert/strict";
import {GameMatch} from "../shared/engine/match/GameMatch.js";
import {Action} from "../shared/engine/combat/Action.js";
import {TurnResolver} from "../shared/engine/combat/TurnResolver.js";
import {SpawnProtection} from "../shared/engine/combat/spawnProtection.js";
import {makeTestArenaCatalog} from "./testArenaCatalog.js";
import {cardArenaDecks} from "../shared/data/cardArenaCatalog.js";
import {ROTATION_ACTION_KEY,rotationCandidatesFromView} from "../shared/engine/match/CardBattleState.js";
const catalog=makeTestArenaCatalog(),deck=cardArenaDecks(catalog)[0];
const m=new GameMatch({cardBattle:{catalog,rng:()=>0.5}}),b=m.cardBattle;
b.setDeck(1,deck.champions,"kai");b.setDeck(2,deck.champions,"ronan");
const outgoing=b.summon(1,"kai",{opening:true}),attacker=b.summon(2,"ronan",{opening:true});
m.startCombat();
function bring(id){const s=b.seat(1);if(!s.hand.includes(id)){assert(s.deck.includes(id));s.deck.splice(s.deck.indexOf(id),1);s.hand.push(id);}}
for(const id of ["ralia","vael","voltexz","akane"]){bring(id);}
b.changeMomentum(1,100);
assert.throws(()=>b.reserveRotation(1,outgoing.id,"akane"),/combatente/);
const a=b.summon(1,"ralia"),c=b.summon(1,"vael");
assert(SpawnProtection.isActive(a));assert.throws(()=>b.reserveRotation(1,outgoing.id,"akane"));
m.nextTurn();SpawnProtection.clear(a);SpawnProtection.clear(c);
b.changeMomentum(1,100);const before=b.momentum[0];
assert(rotationCandidatesFromView(b.view(1),1,outgoing.id,catalog).includes("akane"));
assert.throws(()=>b.reserveRotation(1,attacker.id,"akane"));
const res=b.reserveRotation(1,outgoing.id,"akane");assert.equal(res.cost,5);
assert.equal(b.availableMomentum(1),before-5);assert.equal(b.view(2).momentum[0],before);
assert(!("rotation" in b.view(2).teams[0]));assert.equal(b.view(1).teams[0].rotation.cardId,"akane");
assert.throws(()=>b.reserveRotation(1,a.id,"voltexz"));assert.throws(()=>b.summon(1,"akane"));
assert(!b.spendMomentum(1,before));
assert(b.cancelRotation(1,outgoing.id));assert.equal(b.availableMomentum(1),before);assert(b.summonDiscountAvailable(1));
// When a different invocation followed a reserved discounted rotation,
// undo gives it back the first-summon discount.
b.reserveRotation(1,outgoing.id,"akane");const extra=b.summon(1,"voltexz");assert.equal(b.momentum[0],before-15);b.cancelRotation(1,outgoing.id);assert.equal(b.momentum[0],before-5);
assert(!b.summonDiscountAvailable(1));
// Full four-card field, different HP percentages; protected arrivals excluded.
a.HP=100;a.maxHP=200;c.HP=100;c.maxHP=400;extra.HP=1;outgoing.HP=20;outgoing.runtime.cardEnergy=3;
attacker.Attack=10;attacker.Critical=0;c.Evasion=0;c.Defense=0;
const paidBefore=b.momentum[0],deckBefore=b.seat(1).deck.length,handBefore=b.seat(1).hand.length;
assert.equal(b.reserveRotation(1,outgoing.id,"akane").cost,15);
const rotation=new Action({userId:outgoing.id,skillKey:ROTATION_ACTION_KEY,targetIds:{}});rotation.turn=b.turn;rotation.momentumCost=0;
const attack=new Action({userId:attacker.id,skillKey:"basic_strike",targetIds:{enemy:outgoing.id}});attack.turn=b.turn;attack.momentumCost=0;
assert.equal(rotation.getPriority(m),6);m.enqueueAction(attack);m.enqueueAction(rotation);m.combat.phase="resolving";
const resolver=new TurnResolver(m,{}),result=resolver.resolveTurn();
assert(result.actionResults[0].rotation);const incoming=result.actionResults[0].rotation.incoming;
assert.equal(incoming.championKey,"akane");assert.equal(incoming.combatSlot,outgoing.combatSlot);assert(SpawnProtection.isActive(incoming));
assert.equal(incoming.runtime.cardEnergy,0);assert.equal(outgoing.runtime.cardEnergy,0);assert.equal(b.seat(1).deck.at(-1),"kai");assert.equal(b.seat(1).deck.length,deckBefore+1);assert.equal(b.seat(1).hand.length,handBefore-1);assert.equal(b.momentum[0],paidBefore-15);
assert.equal(b.living(1).length,4);assert(!m.combat.activeChampions.has(outgoing.id));assert.equal(m.combat.restoreInactive(outgoing.id),null);assert.equal(m.combat.playerScores[1],0);
assert.equal(result.actionResults[1].executed,true);assert(result.actionResults[1].context.visual.damageEvents.some(e=>e.targetId===c.id));
assert(result.actionResults[1].context.visual.globalDialogs.some(e=>JSON.stringify(e).includes("the action fell to")));
const skill=attacker.skills.find(s=>s.key==="basic_strike");a.HP=10;c.HP=100;
assert.equal(resolver.resolveSkillTargets(attacker,skill,attack).enemy.id,a.id,"lower raw HP wins over percent");
// Ordinary dead target behavior stays untouched (not in rotatedOut map).
m.combat.removeChampion(a.id);assert.equal(resolver.resolveSkillTargets(attacker,skill,{...attack,targetIds:{enemy:a.id}}),null);
assert.equal(new Set([...b.seat(1).hand,...b.seat(1).deck,...b.living(1).map(u=>u.runtime.deckCardId)]).size,b.seat(1).hand.length+b.seat(1).deck.length+b.living(1).length);
console.log("PASS rotation priority, hidden reservation, cancellation and refund, exact HP tie-break, protected arrival, bottom of deck, no kill or duplication, original dialog.");
