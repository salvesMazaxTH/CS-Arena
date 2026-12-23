import { formatChampionName } from "../../ui/formatters.js";
import { getHardCCActionDenial } from "../../core/championStatus.js";
import { emitCombatEvent } from "./combatEvents.js";
import { SpawnProtection } from "./spawnProtection.js";
import { Nothingness } from "./nothingness.js";
import { energyCost, currentEnergy, ROTATION_ACTION_KEY, ROTATION_PRIORITY } from "../match/CardBattleState.js";
import { CLAIM_ACTION_KEY, CARD_CLAIM_PRIORITY, getClaimPoints } from "./claim.js";
import { snapshotChampions } from "./snapshotChampions.js";
import { TargetFilter } from "./targetFilter.js";
import { getBlindMiss } from "../../data/statusEffects/blind.js";
import { splitByStacks } from "../../core/stackLifetime.js";
import { scaleGenericMomentumGain } from "./momentumSlowdown.js";

export const BASE_MOMENTUM_REGEN = 6;
export const MOMENTUM_REGEN_PER_TURN = 3;
export const MAX_MOMENTUM_REGEN = 24;

// The start-of-turn regen climbs with the turn number, so the opening turns stay
// slow and ultimates only become affordable once the match has developed.
export function getGlobalMomentumRegen(turn) {
  const t = Math.max(1, Math.floor(Number(turn) || 1));
  return Math.min(
    MAX_MOMENTUM_REGEN,
    BASE_MOMENTUM_REGEN + MOMENTUM_REGEN_PER_TURN * (t - 1),
  );
}

// Zero damage (pure heal/buff) keeps a floor of 1 Momentum, below the Light tier.
function getMomentumFromDamageDealt(totalDamage) {
  const d = Math.max(0, Math.floor(Number(totalDamage) || 0));
  if (d === 0) return 1;
  if (d <= 44) return 2; // Light
  if (d <= 184) return 4; // Medium
  return 6; // Very high
}

function getMomentumFromDamageTaken(totalDamage) {
  const d = Math.max(0, Math.floor(Number(totalDamage) || 0));
  if (d <= 44) return 1; // Light
  if (d <= 184) return 3; // Medium
  return 7; // Very high — rewards surviving a big hit more than dealing one.
}

export class TurnResolver {
  constructor(match, editMode, options = {}) {
    this.match = match;
    this.combat = match.combat;
    this.editMode = editMode ?? {};
    this.mutationHandler =
      typeof options?.mutationHandler === "function"
        ? options.mutationHandler
        : null;
  }

  // ============================================================
  //  TURN RESOLUTION (entry point)
  // ============================================================

  resolveTurn() {
    const actionResults = [];
    // Switch logic is disabled: kept only for shape compatibility with the server.
    const switchResults = [];
    let actionOrder = 0;

    const turnExecutionMap = new Map(); // championId -> executionIndex

    // Nobody can act any more and the order has not been read yet, so this is
    // the only window where hidden state may settle without leaking.
    const lockContext = this.createBaseContext({ sourceId: null });
    lockContext.registerHookLogs(
      emitCombatEvent(
        "onActionsLocked",
        {
          pendingActions: this.combat.pendingActions,
          context: lockContext,
        },
        this.combat.activeChampions,
        { players: this.match.players },
      ),
    );

    while (this.combat.pendingActions.length > 0) {
      const actions = this.combat.pendingActions;

      actions.sort((a, b) => {
        const pA = a.getPriority(this.match);
        const pB = b.getPriority(this.match);
        if (pA !== pB) return pB - pA;

        const sA = a.getSpeed(this.match);
        const sB = b.getSpeed(this.match);
        if (sA !== sB) return sB - sA;

        return Math.random() - 0.5; // random tiebreak for actions with equal priority and speed
      });

      const action = actions.shift(); // remove the next action

      // Switch logic is disabled.
      // if (action.type === "switch") {
      //   const switchResult = this.executeSwitch(action);
      //   if (switchResult) switchResults.push(switchResult);
      //   continue;
      // }

      // registers the execution position
      action.executionIndex = actionOrder++;

      const user = this.combat.activeChampions.get(action.userId);

      if (!user) {
        // The Momentum is only spent inside executeSkillAction, so an actor who
        // left the field before its turn came up has nothing to refund.
        const gone = this.combat.getChampion(action.userId);
        if(action.skillKey===ROTATION_ACTION_KEY&&gone)this.match.cardBattle?.cancelRotation(gone.team,action.userId);
        actionResults.push({
          executed: false,
          reason: "inactive",
          user,
          action,
          logMessage: gone
            ? {
                en: `${formatChampionName(gone)} is no longer on the field, and their action is lost.`,
                pt: `${formatChampionName(gone)} não está mais em campo, e sua ação é perdida.`,
              }
            : {
                en: `Unknown champion's action ignored (not active).`,
                pt: `Ação de campeão desconhecido ignorada (não está ativo).`,
              },
        });
        continue;
      }

      turnExecutionMap.set(user.id, action.executionIndex);

      const context = this.createBaseContext({ sourceId: user.id });
      context.executionIndex = action.executionIndex;
      context.turnExecutionMap = turnExecutionMap;

      const result = this.executeSkillAction(action, turnExecutionMap, context);

      if(action.skillKey===ROTATION_ACTION_KEY&&!result.executed)this.match.cardBattle?.cancelRotation(user.team,user.id);
      const scorePayload = this.applyScoreResults(result?.results);
      if (scorePayload) result.scorePayload = scorePayload;

      actionResults.push(result);

      const repeat = result?.repeatActionRequest;
      actionOrder = this.handleRepeatAction(
        repeat,
        action,
        actionOrder,
        actionResults,
        turnExecutionMap,
      );

      for (const recalled of Nothingness.processRuptures(this.combat, context)) {
        context.registerDialog({
          message: recalled.log,
          sourceId: recalled.champion.id,
          targetId: recalled.champion.id,
        });
      }
    }

    const deathContext = this.createBaseContext({ sourceId: null });
    const deathResults = this.processChampionDeaths(deathContext);

    return {
      actionResults,
      deathResults,
      switchResults,
      deathContext,
      lockContext,
    };
  }

