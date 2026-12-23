import { createMatchHost } from "./MatchHost.js";

/**
 * One human endpoint in an isolated local match. The host uses the very same
 * event protocol as remote PvP; no HTTP, Socket.IO, authentication, or Node
 * implementation is present here. Serialize as JSON to match wire semantics.
 */
export function createLocalMatchEndpoint({send, cardArena=true, cardCatalog=null, displayName="Jogador"}={}){
  if(typeof send!=="function") throw new TypeError("Local endpoint needs a send callback");
  const listeners=new Map();
  const sockets=new Map();
  let onConnection=null, connected=false;
  const deliver=(event,...args)=>{
    if(connected)send({type:"event",event,args:JSON.parse(JSON.stringify(args))});
  };
  const socket={
    id:"local-human",data:{displayName,userId:null},
    on(event,fn){const handlers=listeners.get(event)||[];handlers.push(fn);listeners.set(event,handlers);return this;},
    emit:deliver,
    disconnect(){disconnect();}
  };
  const io={
    sockets:{sockets},engine:{get clientsCount(){return sockets.size;}},
    on(event,fn){if(event==="connection")onConnection=fn;else throw new Error("Unsupported local host hook: "+event);},
    emit:deliver,
    to(id){return {emit:(event,...args)=>{if(id===socket.id)deliver(event,...args);}};}
  };
  const host=createMatchHost({io,cardArena,cardCatalog,localPlay:true});
  function disconnect(){
    if(!connected)return;
    connected=false;sockets.delete(socket.id);
    for(const fn of listeners.get("disconnect")||[])fn("local disconnect");
    listeners.clear();host.reset();
  }
  function receive(message){
    if(message?.type==="connect"){
      if(connected)return;
      connected=true;sockets.set(socket.id,socket);
      deliver("connect");onConnection(socket);return;
    }
    if(message?.type==="disconnect"){disconnect();return;}
    if(message?.type!=="event"||!connected||typeof message.event!=="string")return;
    if(message.event==="disconnect"||message.event==="connect")return;
    // Multiplayer requires the real remote adapter. Never wait for a second local client.
    if(message.event==="readyWithTeam"){
      deliver("readyWithTeamRejected","Partidas online usam o servidor de multiplayer.");return;
    }
    const args=Array.isArray(message.args)?message.args:[];
    try{for(const fn of listeners.get(message.event)||[])fn(...args);}
    catch(error){
      console.error("[local match]",message.event,error);
      deliver("actionFailed",{pt:"Falha na partida local: "+(error?.message??String(error)),en:"Local match error."});
    }
  }
  return {receive,disconnect,host};
}
