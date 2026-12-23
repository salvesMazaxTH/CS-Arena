import { DamageEvent } from '../../../engine/combat/DamageEvent.js';
import { applyDescriptionParts } from '../../../ui/descriptionText.js';

const aerialDive = {
  key: 'aerial_lance_dive',
  name: 'Mergulho Lança-Aérea',
  energyCost: 1,
  bf: 85,
  priority: 0,
  contact: true,
  damageMode: 'standard',
  targetSpec: ['enemy'],
  resolve({ user, targets, context = {} }) {
    const [enemy] = targets;
    const result = new DamageEvent({
      baseDamage: user.Attack * this.bf / 100,
      attacker: user,
      defender: enemy,
      skill: this,
      type: 'physical',
      context,
      allChampions: context.allChampions,
    }).execute();
    const hit = Array.isArray(result) ? result[0] : result;
    if (enemy?.alive && hit?.landed) {
      enemy.modifyStat({ statName: 'Speed', amount: -10, duration: 1, context, statModifierSrc: user });
    }
    return result;
  },
};

const terminalPuncture = {
  key: 'terminal_puncture',
  name: 'Perfuração Terminal',
  energyCost: 2,
  bf: 95,
  priority: 0,
  contact: true,
  damageMode: 'piercing',
  piercingPercentage: 25,
  targetSpec: ['enemy'],
  resolve({ user, targets, context = {} }) {
    const [enemy] = targets;
    return new DamageEvent({
      baseDamage: user.Attack * this.bf / 100,
      mode: DamageEvent.Modes.PIERCING,
      piercingPercentage: this.piercingPercentage,
      attacker: user,
      defender: enemy,
      skill: this,
      type: 'physical',
      context,
      allChampions: context.allChampions,
    }).execute();
  },
};

const skills = [aerialDive, terminalPuncture];

applyDescriptionParts(skills, {
  aerial_lance_dive: {
    flavor: {
      en: 'The dragon folds its narrow wings and drops like a living spear, scraping speed from its prey as it passes.',
      pt: 'O dragão recolhe as asas estreitas e cai como uma lança viva, tirando velocidade da presa ao passar.',
    },
    mechanics: {
      en: 'Requires 1 Energy. Deals physical damage equal to 85% of Attack to one enemy. If the hit connects, reduce its Speed by 10 for 1 turn.',
      pt: 'Requer 1 Energia. Causa dano físico igual a 85% do Ataque a um inimigo. Se acertar, reduz em 10 a Velocidade dele por 1 turno.',
    },
  },
  terminal_puncture: {
    flavor: {
      en: 'Its lance-shaped skull drives through the opening with enough force to pierce stone.',
      pt: 'A cabeça em forma de lança atravessa a abertura com força suficiente para perfurar pedra.',
    },
    mechanics: {
      en: 'Requires 2 Energy. Deals physical damage equal to 95% of Attack to one enemy, ignoring 25% of its Defense.',
      pt: 'Requer 2 Energias. Causa dano físico igual a 95% do Ataque a um inimigo, ignorando 25% da Defesa dele.',
    },
  },
});

export default skills;
