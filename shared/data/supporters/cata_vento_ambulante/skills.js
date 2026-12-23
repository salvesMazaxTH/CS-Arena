import { attack } from '../kit_helpers.js';
import { applyDescriptionParts } from '../../../ui/descriptionText.js';
const skills = [attack('gust_strike','Rajada',80,1,{contact:false,hitVfx:'wind_gust',hitVfxPalette:'air'}), {key:'favorable_current',name:'Corrente Favorável',priority:2,energyCost:2,targetSpec:[{type:'select:ally',excludesSelf:true}],description:'Prepare 1 Energia em outro aliado sem gastar Momentum.',resolve({user,targets,context}) { const ally=targets[0]; if(!ally || ally===user || !ally.alive || ally.team!==user.team) return; ally.runtime.cardEnergy=(ally.runtime.cardEnergy??0)+1;  return {log:{pt:`${user.name} prepara 1 Energia em ${ally.name}.`}}; }}];
applyDescriptionParts(skills, {
  gust_strike: { flavor: { en: 'The wandering vane catches a gust and turns it into a quick ranged strike.', pt: 'O cata-vento captura uma rajada e a transforma num disparo rápido.' }, mechanics: { en: 'Deals physical damage equal to 80% of Attack to the chosen enemy.', pt: 'Causa dano físico igual a 80% do Ataque ao inimigo escolhido.' } },
  favorable_current: { flavor: { en: 'A favorable wind carries a spark of energy to an ally.', pt: 'Um vento favorável leva uma fagulha de energia até um aliado.' }, mechanics: { en: 'Prepare 1 Energy on another ally. Requires 2 Energy and does not spend Momentum.', pt: 'Prepara 1 Energia em outro aliado. Requer 2 Energias e não gasta Momentum.' } },
});
export default skills;
