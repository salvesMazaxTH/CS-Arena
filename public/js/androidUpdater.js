// Android-only native updater. User starts every download and installation.
export function mountAndroidUpdater(){
 const cap=window.Capacitor, plugin=cap?.Plugins?.ArcanexoUpdater;
 if(!cap?.isNativePlatform?.() || cap.getPlatform?.()!=="android" || !plugin)return;
 const parent=document.querySelector(".settings-card");
 if(!parent||parent.querySelector("#arcanexo-updater"))return;
 const panel=document.createElement("section");panel.id="arcanexo-updater";panel.className="settings-group";
 panel.innerHTML='<h3 class="settings-group-title">Atualização do jogo</h3><p class="update-status" role="status" aria-live="polite">Confira se existe uma versão nova.</p><div class="update-actions"><button type="button" class="ui-btn ui-btn--brass update-check">Verificar atualização</button><button type="button" class="ui-btn ui-btn--primary update-next" hidden></button></div>';
 parent.appendChild(panel);
 const status=panel.querySelector(".update-status"),check=panel.querySelector(".update-check"),next=panel.querySelector(".update-next");
 let state="idle",offer=null;
 const setBusy=v=>{check.disabled=v;next.disabled=v;};
 const error=e=>{status.textContent=e?.message||"Não foi possível concluir a atualização.";};
 check.onclick=async()=>{
   setBusy(true);next.hidden=true;state="idle";offer=null;status.textContent="Verificando versão...";
   try{const result=await plugin.check();offer=result;if(!result.available){status.textContent="Seu jogo já está atualizado.";return;}
     status.textContent="Versão "+result.version+" disponível ("+Math.ceil(result.bytes/1048576)+" MB).";
     state="download";next.textContent="Baixar atualização";next.hidden=false;
   }catch(e){error(e);}finally{setBusy(false);}
 };
 next.onclick=async()=>{
   if(state==="download"){
     if(!confirm("Baixar Arcanexo "+offer.version+"? O arquivo tem aproximadamente "+Math.ceil(offer.bytes/1048576)+" MB."))return;
     setBusy(true);status.textContent="Baixando e verificando assinatura... Isso pode levar alguns minutos.";
     let progressListener=null;
     try{if(typeof plugin.addListener==="function")progressListener=await plugin.addListener("downloadProgress",p=>{
         const percentage=p.total>0?Math.min(100,Math.floor(100*p.bytes/p.total)):0;
         status.textContent="Baixando atualização: "+percentage+"%.";
       });
       await plugin.download();state="install";next.textContent="Instalar atualização";status.textContent="Download verificado. A instalação precisará da sua confirmação no Android.";}
     catch(e){error(e);state="idle";next.hidden=true;}finally{await progressListener?.remove?.();setBusy(false);}
   }else if(state==="install"){
     setBusy(true);
     try{const result=await plugin.install();
       if(result.permissionRequired){
         status.textContent="Permita a instalação por este app nas configurações e volte para tocar em Instalar atualização.";
         if(confirm("O Android precisa da sua permissão para instalar atualizações pelo Arcanexo. Abrir as configurações?"))await plugin.openInstallSettings();
       }else if(result.started)status.textContent="Confirme a atualização na tela do Android.";
     }catch(e){error(e);}finally{setBusy(false);}
   }
 };
}
mountAndroidUpdater();
