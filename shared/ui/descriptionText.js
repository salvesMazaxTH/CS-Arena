export function composeDescription(flavor, mechanics) {
  return {
    en: [flavor?.en, mechanics?.en].filter(Boolean).join("\n\n"),
    pt: [flavor?.pt, mechanics?.pt].filter(Boolean).join("\n\n"),
  };
}

function resolvePart(part, owner, args) {
  return typeof part === "function" ? part.apply(owner, args) : part;
}

/** Attach separate player-facing flavor and exact rules text to a skill or passive. */
export function withDescriptionParts(target, flavor, mechanics) {
  target.flavorText = function (...args) { return resolvePart(flavor, this, args); };
  target.mechanicsDescription = function (...args) { return resolvePart(mechanics, this, args); };
  const description = function (...args) {
    return composeDescription(this.flavorText(...args), this.mechanicsDescription(...args));
  };
  // If an older UI accidentally coerces the callback to text, show the readable
  // description instead of exposing this JavaScript function's source.
  Object.defineProperty(description, 'toString', {
    value() {
      const value = description.call(target);
      return String(value?.pt ?? value?.en ?? value ?? '');
    },
  });
  target.description = description;
  return target;
}

/** Apply per-skill descriptions to a card's own skill list without touching shared or unreleased kits. */
export function applyDescriptionParts(skills, descriptions) {
  for (const skill of skills) {
    const parts = descriptions[skill.key];
    if (parts) withDescriptionParts(skill, parts.flavor, parts.mechanics);
  }
  return skills;
}
