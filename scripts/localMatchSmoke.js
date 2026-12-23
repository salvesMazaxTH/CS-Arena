import {makeTestArenaCatalog} from "./testArenaCatalog.js";

import assert from "node:assert/strict";
import {createLocalMatchEndpoint} from "../shared/engine/match/LocalMatchEndpoint.js";
import {makeCardArenaCatalog, cardArenaDecks} from "../shared/data/cardArenaCatalog.js";

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(test,label,ms=10000){
 const until=Date.now()+ms;
 for(;Date.now()<until;){const result=test();if(result)return result;await sleep(20);}
 throw new Error("Timeout: "+label);
}
const deck=cardArenaDecks(makeTestArenaCatalog())[0];
const make=()=>{
 const events=[];
 const endpoint=createLocalMatchEndpoint({cardCatalog:makeTestArenaCatalog(),send:m=>events.push(m)});
 const command=(event,payload)=>endpoint.receive({type:"event",event,args:payload===undefined?[]:[payload]});
 const event=(name)=>events.findLast(e=>e.event===name)?.args[0];
 const count=name=>events.filter(e=>e.event===name).length;
 return {endpoint,command,event,count,events};
};
const a=make(),b=make();
try {
 for(const x of [a,b]){x.endpoint.receive({type:"connect"});x.command("requestPlayerSlot");assert.equal(x.event("playerAssigned").team,1);}
 assert.notEqual(a.endpoint.host.match,b.endpoint.host.match);
 a.command("readyWithTeam",deck);assert(a.event("readyWithTeamRejected"));
 a.command("startBotMatch",{playerTeam:{...deck,leaderId:"does_not_exist"},botTeam:deck});assert(a.event("botMatchRejected"));
 a.command("startBotMatch",{playerTeam:{...deck,leaderId:"kai"},botTeam:deck});
 const opening=a.event("requestFirstChampionSelection");assert(opening.roster.includes("kai"));assert.equal(opening.leaderId,"kai");
 a.command("chooseFirstChampion",{championKey:"kai"});
 await waitFor(()=>a.endpoint.host.match.cardBattle.turn===1,"first turn");
 const match=a.endpoint.host.match, battle=match.cardBattle;
 assert.equal(b.endpoint.host.match.cardBattle.turn,0);
 const own=battle.living(1)[0],opp=battle.living(2)[0];assert.equal(own.championKey,"kai");
 const view=a.event("gameStateUpdate").cardBattle;
 assert.equal(view.teams[0].leaderId,"kai");assert(!("hand" in view.teams[1]));assert(!("leaderId" in view.teams[1]));
 a.command("prepareCardEnergy",{userId:opp.id});assert(a.event("actionFailed"));
 a.command("prepareCardEnergy",{userId:own.id});assert.equal(battle.momentum[0],0);
 a.command("requestSkillUse",{userId:own.id,skillKey:"quick_hook"});assert.equal(a.event("skillApproved").skillKey,"quick_hook");
 a.command("useSkill",{userId:own.id,skillKey:"quick_hook",targetIds:{enemy:opp.id}});
 // Protected arrivals cannot queue any actions, including CLAIM.
 const arriving=match.combat.spawnChampion({championKey:"formiga_orbital",team:1,asEntityType:"minion",spawnProtection:true});
 assert(arriving.runtime.takingTheField);
 const approvedBefore=a.count("skillApproved");
 a.command("requestSkillUse",{userId:arriving.id,skillKey:"basic_strike"});
 a.command("requestSkillUse",{userId:arriving.id,skillKey:"claim"});
 a.command("useSkill",{userId:arriving.id,skillKey:"basic_strike",targetIds:{enemy:opp.id}});
 assert.equal(a.count("skillApproved"),approvedBefore);
 assert(!match.combat.pendingActions.some(action=>action.userId===arriving.id));
 a.command("endTurn");
 await waitFor(()=>a.count("combatPhaseComplete")>=1,"local combat");
 assert(a.count("combatAction")>=1);
 assert(!a.events.filter(e=>e.event==="combatAction").some(e=>/still taking the field|ainda est. entrando em campo/i.test(JSON.stringify(e))));
 console.log("PASS protected arrival cannot queue; no spurious combat dialogue.");
 a.command("combatAnimationsFinished");
 await waitFor(()=>battle.turn===2,"second turn");
 assert(battle.momentum[0]>=20);
 // Advance to the actual first checkpoint via the local endpoint.
 for (const turn of [3,4]) {
  const combats=a.count("combatPhaseComplete");
  a.command("endTurn");
  await waitFor(()=>a.count("combatPhaseComplete")>combats,`combat before turn ${turn}`);
  a.command("combatAnimationsFinished");
  await waitFor(()=>battle.turn===turn,`turn ${turn}`);
 }
 assert.deepEqual(a.event("turnUpdate"),{turn:4,checkpoint:{active:true,nextTurn:4}});
 assert(!a.events.filter(e=>e.event==="combatAction").some(e=>/Star checkpoint!|If the turn ended now/.test(JSON.stringify(e))),"No blocking checkpoint explanation or prediction dialogues");
 // The real turn-end award is still reported; only the opening dialogs disappeared.
 match.combat.playerScores=[30,0];
 const combats=a.count("combatPhaseComplete");
 a.command("endTurn");
 await waitFor(()=>a.count("combatPhaseComplete")>combats,"checkpoint star award");
 assert.equal(match.combat.playerStars[0],1);
 assert(a.events.filter(e=>e.event==="combatAction").some(e=>/leads on points at the end of turn/.test(JSON.stringify(e)) && e.args[0].scorePayload?.stars?.player1===1),"Keep turn-end star award");
 console.log("PASS checkpoint turn HUD payload and star award retained, redundant opening dialogs absent.");
 const prior=a.count("gameOver");a.command("surrender");
 assert.equal(a.count("gameOver"),prior+1);assert.equal(a.event("gameOver").winnerTeam,2);
 console.log("PASS local endpoint: isolated seats, Leader, hidden cards, invalid actions, Energy, skill, AI, full turn and surrender");
}finally{
 a.endpoint.disconnect();b.endpoint.disconnect();
}
