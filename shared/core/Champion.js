// Import status effect methods
import {
  applyStatusEffect,
  getActionBlockingHardCCEffects,
  getHardCCActionDenial,
  hasStatusEffect,
  getStatusEffect,
  getStatusEffectData,
  getStatusEffects,
  isActionBlockedByHardCC,
  removeStatusEffect,
  stripStatusEffects,
  purgeExpiredStatusEffects,
} from "./championStatus.js";

// Import combat methods
import {
  roundToFive,
  addShield,
  breakShields,
  _checkAndConsumeShieldBlock,
  applyTaunt,
  isTauntedBy,
  applyDamageReduction,
  getTotalDamageReduction,
  applyStatModifier,
  buffStat,
  debuffStat,
  modifyStat,
  modifyHP,
  takeDamage,
  wouldBeLethal,
  heal,
  removeStatModifiers,
  removeStatReductions,
  purgeExpiredStatModifiers,
  purgeExpiredHookEffects,
  removeHookEffects,
  addHookEffect,
  addDamageModifier,
  describeDamageModifier,
  purgeExpiredModifiers,
  getDamageModifiers,
} from "./championCombat.js";

// Import UI methods
import {
  renderChampion,
  updateChampionUI,
  syncChampionActionStateUI,
  destroyChampion,
} from "./championUI.js";

import { formatChampionName } from "../ui/formatters.js";
import { resolveElementalStatusImmunity } from "../engine/combat/statusEffectImmunity.js";

export class Champion {
  constructor(data = {}) {
    const {
      identity = {},
      stats = {},
      combat = {},
      runtime = {},
      matchStats = {},
    } = data;

    // IDENTIDADE
    this.id = identity.id;
    this.name = identity.name;
    this.portrait = identity.portrait;
    this.team = identity.team;
    this.combatSlot = Number.isInteger(identity.combatSlot)
      ? identity.combatSlot
      : null;
    this.classKey = identity.classKey ?? null;
    this.domains = Array.isArray(identity.domains)?[...identity.domains]:[];
    this.species = Array.isArray(identity.species)
      ? Array.from(identity.species)
      : [];
    this.elementalAffinities = Array.from(identity.elementalAffinities);
    this.entityType = identity.entityType ?? "champion";

    // STATS
    // Stats atuais
    this.HP = stats.HP;
    this.maxHP = stats.HP;
    this.Attack = stats.Attack;
    this.Defense = stats.Defense;
    this.Speed = stats.Speed;
    this.Evasion = stats.Evasion ?? 0;
    this.Critical = stats.Critical ?? 0;
    this.LifeSteal = stats.LifeSteal ?? 0;
    // Base Stats (ESSENCIAL)
    this.baseHP = stats.HP;
    this.baseAttack = stats.Attack;
    this.baseDefense = stats.Defense;
    this.baseSpeed = stats.Speed;
    this.baseEvasion = stats.Evasion ?? 0;
    this.baseCritical = stats.Critical ?? 0;
    this.baseLifeSteal = stats.LifeSteal ?? 0;

    this.momentumMax = 100;
    this.momentum = 0;
    this.momentumPeak = 0;

    this.initializeResources(stats);

    // COMBATE
    this.skills = combat.skills;
    this.passive = combat.passive || null;
    this.damageModifiers = [];
    this.statModifiers = [];
    this.tauntEffects = [];
    this.damageReductionModifiers = [];
    this.statusEffects = new Map();
    this.alive = true;
    this.hasActedThisTurn = false;

    // RUNTIME
    this.runtime = this.buildRuntime(runtime);

    // MATCH STATS (backend authoritative)
    this.matchStats = this.buildMatchStats(matchStats);
    // The same counters split by the championKey on the field when each one
    // landed, so every form a champion takes gets its own analytics row.
    this.matchStatsByForm = {};
  }

