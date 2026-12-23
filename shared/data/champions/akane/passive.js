import { withDescriptionParts } from "../../../ui/descriptionText.js";
import { formatChampionName } from "../../../ui/formatters.js";

const akanePassive = {
  key: "violet_severance",
  name: "Violet Severance",

  piercingPercentage: 35,
  minDefense: 100,

  description() {
    return {
      en: `Akane studies her opponent's armor. When she attacks a target with at least <b>${this.minDefense}</b> base <b>Defense</b>, her hit is always a <b>critical hit</b> and ignores <b>${this.piercingPercentage}%</b> of that target's <b>Defense</b>. Against targets below that threshold, she uses her normal <b>Critical</b> chance.`,
      pt: `Akane estuda a armadura do oponente. Quando ataca um alvo com pelo menos <b>${this.minDefense}</b> de <b>Defesa</b> base, seu golpe é sempre um <b>acerto crítico</b> e ignora <b>${this.piercingPercentage}%</b> da <b>Defesa</b> do alvo. Contra alvos abaixo desse limite, ela usa sua chance normal de <b>Crítico</b>.`,
    };
  },

  hookScope: {
    onBeforeDmgDealing: "attacker",
    onActionResolved: "actionSource",
  },

  onActionResolved({ owner, actionSource, skill }) {
    if (actionSource !== owner || skill?.key !== "violet_onslaught") return;

    owner.runtime ??= {};
    const energy = Math.max(0, Number(owner.runtime.cardEnergy) || 0);
    const discarded = Math.min(1, energy);
    if (discarded === 0) return;

    owner.runtime.cardEnergy = energy - discarded;
    return {
      log: {
        en: `${formatChampionName(owner)} discards ${discarded} Energy after resolving <b>Violet Onslaught</b>.`,
        pt: `${formatChampionName(owner)} descarta ${discarded} de Energia após resolver <b>Violet Onslaught</b>.`,
      },
    };
  },

  onBeforeDmgDealing({ crit, defender }) {
    const targetBaseDefense = Number(defender?.baseDefense ?? defender?.Defense) || 0;
    if (targetBaseDefense < this.minDefense) return {};

    return {
      crit: { ...(crit ?? {}), didCrit: true, forced: true },
      mode: "piercing",
      piercingPercentage: this.piercingPercentage,
    };
  },
};

withDescriptionParts(akanePassive, {"en": "Akane studies her opponent's armor.", "pt": "Akane estuda a armadura do oponente."}, function(){return {en:`Against a target with at least ${this.minDefense} base Defense, her hit is always critical and ignores ${this.piercingPercentage}% of Defense. Otherwise uses normal Critical chance.`,pt:`Contra um alvo com pelo menos ${this.minDefense} de Defesa base, seu golpe sempre é crítico e ignora ${this.piercingPercentage}% da Defesa. Caso contrário, usa a chance normal de Crítico.`};});
export default akanePassive;
