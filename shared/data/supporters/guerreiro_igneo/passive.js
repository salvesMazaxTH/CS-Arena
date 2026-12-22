import { withDescriptionParts } from '../../../ui/descriptionText.js';

const passive = {key:'burning_advance',name:'Avanço Ardente',onChampionAdded({owner,champion,context}) { if(owner===champion||owner.team!==champion.team||!owner.alive)return;const turn=context.currentTurn;if(owner.runtime.advanceTurn===turn)return;owner.runtime.advanceTurn=turn;owner.modifyStat({statName:'Attack',amount:15,duration:2,context:{currentTurn:turn}}); }};

withDescriptionParts(passive,
  { en: 'A fresh ally gives the warrior another opening to drive forward.', pt: 'A chegada de um aliado abre para o guerreiro uma nova oportunidade de avançar.' },
  { en: 'Once per turn, when another ally enters the field, gain 15 Attack through the end of the next turn.', pt: 'Uma vez por turno, quando outro aliado entra em campo, ganhe 15 de Ataque até o fim do próximo turno.' },
);

export default passive;