  static fromBaseData(baseData, id, team, { combatSlot = null } = {}) {
    const champ = new Champion({
      identity: {
        id,
        name: baseData.name,
        portrait: baseData.portrait,
        team,
        combatSlot,
        entityType: baseData.entityType,
        classKey: baseData.classKey,
        domains: baseData.domains,
        species: baseData.species || [],
        elementalAffinities: baseData.elementalAffinities || [],
      },

      stats: {
        HP: baseData.HP,
        Attack: baseData.Attack,
        Defense: baseData.Defense,
        Speed: baseData.Speed,
        Evasion: baseData.Evasion,
        Critical: baseData.Critical,
        LifeSteal: baseData.LifeSteal,
        momentum: baseData.momentum,
        momentumMax: baseData.momentumMax,
      },

      combat: {
        skills: baseData.skills.map((s) => ({ ...s })),
        passive: baseData.passive,
      },
    });

    champ.runtime ??= {};
    champ.runtime.hookEffects ??= [];

    // Lets a champion definition seed runtime state that must exist from the
    // very first turn (e.g. Zyrelle's starting ammo), rather than only
    // appearing once some skill or onTurnStart hook first touches it.
    if (baseData.initialRuntime) {
      Object.assign(champ.runtime, baseData.initialRuntime);
    }

    if (champ.elementalAffinities?.length) {
      champ.runtime.hookEffects.push({
        type: "buff",
        key: "elemental_affinity_immunity",
        group: "system",

        hookScope: {
          onStatusEffectIncoming: "target",
        },

        onStatusEffectIncoming({ target, statusEffect }) {
          const immunity = resolveElementalStatusImmunity({
            target,
            statusEffect,
          });

          if (immunity) {
            return {
              cancel: true,
              message: {
                en: `${formatChampionName(target)} is immune to <b>${statusEffect.name}</b>!`,
                pt: `${formatChampionName(target)} é imune a <b>${statusEffect.namePt ?? statusEffect.name}</b>!`,
              },
            };
          }
        },
      });
    }

    return champ;
  }

  // Método para serializar o estado do campeão
  serialize() {
    return {
      id: this.id,
      championKey:
        this.championKey ??
        (typeof this.id === "string" && this.id.includes("-")
          ? this.id.split("-")[0]
          : this.name),

      team: this.team,
      combatSlot: this.combatSlot,

      name: this.name,
      portrait: this.portrait,
      entityType: this.entityType,
      classKey: this.classKey,
      domains: [...this.domains],
      species: Array.isArray(this.species) ? [...this.species] : [],

      passive: {
        name: this.passive?.name ?? null,
        description: (() => {
          const d = this.passive?.description;
          if (!d) return "";
          return typeof d === "function"
            ? d.call(this.passive, this)
            : String(d);
        })(),
      },

      HP: this.HP,
      maxHP: this.maxHP,
      Attack: this.Attack,
      Defense: this.Defense,
      Speed: this.Speed,
      Evasion: this.Evasion,
      Critical: this.Critical,
      LifeSteal: this.LifeSteal,
      momentum: this.momentum,
      momentumMax: this.momentumMax,
      momentumPeak: this.momentumPeak,
      matchStats: this.getMatchStatsSnapshot(),

      ...this.serializeVisualState(),

      actionBlockedByHardCC: this.isActionBlockedByHardCC(),

      // Modifiers as plain data, for the buff/debuff arrows and the
      // portrait overlay's modifier breakdown.
      statModifiers: (this.statModifiers || []).map((m) => ({
        amount: m.amount,
        percentAmount: m.percentAmount ?? null,
        statName: m.statName,
        isPermanent: m.isPermanent,
        expiresAtTurn: m.expiresAtTurn,
        statusKey: m.statusKey ?? null,
        origin: m.origin ?? null,
      })),
      damageModifiers: (this.damageModifiers || []).map((m) =>
        describeDamageModifier(this, m),
      ),
      damageReductionModifiers: (this.damageReductionModifiers || []).map(
        (m) => ({
          amount: m.amount,
          type: m.type,
          source: m.source,
          expiresAtTurn: m.expiresAtTurn,
          origin: m.origin ?? null,
        }),
      ),

      // Taunt effects for UI indicator (provocação)
      tauntEffects: (this.tauntEffects || []).map((t) => ({
        taunterId: t.taunterId,
        expiresAtTurn: t.expiresAtTurn,
      })),
    };
  }

