import { bonusPassive, guardPassive } from '../kit_helpers.js';
import { withDescriptionParts } from '../../../ui/descriptionText.js';

const passive = bonusPassive('venom_interest','Juros Venenosos','',15,(_u,t)=>t.hasStatusEffect('poisoned'));

withDescriptionParts(passive,
  { en: 'Poison turns every opening into another debt the Naja can collect.', pt: 'O veneno transforma cada brecha em mais uma dívida que a Naja pode cobrar.' },
  { en: 'Your attacks deal 15 bonus damage to Poisoned enemies.', pt: 'Seus ataques causam 15 de dano bônus contra inimigos Envenenados.' },
);

export default passive;