  /** Banks every score entry a resolved context registered; null if it had none. */
  applyScoreResults(results) {
    // A hook may return several score entries as an array (e.g. a gain for
    // one side and the matching deduction for the other).
    const scoreResults = (results || [])
      .flat()
      .filter((entry) => entry?.type === "score");
    if (scoreResults.length === 0) return null;

    for (const scoreResult of scoreResults) {
      this.match.addPointForSlot(scoreResult.scoringSlot, scoreResult.amount);

      const scoringChamp = this.combat.activeChampions.get(
        scoreResult.sourceId,
      );
      if (scoringChamp?.team - 1 === scoreResult.scoringSlot) {
        scoringChamp.addPointsScored(scoreResult.amount);
      }
    }

    return this.match.getScorePayload();
  }

  // ============================================================
  //  SWITCH EXECUTION (DISABLED)
  // ============================================================

  // executeSwitch(action) {
  //   const outId = action.championToSwitchOutId ?? action.userId;
  //   if (outId) {
  //     const champion = this.combat.activeChampions.get(outId);
  //     if (champion) {
  //       action.switchedOutChampion = champion; // passed to the server for bookkeeping (bench, slot, effects)
  //       this.combat.activeChampions.delete(outId);
  //     }
  //   }
  //   return action;
  // }

  // ============================================================
  //  REPEAT ACTION HANDLING (Passives)
  // ============================================================

  handleRepeatAction(
    repeat,
    baseAction,
    actionOrder,
    actionResults,
    turnExecutionMap,
  ) {
    if (!repeat?.userId || !repeat?.skillKey) return actionOrder;

    const repeatAction = {
      userId: repeat.userId,
      skillKey: repeat.skillKey,
      targetIds: repeat.targetIds ?? {},
      priority: Number.isFinite(repeat.priority)
        ? repeat.priority
        : (baseAction.priority ?? 0),
      speed: Number.isFinite(repeat.speed)
        ? repeat.speed
        : (baseAction.speed ?? 0),
      turn: baseAction.turn,
      momentumCost: 0,
      type: "followUp",
    };

    repeatAction.executionIndex = actionOrder++;

    const repeatContext = this.createBaseContext({
      sourceId: repeat.userId,
    });

    repeatContext.executionIndex = repeatAction.executionIndex;
    repeatContext.turnExecutionMap = turnExecutionMap;
    repeatContext.isPassiveRepeat = true;

    const repeatResult = this.executeSkillAction(
      repeatAction,
      turnExecutionMap,
      repeatContext,
    );

    actionResults.push(repeatResult);
    return actionOrder;
  }

  // ============================================================
  //  DEATH PROCESSING
  // ============================================================

  // Re-swept until stable, because a death hook may kill someone the pass
  // already walked over — the sisters' shared bond does exactly that.
  processChampionDeaths(context = null) {
    const results = [];
    let removedAny = true;

    while (removedAny) {
      removedAny = false;

      for (const champ of this.combat.activeChampions.values()) {
        if (champ.alive) continue;

        const result = this.match.removeChampionFromGame(champ.id);
        if (result) results.push(result);
        removedAny = true;

        if (context && !champ.runtime?.leavesNoDeath) {
          // The dead champion is already out of activeChampions, so it is
          // appended explicitly: passives that react to their OWN death (such
          // as Jeff's revival) must still be reached, and it is the only hook
          // that fires for deaths that never went through a DamageEvent.
          const hookResults = emitCombatEvent(
            "onChampionDeath",
            { deadChampion: champ, context },
            [...this.combat.activeChampions.values(), champ],
          );

          context.registerHookLogs(hookResults);
        }
      }
    }

    // Death hooks queue mutations on this context too, and no action owns it.
    if (context) this.processImmediateChampionMutations(context);

    return results;
  }

  // ============================================================
  //  SINGLE ACTION EXECUTION
  // ============================================================