  // The slice every state VFX and status indicator reads. Visual events carry
  // it so the client can render a champion the instant an event changes it.
  serializeVisualState() {
    const runtime = { ...this.runtime };
    const hooks = Array.isArray(this.runtime?.hookEffects)
      ? this.runtime.hookEffects
      : [];

    delete runtime.hookEffects;
    delete runtime.currentContext;

    for (const key of Object.keys(runtime)) {
      const value = runtime[key];
      if (typeof value === "function") {
        delete runtime[key];
      } else if (Array.isArray(value)) {
        // Visual event snapshots must be immutable. In particular, shields are
        // registered by the damage event before reactive after-hooks run; if
        // this array stays aliased to runtime.shields, a later addShield() or
        // shield consumption rewrites the already-emitted damage snapshot and
        // makes the client render a future shield too early.
        try {
          runtime[key] = JSON.parse(JSON.stringify(value));
        } catch {
          delete runtime[key];
        }
      } else if (value !== null && typeof value === "object") {
        try {
          runtime[key] = JSON.parse(JSON.stringify(value));
        } catch {
          delete runtime[key];
        }
      }
    }

    // A fully absorbed shield stays in runtime.shields at amount 0 until the
    // next turn's decay prunes it (some skills still read it as "had a shield").
    // It is already gone as far as any viewer is concerned, so never ship it:
    // otherwise every later event snapshot redraws the shield bubble.
    if (Array.isArray(runtime.shields)) {
      runtime.shields = runtime.shields.filter((shield) => shield?.amount > 0);
    }

    const statusEffects = Array.from(this.statusEffects.entries()).map(
      ([key, value]) => {
        const safeValue = { ...value };

        // Raw metadata may hold live champion/context references.
        delete safeValue.metadata;

        if (safeValue.source && typeof safeValue.source === "object") {
          safeValue.source = {
            id: safeValue.source.id,
            name: safeValue.source.name,
          };
        }

        for (const k of Object.keys(safeValue)) {
          if (typeof safeValue[k] === "function") delete safeValue[k];
        }

        return [key, safeValue];
      },
    );

    return {
      id: this.id,
      team: this.team,
      runtime,
      statusEffects,
      // Never serialize hook functions or full hook objects.
      runtimeHookEffectData: hooks
        .filter((effect) => typeof effect?.key === "string")
        .map((effect) => ({
          key: effect.key.toLowerCase(),
          type: effect.type ?? null,
          stacks: effect.stacks ?? 0,
          expiresAtTurn: effect.expiresAtTurn ?? null,
        })),
    };
  }

  // ===============================
  // ======== MOMENTUM CORE ========
  // ===============================

  getResourceState() {
    return {
      type: "momentum",
      currentKey: "momentum",
      current: this.momentum,
      max: this.momentumMax,
    };
  }

  initializeResources(stats = {}) {
    const { momentum = 0 } = stats;

    this.momentum = Math.max(
      0,
      Math.min(this.momentumMax, Math.round(momentum)),
    );
    this.momentumPeak = Math.max(this.momentumPeak || 0, this.momentum);
  }

  // Operações públicas
  getSkillCost(skill) {
    if (!skill) return 0;
    if (this.runtime?.cardBattle) {
      if (["basic_strike", "basic_shot", "total_block", "claim"].includes(skill.key)) return 0;
      return Number.isInteger(skill.energyCost) && skill.energyCost >= 0 ? skill.energyCost : Infinity;
    }
    if (skill.isUltimate !== true) return 0;
    // A skill may ramp its own cost per use; otherwise the flat momentumCost stands.
    const cost =
      typeof skill.getMomentumCost === "function"
        ? skill.getMomentumCost(this)
        : skill.momentumCost;
    if (!Number.isInteger(cost) || cost <= 0) return 0;
    return cost;
  }

  addMomentum(input) {
    const amount = typeof input === "object" ? input.amount : Number(input);
    if (!Number.isInteger(amount) || amount <= 0) return 0;

    return this._applyMomentumDelta(amount);
  }

