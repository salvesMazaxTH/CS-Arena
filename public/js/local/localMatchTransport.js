/**
 * The UI's match event interface backed by an isolated Web Worker instead of
 * Socket.IO. Each connection owns its own simulation and is fully disposable.
 */
export function createLocalMatchTransport(){
  const listeners=new Map();
  let worker=null,connected=false;
  function dispatch(event,...args){
    for(const fn of listeners.get(event)||[])fn(...args);
  }
  const transport={
    get connected(){return connected;},
    on(event,fn){const handlers=listeners.get(event)||[];handlers.push(fn);listeners.set(event,handlers);return this;},
    off(event,fn){if(!fn)listeners.delete(event);else listeners.set(event,(listeners.get(event)||[]).filter(f=>f!==fn));return this;},
    emit(event,...args){
      if(!worker)return this;
      worker.postMessage({type:"event",event,args});return this;
    },
    connect(){
      if(worker)return this;
      const instance=new Worker(new URL("./localMatchWorker.js",import.meta.url),{type:"module",name:"coha-local-match"});
      worker=instance;
      instance.addEventListener("message",({data})=>{
        if(worker!==instance||data?.type!=="event")return;
        if(data.event==="connect")connected=true;
        dispatch(data.event,...(data.args||[]));
      });
      instance.addEventListener("error",event=>{
        if(worker!==instance)return;
        console.error("[local match worker]",event.message);
        connected=false;instance.terminate();worker=null;
        dispatch("connect_error",new Error(event.message||"Local match unavailable"));
      });
      instance.postMessage({type:"connect"});
      return this;
    },
    disconnect(){
      if(!worker)return this;
      const previous=worker;worker=null;connected=false;previous.terminate();
      dispatch("disconnect","local disconnect");return this;
    }
  };
  return transport;
}