  executeSkillAction(action, turnExecutionMap, context) {
    // console.log("[EXECUTE SKILL ACTION] [TARGETS]", action);

    const user = this.combat.activeChampions.get(action.userId);

    // 1. validate existence / alive
    const isInactive = !user || !user.alive;
    if (isInactive) {
      const userName = user ? formatChampionName(user) : "unknown champion";
      return {
        executed: false,
        reason: "inactive",
        user,
        action,
        logMessage: {
          en: `${userName}'s action ignored (not active).`,
          pt: `A ação de ${userName} foi ignorada (fora de campo).`,
        },
      };
    }

    // 2. validate action (hooks)
    const denial = this.canExecuteAction(user, action, context);
    if (denial?.denied) {
      // Stale / forged actions for arrivals do not represent a real attempted hit.
      if (denial.reason === "takingTheField") return { executed: false, reason: "denied", denial, user, action };
      context.registerDialog({
        message: denial.message || {
          en: `${formatChampionName(user)} cannot act.`,
          pt: `${formatChampionName(user)} não pode agir.`,
        },
        sourceId: user.id,
        damageDepth: context.damageDepth ?? 0,
      });

      return {
        executed: false,
        reason: "denied",
        denial,
        user,
        action,
      };
    }

    if(action.skillKey===ROTATION_ACTION_KEY&&this.match.cardBattle){
      const rotation=this.match.cardBattle.resolveRotation(user.team,user.id);
      if(!rotation){return {executed:false,reason:"rotation_unavailable",user,action,logMessage:{en:"Rotation failed; no card or Momentum spent.",pt:"Revezamento indisponível; nenhuma carta ou Momentum gasto."}};}
      const skill={key:ROTATION_ACTION_KEY,name:"Revezamento",priority:ROTATION_PRIORITY};
      const message={en:`${formatChampionName(user)} retreated to the bottom of the deck. ${formatChampionName(rotation.incoming)} enters the field.`,pt:`${formatChampionName(user)} recuou para o fundo do baralho. ${formatChampionName(rotation.incoming)} entra em campo.`};
      context.registerDialog({message,sourceId:user.id,targetId:null});
      context._intermediateSnapshot=snapshotChampions(this.combat.activeChampions);
      return {executed:true,user,skill,context,action,rotation,results:[{log:message}]};
    }

    if (action?.skillKey === CLAIM_ACTION_KEY) {
      return this.executeClaimAction(user, action, turnExecutionMap, context);
    }

    // 3. validate skill
    const skill = user.skills.find((s) => s.key === action.skillKey);
    if (!skill) {
      return {
        executed: false,
        reason: "skill_not_found",
        user,
        action,
        logMessage: {
          en: `Error: Skill ${action.skillKey} not found for ${formatChampionName(user)}.`,
          pt: `Erro: habilidade ${action.skillKey} não encontrada para ${formatChampionName(user)}.`,
        },
      };
    }

    if (this.match.cardBattle && !this.editMode.freeCostSkills && currentEnergy(user) < energyCost(skill)) {
      return {executed:false, reason:"insufficient_energy", user, action,
        logMessage:{en:"Not enough Energy.",pt:"Energia insuficiente."}};
    }

    // 4. resolve targets
    const roleTargets = this.resolveSkillTargets(user, skill, action, context);

    // (game design) If targetless skills should NOT consume the resource,
    // move the resource consumption to after the !roleTargets check.
    // Otherwise, keep it here so it consumes even without a target.

    // 5. Capture the CLAIM value BEFORE the Momentum is spent.
    // Some skills may use this value as a reference.
    context.preActionClaimPoints = getClaimPoints(user, context.currentTurn);

    // 6. Now, consume the resource
    if (!this.match.cardBattle && action.momentumCost > 0 && !this.editMode.freeCostSkills) {
      this.applyResourceChange({
        target: user,
        amount: -action.momentumCost,
        context,
        sourceId: user.id,
      });
    }

    // console.log("STEP 1 - TARGETS:", roleTargets);
    if (!roleTargets) {
      let hidden = null;
      for (const id of Object.values(action?.targetIds ?? {})) {
        const chosen = this.combat.activeChampions.get(id);
        if (
          chosen?.alive &&
          user.team !== chosen.team &&
          TargetFilter.hiddenFromAttacker(user, chosen)
        ) {
          hidden = chosen;
          break;
        }
      }

      const message = hidden
        ? {
            en: `${formatChampionName(user)} reaches for ${formatChampionName(hidden)}, but cannot find them.`,
            pt: `${formatChampionName(user)} procura por ${formatChampionName(hidden)}, mas não há ninguém ali.`,
          }
        : {
            en: `${formatChampionName(user)} used <b>${skill.name}</b>, but found no target.`,
            pt: `${formatChampionName(user)} usou <b>${skill.name}</b>, mas não encontrou alvo.`,
          };

      context.registerDialog({
        message,
        sourceId: user.id,
        damageDepth: context.damageDepth ?? 0,
      });

      this.registerSkillUsageInTurn(user, skill, {});

      context._intermediateSnapshot = snapshotChampions(
        this.combat.activeChampions,
      );

      return {
        executed: true,
        user,
        skill,
        context,
        action,
        results: [{ log: message, noTargets: true }],
      };
    }

    const targetsArray = Object.values(roleTargets);
    // console.log("STEP 2 - TARGETS ARRAY:", targetsArray);

    // Blind resolves here, after targets are known: a Blinded champion aiming
    // one shot at one player-picked target can miss outright. The turn (and any
    // Momentum already spent above) is gone.
    const blindMiss = getBlindMiss(user, skill, targetsArray, context);
    if (blindMiss) {
      context.registerDialog({
        message: blindMiss.message,
        sourceId: user.id,
        damageDepth: context.damageDepth ?? 0,
      });

      this.registerSkillUsageInTurn(user, skill, roleTargets);

      // A skill may keep part of itself when Blind wastes the shot (e.g. a transformation).
      const missed = skill.onBlindMiss?.({ user, context, resolver: this });
      const missResults = Array.isArray(missed) ? missed : missed ? [missed] : [];
      missResults.push(...this.processImmediateChampionMutations(context));

      context._intermediateSnapshot = snapshotChampions(
        this.combat.activeChampions,
      );

      return {
        executed: true,
        user,
        skill,
        context,
        action,
        results: [{ log: blindMiss.message, blindMissed: true }, ...missResults],
      };
    }


    const skillResults = this.performSkillExecution(
      user,
      skill,
      targetsArray,
      context,
      action,
    );

    skillResults.push(...this.processImmediateChampionMutations(context));

    // Capture the intermediate snapshot NOW, before the next action mutates the champions

    context._intermediateSnapshot = snapshotChampions(
      this.combat.activeChampions,
    );

    return {
      executed: true,
      user,
      skill,
      context,
      action,
      results: skillResults,
      repeatActionRequest: context.repeatActionRequest || null,
    };
  }

  executeClaimAction(user, action, turnExecutionMap, context) {
    const claimSkill = {
      key: CLAIM_ACTION_KEY,
      name: "CLAIM",
      priority: this.match.cardBattle ? CARD_CLAIM_PRIORITY : 0,
      targetSpec: [],
    };

    context.currentSkill = claimSkill;
    context.actionSource = user;

    this.combat.activeChampions.forEach((champion) => {
      champion.runtime = champion.runtime || {};
      champion.runtime.currentContext = context;
    });

    try {
      const claimPoints = getClaimPoints(user, this.combat.currentTurn);

      this.registerSkillUsageInTurn(user, claimSkill, {});

      const scoringSlot = user.team - 1;
      const awardedClaimPoints = this.match.addPointForSlot(
        scoringSlot,
        claimPoints,
        true,
      );

      // Publishes the authoritative number of points this CLAIM scored, so
      // hooks reacting to it (Aren's Abyssal Depths, Avarion's Miser's Toll)
      // read the value that was actually awarded instead of recomputing it.
      context.preActionClaimPoints = awardedClaimPoints;
      user.addPointsScored(awardedClaimPoints);

      this.applyMomentumFromContext({ user, context });

      const actionResolvedResults = emitCombatEvent(
        "onActionResolved",
        {
          actionSource: user,
          targets: [],
          skill: claimSkill,
          action,
          context,
        },
        this.combat.activeChampions,
      );

      const normalizedActionResolvedResults = Array.isArray(
        actionResolvedResults,
      )
        ? actionResolvedResults
        : actionResolvedResults
          ? [actionResolvedResults]
          : [];

      const mutationResults = this.processImmediateChampionMutations(context);

      context._intermediateSnapshot = snapshotChampions(
        this.combat.activeChampions,
      );

      const registeredResults = context.consumeRegisteredResults();

      return {
        executed: true,
        user,
        skill: claimSkill,
        context,
        action,
        results: [
          {
            log: {
              en: `${formatChampionName(user)} used <b>CLAIM</b> and scored ${claimPoints} point(s).`,
              pt: `${formatChampionName(user)} usou <b>RECLAMAR</b> e marcou ${claimPoints} ponto(s).`,
            },
          },
          ...normalizedActionResolvedResults,
          ...registeredResults,
          ...mutationResults,
        ],
        claimPoints,
        scorePayload: this.match.getScorePayload(),
        scoringSlot,
        scoringTeam: user.team,
      };
    } finally {
      this.combat.activeChampions.forEach((champion) => {
        if (champion.runtime) delete champion.runtime.currentContext;
      });
      delete context.actionSource;
    }
  }

