import { TargetFilter } from "../../../shared/engine/combat/targetFilter.js";

/**
 * Client-side target selection for a skill: reads the champions on the field and
 * opens a picker overlay when the player must choose. Returns the chosen targets;
 * it never mutates shared game state. Depends on the live champion list, the
 * current turn and removeSkillOverlay, all injected.
 */
export function createTargeting({
  getActiveChampions,
  getCurrentTurn,
  removeSkillOverlay,
}) {
  async function collectClientTargets(user, skill) {
    if (!skill || !Array.isArray(skill.targetSpec)) return null;

    const normalizedSpec = skill.targetSpec.map((s) =>
      typeof s === "string" ? { type: s } : s,
    );

    const hasGlobal = normalizedSpec.some(
      (s) =>
        s.type === "all" || s.type === "all:enemy" || s.type === "all:ally",
    );

    // If it's a global skill, don't open the selection UI.
    if (hasGlobal) return {};

    const championsInField = Array.from(getActiveChampions().values());

    const targets = {};
    const enemyCounter = { count: 0 };
    const chosenTargets = new Set();
    const taunterId = skill.ignoresTaunt ? null : getActiveTaunterId(user);

    for (const spec of normalizedSpec) {
      const target = await selectTargetForRole(
        spec,
        user,
        championsInField,
        enemyCounter,
        chosenTargets,
        spec.unique === true,
        taunterId,
      );

      // Manual cancel.
      if (target === null) return null;

      // Skipped slot.
      if (target === undefined) continue;

      Object.assign(targets, target);
    }

    if (Object.keys(targets).length === 0) {
      alert("There are no valid targets for this skill.");
      return null;
    }

    return targets;
  }

  async function selectTargetForRole(
    spec,
    user,
    championsInField,
    enemyCounter,
    chosenTargets,
    enforceUnique,
    taunterId,
  ) {
    // Helper: filters already chosen targets when uniqueness is enforced.
    const filterUnique = (list) =>
      enforceUnique ? list.filter((c) => !chosenTargets.has(c.id)) : list;

    // Helper: sorts candidates to match their visual order on the field (by combatSlot).
    const byFieldOrder = (list) =>
      [...list].sort((a, b) => (a.combatSlot ?? 0) - (b.combatSlot ?? 0));

    const role = spec.type;

    // SELF (automatic)
    if (role === "self") {
      chosenTargets.add(user.id);
      return { self: user };
    }

    // ALLY (automatic — first available ally)
    if (role === "ally") {
      let allies = championsInField.filter(
        (c) => c.team === user.team && c.id !== user.id,
      );
      allies = byFieldOrder(filterUnique(allies));
      if (allies.length === 0) return undefined;
      chosenTargets.add(allies[0].id);
      return { ally: allies[0] };
    }

    // SELECT ALLY (manual selection)
    if (role === "select:ally") {
      const candidates = byFieldOrder(
        filterUnique(TargetFilter.candidates(spec, user, championsInField)),
      );

      const target = await createTargetSelectionOverlay(
        candidates,
        "Choose an Ally",
      );

      if (target === null) return null;
      if (target === undefined) return undefined;

      chosenTargets.add(target.id);
      return { ally: target };
    }

    // SELECT ANY (manual selection, either team)
    if (role === "select:any") {
      const candidates = byFieldOrder(
        filterUnique(TargetFilter.candidates(spec, user, championsInField)),
      );

      const target = await createTargetSelectionOverlay(
        candidates,
        "Choose a Target",
      );

      if (target === null) return null;
      if (target === undefined) return undefined;

      chosenTargets.add(target.id);
      return { any: target };
    }

    // ALLY/ENEMY GLOBAL (no selection, affects all champions of the type)
    if (role === "all:ally" || role === "all" || role === "all:enemy") return {};

    // ENEMY (manual selection)
    if (role === "enemy") {
      enemyCounter.count++;

      const index = enemyCounter.count;

      let candidates = byFieldOrder(
        filterUnique(TargetFilter.candidates(spec, user, championsInField)),
      );

      // Mirrors the server's taunt redirection: offer only the taunter when it is targetable.
      const taunter = enforceUnique
        ? null
        : candidates.find((c) => c.id === taunterId);
      if (taunter) candidates = [taunter];

      const label = index === 1 ? "Select the ENEMY" : `Select the ENEMY ${index}`;
      const target = await createTargetSelectionOverlay(
        candidates,
        taunter ? `TAUNTED — ${label}` : label,
      );

      if (target === null) return null;
      if (target === undefined) return undefined;

      chosenTargets.add(target.id);
      const key = index === 1 ? "enemy" : `enemy${index}`;

      return { [key]: target };
    }

    console.error(`[selectTargetForRole] Unknown target role: ${role}`);
    return undefined;
  }

  function getActiveTaunterId(user) {
    const currentTurn = getCurrentTurn();
    const taunt = user.tauntEffects?.find((e) => e.expiresAtTurn > currentTurn);
    return taunt?.taunterId ?? null;
  }

  // Card tactics have no acting champion. The caller passes the authoritative
  // own-field IDs; the normal targeting picker reads the current combatants.
  function selectCardAlly(fieldIds, team, {signal}={}) {
    const allowed = new Set(fieldIds);
    const candidates = [...getActiveChampions().values()]
      .filter(c=>allowed.has(c.id)&&c.team===team&&c.alive!==false)
      .sort((a,b)=>(a.combatSlot??0)-(b.combatSlot??0));
    return createTargetSelectionOverlay(candidates,"Escolha um aliado — 2/2",{signal,variant:"conversion"});
  }

  function createTargetSelectionOverlay(candidates, title, options={}) {
    removeSkillOverlay?.();
    return selectTargetOverlay(candidates,title,options);
  }

  return { collectClientTargets, selectCardAlly };
}

