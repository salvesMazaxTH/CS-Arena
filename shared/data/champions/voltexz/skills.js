import { DamageEvent } from "../../../engine/combat/DamageEvent.js";
import { applyDescriptionParts } from "../../../ui/descriptionText.js";
import { SkillHits } from "../../../engine/combat/SkillHits.js";
import { effectConnected } from "../../../engine/combat/effectApplication.js";
import { formatChampionName } from "../../../ui/formatters.js";
import totalBlock from "../generic/totalBlock.js";
import unstableOvercharge from "./passive.js";
import { deriveContext } from "../../../engine/combat/deriveContext.js";

const editMode = false; // Enable to test Voltexz's recoil (deals 999 to herself).

// A fixed cut of the base damage a skill dispatched comes straight back on
// Voltexz as Absolute recoil, the moment the skill goes out — never dodged,
// never scaled by what the target absorbs. Depth 1 keeps it a nested event so it
// cannot recoil off itself.
function applyOverchargeRecoil({ user, baseDamage, context }) {
  const recoilDamage = editMode
    ? 999
    : Math.floor((baseDamage * unstableOvercharge.recoilPercent) / 100);
  if (recoilDamage <= 0) return [];

  context.registerDialog({
    message: {
      en: `${formatChampionName(user)} is torn by her own current — <b>Unstable Overcharge</b>.`,
      pt: `${formatChampionName(user)} é dilacerada pela própria corrente — <b>Unstable Overcharge</b>.`,
    },
    sourceId: user.id,
    targetId: user.id,
  });

  const result = SkillHits.run(unstableOvercharge, "recoil", {
    user,
    target: user,
    baseDamage: recoilDamage,
    context: deriveContext(context, { damageDepth: 1 }),
  });

  const entries = Array.isArray(result) ? result : [result];
  const userName = formatChampionName(user);

  return [
    ...entries,
    {
      log: {
        en: `${userName} takes ${entries[0].totalDamage} Absolute recoil damage from <b>${unstableOvercharge.name}</b>.\nfinal HP of ${userName}: ${entries[0].finalHP}/${user.maxHP}`,
        pt: `${userName} sofre ${entries[0].totalDamage} de dano Absoluto de recuo de <b>${unstableOvercharge.name}</b>.\nHP final de ${userName}: ${entries[0].finalHP}/${user.maxHP}`,
      },
    },
  ];
}