  // ============================================================
  //  IMMEDIATE CHAMPION MUTATIONS
  // ============================================================

  processImmediateChampionMutations(context) {
    const requests = context?.flags?.championMutationRequests;
    if (!Array.isArray(requests) || requests.length === 0) return [];

    const deferredRequests = [];
    const logs = [];

    for (const request of requests) {
      if (!request || typeof request !== "object") continue;

      const shouldApplyImmediately =
        request.timing !== "postTurn" &&
        ["summon", "transform", "swap", "restore", "vanish"].includes(
          request.mode,
        );

      if (!shouldApplyImmediately) {
        deferredRequests.push(request);
        continue;
      }

      if (!this.mutationHandler) {
        deferredRequests.push(request);
        continue;
      }

      const mutated = this.mutationHandler(request, {
        context,
        timing: "immediate",
      });
      if (mutated?.log) logs.push({ log: mutated.log });
    }

    context.flags.championMutationRequests = deferredRequests;
    return logs;
  }

  // ============================================================
  //  ACTION VALIDATION (hooks can deny)
  // ============================================================

  canExecuteAction(user, action, context = null) {
    if (!user || !user.alive) return { denied: true };

    const takingTheField = SpawnProtection.actionDenial(user);
    if (takingTheField) return takingTheField;

    const hardCCDenial = getHardCCActionDenial(user);
    if (hardCCDenial) {
      return hardCCDenial;
    }

    // Find the action's main target (first valid target)
    let mainTarget = null;
    if (action?.targetIds) {
      for (const targetId of Object.values(action.targetIds)) {
        const target = this.combat.activeChampions.get(targetId);
        if (target && target.alive) {
          mainTarget = target;
          break;
        }
      }
    }

    const skill =
      user.skills?.find((s) => s.key === action?.skillKey) ?? null;

    const results = emitCombatEvent(
      "onValidateAction",
      {
        actionSource: user,
        skill,
        target: mainTarget,
        context,
      },
      this.combat.activeChampions,
      {
        players: this.match.players,
      },
    );

    for (const res of results) {
      if (res?.deny) {
        return {
          denied: true,
          message:
            res.message ||
            res.log || {
              en: `${formatChampionName(user)} cannot act.`,
              pt: `${formatChampionName(user)} não pode agir.`,
            },
        };
      }
    }

    if (action?.skillKey === CLAIM_ACTION_KEY) {
      const activeTaunt = user.tauntEffects?.find(
        (effect) => effect.expiresAtTurn > this.combat.currentTurn,
      );

      if (activeTaunt) {
        const taunter = this.combat.activeChampions.get(activeTaunt.taunterId);
        if (taunter?.alive) {
          return {
            denied: true,
            message: {
              en: `${formatChampionName(user)} is taunted and must attack their taunter.`,
              pt: `${formatChampionName(user)} está sob provocação e só pode atacar quem a lançou.`,
            },
          };
        }
      }
    }

    return { denied: false };
  }

  // ============================================================
  //  SKILL EXECUTION
  // ============================================================

  performSkillExecution(user, skill, targets, context, action = null) {
    context.currentSkill = skill;
    context.actionSource = user;
    // Check executionIndex:

    // 2. Inject context into champions
    this.combat.activeChampions.forEach((champion) => {
      champion.runtime = champion.runtime || {};
      champion.runtime.currentContext = context;
    });

    if (!Array.isArray(targets)) {
      throw new Error(
        `[SKILL ERROR] ${skill.name} received targets that are not an array`,
      );
    }

    if (targets.length === 0) {
      throw new Error(`[SKILL ERROR] ${skill.name} received empty targets`);
    }

    for (const t of targets) {
      if (!t || typeof t !== "object" || !t.id) {
        throw new Error(`[SKILL ERROR] ${skill.name} received an invalid target`);
      }
    }

    let result;

    try {
      // 3. Execute skill - passes the resolver (this) decoupled from the context
      result = skill.resolve({
        user,
        targets,
        context,
        resolver: this,
      });
    } finally {
      // 4. Clean up context
      this.combat.activeChampions.forEach((champion) => {
        if (champion.runtime) delete champion.runtime.currentContext;
      });
      delete context.actionSource;
    }

    // 5. Register in the turn history
    this.registerSkillUsageInTurn(user, skill, targets);

    // 6. Normalize result
    const results = Array.isArray(result) ? result : result ? [result] : [];

    this.applyMomentumFromContext({ user, context });

    // 7. onActionResolved hook
    const actionResolvedResults = emitCombatEvent(
      "onActionResolved",
      {
        actionSource: user,
        targets,
        skill,
        action,
        context,
      },
      this.combat.activeChampions,
    );

    const normalizedActionResolvedResults = Array.isArray(actionResolvedResults)
      ? actionResolvedResults
      : actionResolvedResults
        ? [actionResolvedResults]
        : [];

    const registeredResults = context.consumeRegisteredResults();

    return [
      ...results,
      ...normalizedActionResolvedResults,
      ...registeredResults,
    ];
  }

  // ============================================================
  //  SKILL USAGE REGISTRATION FOR THE TURN
  // ============================================================

  registerSkillUsageInTurn(user, skill, targets) {
    this.match.logTurnEvent("skillUsed", {
      championId: user.id,
      championName: user.name,
      skillKey: skill.key,
      skillName: skill.name,
      targetIds: Object.fromEntries(
        Object.entries(targets).map(([k, v]) => [k, v.id]),
      ),
      targetNames: Object.fromEntries(
        Object.entries(targets).map(([k, v]) => [k, v.name]),
      ),
    });

    const turnData = this.match.ensureTurnEntry();

    if (!turnData.skillsUsedThisTurn[user.id]) {
      turnData.skillsUsedThisTurn[user.id] = [];
    }

    turnData.skillsUsedThisTurn[user.id].push(skill.key);
  }