let overlaySequence=0;
/** Same target overlay for skills and choice-driven cards. No state mutations. */
export function selectTargetOverlay(candidates,title,{signal,variant="",renderCandidate=null}={}) {
  if(!Array.isArray(candidates)||!candidates.length)return Promise.resolve(undefined);
  if(signal?.aborted)return Promise.resolve(null);
  return new Promise(resolve=>{
    const overlay=document.createElement("div");
    overlay.className="targetSelectionOverlay";
    if(variant)overlay.classList.add("target-selection-"+variant);
    overlay.setAttribute("role","dialog");
    overlay.setAttribute("aria-modal","true");

    const h2=document.createElement("h2");
    h2.id="target-selection-heading-"+(++overlaySequence);
    h2.textContent=title;
    overlay.setAttribute("aria-labelledby",h2.id);
    overlay.appendChild(h2);

    const container=document.createElement("div");
    container.classList.add("target-candidates");
    overlay.appendChild(container);

    const cancel=document.createElement("button");
    cancel.type="button";
    cancel.className="ui-btn ui-btn--ghost target-cancel";
    cancel.textContent=variant?"Cancelar":"Cancel";
    overlay.appendChild(cancel);
    let done=false;
    let observer;
    function finish(selected){
      if(done)return;
      done=true;
      document.removeEventListener("keydown",onKey,true);
      signal?.removeEventListener("abort",onAbort);
      observer?.disconnect();
      overlay.classList.remove("active");
      overlay.style.pointerEvents="none";
      overlay.setAttribute("aria-hidden","true");
      setTimeout(()=>overlay.remove(),200);
      resolve(selected);
    }
    function onKey(e){if(e.key==="Escape"){e.preventDefault();e.stopPropagation();finish(null);}}
    function onAbort(){finish(null);}

    for(const candidate of candidates){
      const card=renderCandidate?.(candidate)??document.createElement("button");
      card.type="button";
      card.dataset.targetId=String(candidate.id);
      if(!renderCandidate){
        card.className="target-candidate";
        const art=document.createElement("img");art.src=candidate.portrait;art.alt=candidate.name;
        const name=document.createElement("h3");name.textContent=candidate.name;
        const hp=document.createElement("p");hp.textContent="HP: "+candidate.HP+"/"+candidate.maxHP;
        card.append(art,name,hp);
      }
      card.addEventListener("click",e=>{e.stopPropagation();finish(candidate);});
      container.appendChild(card);
    }
    cancel.addEventListener("click",()=>finish(null));
    overlay.addEventListener("click",e=>{if(e.target===overlay)finish(null);});
    document.addEventListener("keydown",onKey,true);
    signal?.addEventListener("abort",onAbort,{once:true});
    const main=document.getElementById("main-content");
    if(main?.classList.contains("visible")){
      observer=new MutationObserver(()=>{if(!main.classList.contains("visible"))finish(null);});
      observer.observe(main,{attributes:true,attributeFilter:["class"]});
    }
    document.body.appendChild(overlay);
    requestAnimationFrame(()=>{if(!done)overlay.classList.add("active");});
    if(signal?.aborted)finish(null);
  });
}