const voltexzSkills = [
  // ========================
  // Total Block (global)
  // ========================
  totalBlock,

  // ========================
  // Special Skills
  // ========================

  {
    key: "twin_lightnings",
    energyCost: 2,    name: "Twin Lightnings",

    bf: 45,
    contact: false,
    damageMode: "standard",
    priority: 0,
    element: "lightning",

    description() {
      return {
        en: `Voltexz fires a bolt of lightning from each hand at once, dealing <b>Lightning</b> magical damage to two chosen targets or to the same target twice.`,
        pt: `Voltexz dispara um raio de cada mão ao mesmo tempo, causando dano mágico de <b>Relâmpago</b> em dois alvos escolhidos ou duas vezes no mesmo alvo.`,
      };
    },

    targetSpec: [{ type: "enemy" }, { type: "enemy" }],

    resolve({ user, targets, context = {} }) {
      const [primary, secondary] = targets;

      const baseDamage = (user.Attack * this.bf) / 100;
      const results = [];
      let dispatchedBase = 0;

      if (primary) {
        const primaryResult = new DamageEvent({
          baseDamage,
          attacker: user,
          defender: primary,
          skill: this,
          type: "magical",
          context,
          allChampions: context?.allChampions,
        }).execute();

        const primaryResults = Array.isArray(primaryResult)
          ? primaryResult
          : [primaryResult];

        results.push(...primaryResults);
        dispatchedBase += baseDamage;
      }

      if (secondary) {
        const secondaryResult = new DamageEvent({
          baseDamage,
          attacker: user,
          defender: secondary,
          skill: this,
          type: "magical",
          context,
          allChampions: context?.allChampions,
        }).execute();

        const secondaryResults = Array.isArray(secondaryResult)
          ? secondaryResult
          : [secondaryResult];

        results.push(...secondaryResults);
        dispatchedBase += baseDamage;
      }

      results.push(
        ...applyOverchargeRecoil({ user, baseDamage: dispatchedBase, context }),
      );

      return results;
    },
  },

  {
    key: "static_shock",
    energyCost: 2,    name: "Static Shock",

    bf: 20,
    paralyzeDuration: 2,
    conductorEnergyGain: 1,

    contact: false,
    damageMode: "standard",
    priority: 1,
    element: "lightning",

    description() {
      return {
        en: `Voltexz discharges a crackling surge of electricity into the target, dealing damage and leaving them <b>Paralyzed</b> for <b>${this.paralyzeDuration}</b> turn(s).`,
        pt: `Voltexz descarrega uma onda crepitante de eletricidade no alvo, causando dano e deixando-o <b>Paralisado</b> por <b>${this.paralyzeDuration}</b> turno(s).`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;
      // Snapshot before the hit: a mark created by this same attack cannot
      // qualify, and a consumed mark is no longer present after resolution.
      const wasConductor = enemy.hasStatusEffect("conductor");

      const baseDamage = (user.Attack * this.bf) / 100;
      const results = [];

      const damageResult = new DamageEvent({
        baseDamage,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "magical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      const damageArray = Array.isArray(damageResult)
        ? damageResult
        : [damageResult];

      results.push(...damageArray);

      const mainDamage = damageArray[0];

      // Its log is handled by the status effect system.
      if (effectConnected(mainDamage, "paralyzed")) {
        enemy.applyStatusEffect("paralyzed", this.paralyzeDuration, context);
      }

      if (wasConductor && mainDamage?.landed && user.alive && user.runtime?.cardBattle) {
        user.runtime.cardEnergy = Math.max(0, Number(user.runtime.cardEnergy) || 0) + this.conductorEnergyGain;
        const message = {
          en: formatChampionName(user) + " absorbs the charge: +1 Energy!",
          pt: formatChampionName(user) + " absorve a carga: +1 Energia!",
        };
        context.registerDialog({ message, sourceId: user.id, targetId: user.id, timing: "post", duration: 1000 });
        results.push({ log: message });
      }

      results.push(...applyOverchargeRecoil({ user, baseDamage, context }));

      return results;
    },
  },

  {
    key: "cataclysmic_discharge",
    energyCost: 4,    name: "Cataclysmic Discharge",

    bf: 185,

    contact: false,
    damageMode: "standard",

    isUltimate: true,
    momentumCost: 55,
    priority: 0,
    element: "lightning",

    description() {
      return {
        en: `Voltexz stops holding the current back and lets all of it go at once, burying the chosen target under a cataclysmic discharge of <b>Lightning</b> magical damage.`,
        pt: `Voltexz para de segurar a corrente e libera tudo de uma vez, soterrando o alvo escolhido sob uma descarga cataclísmica de dano mágico de <b>Relâmpago</b>.`,
      };
    },

    targetSpec: ["enemy"],

    resolve({ user, targets, context = {} }) {
      const [enemy] = targets;

      const baseDamage = (user.Attack * this.bf) / 100;
      const results = [];

      const damageResult = new DamageEvent({
        baseDamage,
        attacker: user,
        defender: enemy,
        skill: this,
        type: "magical",
        context,
        allChampions: context?.allChampions,
      }).execute();

      const damageResults = Array.isArray(damageResult)
        ? damageResult
        : [damageResult];

      results.push(...damageResults);

      results.push(...applyOverchargeRecoil({ user, baseDamage, context }));
      // Energy thresholds are not a payment; this ultimate alone burns up to
      // two attached Energy after its own damage and recoil have resolved.
      user.runtime ??= {};
      const energy=Math.max(0,Number(user.runtime.cardEnergy)||0);
      const discarded=Math.min(2,energy);
      if(discarded>0){
        user.runtime.cardEnergy=energy-discarded;
        results.push({log:{
          en: `${formatChampionName(user)} discards ${discarded} Energy after resolving <b>Cataclysmic Discharge</b>.`,
          pt: `${formatChampionName(user)} descarta ${discarded} de Energia após resolver <b>Cataclysmic Discharge</b>.`
        }});
      }

      return results;
    },
  },
];

applyDescriptionParts(voltexzSkills, {
  twin_lightnings: {
    flavor: { en: "Voltexz splits one storm into two bolts and sends them wherever she chooses.", pt: "Voltexz divide uma tempestade em dois raios e os envia aos alvos que escolher." },
    mechanics: { en: "Deals two separate hits of magical Lightning damage, each equal to 45% of Attack. Choose one or two enemies; both hits may target the same enemy.", pt: "Causa dois acertos separados de dano mágico de Relâmpago, cada um igual a 45% do Ataque. Escolha um ou dois inimigos; os dois acertos podem atingir o mesmo alvo." },
  },
  static_shock: {
    flavor: { en: "A crackling pulse locks the chosen foe in place.", pt: "Uma descarga crepitante paralisa o inimigo escolhido." },
    mechanics() { return { en: `Deals magical Lightning damage equal to ${this.bf}% of Attack. If the hit connects, applies Paralyzed for ${this.paralyzeDuration} turns. If the enemy was already a Conductor, Voltexz gains ${this.conductorEnergyGain} additional Energy for free.`, pt: `Causa dano mágico de Relâmpago igual a ${this.bf}% do Ataque. Se acertar, aplica Paralisado por ${this.paralyzeDuration} turnos. Se o inimigo já era Condutor, Voltexz ganha ${this.conductorEnergyGain} de Energia adicional gratuitamente.` }; },
  },
  cataclysmic_discharge: {
    flavor: { en: "Voltexz releases the storm she has been holding back in one catastrophic strike.", pt: "Voltexz solta, num único golpe catastrófico, a tempestade que vinha contendo." },
    mechanics() { return { en: `Deals magical Lightning damage equal to ${this.bf}% of Attack to the chosen enemy. After it resolves, Voltexz discards up to 2 of her remaining Energy.`, pt: `Causa dano mágico de Relâmpago igual a ${this.bf}% do Ataque ao inimigo escolhido. Depois da resolução, Voltexz descarta até 2 Energias restantes.` }; },
  },
});

export default voltexzSkills;