  // ============================================================
  //  POST-ACTION MOMENTUM APPLICATION
  // ============================================================

  applyGlobalMomentumRegen(champion, context) {
    if (this.match.cardBattle || !champion.alive) return;

    const amount = scaleGenericMomentumGain(
      champion,
      getGlobalMomentumRegen(this.combat.currentTurn),
    );
    if (amount <= 0) return;

    this.applyResourceChange({
      target: champion,
      amount,
      context,
      sourceId: champion.id,
      visualPhase: "global_turn_regen",
      visualAfterHooks: true,
      debugLabel: "global_turn_regen",
    });
  }

  applyMomentumFromContext({ user, context }) {
    if (this.match.cardBattle) return; // only the shared turn grant and explicit adapted effects
    const damageEvents = context.visual.damageEvents || [];

    const damageDealtToEnemies = damageEvents.reduce((total, event) => {
      const target = event?.targetId
        ? this.combat.activeChampions.get(event.targetId)
        : null;

      if (!target || target.team === user.team) return total;

      return total + Math.max(0, Number(event.amount) || 0);
    }, 0);

    const userMomentumGain = scaleGenericMomentumGain(
      user,
      getMomentumFromDamageDealt(damageDealtToEnemies),
    );

    if (userMomentumGain > 0) {
      this.applyResourceChange({
        target: user,
        amount: userMomentumGain,
        context,
        sourceId: user.id,
        debugLabel: "damageDealt",
      });
    }

    const damagedTargets = new Map();

    for (const event of damageEvents) {
      if (!event?.targetId) continue;
      if (event.denyMomentumFromDamage) continue;

      const amount = Math.max(0, Number(event.amount) || 0);
      if (amount <= 0) continue;

      damagedTargets.set(
        event.targetId,
        (damagedTargets.get(event.targetId) || 0) + amount,
      );
    }

    for (const [targetId, totalDamageTaken] of damagedTargets.entries()) {
      const target = this.combat.activeChampions.get(targetId);
      if (!target || !target.alive) continue;

      const momentumGain = scaleGenericMomentumGain(
        target,
        getMomentumFromDamageTaken(totalDamageTaken),
      );

      if (momentumGain <= 0) continue;

      this.applyResourceChange({
        target,
        amount: momentumGain,
        context,
        sourceId: user?.id,
        debugLabel: "damageTaken",
      });
    }
  }

  /**
   * Single (backend) entry point for resource changes with hook emission.
   * Orchestrates: State Change (Champion) -> Visual (Context) -> Gameplay Hooks (Emitter).
   */
  applyResourceChange({
    target,
    amount,
    context,
    sourceId,
    emitHooks = true,
    visualPhase = null,
    visualAfterHooks = false,
    debugLabel = null,
    // For a steal, not a cost payment: takes whatever's available instead of failing outright.
    clampToAvailable = false,
  }) {
    const requestedAmount = Number(amount) || 0;
    if (!target || requestedAmount === 0) {
      return { applied: 0, hookResults: [] };
    }

    const beforeMomentum = Number(target.momentum) || 0;
    const sourceChampion = sourceId
      ? this.combat.activeChampions.get(sourceId) || null
      : null;

    const effectiveAmount =
      clampToAvailable && requestedAmount < 0
        ? -Math.min(Math.abs(requestedAmount), beforeMomentum)
        : requestedAmount;

    if (effectiveAmount === 0) {
      return { applied: 0, hookResults: [] };
    }

    // 1. Backend State Change (Champion)
    const applied =
      effectiveAmount > 0
        ? target.addMomentum(effectiveAmount)
        : target.spendMomentum(Math.abs(effectiveAmount));

    const afterMomentum = Number(target.momentum) || 0;

    if (applied === 0) {
      return { applied: 0, hookResults: [] };
    }

    const eventType = applied > 0 ? "onResourceGain" : "onResourceSpend";
    const payloadType = applied > 0 ? "resourceGain" : "resourceSpend";


    const registerVisual = () =>
      context.registerResourceChange({
        target,
        amount: applied,
        sourceId,
        phase: visualPhase,
      });

    if (!visualAfterHooks) {
      // 2. Frontend Visual Registration (Context)
      registerVisual();
    }

    if (!emitHooks) {
      if (visualAfterHooks) registerVisual();
      return { applied, hookResults: [] };
    }

    // 3. Backend Gameplay Logic (Hooks)
    const hookResults = emitCombatEvent(
      eventType,
      {
        target,
        amount: Math.abs(applied),
        context,
        type: payloadType,
        resourceType: "momentum",
        source: this.combat.activeChampions.get(sourceId) || null,
        resolver: this, // Decoupled from the context, passed as a bridge
      },
      this.combat.activeChampions,
    );

    const result = {
      type: payloadType,
      resourceType: "momentum",
      applied,
      targetId: target.id,
      sourceId: sourceId || null,
      hookResults,
    };

    context.registerResult?.(result);

    if (visualAfterHooks) {
      registerVisual();
    }

    return result;
  }

  // ============================================================
  // ============================================================
  //  TARGET RESOLUTION
  // ============================================================