  spendMomentum(cost) {
    const amount = Math.abs(Number(cost) || 0);
    if (this.momentum < amount) return 0;

    return this._applyMomentumDelta(-amount);
  }

  // Núcleo interno
  _applyMomentumDelta(delta) {
    /* console.log(
      "APPLY DELTA",
      this.name,
      "instance:",
      this.id,
      "delta:",
      delta,
      "antes:",
      this.momentum,
    );
    */
    if (!Number.isInteger(delta) || delta === 0) return 0;

    const next = Math.max(0, Math.min(this.momentumMax, this.momentum + delta));
    const applied = next - this.momentum;

    this.momentum = next;
    this.momentumPeak = Math.max(this.momentumPeak || 0, this.momentum);
    return applied;
  }

  // ===============================
  // ======== RUNTIME ========
  // ===============================

  buildRuntime(runtime = {}) {
    return {
      ...runtime,
      shields: Array.isArray(runtime?.shields) ? runtime.shields : [],
      resourceRegenMultiplier: Number.isFinite(runtime?.resourceRegenMultiplier)
        ? runtime.resourceRegenMultiplier
        : 1,
      resourceRegenFlatBonus: Number.isFinite(runtime?.resourceRegenFlatBonus)
        ? runtime.resourceRegenFlatBonus
        : 0,
    };
  }

  // ===============================
  // ======== MATCH STATS ==========
  // ===============================

  buildMatchStats(matchStats = {}) {
    return {
      damage: Number(matchStats.damage) || 0,
      healingReceived: Number(matchStats.healingReceived) || 0,
      healingDone: Number(matchStats.healingDone) || 0,
      rawTaken: Number(matchStats.rawTaken) || 0,
      damageMitigated: Number(matchStats.damageMitigated) || 0,
      points: Number(matchStats.points) || 0,
    };
  }

  getMatchStatsSnapshot() {
    return {
      damage: Number(this.matchStats?.damage) || 0,
      healingReceived: Number(this.matchStats?.healingReceived) || 0,
      healingDone: Number(this.matchStats?.healingDone) || 0,
      rawTaken: Number(this.matchStats?.rawTaken) || 0,
      damageMitigated: Number(this.matchStats?.damageMitigated) || 0,
      points: Number(this.matchStats?.points) || 0,
    };
  }

  resetMatchStats() {
    this.matchStats = this.buildMatchStats();
    this.matchStatsByForm = {};
  }

  // Opens the ledger row of the form now on the field, so a form that never
  // scores still counts as having taken the field.
  openMatchStatsForm() {
    this.matchStatsByForm[this.championKey] ??= this.buildMatchStats();
  }

  getMatchStatsByForm() {
    return Object.entries(this.matchStatsByForm).map(
      ([championKey, matchStats]) => ({
        championKey,
        matchStats: this.buildMatchStats(matchStats),
      }),
    );
  }

  addMatchStat(field, value) {
    const amount = Math.max(0, Number(value) || 0);
    this.matchStats[field] += amount;
    this.openMatchStatsForm();
    this.matchStatsByForm[this.championKey][field] += amount;
  }

  addDamageDealt(value) {
    this.addMatchStat("damage", value);
  }

  addHealingReceived(value) {
    this.addMatchStat("healingReceived", value);
  }

  addHealingDone(value) {
    this.addMatchStat("healingDone", value);
  }

  addRawDamageTaken(value) {
    this.addMatchStat("rawTaken", value);
  }

  addDamageMitigated(value) {
    this.addMatchStat("damageMitigated", value);
  }

  addPointsScored(value) {
    this.addMatchStat("points", value);
  }

  // ===============================
  // ======== STATUS EFFECTS (Delegated) ========
  // ===============================

  applyStatusEffect(
    statusEffectKey,
    duration,
    context,
    metadata = {},
    stackCount = 1,
  ) {
    return applyStatusEffect(
      this,
      statusEffectKey,
      duration,
      context,
      metadata,
      stackCount,
    );
  }

  hasStatusEffect(statusEffectKey) {
    return hasStatusEffect(this, statusEffectKey);
  }

