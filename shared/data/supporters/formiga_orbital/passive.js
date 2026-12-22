import { withDescriptionParts } from '../../../ui/descriptionText.js';

const passive = {
  key: 'microgravity_feint',
  name: 'Finta de Microgravidade',
  hookScope: { onActionResolved: 'actionSource' },
  onActionResolved({ owner, actionSource, skill, context }) {
    if (!owner.alive || actionSource !== owner || skill?.key !== 'basic_strike') return;
    const turn = context?.currentTurn;
    owner.runtime ??= {};
    if (owner.runtime.microgravityFeintTurn === turn) return;
    owner.runtime.microgravityFeintTurn = turn;
    owner.modifyStat({ statName: 'Evasion', amount: 25, duration: 1, context, statModifierSrc: owner });
  },
};

withDescriptionParts(
  passive,
  {
    en: 'The ant never stays on the same trajectory after striking.',
    pt: 'Depois de atacar, a formiga nunca permanece na mesma trajetória.',
  },
  {
    en: 'Once per turn, after this card resolves Basic Strike, gain 25% Evasion until the end of the turn.',
    pt: 'Uma vez por turno, depois que esta carta resolve Basic Strike, ganha 25% de Esquiva até o fim do turno.',
  },
);

export default passive;
