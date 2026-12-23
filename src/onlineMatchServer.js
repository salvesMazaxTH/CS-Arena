import { randomUUID, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { createMatchHost, createEditMode } from "../shared/engine/match/MatchHost.js";
import { validateCardDeck } from "../shared/engine/match/CardBattleState.js";
import { makeCardArenaCatalog } from "../shared/data/cardArenaCatalog.js";
import { getPlayerFromToken } from "./auth/verifyToken.js";

const MATCH_EVENTS = new Set(["combatAnimationsFinished", "chooseFirstChampion", "summonFromLineup",
  "playCardTactic", "prepareCardEnergy", "prepareCardRotation", "requestSkillUse", "requestUndoActions", "useSkill", "surrender", "endTurn"]);
const isPrivatePeer = (address = "") => /^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(address.replace(/^::ffff:/, ""));
const safeName = (value) => String(value ?? "").replace(/[<>&"'\x00-\x1f]/g,"").slice(0,20) || "Jogador";
const noop = { emit(){} };

export function createOnlineServer({allowLanGuests=false,allowedOrigins=[],authenticate=getPlayerFromToken,
  maxRooms=100, maxQueue=200, cardCatalog=null}={}) {
  const origins=new Set(allowedOrigins);
  const permittedOrigin=(origin)=>!origin||origins.has(origin)||(allowLanGuests &&
    (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)||origin==="csa://game"));
  const http=createServer((req,res)=>{
    if(req.url==="/health"){res.setHeader("Content-Type","application/json");res.end(JSON.stringify({ok:true,service:"csa-match-server"}));}
    else{res.statusCode=404;res.end("Match server only");}
  });
  const io=new Server(http,{serveClient:false,maxHttpBufferSize:16384,allowRequest:(req,done)=>done(null,permittedOrigin(req.headers.origin)),
    cors:{origin:(origin,done)=>done(null,permittedOrigin(origin)),methods:["GET","POST"]}});
  const catalog=cardCatalog??makeCardArenaCatalog(), queue=new Map(), rooms=new Map(), users=new Map(), guests=new Map();
  let guestCounter=0,closing=false;
  io.use(async(socket,next)=>{
    try{
      const auth=socket.handshake.auth??{};
      const player=await authenticate(auth.token);
      if(player){socket.data.userId=String(player.userId);socket.data.displayName=safeName(player.displayName);return next();}
      if(!allowLanGuests||!isPrivatePeer(socket.conn.remoteAddress))return next(Error("unauthorized"));
      const old=typeof auth.guestSession==="string"?guests.get(auth.guestSession):null;
      const g=old??{userId:"guest:"+randomUUID(),displayName:"Jogador "+(++guestCounter),token:randomBytes(32).toString("hex")};
      g.lastSeen=Date.now();guests.set(g.token,g);
      socket.data.userId=g.userId;socket.data.displayName=g.displayName;socket.data.guestSession=g.token;next();
    }catch{next(Error("unauthorized"));}
  });
  function makeRoom(){
    const id=randomUUID(), members=new Map(), identities=new Set();
    let connectionHandler;
    const room={id,members,identities,ended:false,created:Date.now(),lastActive:Date.now(),host:null};
    const transport={
      sockets:{sockets:members},engine:{get clientsCount(){return members.size;}},
      on(event,handler){if(event==="connection")connectionHandler=handler;},
      to(sid){return members.get(sid)??noop;},
      emit(event,...args){
        if(event==="gameOver"){room.ended=true;room.endedAt=Date.now();}
        for(const member of members.values())member.emit(event,...args);
      }
    };
    room.host=createMatchHost({io:transport,cardArena:true,cardCatalog:catalog,editMode:createEditMode()});
    room.add=(socket)=>{
      const callbacks=new Map();
      const member={id:socket.id,data:socket.data,
        on(event,fn){callbacks.set(event,fn);return this;},
        emit(event,...args){if(socket.connected)socket.emit(event,...args);},
        disconnect(){socket.disconnect(true);},dispatch(event,...args){return callbacks.get(event)?.(...args);}};
      members.set(socket.id,member);identities.add(socket.data.userId);
      socket.data.roomId=id;users.set(socket.data.userId,{socket,roomId:id});
      connectionHandler(member);return member;
    };
    rooms.set(id,room);return room;
  }
  function dropRoom(room){
    if(!rooms.has(room.id))return;
    rooms.delete(room.id);room.host.reset();
    for(const uid of room.identities){
      const entry=users.get(uid);
      if(entry?.roomId!==room.id)continue;
      if(entry.socket?.connected){entry.socket.data.roomId=null;entry.roomId=null;}
      else users.delete(uid);
    }
    room.members.clear();
  }
  function pair(){
    while(!closing&&queue.size>=2&&rooms.size<maxRooms){
      const [a,b]=[...queue.values()].slice(0,2);
      queue.delete(a.socket.id);queue.delete(b.socket.id);
      if(!a.socket.connected||!b.socket.connected){
        for(const item of [a,b])if(item.socket.connected)queue.set(item.socket.id,item);
        continue;
      }
      const room=makeRoom();
      const paired=[a,b].map(x=>({member:room.add(x.socket),team:x.team}));
      for(const x of paired)x.member.dispatch("requestPlayerSlot");
      for(const x of paired)x.member.dispatch("readyWithTeam",x.team);
    }
  }
  function readyLobby(socket){
    socket.emit("matchmakingReady",{username:socket.data.displayName,guestSession:socket.data.guestSession??null});
  }
  io.on("connection",socket=>{
    const uid=socket.data.userId;
    const previous=users.get(uid);
    if(previous?.socket?.connected){socket.emit("alreadyConnected","Esta conta já está conectada.");socket.disconnect(true);return;}
    const held=previous?.roomId?rooms.get(previous.roomId):null;
    if(held&&!held.ended && held.host.match.findHeldSlotForUser(uid)!==-1){
      const member=held.add(socket);
      member.dispatch("requestPlayerSlot");
    }else{
      users.set(uid,{socket,roomId:null});readyLobby(socket);
    }
    socket.on("requestPlayerSlot",()=>{
      const room=rooms.get(socket.data.roomId);
      if(room&&!room.ended)return;
      if(room)dropRoom(room);
      readyLobby(socket);
    });
    socket.on("readyWithTeam",(raw={})=>{
      const room=rooms.get(socket.data.roomId);
      if(room&&!room.ended)return socket.emit("readyWithTeamRejected","Você já está em uma partida.");
      if(room)dropRoom(room);
      const champions=raw?.champions,leaderId=raw?.leaderId;
      if(!Array.isArray(champions)||champions.length!==15||!champions.every(x=>typeof x==="string"&&x.length<=80)||typeof leaderId!=="string")
        return socket.emit("readyWithTeamRejected","Deck inválido.");
      const check=validateCardDeck(champions,catalog,leaderId,raw?.domains);
      if(!check.ok)return socket.emit("readyWithTeamRejected",check.errors[0]);
      if(queue.size>=maxQueue&&!queue.has(socket.id))return socket.emit("readyWithTeamRejected","Fila cheia; tente novamente.");
      queue.set(socket.id,{socket,team:{champions:[...champions],leaderId,domains:check.domains,teamId:typeof raw.teamId==="string"?raw.teamId.slice(0,64):null}});
      socket.emit("waitingForOpponent","Procurando adversário...");pair();
    });
    socket.on("cancelReadyWithTeam",()=>{queue.delete(socket.id);});
    socket.onAny((event,...args)=>{
      if(!MATCH_EVENTS.has(event))return;
      const room=rooms.get(socket.data.roomId),member=room?.members.get(socket.id);
      if(!member||room.ended)return;
      room.lastActive=Date.now();
      try{member.dispatch(event,...args);}catch(error){console.warn("Invalid match action",event,error.message);socket.emit("actionFailed","Jogada inválida.");}
    });
    socket.on("disconnect",()=>{
      queue.delete(socket.id);
      const room=rooms.get(socket.data.roomId),member=room?.members.get(socket.id);
      if(member){
        if(!room.ended)member.dispatch("disconnect");
        room.members.delete(socket.id);
        if(room.members.size===0&&room.host.match.getConnectedCount()===0)dropRoom(room);
      }
      const entry=users.get(uid);
      if(entry?.socket===socket){if(room&&rooms.has(room.id)&&!room.ended)entry.socket=null;else users.delete(uid);}
      pair();
    });
  });
  const sweep=setInterval(()=>{
    const now=Date.now();
    for(const room of rooms.values()){
      if((room.ended&&now-room.endedAt>60000)||(!room.host.match.players.some(Boolean))||now-room.lastActive>3*60*60*1000)dropRoom(room);
    }
    for(const [token,g] of guests)if(now-g.lastSeen>24*60*60*1000&&!users.has(g.userId))guests.delete(token);
    pair();
  },5000);sweep.unref();
  async function close(){
    closing=true;clearInterval(sweep);
    for(const room of rooms.values())dropRoom(room);
    queue.clear();users.clear();guests.clear();
    await new Promise(resolve=>io.close(resolve));
  }
  return {http,io,rooms,queue,close};
}