  getStatusEffectData(statusEffectKey) {
    return getStatusEffectData(this, statusEffectKey);
  }

  getStatusEffect(statusEffectKey) {
    return getStatusEffect(this, statusEffectKey);
  }

  getStatusEffects(options = {}) {
    return getStatusEffects(this, options);
  }

  getActionBlockingHardCCEffects() {
    return getActionBlockingHardCCEffects(this);
  }

  getHardCCActionDenial() {
    return getHardCCActionDenial(this);
  }

  isActionBlockedByHardCC() {
    return isActionBlockedByHardCC(this);
  }

  removeStatusEffect(statusEffectKey) {
    return removeStatusEffect(this, statusEffectKey);
  }

  stripStatusEffects(options) {
    return stripStatusEffects(this, options);
  }

  addHookEffect(hookEffect, context) {
    return addHookEffect(this, hookEffect, context);
  }

  purgeExpiredStatusEffects(currentTurn, context) {
    return purgeExpiredStatusEffects(this, currentTurn, context);
  }

  // ===============================
  // ======== ACTION MARKING ========
  // ===============================

  markActionTaken() {
    this.hasActedThisTurn = true;
  }

  resetActionStatus() {
    this.hasActedThisTurn = false;
    this.syncActionStateUI();
  }

  // ===============================
  // ======== COMBAT (Delegated) ====
  // ===============================

  roundToFive(x) {
    return roundToFive(x);
  }

  modifyStat(config = {}) {
    return modifyStat(this, config);
  }

  applyStatModifier(config = {}) {
    return applyStatModifier(this, config);
  }

  buffStat(config = {}) {
    return buffStat(this, config);
  }

  debuffStat(config = {}) {
    return debuffStat(this, config);
  }

  modifyHP(amount, config = {}) {
    return modifyHP(this, amount, config);
  }

  _checkAndConsumeShieldBlock(context, damageType) {
    return _checkAndConsumeShieldBlock(this, context, damageType);
  }

  addShield(amount, decayPerTurn = 0, context, type = "regular", extra = {}) {
    return addShield(this, amount, decayPerTurn, context, type, extra);
  }

  breakShields(amount, options) {
    return breakShields(this, amount, options);
  }

  wouldBeLethal(damage, mode) {
    return wouldBeLethal(this, damage, mode);
  }

  applyTaunt(taunterId, duration, context) {
    return applyTaunt(this, taunterId, duration, context);
  }

  isTauntedBy(taunterId) {
    return isTauntedBy(this, taunterId);
  }

  applyDamageReduction(config) {
    if (typeof config !== "object") {
      throw new Error(`[applyDamageReduction] config inválido: ${config}`);
    }
    return applyDamageReduction(this, config);
  }

  getTotalDamageReduction(currentTurn) {
    return getTotalDamageReduction(this, currentTurn);
  }

  removeStatModifiers(modifiers) {
    return removeStatModifiers(this, modifiers);
  }

  removeStatReductions() {
    return removeStatReductions(this);
  }

  purgeExpiredStatModifiers(currentTurn) {
    return purgeExpiredStatModifiers(this, currentTurn);
  }

  purgeExpiredHookEffects(currentTurn) {
    return purgeExpiredHookEffects(this, currentTurn);
  }

  removeHookEffects(predicate) {
    return removeHookEffects(this, predicate);
  }

  takeDamage(amount, context, mode) {
    return takeDamage(this, amount, context, mode);
  }

  heal(amount) {
    return heal(this, amount);
  }

  addDamageModifier(mod) {
    return addDamageModifier(this, mod);
  }

  purgeExpiredModifiers(currentTurn) {
    return purgeExpiredModifiers(this, currentTurn);
  }

  getDamageModifiers() {
    return getDamageModifiers(this);
  }

  // ===============================
  // ======== UI (Delegated) ========
  // ===============================

  render(container, handlers = {}) {
    return renderChampion(this, container, handlers);
  }

  updateUI(context) {
    return updateChampionUI(this, context);
  }

  syncActionStateUI() {
    return syncChampionActionStateUI(this);
  }

  destroy() {
    return destroyChampion(this);
  }
}
