const config=window.CSA_CONFIG??{};
const parameters=new URLSearchParams(window.location.search);
export const cardArena=config.cardArena!==false;
export const localSolo=cardArena&&parameters.get("online")!=="1";
export const dedicatedOnline=cardArena&&Boolean(config.onlineServerUrl||config.onlineServerPort);
export const onlineEndpoint=config.onlineServerUrl || (config.onlineServerPort ? "http://"+(["http:","https:"].includes(location.protocol)?location.hostname:"127.0.0.1")+":"+config.onlineServerPort : null);
export function guestSession(){try{return sessionStorage.getItem("csa-match-guest")||null;}catch{return null;}}
export function saveGuestSession(token){if(token)try{sessionStorage.setItem("csa-match-guest",token);}catch{}}
export function goToMatchMode(online,{ready=false}={}){
  const url=new URL(window.location.href);
  if(online)url.searchParams.set("online","1");else url.searchParams.delete("online");
  if(ready)url.searchParams.set("ready","1");else url.searchParams.delete("ready");
  window.__csaIntentionalNavigation=true;
  window.location.assign(url.toString());
}
export function takeOnlineReadyFlag(){
  const url=new URL(window.location.href);
  if(url.searchParams.get("ready")!=="1")return false;
  url.searchParams.delete("ready");history.replaceState(history.state,"",url.toString());return true;
}
