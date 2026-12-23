import { withDescriptionParts } from '../../../ui/descriptionText.js';

const DRACONIC_SPECIES = new Set(['dragonoid', 'dragon', 'primordial dragon']);

const passive = {
  key: 'draconic_welcome',
  name: 'Acolhida da Ninhada',
  onChampionAdded({ owner, champion, context }) {
    if (owner===champion || owner.team!==champion.team || !owner.alive || !champion?.species?.some(species => DRACONIC_SPECIES.has(species))) return;
    const turn = context.currentTurn;
    if (owner.runtime.dragonoidShieldTurn === turn) return;
    owner.runtime.dragonoidShieldTurn = turn;
    champion.addShield(15, 8, context, 'regular', { source: { id: owner.id, name: owner.name } });
    return `concede 15 de Escudo a ${champion.name}`;
  },
};

withDescriptionParts(passive,
  { en: 'The hatchling wraps its kin in a brief veil of warm scales as they join the field.', pt: 'O filhote envolve sua linhagem em um breve manto de escamas aquecidas quando ela chega ao campo.' },
  { en: 'Once per turn, when another Dragon or Dragonoid enters your field, it gains 15 Shield. This Shield decays by 8 per turn.', pt: 'Uma vez por turno, quando outro Dragão ou Dragonoide entra em campo, ele recebe 15 de Escudo. Esse Escudo decai 8 por turno.' },
);

export default passive;
