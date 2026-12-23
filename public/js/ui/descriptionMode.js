import { resolveText } from "../../../shared/i18n/locale.js";
import { escapeHtml } from "../../../shared/ui/formatters.js";

/** Resolve static or live bilingual text against the original entry. */
export function descriptionParts(entry, champion, locale = "pt") {
  const read = part => {
    const value = entry?.[part];
    const raw = typeof value === "function" ? value.call(entry, champion) : value;
    return String(resolveText(raw ?? "", locale) ?? "").trim();
  };
  const mechanics = read("mechanicsDescription");
  // Keep legacy entries readable; don't duplicate flavor when mechanics is absent.
  return { mechanics: mechanics || read("description"), flavor: mechanics ? read("flavorText") : "" };
}

export function narrativeMarkup(flavor) {
  return flavor ? '<p class="description-flavor" hidden>' + escapeHtml(flavor) + '</p>' : "";
}

/** The technical text is always visible. Complete mode reveals only the story.
 * Reset on each inspection like Card-RPG; never consume a gameplay action. */
export function installDescriptionMode(root, toolbar, locale = "pt") {
  const flavors = [...root.querySelectorAll(".description-flavor")];
  if (!flavors.length || !toolbar) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ui-btn ui-btn--ghost description-mode-toggle";
  const pt = locale === "pt";
  let complete = false;
  const sync = () => {
    button.textContent = complete ? (pt ? "COMPLETO" : "COMPLETE") : (pt ? "TÉCNICO" : "TECHNICAL");
    button.setAttribute("aria-pressed", String(complete));
    button.setAttribute("aria-label", complete
      ? (pt ? "Mostrar somente descrição técnica" : "Show technical description only")
      : (pt ? "Mostrar descrição completa com narrativa" : "Show complete description with narrative"));
    for (const flavor of flavors) flavor.hidden = !complete;
  };
  button.addEventListener("click", () => { complete = !complete; sync(); });
  sync();
  toolbar.prepend(button);
  return button;
}