  resolveSkillTargets(user, skill, action, context) {
    context ??= this.createBaseContext({ sourceId: action?.userId });

    const isUnavailable = (c) => !c || !c.alive || SpawnProtection.isActive(c);

    // A planned target that rotated out is not a nullified attack. Re-evaluate
    // legal candidates at execution time, rather than picking during planning.
    const rotatedOut=this.match.cardBattle?.rotatedOut;
    const redirectedRoles=[];
    if(rotatedOut&&action?.targetIds){
      const redirected={...action.targetIds};
      for(const [role,id] of Object.entries(redirected)){
        const team=rotatedOut.get(id);
        if(!team)continue;
        const spec=TargetFilter.specForRole(Array.isArray(skill.targetSpec)?skill.targetSpec:[],role);
        if(!spec)continue;
        const otherIds=new Set(Object.entries(redirected).filter(([key])=>key!==role).map(([,value])=>value));
        const replacement=[...this.combat.activeChampions.values()].filter(c=>c.team===team&&TargetFilter.accepts(spec,user,c)&&(!spec.unique||!otherIds.has(c.id))&&(!skill.otherAllyOnly||c.id!==user.id))
          .sort((a,b)=>a.HP-b.HP||a.HP/Math.max(1,a.maxHP)-b.HP/Math.max(1,b.maxHP)||(a.combatSlot??0)-(b.combatSlot??0))[0];
        if(!replacement)continue;
        redirected[role]=replacement.id;
        redirectedRoles.push({role,id});
      }
      action={...action,targetIds:redirected};
    }
    const taunted = this._resolveTauntTargets(
      user,
      skill,
      action,
      context,
      isUnavailable,
    );
    const forced =
      taunted ?? this._resolveAoETargets(user, skill, isUnavailable);
    const targets =
      forced ?? this._resolveDirectTargets(user, skill, action, isUnavailable);

    for(const {role,id} of redirectedRoles){
      const replacement=targets?.[role];if(!replacement)continue;
      const old=this.combat.getChampion(id);
      const oldName=old?formatChampionName(old):"O alvo escolhido";
      context.registerDialog({message:{pt:`${oldName} não pôde ser alcançado; a ação caiu em ${formatChampionName(replacement)}.`,en:`${old?formatChampionName(old):"The chosen target"} could not be reached; the action fell to ${formatChampionName(replacement)}.`},sourceId:user.id,targetId:replacement.id});
    }

    // The target was aimed only when the player picked it this turn: a direct
    // resolution (not taunt-forced, not area) with a non-self role. Blind and
    // any future redirect/reflect mechanic read this instead of re-deriving it.
    const direct = !taunted && !forced && targets;
    context.targetsFromPlayerInput =
      !!direct && Object.keys(targets).some((role) => role !== "self");

    return targets && Object.keys(targets).length > 0 ? targets : null;
  }

  _resolveTauntTargets(user, skill, action, context, isUnavailable) {
    if (skill.ignoresTaunt) return null;

    const activeTaunt = user.tauntEffects?.find(
      (e) => e.expiresAtTurn > this.combat.currentTurn,
    );

    if (
      !activeTaunt ||
      !action?.targetIds ||
      Object.keys(action.targetIds).length === 0
    )
      return null;
    if (!Array.isArray(skill.targetSpec)) return null;

    const taunter = this.combat.activeChampions.get(activeTaunt.taunterId);
    if (isUnavailable(taunter)) return null;

    const targets = {};
    const redirectionEvents = [];
    let redirected = false;

    skill.targetSpec.forEach((spec, index) => {
      const type = typeof spec === "string" ? spec : spec.type;
      if (type !== "enemy") return;

      const roleKey = index === 0 ? "enemy" : `enemy${index + 1}`;
      const originalId = action.targetIds?.[roleKey];
      if (!originalId) return;

      const original = this.combat.activeChampions.get(originalId);
      if (isUnavailable(original)) return;
      if (spec.unique === true) return;

      targets[roleKey] = taunter;
      redirected = true;
      redirectionEvents.push({
        seq: context.visual.seq++,
        type: "tauntRedirection",
        attackerId: user.id,
        fromTargetId: original.id,
        toTargetId: taunter.id,
      });
    });

    if (!redirected) return null;

    // Fill in roles that weren't redirected with the original targets
    for (const role in action.targetIds) {
      if (!targets[role]) {
        const target = this.combat.activeChampions.get(action.targetIds[role]);
        if (!isUnavailable(target)) targets[role] = target;
      }
    }

    context.visual.redirectionEvents = context.visual.redirectionEvents || [];
    context.visual.redirectionEvents.push(...redirectionEvents);

    return targets;
  }

  _resolveAoETargets(user, skill, isUnavailable) {
    const normalizedSpec = Array.isArray(skill.targetSpec)
      ? skill.targetSpec.map((s) => (typeof s === "string" ? s : s.type))
      : [];

    const hasAll = normalizedSpec.includes("all");
    const hasAllEnemies =
      normalizedSpec.includes("all-enemies") ||
      normalizedSpec.includes("all:enemy");
    const hasAllAllies =
      normalizedSpec.includes("all-allies") ||
      normalizedSpec.includes("all:ally");

    if (!hasAll && !hasAllEnemies && !hasAllAllies) return null;

    const targets = {};

    if (hasAllEnemies || hasAll) {
      Array.from(this.combat.activeChampions.values())
        .filter((c) => c.team !== user.team && !isUnavailable(c))
        .forEach((enemy, i) => {
          targets[i === 0 ? "enemy" : `enemy${i + 1}`] = enemy;
        });
    }

    if (hasAllAllies || hasAll) {
      Array.from(this.combat.activeChampions.values())
        .filter((c) => c.team === user.team && !isUnavailable(c))
        .forEach((ally, i) => {
          targets[i === 0 ? "ally" : `ally${i + 1}`] = ally;
        });
    }

    return targets;
  }

  _resolveDirectTargets(user, skill, action, isUnavailable) {
    if (!action?.targetIds) return null;

    const targetSpec = Array.isArray(skill?.targetSpec) ? skill.targetSpec : [];
    const targets = {};

    for (const role in action.targetIds) {
      const target = this.combat.activeChampions.get(action.targetIds[role]);
      const spec = TargetFilter.specForRole(targetSpec, role);

      if (!spec) {
        console.warn(
          `[TARGETS] ${user.name} sent role "${role}", which ${skill?.name} does not ask for.`,
        );
        continue;
      }

      if (!isUnavailable(target) && TargetFilter.accepts(spec, user, target)) {
        targets[role] = target;
      } else if (role === "self") {
        targets[role] = user;
      }
    }

    return targets;
  }

  // ============================================================
  //  BASE CONTEXT CREATION
  // ============================================================

