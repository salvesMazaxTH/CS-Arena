import { ROTATION_ACTION_KEY, ROTATION_PRIORITY } from "../match/CardBattleState.js";
import { CLAIM_ACTION_KEY, CARD_CLAIM_PRIORITY } from "./claim.js";

export class Action {
  constructor({ userId, skillKey, targetIds }) {
    this.userId = userId;
    this.skillKey = skillKey;
    this.targetIds = targetIds;
  }

  getUser(match) {
    return match.getChampion(this.userId);
  }

  getSkill(match) {
    const user = this.getUser(match);
    if (!user) return null;
    return user.skills.find((s) => s.key === this.skillKey);
  }

  getPriority(match) {
    if (this.skillKey === ROTATION_ACTION_KEY && match.cardBattle) return ROTATION_PRIORITY;
    if (this.skillKey === CLAIM_ACTION_KEY && match.cardBattle) return CARD_CLAIM_PRIORITY;
    const skill = this.getSkill(match);
    return skill?.priority ?? 0;
  }

  getSpeed(match) {
    const user = this.getUser(match);
    return user?.Speed ?? 0;
  }
}
