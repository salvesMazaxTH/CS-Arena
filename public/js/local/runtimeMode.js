const config=window.CSA_CONFIG??{};
const parameters=new URLSearchParams(window.location.search);
export const cardArena=config.cardArena!==false;
export const localSolo=cardArena&&parameters.get("online")!=="1";
export function goToMatchMode(online,{ready=false}={}){
  const url=new URL(window.location.href);
  if(online)url.searchParams.set("online","1");else url.searchParams.delete("online");
  if(ready)url.searchParams.set("ready","1");else url.searchParams.delete("ready");
  window.location.assign(url.toString());
}
export function takeOnlineReadyFlag(){
  const url=new URL(window.location.href);
  if(url.searchParams.get("ready")!=="1")return false;
  url.searchParams.delete("ready");history.replaceState(history.state,"",url.toString());return true;
}
