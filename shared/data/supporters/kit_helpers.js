import { DamageEvent } from '../../engine/combat/DamageEvent.js';
import { HealEvent } from '../../engine/combat/HealEvent.js';
import { effectConnected } from '../../engine/combat/effectApplication.js';

export function attack(key, name, scale, energyCost, {status, stacks = 1, duration, conditionalBonus = 0, condition, contact = true, element, hitVfx, hitVfxPalette} = {}) {
  const details = status === 'poisoned' ? ` Se acertar, aplica ${stacks} acúmulo(s) de Envenenado.` : status === 'burning' ? ` Se acertar, aplica Queimando por ${duration} turno(s).` : '';
  const extra = conditionalBonus ? ` Causa +${conditionalBonus} de dano bônus contra alvos Envenenados.` : '';
  return {key, name, bf: scale, energyCost, contact, damageMode: 'standard', targetSpec: ['enemy'],
    ...(element ? {element} : {}), ...(hitVfx ? {hitVfx} : {}), ...(hitVfxPalette ? {hitVfxPalette} : {}),
    description: `Causa dano físico.${details}${extra}`,
    resolve({user, targets, context = {}}) {
      const enemy = targets[0];
      const result = new DamageEvent({baseDamage: user.Attack * scale / 100, bonusDamage: condition?.(enemy) ? conditionalBonus : 0, attacker: user, defender: enemy, skill: this, type: 'physical', context, allChampions: context.allChampions}).execute();
      const hits = Array.isArray(result) ? result : [result];
      if (status && enemy?.alive && effectConnected(hits[0], status)) enemy.applyStatusEffect(status, duration, context, {sourceId:user.id}, stacks);
      return result;
    }};
}
export function shield(key, name, amount, energyCost) {
  return {key,name,energyCost,priority:2,targetSpec:['select:ally'],description:`Concede ${amount} de Escudo a um aliado; o Escudo decai 10 por turno.`,
    resolve({user,targets,context}) { targets[0].addShield(amount,10,context,'regular',{source:{id:user.id,name:user.name}}); return {log:{pt:`${user.name} protege ${targets[0].name} com ${amount} de Escudo.`}}; }};
}
export function heal(key, name, amount, energyCost, self = false) {
  return {key,name,energyCost,priority:2,targetSpec:[self?'self':'select:ally'],description:`Cura ${amount} de Vida ${self?'de si':'de um aliado'}.`,
    resolve({user,targets,context = {}}) { const target=self?user:targets[0]; const healed=new HealEvent({target,amount,context,source:user,allChampions:context.allChampions}).execute(); return {log:{pt:`${user.name} cura ${target.name} em ${healed} de Vida.`}}; }};
}
export function bonusPassive(key,name,description,bonus,condition) {
  return {key,name,description,hookScope:{onBeforeDmgDealing:'attacker'},onBeforeDmgDealing({attacker,owner,defender}) { if(attacker===owner && defender && condition(owner,defender)) return {bonusDamage:bonus}; }};
}
export function guardPassive(key,name,description,reduction) {
  return {key,name,description,hookScope:{onBeforeDmgTaking:'defender'},onBeforeDmgTaking({owner,defender,damage}) { if(defender===owner && damage>0) return {damage:damage*(1-reduction/100)}; }};
}
