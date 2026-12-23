import {makeTestArenaCatalog} from "./testArenaCatalog.js";
import assert from "node:assert/strict";
import {io as client} from "socket.io-client";
import {createOnlineServer} from "../src/onlineMatchServer.js";
import {makeCardArenaCatalog,cardArenaDecks} from "../shared/data/cardArenaCatalog.js";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,timeout=12000){
 for(let start=Date.now();Date.now()-start<timeout;){const v=fn();if(v)return v;await sleep(15);}
 throw Error("Timeout: "+label);
}
const server=createOnlineServer({allowLanGuests:true,authenticate:async()=>null,cardCatalog:makeTestArenaCatalog()});
await new Promise(r=>server.http.listen(0,"127.0.0.1",r));
const url="http://127.0.0.1:"+server.http.address().port;
const sockets=[];
const deck=cardArenaDecks(makeTestArenaCatalog())[0];
function make(guestSession=null){
 const events=[];const socket=client(url,{autoConnect:false,reconnection:false,forceNew:true,auth:{guestSession}});
 socket.onAny((name,...args)=>events.push({name,args}));socket.connect();sockets.push(socket);
 return {socket,events,last:name=>events.findLast(e=>e.name===name)?.args[0],count:name=>events.filter(e=>e.name===name).length};
}
try{
 const a=make(),b=make(),c=make(),d=make();
 await Promise.all([a,b,c,d].map(x=>until(()=>x.last("matchmakingReady"),"lobby")));
 a.socket.emit("readyWithTeam",{...deck,leaderId:"broken"});
 await until(()=>a.last("readyWithTeamRejected"),"invalid deck");
 a.socket.emit("readyWithTeam",{...deck,leaderId:"kai"});
 await until(()=>server.queue.size===1,"queued");
 a.socket.emit("cancelReadyWithTeam");
 await until(()=>server.queue.size===0,"cancel");
 a.socket.emit("readyWithTeam",{...deck,leaderId:"kai"});
 await until(()=>server.queue.size===1,"requeued");
 b.socket.emit("readyWithTeam",{...deck,leaderId:"ronan"});
 await until(()=>a.last("requestFirstChampionSelection")&&b.last("requestFirstChampionSelection"),"first pair");
 c.socket.emit("readyWithTeam",{...deck,leaderId:"voltexz"});
 await until(()=>server.queue.size===1,"second queued");
 d.socket.emit("readyWithTeam",{...deck,leaderId:"ralia"});
 await until(()=>c.last("requestFirstChampionSelection")&&d.last("requestFirstChampionSelection"),"second pair");
 assert.equal(server.rooms.size,2);
 for(const x of [a,b,c,d]){
   const player=x.last("playerAssigned"),view=x.last("gameStateUpdate").cardBattle;
   assert.equal(player.team,[a,c].includes(x)?1:2);
   assert.equal(view.teams[player.team-1].hand.length,3);
   assert(!("hand" in view.teams[2-player.team]));assert(!("leaderId" in view.teams[2-player.team]));
 }
 a.socket.emit("chooseFirstChampion",{championKey:"kai"});
 b.socket.emit("chooseFirstChampion",{championKey:"ronan"});
 await until(()=>a.last("gameStateUpdate")?.cardBattle.turn===1,"first pair turn");
 assert.equal(c.last("gameStateUpdate").cardBattle.turn,0);
 const own=a.last("gameStateUpdate").cardBattle.teams[0].field[0];
 const enemy=a.last("gameStateUpdate").cardBattle.teams[1].field[0];
 a.socket.emit("prepareCardEnergy",{userId:enemy.id});
 await until(()=>a.count("actionFailed"),"foreign unit rejected");
 a.socket.emit("prepareCardEnergy",{userId:own.id});
 await until(()=>a.last("gameStateUpdate").cardBattle.momentum[0]===0,"energy");
 a.socket.emit("endTurn");b.socket.emit("endTurn");
 await until(()=>a.count("combatPhaseComplete")&&b.count("combatPhaseComplete"),"combat");
 a.socket.emit("combatAnimationsFinished");b.socket.emit("combatAnimationsFinished");
 await until(()=>a.last("gameStateUpdate").cardBattle.turn===2,"second turn");
 assert.equal(c.count("combatPhaseComplete"),0);
 // Turn 2: add a second real combatant; it becomes active next turn.
 const catalog=makeTestArenaCatalog();
 const unitKey=a.last("gameStateUpdate").cardBattle.teams[0].hand.find(id=>["champion","supporter"].includes(catalog[id].cardType));
 assert(unitKey);
 a.socket.emit("summonFromLineup",{championKey:unitKey});
 await until(()=>a.last("gameStateUpdate").cardBattle.teams[0].field.length===2,"second combatant");
 a.socket.emit("endTurn");b.socket.emit("endTurn");
 await until(()=>a.count("combatPhaseComplete")===2&&b.count("combatPhaseComplete")===2,"second combat");
 a.socket.emit("combatAnimationsFinished");b.socket.emit("combatAnimationsFinished");
 await until(()=>a.last("gameStateUpdate").cardBattle.turn===3&&b.last("gameStateUpdate").cardBattle.turn===3,"third turn");
 const before=a.last("gameStateUpdate").cardBattle,cardId=before.teams[0].hand.find(id=>["champion","supporter"].includes(catalog[id].cardType));assert(cardId);
 b.socket.emit("prepareCardRotation",{userId:own.id,cardId});await until(()=>b.count("rotationRejected"),"foreign rotation rejected");
 a.socket.emit("prepareCardRotation",{userId:own.id,cardId});await until(()=>a.count("rotationQueued")===1,"rotation queued");
 assert.equal(a.last("gameStateUpdate").cardBattle.teams[0].rotation.cardId,cardId);
 await until(()=>b.last("gameStateUpdate").cardBattle.turn===3,"opponent view");
 assert(!( "rotation" in b.last("gameStateUpdate").cardBattle.teams[0]));
 assert.equal(b.last("gameStateUpdate").cardBattle.momentum[0],before.momentum[0]);
 assert.equal(b.last("gameStateUpdate").cardBattle.teams[0].handCount,before.teams[0].handCount);
 a.socket.emit("prepareCardRotation",{userId:before.teams[0].field.find(u=>u.id!==own.id).id,cardId});await until(()=>a.count("rotationRejected"),"one per turn");
 a.socket.emit("requestUndoActions");await until(()=>a.count("actionsCanceled")&&a.last("gameStateUpdate").cardBattle.teams[0].rotation===null,"undo reservation");
 assert.equal(a.last("gameStateUpdate").cardBattle.momentum[0],before.momentum[0]);
 a.socket.emit("prepareCardRotation",{userId:own.id,cardId});await until(()=>a.count("rotationQueued")===2,"rotation re-queued");
 b.socket.emit("useSkill",{userId:enemy.id,skillKey:"basic_strike",targetIds:{enemy:own.id}});
 a.socket.emit("endTurn");b.socket.emit("endTurn");
 await until(()=>a.count("combatPhaseComplete")===3&&b.count("combatPhaseComplete")===3,"rotation resolved");
 for(const x of [a,b]){
  assert(x.events.some(e=>e.name==="championRemoved"&&e.args[0].championId===own.id&&e.args[0].leavesNoDeath===true));
  assert(x.events.some(e=>e.name==="combatAction"&&JSON.stringify(e).includes("the action fell to")));
 }
 a.socket.emit("combatAnimationsFinished");b.socket.emit("combatAnimationsFinished");
 await until(()=>a.last("gameStateUpdate").cardBattle.turn===4,"fourth turn");
 assert(a.last("gameStateUpdate").cardBattle.teams[0].field.some(u=>u.cardId===cardId));
 assert(!a.last("gameStateUpdate").cardBattle.teams[0].field.some(u=>u.id===own.id));
 console.log("PASS real online clients: private rotation, rejected foreign/duplicate action, undo, non-death departure and original retarget dialog.");
 const session=b.last("matchmakingReady").guestSession;
 b.socket.disconnect();await until(()=>a.count("opponentDisconnected"),"disconnect");
 const returning=make(session);await until(()=>returning.last("matchResumed"),"reconnect");
 assert.equal(returning.last("playerAssigned").team,2);
 assert.equal(returning.last("gameStateUpdate").cardBattle.turn,4);
 returning.socket.emit("surrender");await until(()=>a.last("gameOver"),"surrender");
 assert.equal(a.last("gameOver").winnerTeam,1);
 assert.equal(c.count("gameOver"),0);assert.equal(d.count("gameOver"),0);
 const publicResponse=await fetch(url+"/");assert.equal(publicResponse.status,404);
 console.log("PASS: 4 real clients, 2 isolated rooms, server-side deck validation, private hands, one round, reconnect and surrender.");
}finally{
 for(const s of sockets)s.disconnect();
 await server.close();
}
