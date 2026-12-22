import { heal, shield } from '../kit_helpers.js';
import { applyDescriptionParts } from '../../../ui/descriptionText.js';
const skills = [heal('coral_regen','Regeneração Coral',25,1), shield('coral_bulwark','Abrigo do Recife',40,2)];
applyDescriptionParts(skills, {
  coral_regen: { flavor: { en: 'Life stirs beneath the coral and mends a nearby ally.', pt: 'A vida desperta sob o coral e recompõe um aliado próximo.' }, mechanics: { en: 'Restore 25 HP to a chosen ally.', pt: 'Restaura 25 HP do aliado escolhido.' } },
  coral_bulwark: { flavor: { en: 'The reef folds around an ally and catches the force of incoming blows.', pt: 'O recife se fecha ao redor de um aliado e amortece os golpes que chegam.' }, mechanics: { en: 'Give a chosen ally 40 Shield. This Shield decays by 10 per turn.', pt: 'Concede 40 de Escudo ao aliado escolhido. Esse Escudo decai 10 por turno.' } },
});
export default skills;
