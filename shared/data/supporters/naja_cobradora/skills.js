import { attack } from '../kit_helpers.js';
import { effectConnected } from '../../../engine/combat/effectApplication.js';
import { applyDescriptionParts } from '../../../ui/descriptionText.js';
const collection=attack('debt_collection','Cobrança Cruel',90,2);
collection.description+=' Se o alvo estiver Envenenado e o golpe acertar, ganhe 5 de Momentum.';
const original=collection.resolve;
collection.resolve=function(args) {const poisoned=args.targets[0].hasStatusEffect('poisoned');const result=original.call(this,args);const hits=Array.isArray(result)?result:[result];if(poisoned&&effectConnected(hits[0],'poisoned')) args.user.momentum+=5;return result;};
const skills = [attack('toxic_fang','Presa Tóxica',65,1,{status:'poisoned',stacks:1,hitVfx:'bite',hitVfxPalette:'poison'}),collection];

applyDescriptionParts(skills, {
  toxic_fang: { flavor: { en: 'The Naja strikes once and leaves a venomous debt in its target.', pt: 'A Naja ataca uma vez e deixa uma dívida venenosa no alvo.' }, mechanics: { en: 'Deals physical damage equal to 65% of Attack. On a connected hit, applies 1 stack of Poisoned.', pt: 'Causa dano físico igual a 65% do Ataque. Se acertar, aplica 1 acúmulo de Envenenado.' } },
  debt_collection: { flavor: { en: 'The Naja collects what the poison has already promised.', pt: 'A Naja cobra aquilo que o veneno já prometeu.' }, mechanics: { en: 'Deals physical damage equal to 90% of Attack. If the target is Poisoned and the hit connects, gain 5 Momentum.', pt: 'Causa dano físico igual a 90% do Ataque. Se o alvo estiver Envenenado e o golpe acertar, ganhe 5 de Momentum.' } },
});

export default skills;
