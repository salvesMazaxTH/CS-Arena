import { withDescriptionParts } from '../../../ui/descriptionText.js';

const passive = {key:'favorable_winds',name:'Bons Ventos',
 onChampionAdded({owner,champion,context}) { if(owner===champion||owner.team!==champion.team||!owner.alive)return; const turn=context.currentTurn;if(owner.runtime.windEntryTurn===turn)return;owner.runtime.windEntryTurn=turn;owner.momentum+=5;return 'ganha 5 de Momentum'; },
 onTurnEnd({owner,context}) { if(!owner.alive||owner.momentum<15)return;owner.modifyStat({statName:'Attack',amount:10,isPermanent:true,context});owner.modifyHP(20,{affectMax:true,isPermanent:true,context}); }};

withDescriptionParts(passive,
  { en: 'The traveling vane turns each new arrival into a tailwind and gathers strength as the match goes on.', pt: 'O cata-vento transforma cada nova chegada em vento favorável e ganha força conforme a partida avança.' },
  { en: 'Once per turn, when another ally enters the field, gain 5 Momentum. At the end of each turn, if you have at least 15 Momentum, permanently gain 10 Attack and 20 Max HP; also restore 20 HP.', pt: 'Uma vez por turno, quando outro aliado entra em campo, ganhe 5 de Momentum. No fim de cada turno, se tiver ao menos 15 de Momentum, ganhe permanentemente 10 de Ataque e 20 de Vida máxima; também recupere 20 de Vida.' },
);

export default passive;