  createBaseContext({ sourceId = null } = {}) {
    const aliveChampionsArray = [
      ...this.combat.activeChampions.values(),
    ].filter((c) => c.alive);

    const combat = this.combat;
    const editMode = this.editMode;
    const dialogDedupeKeys = new Set();

    return {
      currentTurn: combat.currentTurn,
      editMode,
      allChampions: combat.activeChampions,
      aliveChampions: aliveChampionsArray,
      // Actions of this turn still waiting to resolve; the running one is already off.
      pendingActions: combat.pendingActions,
      // Every champion this match has produced, on the field, benched or dead.
      get matchChampions() {
        return [
          ...combat.activeChampions.values(),
          ...combat.inactiveChampions.values(),
          ...combat.deadChampions.values(),
        ];
      },
      // What happened to a champion this turn, in the order it happened.
      recordDamageInTurn: (entry) => combat.recordDamageInTurn(entry),
      recordHealInTurn: (entry) => combat.recordHealInTurn(entry),
      recordStatusInTurn: (entry) => combat.recordStatusInTurn(entry),
      getDamageTakenThisTurn: (targetId) => combat.getDamageTakenThisTurn(targetId),
      getHealsReceivedThisTurn: (targetId) => combat.getHealsReceivedThisTurn(targetId),
      getStatusesReceivedThisTurn: (targetId) => combat.getStatusesReceivedThisTurn(targetId),
      // eventIndex: 0, // internal control for event ordering within a single action's resolution
      players: this.match.players,

      // ========================
      // EVENT BUFFERS
      // ========================
      visual: {
        damageEvents: [],
        healEvents: [],
        lifestealEvents: [],
        buffEvents: [],
        resourceEvents: [],
        shieldEvents: [],
        redirectionEvents: [],
        // fallback (keeps compatibility)
        globalDialogs: [],
        // 🔢 Global sequence counter: preserves the real chronological order
        // in which events were registered inside the skill's resolve(),
        // regardless of category (damage, buff, heal, etc).
        seq: 0,
      },

      _lastEventRef: null, // reference to the last registered event, useful for dialogs that need to refer to it
      // Dialogs already spoken in this action, by key.
      dialogDedupeKeys,

      registeredResults: [],

      repeatActionRequest: null,
      flags: {},

      statModifierSrcId: sourceId,
      // Rebound to the hook's owner while a reactive hook runs.
      actionSourceId: sourceId,

      requestChampionMutation(request) {
        if (!request || typeof request !== "object") return null;

        this.flags.championMutationRequests ??= [];
        this.flags.championMutationRequests.push(request);

        return request;
      },

      registerResult(result) {
        if (!result) return null;

        if (Array.isArray(result)) {
          for (const entry of result) {
            this.registerResult(entry);
          }
          return result;
        }

        this.registeredResults.push(result);
        return result;
      },

      registerScore({
        amount = 0,
        scoringSlot = null,
        reason = null,
        sourceId = null,
      } = {}) {
        const value = Number(amount) || 0;
        if (value === 0) return null;

        if (scoringSlot !== 0 && scoringSlot !== 1) {
          throw new Error(`[SCORE ERROR] invalid scoringSlot: ${scoringSlot}`);
        }

        return this.registerResult({
          type: "score",
          amount: value,
          scoringSlot,
          reason,
          sourceId,
        });
      },

      getScore(slot) {
        return combat.playerScores?.[slot] ?? 0;
      },

      // A hook emitted from inside a registry (onBuffingStat) can't return its
      // logs anywhere; this routes them into the action results the log reads.
      registerHookLogs(hookResults) {
        for (const hookResult of hookResults) {
          if (hookResult?.log) this.registerResult({ log: hookResult.log });
        }
      },

      consumeRegisteredResults() {
        if (!this.registeredResults.length) return [];

        const results = [...this.registeredResults];
        this.registeredResults.length = 0;
        return results;
      },

      schedule(scheduledEffect) {
        combat.scheduledEffects.push(scheduledEffect);
      },

      getTeamLine(team, options = {}) {
        return combat.getTeamLine(team, options);
      },

      getAdjacentChampions(target, { side } = {}) {
        return combat.getAdjacentChampions(target, { side });
      },

      getChampionAtSlot(team, slot) {
        return combat.getChampionAtSlot(team, slot);
      },

      // nextEventIndex() {
      //   return this.eventIndex++;
      // },

      // ========================
      // REGISTRIES
      // ========================
      // -- DAMAGE REGISTRY -- //
      registerDamage({
        target,
        amount,
        rawAmount,
        overkill = 0,
        mitigatedDamage = 0,
        absorbedByShield,
        remainingShield,
        sourceId,
        dotSourceId = null,
        dotSources = null,
        isCritical = false,
        isDot = false,
        element = null,
        contact = null,
        hitVfx = null,
        hitVfxPalette = null,
        defenseVfx = null,
        reaction = false,
        skillKey = null,
        flags,
      } = {}) {
        if (!target?.id) return;

        // Credit survives the source leaving the field, and an attackerless
        // tick still belongs to whoever applied it. Damage a team does to
        // itself (HP costs, friendly fire) is not damage dealt.
        const creditId = sourceId ?? dotSourceId;
        const sourceChamp = creditId ? combat.getChampion(creditId) : null;
        const dealt = Math.max(0, Number(amount) || 0);
        const rawCandidate = Number(rawAmount);
        const raw = Number.isFinite(rawCandidate)
          ? Math.max(0, rawCandidate)
          : dealt;

        // The killing blow's leftover counts as dealt.
        const credited = dealt + Math.max(0, Number(overkill) || 0);

        // A shared tick credits each applier for its own stacks.
        const credits =
          !sourceId && dotSources?.length
            ? splitByStacks(dotSources, credited).map((share) => ({
                champ: combat.getChampion(share.sourceId),
                amount: share.amount,
              }))
            : [{ champ: sourceChamp, amount: credited }];
        for (const { champ, amount: share } of credits) {
          if (champ && champ.team !== target.team) champ.addDamageDealt(share);
        }
        target?.addRawDamageTaken?.(raw);
        // Only what Defense and damage reduction took off; shields and
        // overkill are not mitigation.
        target?.addDamageMitigated?.(Math.max(0, Number(mitigatedDamage) || 0));

        if (target?.id && target.runtime) {
          target.runtime.lastDamageSourceId = sourceId ?? null;
        }

        this._lastEventRef = null;

        const finishingType =
          flags?.finishingType ?? (flags?.finishing ? "regular" : null);

        const hasFinishing = !!finishingType;

        const event = {
          seq: this.visual.seq++,
          type: "damage",
          sourceId: sourceId || null,
          targetId: target.id,
          amount,
          overkill: Math.max(0, Number(overkill) || 0),
          rawAmount: Number.isFinite(rawAmount) ? rawAmount : null,
          absorbedByShield: Number.isFinite(absorbedByShield)
            ? absorbedByShield
            : null,
          remainingShield: Number.isFinite(remainingShield)
            ? remainingShield
            : null,
          isCritical: !!isCritical,
          isDot: !!isDot,
          element,
          contact,
          hitVfx,
          hitVfxPalette,
          defenseVfx,
          reaction: !!reaction,
          skillKey,
          evaded: flags?.evaded,
          immune: !!flags?.immune,
          immuneMessage: flags?.immuneMessage ?? null,
          immuneQuiet: !!flags?.immuneQuiet,
          shieldBlocked: !!flags?.shieldBlocked,
          denyMomentumFromDamage: !!flags?.denyMomentumFromDamage,
          finishing: hasFinishing,
          finishingType,
          targetState: target.serializeVisualState(),
          preDialogs: [],
          postDialogs: [],
        };

        this.visual.damageEvents.push(event);
        this._lastEventRef = event; // reference for dialogs possibly related to this damage
      },

      // -- HEAL REGISTRY -- //
      registerHeal({ target, amount, sourceId } = {}) {
        const value = Number(amount) || 0;
        if (!target?.id || value <= 0) return;

        const sourceChamp =
          combat.getChampion(sourceId) ||
          combat.getChampion(this.actionSourceId) ||
          target;

        target?.addHealingReceived?.(value);
        sourceChamp?.addHealingDone?.(value);

        this._lastEventRef = null;

        const event = {
          seq: this.visual.seq++,
          type: "heal",
          targetId: target.id,
          sourceId: sourceChamp?.id || target.id,
          amount: value,
          targetState: target.serializeVisualState(),
          preDialogs: [],
          postDialogs: [],
        };

        this.visual.healEvents.push(event);
        this._lastEventRef = event; // reference for dialogs possibly related to this heal
      },

      registerLifesteal({
        target,
        amount,
        sourceId,
        fromTargetId = null,
      } = {}) {
        const value = Number(amount) || 0;
        if (!target?.id || value <= 0) return;

        const sourceChamp =
          combat.getChampion(sourceId) ||
          combat.getChampion(this.actionSourceId) ||
          target;

        target?.addHealingReceived?.(value);
        sourceChamp?.addHealingDone?.(value);

        this._lastEventRef = null;

        const event = {
          seq: this.visual.seq++,
          type: "lifesteal",
          targetId: target.id,
          sourceId: sourceChamp?.id || target.id,
          fromTargetId,
          amount: value,
          targetState: target.serializeVisualState(),
          preDialogs: [],
          postDialogs: [],
        };

        this.visual.lifestealEvents.push(event);
        this._lastEventRef = event;
      },

      // -- BUFF REGISTRY -- //
      registerBuff({ target, amount, statName, sourceId } = {}) {
        const value = Number(amount) || 0;
        if (!target?.id || value === 0) return;

        const sourceChamp =
          combat.activeChampions.get(sourceId) ||
          combat.activeChampions.get(this.statModifierSrcId) ||
          target;

        this._lastEventRef = null;

        // Keeps previous UI/ult behavior: only positive gains enter buffEvents
        if (value > 0) {
          const event = {
            seq: this.visual.seq++,
            type: "buff",
            targetId: target.id,
            sourceId: sourceChamp?.id || target.id,
            amount: value,
            statName,
            targetState: target.serializeVisualState(),
            preDialogs: [],
            postDialogs: [],
          };

          this.visual.buffEvents.push(event);
          this._lastEventRef = event;
        } else {
          this._lastEventRef = null; // negative changes don't generate a visual event, so clear the reference to avoid wrong dialog associations
        }

        this.registerHookLogs(
          emitCombatEvent(
            "onBuffingStat",
            {
              buffSrc: sourceChamp || null,
              buffTarget: target,
              statName,
              amount: value,
              context: this,
            },
            this.allChampions,
          ),
        );
      },

      // -- SHIELD REGISTRY -- //
      registerShield({ target, amount, sourceId, type } = {}) {
        const value = Number(amount) || 0;
        if (!target?.id || value <= 0) return;

        this._lastEventRef = null;

        const event = {
          seq: this.visual.seq++,
          type: "shield",
          shieldType: type,
          targetId: target.id,
          sourceId: sourceId || this.actionSourceId || target.id,
          amount: value,
          targetState: target.serializeVisualState(),
          preDialogs: [],
          postDialogs: [],
        };

        this.visual.shieldEvents.push(event);
        this._lastEventRef = event;
      },
      // -- RESOURCE REGISTRY (Visual Only) -- //
      registerResourceChange({ target, amount, sourceId, phase = null } = {}) {
        const value = Number(amount) || 0;
        if (!target?.id || value === 0) return 0;

        const eventType = value > 0 ? "resourceGain" : "resourceSpend";

        const event = {
          seq: this.visual.seq++,
          type: eventType,
          targetId: target.id,
          sourceId: sourceId || this.actionSourceId || target.id,
          amount: Math.abs(value),
          resourceType: "momentum",
          phase,
          targetState: target.serializeVisualState(),
          preDialogs: [],
          postDialogs: [],
        };

        this.visual.resourceEvents.push(event);
        this._lastEventRef = event;


        return value;
      },

      // -- DIALOG REGISTRY -- //
      registerDialog({
        message,
        timing = "pre",
        sourceId = null,
        targetId = null,
        duration = null,
        dedupeKey = null,
        // Held back by the client until every hit of the action has played.
        endOfAction = false,
      } = {}) {
        if (!message) return;

        if (dedupeKey) {
          if (dialogDedupeKeys.has(dedupeKey)) return;
          dialogDedupeKeys.add(dedupeKey);
        }

        const dialogObj = {
          message,
          sourceId,
          targetId,
          duration,
          endOfAction,
        };

        if (this._lastEventRef) {
          const key = timing === "post" ? "postDialogs" : "preDialogs";

          this._lastEventRef[key] ??= []; // ensures the array exists
          this._lastEventRef[key].push(dialogObj);
        } else {
          // global fallback
          this.visual.globalDialogs ??= [];
          this.visual.globalDialogs.push(dialogObj);
        }
      },
    };
  }
}
