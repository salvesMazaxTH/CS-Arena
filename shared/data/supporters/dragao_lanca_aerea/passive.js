import { withDescriptionParts } from '../../../ui/descriptionText.js';

const ATTACK_SKILLS = new Set(['aerial_lance_dive', 'terminal_puncture']);

const passive = {
  key: 'predator_momentum',
  name: 'Ritmo do Predador',
  hookScope: { onActionResolved: 'actionSource' },

  onActionResolved({ owner, actionSource, skill, context }) {
    if (actionSource !== owner || !ATTACK_SKILLS.has(skill?.key)) return;
    const turn = context?.currentTurn;
    owner.runtime ??= {};
    if (owner.runtime.skyLanceMomentumTurn === turn) return;
    owner.runtime.skyLanceMomentumTurn = turn;

    const gained = owner.addMomentum({ amount: 5 });
    if(gained>0) context?.registerResourceChange?.({target:owner,amount:gained,sourceId:owner.id});
    return {
      log: {
        en: gained > 0 ? `The Lança-Aérea's dive earns its team ${gained} Momentum.` : 'Its team is already at the Momentum limit.',
        pt: gained > 0 ? `O mergulho do Lança-Aérea gera ${gained} de Momentum para sua equipe.` : 'Sua equipe já está no limite de Momentum.',
      },
    };
  },
};

withDescriptionParts(
  passive,
  {
    en: 'Every clean dive carries the momentum of the hunt back to the flock.',
    pt: 'Cada mergulho certeiro devolve à ninhada o impulso da caçada.',
  },
  {
    en: 'Once per turn, after this card resolves Aerial Lance Dive or Terminal Puncture, its team gains 5 Momentum, up to the team limit.',
    pt: 'Uma vez por turno, depois que esta carta resolver Mergulho Lança-Aérea ou Perfuração Terminal, sua equipe ganha 5 de Momentum, até o limite da equipe.',
  },
);

export default passive;
