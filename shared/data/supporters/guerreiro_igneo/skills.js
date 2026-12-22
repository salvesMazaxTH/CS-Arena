import { attack } from '../kit_helpers.js';
import { applyDescriptionParts } from '../../../ui/descriptionText.js';
const conquest=attack('conquest_strike','Golpe de Conquista',110,2);
conquest.description+=' Se derrotar o alvo, marca 1 ponto adicional.';
const original=conquest.resolve;
conquest.resolve=function(args) { const result=original.call(this,args); const hits=Array.isArray(result)?result:[result]; if(hits.some(hit=>hit?.targetId===args.targets[0].id&&hit.killed)) args.context.registerScore({amount:1,scoringSlot:args.user.team-1,reason:'conquest_strike',sourceId:args.user.id});return result; };
const skills = [attack('flaming_slash','Corte Flamejante',75,1,{status:'burning',duration:1,element:'fire',hitVfx:'slash',hitVfxPalette:'fire'}),conquest];

applyDescriptionParts(skills, {
  flaming_slash: { flavor: { en: 'The warrior draws a burning line through the enemy and leaves embers in the wound.', pt: 'O guerreiro abre um corte em brasa no inimigo e deixa fagulhas na ferida.' }, mechanics: { en: 'Deals physical damage equal to 75% of Attack. On a connected hit, applies Burning for 1 turn.', pt: 'Causa dano físico igual a 75% do Ataque. Se acertar, aplica Queimando por 1 turno.' } },
  conquest_strike: { flavor: { en: 'The warrior presses the assault until the enemy has nowhere left to stand.', pt: 'O guerreiro mantém o avanço até não restar espaço para o inimigo.' }, mechanics: { en: 'Deals physical damage equal to 110% of Attack. If this skill defeats its target, score 1 additional point.', pt: 'Causa dano físico igual a 110% do Ataque. Se esta habilidade derrotar o alvo, marque 1 ponto adicional.' } },
});

export default skills;
