import { withDescriptionParts } from '../../../ui/descriptionText.js';

const passive = {key:'coral_reef',name:'Recife Protetor',onChampionAdded({owner,champion,context}) { if(owner===champion||owner.team!==champion.team||!owner.alive)return;const turn=context.currentTurn;if(owner.runtime.reefTurn===turn)return;owner.runtime.reefTurn=turn;owner.addShield(20,10,context,'regular',{source:{id:owner.id,name:owner.name}}); }};

withDescriptionParts(passive,
  { en: 'The reef closes around the Sentinel whenever a new ally joins the field.', pt: 'O recife se fecha ao redor da Sentinela quando um novo aliado entra em campo.' },
  { en: 'Once per turn, when another ally enters the field, gain 20 Shield. This Shield decays by 10 per turn.', pt: 'Uma vez por turno, quando outro aliado entra em campo, ganhe 20 de Escudo. Esse Escudo decai 10 por turno.' },
);

export default passive;
