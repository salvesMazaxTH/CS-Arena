import {
  CLAIM_ACTION_KEY,
  getClaimInspectionSkill,
} from "../../shared/engine/combat/claim.js";
import { getChampionClassKeys } from "../../shared/data/championClasses.js";
import { getChampionAffinityKeys } from "../../shared/data/championTraits.js";
import { resolveText } from "../../shared/i18n/locale.js";
import { getLocale, setLocale } from "./i18n/clientLocale.js";
import { escapeHtml } from "../../shared/ui/formatters.js";

// Overlay visibility: shown by swapping .hidden → .active; hidden the reverse.
function showOverlay(el) {
  el?.classList.remove("hidden");
  el?.classList.add("active");
}
function hideOverlay(el) {
  el?.classList.remove("active");
  el?.classList.add("hidden");
}

// ============================================================
//  IMPORTS
// ============================================================

import { championDB } from "/shared/data/championDB.js";
import { makeCardArenaCatalog } from "/shared/data/cardArenaCatalog.js";
import { validateCardDeck, currentEnergy, energyCost, ensureCombatantBasics, CARD_BATTLE, cardCopyCount, canPrepareCardEnergyFromView, hasLegalCardPlanningOption, rotationCandidatesFromView, cardPlayCost } from "/shared/engine/match/CardBattleState.js";
import { selectTargetOverlay } from "./ui/targeting.js";
import { CardArenaStore, deckSummary, openCardDeckEditor, renderCardRail, cardMarkup, openCardInspection } from "./ui/cardArenaUI.js";
import {cardArena,localSolo,dedicatedOnline,onlineEndpoint,guestSession,saveGuestSession,goToMatchMode,takeOnlineReadyFlag} from "./local/runtimeMode.js";
import {createLocalMatchTransport} from "./local/localMatchTransport.js";
const cardCatalog=cardArena?makeCardArenaCatalog():{};
if(cardArena){Object.assign(championDB,cardCatalog);document.documentElement.classList.add("card-arena-mode");}
let cardState=null;
import { getDuoForCore } from "/shared/data/duos.js";
import { validateTeamComposition } from "/shared/data/teams/index.js";
import { TeamStore } from "./teamsManager/TeamStore.js";
import {
  supabase,
  getSession,
  getProfile,
  signInWithGoogle,
  signOut,
  saveDisplayName,
  validateDisplayName,
} from "./auth/session.js";
import { renderTeamSummary } from "./ui/teamCard.js";
import { mirrorEditMode } from "./editModeMirror.js";
import { Champion } from "/shared/core/Champion.js";
import { SpawnProtection } from "/shared/engine/combat/spawnProtection.js";
import { ARENA_ROW_SIZE } from "/shared/engine/match/matchRules.js";
import { StatusIndicator } from "../../shared/ui/statusIndicator.js";
import { createCombatAnimationManager } from "./animation/animsAndLogManager.js";
import { syncChampionVFX } from "../../shared/vfx/vfxManager.js";
import { audioManager } from "./utils/AudioManager.js";
import { EMBLEMS } from "/shared/data/emblems/index.js";
import {
  evaluateEmblemRequirements,
  getEmblemShortCode,
  showEmblemTooltip,
  hideEmblemTooltip,
} from "./teamsManager/emblemPanel.js";
import { createOverlays } from "./ui/overlays.js";
import { createTargeting } from "./ui/targeting.js";
import { createMatchViewport } from "./ui/matchViewport.js";
import { createArenaBackdrop } from "./arena/arenaBackdrop.js";
import { attachArenaMood } from "./arena/arenaMood.js";
import {
  ELEMENT_IDENTITIES,
  CLASS_IDENTITIES,
  applyIdentityPaletteCssVariables,
} from "../../shared/ui/identityPalette.js";

applyIdentityPaletteCssVariables(document.documentElement);

// ============================================================
//  SOCKET
// ============================================================

// The access token is re-read on every (re)connect so a refreshed session works.
let accessToken = null;

async function createNetworkTransport(){
  if(typeof window.io!=="function"){
    await new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="/vendor/socketio/socket.io.min.js";
      script.onload=resolve;script.onerror=()=>reject(new Error("Servidor de partidas indisponível."));
      document.head.append(script);
    });
  }
  return window.io(dedicatedOnline?onlineEndpoint:undefined,{
    autoConnect:false,
    auth:deliver=>deliver({token:accessToken,guestSession:guestSession()}),
    reconnection:true,reconnectionAttempts:Infinity,reconnectionDelay:1000,
  });
}
const socket=localSolo?createLocalMatchTransport():await createNetworkTransport();


// A phone's console is out of reach mid-match, so client failures are echoed
// to the server terminal (deduplicated and capped per session).
const reportedClientErrors = new Set();
const MAX_CLIENT_ERROR_REPORTS = 20;

function reportClientError(message, stack) {
  const text = String(message ?? "Unknown client error");
  if (reportedClientErrors.has(text)) return;
  if (reportedClientErrors.size >= MAX_CLIENT_ERROR_REPORTS) return;
  reportedClientErrors.add(text);
  socket.emit("clientError", { message: text, stack: stack ?? "" });
}

window.addEventListener("error", (event) => {
  reportClientError(event.message, event.error?.stack);
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  reportClientError(
    `Unhandled rejection: ${reason?.message ?? reason}`,
    reason?.stack,
  );
});

socket.on("playerNamesUpdate", (namesArray) => {
  playerNames.clear();
  namesArray.forEach(([slot, name]) => playerNames.set(parseInt(slot), name));
  updatePlayerNamesUI();
});

function updatePlayerNamesUI() {
  [1, 2].forEach((team) => {
    const nameEl = document.getElementById(`player${team}-name-display`);
    nameEl.textContent = playerNames.get(team - 1) || "Waiting…";
    nameEl.closest(".player-plate").dataset.self = String(playerTeam === team);
  });
}

// ============================================================
//  SETTINGS (overridden by the server via "editModeUpdate")
//  Only UI/UX properties — the server filters sensitive fields
//  like damageOutput before sending.
// ============================================================

const editMode = {
  enabled: false,
  autoLogin: false,
  autoSelection: false,
  actMultipleTimesPerTurn: false,
  unavailableChampions: false,
  freeCostSkills: false, // Skills do not consume resources. (CLIENT-ONLY)
};

// ============================================================
//  GAME STATE
// ============================================================

// --- Player identity ---
let playerId = null;
let playerTeam = null;
let username = null;
const playerNames = new Map(); // slot → username

// --- Turn & Combat ---
let currentTurn = 1;
let hasConfirmedEndTurn = false;
// True from the moment the turn locks until its resolution has finished animating.
let isResolvingTurn = false;
let gameEnded = false;

// --- Active champions in the field ---
const activeChampions = new Map();

// --- Pre-match hub ---
const TEAM_SIZE = 8;
const teamStore=cardArena?new CardArenaStore(cardCatalog):new TeamStore({editMode});
let selectedHubTeamId = null;
let matchmaking = false;
// "player" picks your own team; "ai" picks the AI opponent's team.
let hubMode = "player";
let selectedAiTeamId = null;
let botMatchStarting = false;
let arenaPlayerCount = 0;

// --- Timers ---
let disconnectionCountdownInterval = null;
let countdownInterval = null;

// --- Overlays (extracted UI module) ---
const {
  showSkillOverlay,
  removeSkillOverlay,
  openChampionOverlay,
  showQuickStatsOverlay,
  hideQuickStatsOverlay,
} = createOverlays({
  getCurrentTurn: () => currentTurn,
  getPlayerTeam: () => playerTeam,
  getActiveChampions: () => activeChampions,
  getEnergyPreparation: getCardEnergyPreparation,
  prepareEnergy: requestCardEnergyPreparation,
});

const { collectClientTargets, selectCardAlly } = createTargeting({
  getActiveChampions: () => activeChampions,
  getCurrentTurn: () => currentTurn,
  removeSkillOverlay,
});

let playerEmblems = [];
// Only the opponent emblems that have already acted; the server holds back the rest.
let opponentEmblems = [];

// ============================================================
//  DOM REFERENCES
// ============================================================

// --- Login Screen ---
const loginScreen = document.getElementById("login-screen");
const googleLoginBtn = document.getElementById("google-login-btn");
const displayNameStep = document.getElementById("display-name-step");
const displayNameInput = document.getElementById("display-name-input");
const displayNameSaveBtn = document.getElementById("display-name-save-btn");
const loginMessage = document.getElementById("login-message");
const disconnectionMessage = document.getElementById("disconnection-message");

// --- Main content (arena) ---
const mainContent = document.getElementById("main-content");
// Follows mainContent's visibility on its own (match-view class, scaling, log drawer).
const arenaBackdrop = createArenaBackdrop(document.getElementById("arena-backdrop"));
attachArenaMood(arenaBackdrop);
createMatchViewport({
  // Cosmetic scenery pick: each match rolls its own, clients need not agree.
  onEnter: () => arenaBackdrop.start(Math.random()),
  onLeave: () => arenaBackdrop.stop(),
});
const skipSlotBtn = document.querySelector("#skip-slot-btn");
const endTurnBtn = document.querySelector("#end-turn-btn");
const combatDialog = document.getElementById("combat-dialog");
const combatDialogText = document.getElementById("combat-dialog-text");

// --- Pre-match hub ---
const hubScreen = document.getElementById("hub-screen");
const hubTeamGrid = document.getElementById("hubTeamGrid");
const hubEmpty = document.getElementById("hubEmpty");
const hubStatus = document.getElementById("hubStatus");
const hubFindMatchBtn = document.getElementById("hubFindMatchBtn");
const hubCancelBtn = document.getElementById("hubCancelBtn");
const hubPlayAiBtn = document.getElementById("hubPlayAiBtn");
const hubAiBackBtn = document.getElementById("hubAiBackBtn");
const hubAiStartBtn = document.getElementById("hubAiStartBtn");

// --- Game Over ---
const gameOverOverlay = document.getElementById("gameOverOverlay");
const returnToLoginBtn = document.getElementById("returnToLoginBtn");

// --- Surrender (Give Up) ---
const surrenderBtn = document.getElementById("surrender-btn");
const surrenderOverlay = document.getElementById("surrender-overlay");
const surrenderCancel = document.getElementById("surrender-cancel");
const surrenderConfirm = document.getElementById("surrender-confirm");

// --- Audio Settings (UI) ---
const settingsBtn = document.getElementById("settings-btn");
const settingsOverlay = document.getElementById("settings-overlay");
const settingsClose = document.getElementById("settings-close");
const musicToggle = document.getElementById("music-toggle");
const musicVolumeSlider = document.getElementById("music-volume");
const sfxToggle = document.getElementById("sfx-toggle");
const sfxVolumeSlider = document.getElementById("sfx-volume");
const localeSelect = document.getElementById("locale-select");

// ============================================================
//  GLOBAL EXPORTS (used by AnimsAndLogManager and others)
// ============================================================

window.StatusIndicator = StatusIndicator;
window.gameEnded = gameEnded;
window.resetCombat = () => {
  if (!editMode.enabled) return "resetCombat is only available in edit mode.";

  socket.emit("debugResetCombat");
  return "Combat reset.";
};

// ============================================================
//  COMBAT ANIMATIONS MANAGER
// ============================================================

const combatAnimations = createCombatAnimationManager({
  activeChampions,
  createNewChampion,
  getCurrentTurn: () => currentTurn,
  setCurrentTurn: (turn) => {
    currentTurn = turn;
  },
  applyTurnUpdate,
  syncStatusIndicatorRotation: () => StatusIndicator.syncRotationLoopState(),
  combatDialog,
  combatDialogText,
  editMode,

  onQueueEmpty: () => {
    socket.emit("combatAnimationsFinished");
  },

  onQueueFault: reportClientError,

  onGameStateProcessed: () => {
    // While the turn is resolving nothing is clickable yet, and rebuilding the
    // bar there would also reveal the outcome before its animation plays.
    if (playerTeam !== null && !isResolvingTurn) initActionBar();
  },

  onChampionRemovalAnimated: () => {
    renderLineupBanners(lastLineupsByTeam);
    if (playerTeam !== null) renderLineupBanner();
  },

  onChampionReplaced: () => {
    sortTeamContainersByCombatSlot();
  },
});

// ============================================================
//  AUDIO
// ============================================================

audioManager.preloadAll();

// ============================================================
//  AUDIO SETTINGS (UI)
// ============================================================

function openSettings() {
  settingsOverlay.classList.remove("hidden");
  // Small delay for the CSS animation
  setTimeout(() => settingsOverlay.classList.add("active"), 10);
}

function closeSettings(immediate = false) {
  settingsOverlay.classList.remove("active");
  if (immediate) {
    settingsOverlay.classList.add("hidden");
    return;
  }
  setTimeout(() => settingsOverlay.classList.add("hidden"), 300);
}

settingsBtn.addEventListener("click", openSettings);
settingsClose.addEventListener("click", closeSettings);

settingsOverlay.addEventListener("click", (e) => {
  if (e.target === settingsOverlay) closeSettings();
});

// Synchronization with AudioManager
musicToggle.addEventListener("change", (e) => {
  audioManager.toggleMusic(e.target.checked);
});

musicVolumeSlider.addEventListener("input", (e) => {
  audioManager.setMusicVolume(parseFloat(e.target.value));
});

sfxToggle.addEventListener("change", (e) => {
  audioManager.toggleSFX(e.target.checked);
});

sfxVolumeSlider.addEventListener("input", (e) => {
  audioManager.setSFXVolume(parseFloat(e.target.value));
});

localeSelect.value = getLocale();
localeSelect.addEventListener("change", (e) => {
  setLocale(e.target.value);
});

// ============================================================
//  LOGIN & CONNECTION
// ============================================================

socket.on("editModeUpdate", (serverEditMode = {}) => {
  Object.assign(editMode, serverEditMode);
  mirrorEditMode(editMode);
  // Auto-login in edit mode: if server enabled autoLogin, fill username and join.
  // A signed-in account joins through enterWithAccount instead, after its teams load.
  if ((localSolo || (!dedicatedOnline && window.CSA_CONFIG?.localPlay) || (editMode.enabled && editMode.autoLogin)) && !currentUserId) {
    // 🔥 request slot automatically
    socket.emit("requestPlayerSlot");
  }
});

const NAME_ERRORS = {
  too_short: "The display name needs at least 3 characters.",
  too_long: "The display name can have at most 20 characters.",
  taken: "That display name is already in use.",
  error: "Could not save the display name. Try again.",
};

let currentUserId = null;
let slotRequested = false;

function showLoginStep({ google = false, name = false } = {}) {
  googleLoginBtn.hidden = !google;
  displayNameStep.hidden = !name;
}

function connectSocket() {
  if (!socket.connected) socket.connect();
}

// Pulls the account's teams, offers to import pre-account ones, then joins.
async function enterWithAccount() {
  loginMessage.textContent = "Connecting...";
  showLoginStep();
  try {
    await teamStore.load(currentUserId);
    const legacy = teamStore.getLegacyTeams();
    if (legacy.length > 0) {
      if (confirm(`Import the ${legacy.length} team(s) saved in this browser into your account?`)) {
        await teamStore.importLegacyTeams();
      } else {
        teamStore.markLegacyHandled();
      }
    }
  } catch (error) {
    loginMessage.textContent = "Could not load your teams. Reload the page to try again.";
    reportClientError(`Team load failed: ${error?.message ?? error}`, error?.stack);
    return;
  }
  slotRequested = true;
  socket.emit("requestPlayerSlot");
}

async function boot() {
  if(localSolo){connectSocket();return;}
  try {
    const session = await getSession();
    accessToken = session?.access_token ?? null;

    if (session) {
      currentUserId = session.user.id;
      const profile = await getProfile(currentUserId);
      if (!profile) {
        loginMessage.textContent = "";
        showLoginStep({ name: true });
        return;
      }
    }
  } catch (error) {
    // An unreachable account server must not leave the splash hanging: go on
    // without a session, which edit mode still lets through.
    accessToken = null;
    currentUserId = null;
    loginMessage.textContent = "Could not reach the account server.";
    reportClientError(`Session load failed: ${error?.message ?? error}`, error?.stack);
  }
  // Without a session the server still answers (edit-mode auto login) or
  // refuses with "unauthorized", which shows the Google button.
  connectSocket();
}

supabase?.auth.onAuthStateChange((_event, session) => {
  accessToken = session?.access_token ?? null;
});

googleLoginBtn.addEventListener("click", () => {
  googleLoginBtn.disabled = true;
  signInWithGoogle();
});

displayNameSaveBtn.addEventListener("click", async () => {
  const name = displayNameInput.value;
  const invalid = validateDisplayName(name);
  if (invalid) {
    loginMessage.textContent = NAME_ERRORS[invalid];
    return;
  }
  displayNameSaveBtn.disabled = true;
  const result = await saveDisplayName(currentUserId, name);
  displayNameSaveBtn.disabled = false;
  if (!result.ok) {
    loginMessage.textContent = NAME_ERRORS[result.reason];
    return;
  }
  loginMessage.textContent = "";
  showLoginStep();
  connectSocket();
});

displayNameInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") displayNameSaveBtn.click();
});

socket.on("connect", () => {
  if (!dedicatedOnline && currentUserId && !slotRequested) enterWithAccount();
});

socket.on("matchmakingReady",({username:displayName,guestSession:sessionId}={})=>{
  if(!dedicatedOnline||localSolo)return;
  saveGuestSession(sessionId);
  username=displayName;matchmaking=false;
  hideOverlay(loginScreen);openHub();
  if(takeOnlineReadyFlag())queueMicrotask(()=>hubFindMatchBtn.click());
});

socket.on("connect_error", (error) => {
  if(localSolo){loginMessage.textContent="Não foi possível iniciar a partida local: "+error.message;return;}
  if (error.message !== "unauthorized") {
    if(dedicatedOnline){loginMessage.textContent="Servidor de partidas indisponível. Volte ao modo local para jogar com a IA.";if(!document.getElementById("returnOffline")){const b=document.createElement("button");b.id="returnOffline";b.textContent="Jogar offline";b.onclick=()=>goToMatchMode(false);loginMessage.parentElement.append(b);}}
    return;
  }
  loginMessage.textContent = currentUserId
    ? "Your session is no longer valid. Sign in again."
    : "Sign in to play.";
  googleLoginBtn.disabled = false;
  showLoginStep({ google: true });
});

socket.on("alreadyConnected", (message) => {
  loginMessage.textContent = message || "This account is already connected elsewhere.";
});

boot();

socket.on("playerAssigned", (data) => {
  playerId = data.playerId;
  playerTeam = data.team;
  username = data.username;
  window.playerTeam = playerTeam;

  updatePlayerNamesUI();

  playerEmblems = Array.isArray(data.emblems) ? data.emblems.slice() : [];
  renderPlayerEmblemStrip();

  hideOverlay(loginScreen);
  if(!dedicatedOnline||localSolo)openHub();
  if(cardArena&&!localSolo&&!dedicatedOnline&&takeOnlineReadyFlag())queueMicrotask(()=>hubFindMatchBtn.click());

  // Mirror the arena so the local player always appears on top in blue
  const arena = document.querySelector(".arena");
  if (playerTeam === 2) {
    arena?.classList.add("arena--mirrored");
    document.body.classList.add("perspective-team2");
  } else {
    arena?.classList.remove("arena--mirrored");
    document.body.classList.remove("perspective-team2");
  }
});

socket.on("waitingForOpponent", (message) => {
  loginMessage.textContent = message;
});

socket.on("serverFull", (message) => {
  alert(message);
  socket.disconnect();
});

socket.on("allPlayersConnected", () => {
  // Attach listener for skipping slot (uses existing ref)
  if (skipSlotBtn) {
    skipSlotBtn.addEventListener("click", skipCurrentSlot);
  }

  // Reset game flags
  gameEnded = false;
  window.gameEnded = false;

  // Reset surrender button
  if (surrenderBtn) surrenderBtn.disabled = false;
  closeSurrenderDialog();

  // Hide game over overlay
  gameOverOverlay.classList.remove(
    "active",
    "win-background",
    "lose-background",
  );
  gameOverOverlay.classList.add("hidden");

  const gameOverContent = gameOverOverlay.querySelector(".game-over-content");
  gameOverContent.classList.add("hidden");
  gameOverContent.classList.remove("win", "lose");

  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  returnToLoginBtn.onclick = null;

  combatAnimations.reset();
});

socket.on("forceLogout", (message) => {
  if(dedicatedOnline){alert(message);goToMatchMode(false);return;}
  alert(message);

  // Back to the login screen
  matchmaking = false;
  hideOverlay(hubScreen);
  mainContent.classList.remove("visible");
  mainContent.classList.add("hidden");
  showOverlay(loginScreen);

  // Clear all game state
  activeChampions.clear();
  currentTurn = 1;
  playerId = null;
  playerTeam = null;
  username = null;
  playerNames.clear();

  // Remove perspective classes
  document.querySelector(".arena")?.classList.remove("arena--mirrored");
  document.body.classList.remove("perspective-team2");

  // Reset login elements
  slotRequested = false;
  loginMessage.textContent = "";
  if (currentUserId) enterWithAccount();

  // Clear disconnection timers
  if (disconnectionCountdownInterval) {
    clearInterval(disconnectionCountdownInterval);
    disconnectionCountdownInterval = null;
  }
  disconnectionMessage.classList.remove("visible");
  disconnectionMessage.classList.add("hidden");
  disconnectionMessage.textContent = "";

  combatAnimations.reset();
});

// ============================================================
//  OPPONENT DISCONNECTION / RECONNECTION
// ============================================================

socket.on("opponentDisconnected", ({ timeout }) => {
  let timeLeft = timeout / 1000;
  disconnectionMessage.textContent = `Opponent disconnected. Returning to login in ${timeLeft} seconds if not reconnected.`;
  disconnectionMessage.classList.remove("hidden");
  disconnectionMessage.classList.add("visible");

  if (disconnectionCountdownInterval) {
    clearInterval(disconnectionCountdownInterval);
  }

  disconnectionCountdownInterval = setInterval(() => {
    timeLeft--;
    if (timeLeft <= 0) {
      clearInterval(disconnectionCountdownInterval);
      disconnectionMessage.textContent = "";
      disconnectionMessage.classList.remove("visible");
      disconnectionMessage.classList.add("hidden");
    } else {
      disconnectionMessage.textContent = `Opponent disconnected. Returning to login in ${timeLeft} seconds if not reconnected.`;
    }
  }, 1000);
});

socket.on("opponentReconnected", () => {
  if (disconnectionCountdownInterval) {
    clearInterval(disconnectionCountdownInterval);
    disconnectionCountdownInterval = null;
  }
  disconnectionMessage.textContent = "Opponent reconnected!";
  setTimeout(() => {
    disconnectionMessage.classList.remove("visible");
    disconnectionMessage.classList.add("hidden");
    disconnectionMessage.textContent = "";
  }, 3000);
});

// ============================================================
//  CONFIRMATION ON TAB CLOSE/RELOAD
// ============================================================

window.addEventListener("beforeunload", function (e) {
  // Guard active matches only, not the hub or intentional mode changes.
  if (
    playerId !== null &&
    playerTeam !== null &&
    mainContent.classList.contains("visible") &&
    !window.__csaIntentionalNavigation &&
    !gameEnded
  ) {
    const confirmationMessage =
      "Are you sure you want to leave? You may lose your progress in the match.";
    e.preventDefault();
    (e || window.event).returnValue = confirmationMessage; // For old browsers
    return confirmationMessage; // For modern browsers
  }
});

// ============================================================
//  PLAYERS NAMES & SCOREBOARD
// ============================================================

// ============================================================
//  PRE-MATCH HUB (team pick + matchmaking)
// ============================================================

function isTeamPlayable(team) {
  if(cardArena)return !!team&&validateCardDeck(team.champions,cardCatalog,team.leaderId,team.domains).ok;
  return (
    !!team &&
    validateTeamComposition(team, { championDB, emblems: EMBLEMS, editMode }).ok
  );
}

function openHub() {
  showOverlay(hubScreen);
  mainContent.classList.remove("visible");
  mainContent.classList.add("hidden");
  selectedHubTeamId = teamStore.getSelectedId();
  setHubMode("player");
}

function setHubMode(mode) {
  hubMode = mode;
  const picksAiTeam = mode === "ai";
  document.getElementById("hubEyebrow").textContent = picksAiTeam
    ? "Play vs AI"
    : "Ready up";
  document.getElementById("hubTitle").textContent = picksAiTeam
    ? "Choose the AI's team"
    : "Choose your team";
  renderHub();
}

function renderHub() {
  // An edit-mode guest has no account, so there is no name to change or session to end,
  // but may still sign in to reach the account's teams.
  document.getElementById("hubSignInBtn").hidden = !!currentUserId || !supabase;
  document.getElementById("hubRenameBtn").hidden = !currentUserId;
  document.getElementById("hubSignOutBtn").hidden = !currentUserId;

  if(cardArena){
    document.getElementById("hubTitle").textContent=hubMode==="ai"?"Escolha o deck da IA":"Escolha seu deck";
    document.getElementById("hubEyebrow").textContent="ARENA DE CARTAS";
    const manage=document.querySelector('.hub-toolbar a');
    if(manage){manage.textContent="Montar deck";manage.onclick=e=>{e.preventDefault();openCardDeckEditor(teamStore,d=>{selectedHubTeamId=d.id;renderHub();},selectedHubTeamId);};}
  }
  const teams = teamStore.getAll();
  hubEmpty.hidden = teams.length > 0;

  if (!teams.some((team) => team.id === selectedHubTeamId)) {
    selectedHubTeamId = teams[0]?.id ?? null;
  }
  if (!teams.some((team) => team.id === selectedAiTeamId)) {
    selectedAiTeamId = teams.find(isTeamPlayable)?.id ?? null;
  }
  const selectedId = hubMode === "ai" ? selectedAiTeamId : selectedHubTeamId;

  const renderCard = (team) => {
    const playable = isTeamPlayable(team);
    return `
        <button type="button"
          class="hub-team-card ${team.id === selectedId ? "selected" : ""} ${playable ? "" : "is-invalid"}"
          data-team-id="${escapeHtml(team.id)}">
          ${cardArena?deckSummary(team):renderTeamSummary(team)}
          ${playable ? "" : '<span class="hub-team-invalid">Unavailable — fix it in Manage teams</span>'}
        </button>
      `;
  };
  const renderSection = (title, note, list) =>
    list.length === 0
      ? ""
      : `
        <div class="hub-section-head">
          <h3>${title}</h3>
          <p>${note}</p>
        </div>
        <div class="hub-team-grid">${list.map(renderCard).join("")}</div>
      `;

  hubTeamGrid.innerHTML =
    renderSection(cardArena?"Deck inicial":"Prebuilt",cardArena?"15 cartas com Líder. Até 2 cópias de cada Tática.":"Starter line-ups from the base game.",teamStore.getPrebuilt()) +
    renderSection(cardArena?"Meus decks":"My teams",cardArena?"Salvos neste dispositivo.":"Saved to your account.",teamStore.getCustom());

  updateHubActionState();
}

function updateHubActionState() {
  const picksAiTeam = hubMode === "ai";
  const ownTeamPlayable = isTeamPlayable(teamStore.getById(selectedHubTeamId));
  const busy = matchmaking || botMatchStarting;

  hubFindMatchBtn.hidden = picksAiTeam || matchmaking;
  hubFindMatchBtn.disabled = busy || !ownTeamPlayable || (cardArena && window.CSA_CONFIG?.standalone === true && !dedicatedOnline);
  if(cardArena&&window.CSA_CONFIG?.standalone&&!dedicatedOnline)hubFindMatchBtn.title="Servidor online não configurado.";
  else hubFindMatchBtn.removeAttribute("title");
  hubCancelBtn.hidden = picksAiTeam || !matchmaking;
  // The AI takes the arena's free slot, so it needs you to be alone in it.
  hubPlayAiBtn.hidden = picksAiTeam || matchmaking;
  hubPlayAiBtn.disabled = busy || !ownTeamPlayable || (!cardArena&&arenaPlayerCount > 1);

  hubAiBackBtn.hidden = !picksAiTeam;
  hubAiBackBtn.disabled = botMatchStarting;
  hubAiStartBtn.hidden = !picksAiTeam;
  hubAiStartBtn.disabled =
    botMatchStarting ||
    arenaPlayerCount > 1 ||
    !isTeamPlayable(teamStore.getById(selectedAiTeamId));

  hubTeamGrid.querySelectorAll(".hub-team-card").forEach((card) => {
    card.disabled = busy || (card.classList.contains("is-invalid") && (!cardArena || picksAiTeam));
  });
}

hubTeamGrid.addEventListener("click", (event) => {
  const card = event.target.closest(".hub-team-card");
  if (!card || card.disabled) return;
  if (hubMode === "ai") selectedAiTeamId = card.dataset.teamId;
  else selectedHubTeamId = card.dataset.teamId;
  hubTeamGrid
    .querySelectorAll(".hub-team-card")
    .forEach((el) => el.classList.toggle("selected", el === card));
  updateHubActionState();
});

/** Checks your selected team and loads it into the match UI; null if it can't play. */
function takeSelectedHubTeam() {
  const team = teamStore.getById(selectedHubTeamId);
  const check = team
    ? (cardArena?validateCardDeck(team.champions,cardCatalog,team.leaderId,team.domains):validateTeamComposition(team,{championDB,emblems:EMBLEMS,editMode}))
    : { ok: false, errors: ["Pick a team first."] };
  if (!check.ok) {
    hubStatus.textContent = check.errors[0];
    return null;
  }

  teamStore.setSelectedId(team.id);
  playerRoster = cardArena?[]:team.champions.slice(0,TEAM_SIZE);
  playerEmblems = team.emblems.slice();
  renderPlayerEmblemStrip();
  renderLineupBanner();
  return team;
}

hubFindMatchBtn.addEventListener("click", () => {
  const team = takeSelectedHubTeam();
  if (!team) return;
  if(cardArena&&localSolo&&dedicatedOnline){teamStore.setSelectedId(team.id);goToMatchMode(true,{ready:true});return;}

  matchmaking = true;
  hubStatus.textContent = "Searching for a match…";
  updateHubActionState();
  socket.emit("readyWithTeam", {
    teamId: team.id,
    champions: team.champions,
    leaderId: team.leaderId,
    domains: team.domains,
    emblems: team.emblems,
  });
});

hubCancelBtn.addEventListener("click", () => {
  matchmaking = false;
  hubStatus.textContent = "";
  updateHubActionState();
  socket.emit("cancelReadyWithTeam");
});

hubPlayAiBtn.addEventListener("click", () => {
  if (!isTeamPlayable(teamStore.getById(selectedHubTeamId))) return;
  if(cardArena&&!localSolo){teamStore.setSelectedId(selectedHubTeamId);goToMatchMode(false);return;}
  hubStatus.textContent = "";
  setHubMode("ai");
});

hubAiBackBtn.addEventListener("click", () => {
  hubStatus.textContent = "";
  setHubMode("player");
});

hubAiStartBtn.addEventListener("click", () => {
  const botTeam = teamStore.getById(selectedAiTeamId);
  if (!isTeamPlayable(botTeam)) {
    hubStatus.textContent = "Pick a valid team for the AI.";
    return;
  }
  const team = takeSelectedHubTeam();
  if (!team) return;

  botMatchStarting = true;
  hubStatus.textContent = "Starting the match…";
  updateHubActionState();
  socket.emit("startBotMatch", {
    playerTeam: { champions: team.champions, leaderId: team.leaderId, domains: team.domains, emblems: team.emblems },
    botTeam: { champions: botTeam.champions, leaderId: botTeam.leaderId, domains: botTeam.domains, emblems: botTeam.emblems },
  });
});

socket.on("botMatchRejected", (message) => {
  botMatchStarting = false;
  hubStatus.textContent = message || "The server could not start the match.";
  updateHubActionState();
});

socket.on("playerCountUpdate", (count) => {
  arenaPlayerCount = count;
  updateHubActionState();
});

teamStore.onSyncError = () => {
  hubStatus.textContent = "Could not sync with your account. Check your connection.";
};

// Teams edited on another tab or device reach the hub when the window regains focus.
async function refreshHubTeams() {
  if (hubScreen.classList.contains("hidden") || matchmaking) return;
  if (teamStore.userId) {
    try {
      await teamStore.load(teamStore.userId);
    } catch {
      /* keep showing the cached teams */
    }
  }
  renderHub();
}
window.addEventListener("focus", refreshHubTeams);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshHubTeams();
});

document.getElementById("hubRenameBtn").addEventListener("click", async () => {
  if (!currentUserId) {
    hubStatus.textContent = "Sign in with Google to change your display name.";
    return;
  }
  const entered = prompt("New display name (3–20 characters):", username ?? "");
  if (entered === null) return;
  const result = await saveDisplayName(currentUserId, entered);
  hubStatus.textContent = result.ok
    ? `Display name saved. "${result.profile.display_name}" applies the next time you sign in.`
    : NAME_ERRORS[result.reason];
});

document.getElementById("hubSignInBtn").addEventListener("click", () => {
  signInWithGoogle();
});

document.getElementById("hubSignOutBtn").addEventListener("click", async () => {
  await signOut();
  location.reload();
});

socket.on("readyWithTeamRejected", (message) => {
  matchmaking = false;
  hubStatus.textContent = message || "The server rejected that team.";
  updateHubActionState();
});

socket.on("allTeamsSelected", () => {
  matchmaking = false;
  botMatchStarting = false;
  hubMode = "player";
  hubStatus.textContent = "";
  hideOverlay(hubScreen);
  mainContent.classList.remove("hidden");
  mainContent.classList.add("visible");

  // Play main soundtrack playlist (main2 twice because it's shorter than main).
  audioManager.playMusic(["main", "main2", "main2"]);
  resetLineupMaterializationState();
});

// The account dropped mid-match and came back inside the reconnection window:
// skip the hub and go straight back into the match. The log starts empty.
socket.on("matchResumed", ({ turn, score, checkpoint, phase, roster, firstChoicePending: choicePending }) => {
  matchmaking = false;
  if (skipSlotBtn) {
    skipSlotBtn.removeEventListener("click", skipCurrentSlot);
    skipSlotBtn.addEventListener("click", skipCurrentSlot);
  }
  hideOverlay(loginScreen);
  hideOverlay(hubScreen);
  mainContent.classList.remove("hidden");
  mainContent.classList.add("visible");

  gameEnded = false;
  window.gameEnded = false;
  if (surrenderBtn) surrenderBtn.disabled = false;
  gameOverOverlay.classList.remove("active", "win-background", "lose-background");
  gameOverOverlay.classList.add("hidden");

  audioManager.playMusic(["main", "main2", "main2"]);

  if (Array.isArray(roster)) playerRoster=cardArena?roster.slice():roster.slice(0,TEAM_SIZE);
  resetLineupMaterializationState();

  currentTurn = turn;
  hasConfirmedEndTurn = false;
  isResolvingTurn = phase !== "planning";
  firstChoicePending = !!choicePending;
  firstChoiceResolved = !choicePending;
  syncLineupBannerLock();

  combatAnimations.handleCombatReset({ turn, score, checkpoint });
  renderLineupBanner();
});

// Icons and colors for affinities/classes live in the shared identity palette
// so badges, emblem tiles and the stylesheet all read from the same source.
const affinityBadgeByKey = Object.freeze(
  Object.fromEntries(
    Object.entries(ELEMENT_IDENTITIES).map(([key, { icon }]) => [key, icon]),
  ),
);

const championClassConfig = CLASS_IDENTITIES;

function toReadableLabel(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function normalizeChampionClassKeys(champion) {
  return getChampionClassKeys(champion).filter((key) => championClassConfig[key]);
}

function getChampionFrontBadges(champion) {
  const affinityKeys = getChampionAffinityKeys(champion);
  const badges = [];

  normalizeChampionClassKeys(champion).forEach((classKey) => {
    const classInfo = championClassConfig[classKey];
    badges.push({
      type: "class",
      label: `Class: ${classInfo.label}`,
      iconText: classInfo.icon,
      iconUrl: classInfo.iconUrl ?? null,
    });
  });

  affinityKeys.forEach((affinityKey) => {
    badges.push({
      type: "affinity",
      label: `Affinity: ${toReadableLabel(affinityKey)}`,
      iconText: affinityBadgeByKey[affinityKey] ?? "✨",
      iconUrl: ELEMENT_IDENTITIES[affinityKey]?.iconUrl ?? null,
    });
  });

  return badges;
}

function renderChampionIdentityBadgesMarkup(champion) {
  return getChampionFrontBadges(champion)
    .map(
      ({ type, iconText, iconUrl, label }) => `
        <span class="champion-identity-badge champion-identity-badge-${type}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">
          ${
            iconUrl
              ? `<img class="champion-identity-badge-image" src="${escapeHtml(iconUrl)}" alt="${escapeHtml(label)}">`
              : escapeHtml(iconText)
          }
        </span>
      `,
    )
    .join("");
}

function getPlayerRosterForEmblemEligibility() {
  return (playerRoster || []).filter(Boolean);
}

function renderPlayerEmblemStrip() {
  renderEmblemStrip("playerLineupEmblems", playerEmblems, (emblem) =>
    evaluateEmblemRequirements(emblem, getPlayerRosterForEmblemEligibility()),
  );
}

/**
 * The opponent's emblems the server has revealed so far. Their requirement
 * counts stay out: read against their roster they would expose champions the
 * line-up still keeps hidden.
 */
function renderOpponentEmblemStrip() {
  renderEmblemStrip("opponentLineupEmblems", opponentEmblems, () => null);
}

function renderEmblemStrip(stripId, emblemKeys, getRequirementStatus) {
  const strip = document.getElementById(stripId);
  if (!strip) return;

  const emblems = Array.isArray(emblemKeys) ? emblemKeys : [];
  if (!emblems.length) {
    strip.classList.add("hidden");
    strip.innerHTML = "";
    return;
  }

  strip.classList.remove("hidden");
  strip.innerHTML = emblems
    .map((emblemKey) => {
      const emblem = EMBLEMS.find((entry) => entry.key === emblemKey) || null;
      if (!emblem) return "";

      return `
        <button type="button" class="lineup-emblem-chip" data-emblem-key="${escapeHtml(emblem.key)}" title="${escapeHtml(emblem.name || emblem.key)}">
          <span class="lineup-emblem-chip-code">${escapeHtml(getEmblemShortCode(emblem))}</span>
        </button>
      `;
    })
    .join("");

  strip.querySelectorAll(".lineup-emblem-chip").forEach((button) => {
    const emblemKey = button.dataset.emblemKey;
    const emblem = EMBLEMS.find((entry) => entry.key === emblemKey);
    if (!emblem) return;

    const requirementStatus = getRequirementStatus(emblem);
    button.addEventListener("mouseenter", () =>
      showEmblemTooltip(button, emblem, requirementStatus),
    );
    button.addEventListener("mouseleave", hideEmblemTooltip);
    button.addEventListener("focus", () =>
      showEmblemTooltip(button, emblem, requirementStatus),
    );
    button.addEventListener("blur", hideEmblemTooltip);
  });
}

function renderLineupChipContent(champion, slotIndex) {
  if (!champion) {
    return `<span class="lineup-chip-slot-number">${slotIndex + 1}</span>`;
  }

  return `
    <span class="lineup-chip-inner">
      <img class="lineup-chip-portrait" src="${escapeHtml(champion.portrait || "/assets/portraits/placeholder.webp")}" alt="${escapeHtml(champion.name || "Champion")}">
      <span class="lineup-chip-identity-row">
        ${renderChampionIdentityBadgesMarkup(champion)}
      </span>
    </span>
  `;
}

// --- Lineup banner & initial 1v1 selection UI ---
let playerRoster = Array(TEAM_SIZE).fill(null); // copy of the player's confirmed roster
let firstChoicePending = false;
let firstChoiceSelected = null;
let firstChoiceResolved = false; // true once the first champion has been decided; chips stop opening the 1v1 overlay
const materializedLineupChampions = new Set();

// Where each line-up champion of either team stands, decided by the server.
let lineupStatuses = {};
let enemyLineupStatuses = {};
let lastLineupsByTeam = {};

// --- Manual mid-match summon from lineup ---
// Eligibility (slot free, once per turn) is server-authoritative; this only
// tracks a request in flight so we don't double-submit while awaiting a reply.
let pendingSummonChampionKey = null;
let pendingSummonHandCount = 0;

const lineupBanner =
  document.getElementById("playerLineupBanner") ||
  document.getElementById("lineupBanner");
const lineupChips =
  document.getElementById("playerLineupChips") ||
  document.getElementById("lineupChips");
const firstChoiceOverlay = document.getElementById("firstChoiceOverlay");
const firstChoiceChips = document.getElementById("firstChoiceChips");
const firstChoiceCancel = document.getElementById("firstChoiceCancel");

function syncLineupBannerLock() {
  if (!lineupBanner) return;

  const locked = isResolvingTurn || gameEnded;
  lineupBanner.classList.toggle("input-locked", locked);
  lineupBanner.setAttribute("aria-disabled", String(locked));
}

// A duo's cores collapse into a single entry: they are summoned as one, so
// offering two chips that do the same thing would misrepresent the action.
function lineupEntries(championKeys) {
  const entries = [];
  const seenDuos = new Set();

  championKeys.forEach((championKey, index) => {
    const duo = getDuoForCore(championKey);

    if (!duo) {
      entries.push({ index, championKey });
      return;
    }

    if (seenDuos.has(duo.key)) return;
    seenDuos.add(duo.key);
    entries.push({ index, championKey: duo.cores[0], duo });
  });

  return entries;
}

function lineupEntryStatus({ championKey, duo }) {
  const keys = duo ? duo.cores : [championKey];
  if (!keys.length) return "reserve";

  const statuses = keys.map((key) => lineupStatuses[key] ?? "reserve");

  if (statuses.includes("nothingness")) return "nothingness";
  if (statuses.every((status) => status === "dead")) return "dead";
  return statuses.every((status) => status === "reserve") ? "reserve" : "field";
}

function renderLineupBanner() {
  if(cardArena){paintCardRail();return;}
  if (!lineupBanner || !lineupChips) return;
  lineupChips.innerHTML = "";
  let hasAny = false;
  lineupEntries(playerRoster || []).forEach((entry) => {
    const { index: idx, championKey: champKey, duo } = entry;

    const chip = document.createElement("div");
    chip.className = "lineup-chip";
    chip.dataset.index = idx;
    chip.dataset.championKey = champKey || "";
    chip.title = duo
      ? `${duo.name} — summoned together, and they need ${duo.cores.length} free spaces`
      : champKey
        ? championDB[champKey]?.name || champKey
        : `Slot ${idx + 1}`;
    chip.classList.toggle(
      "selected",
      !!champKey &&
        (duo ? duo.cores.includes(firstChoiceSelected) : champKey === firstChoiceSelected),
    );
    chip.classList.toggle("duo-chip", !!duo);

    const status = lineupEntryStatus(entry);
    chip.classList.toggle("materialized", status !== "reserve");
    chip.classList.toggle("is-dead", status === "dead");
    chip.classList.toggle("in-nothingness", status === "nothingness");
    chip.classList.toggle(
      "summon-locked",
      firstChoiceResolved &&
        !!champKey &&
        !chip.classList.contains("materialized") &&
        pendingSummonChampionKey === champKey,
    );

    if (duo) {
      chip.innerHTML = renderLineupChipContent(duo, idx);
      hasAny = true;
    } else if (champKey && championDB[champKey]) {
      chip.innerHTML = renderLineupChipContent(championDB[champKey], idx);
      hasAny = true;
    } else {
      chip.innerHTML = renderLineupChipContent(null, idx);
    }

    // Before the first choice is resolved: chip opens the 1v1 overlay/selection.
    // After it's resolved: chip lets the player manually summon that champion (once per turn).
    chip.setAttribute("role", "button");
    if (!firstChoiceResolved) {
      chip.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!firstChoicePending) {
          // quick open full overlay
          openFirstChoiceOverlay();
          return;
        }
        const key = chip.dataset.championKey;
        if (!key) return;
        chooseFirstChampion(key);
      });
    } else {
      chip.addEventListener("click", (e) => {
        e.stopPropagation();
        requestSummonFromLineup(chip);
      });
    }

    lineupChips.appendChild(chip);
  });

  lineupBanner.classList.toggle("hidden", !hasAny);
  syncLineupBannerLock();
}

/** Handles a click on a lineup chip after the 1v1 first-choice phase, to manually summon that champion. */
/** Eligibility is decided by the server; this only guards against double-submitting the same request. */
function requestSummonFromLineup(chip) {
  if (isResolvingTurn || gameEnded) return;

  const championKey = chip.dataset.championKey;
  if (!championKey) return;

  if (chip.classList.contains("materialized")) {
    logCombat("This champion has already been summoned this match.");
    return;
  }

  emitLineupSummon(championKey);
}

/** Sends a line-up summon request, unless one is already awaiting a server reply. */
/** Returns whether the request was actually sent. */
function emitLineupSummon(championKey) {
  if (isResolvingTurn || gameEnded) return false;
  if (!championKey || pendingSummonChampionKey) return false;

  pendingSummonChampionKey = championKey;
  if(cardArena)pendingSummonHandCount=cardCopyCount(cardState?.teams?.find(t=>t.team===playerTeam)?.hand,championKey);
  socket.emit("summonFromLineup", { championKey });
  return true;
}

// ============================================================
//  UNUSED SUMMON REMINDER
// ============================================================
// Raised when the player is about to end a turn while a line-up summon is still
// available. Whether one is available is decided by the server and shipped with
// every gameStateUpdate; the client only decides when to raise the reminder.

let lineupSummonState = { canSummon: false, champions: [] };
let summonReminderEndsTurn = false;

const summonReminderOverlay = document.getElementById("summonReminderOverlay");
const summonReminderChips = document.getElementById("summonReminderChips");
const summonReminderDismiss = document.getElementById("summonReminderDismiss");
const summonReminderDontShow = document.getElementById("summonReminderDontShow");

// Reset on every combatReset — the checkbox only silences the reminder for
// the current match, not across matches or page reloads.
let summonReminderSuppressed = false;

function isSummonReminderOpen() {
  return summonReminderOverlay?.classList.contains("active") === true;
}

/** Line-up champions the server would accept as a summon right now. */
function getSummonableLineupChampions() {
  if (!lineupSummonState?.canSummon) return [];
  return (lineupSummonState.champions || []).filter((key) => championDB[key]);
}

function openSummonReminder(championKeys) {
  if (!summonReminderOverlay || !summonReminderChips) return;

  summonReminderChips.classList.remove("is-busy");
  summonReminderChips.innerHTML = "";

  lineupEntries(championKeys).forEach(({ championKey, duo }) => {
    const entity = duo ?? championDB[championKey];

    const button = document.createElement("button");
    button.type = "button";
    button.className = "summon-reminder-chip";
    button.dataset.championKey = championKey;
    button.setAttribute("role", "listitem");

    button.innerHTML = `
      <span class="lineup-chip">${renderLineupChipContent(entity, 0)}</span>
      <span class="summon-reminder-chip-name">${escapeHtml(entity.name || championKey)}</span>
    `;

    button.addEventListener("click", () => summonFromReminder(button));
    summonReminderChips.appendChild(button);
  });

  if (summonReminderDontShow) summonReminderDontShow.checked = false;

  summonReminderOverlay.classList.remove("hidden");
  // Force a reflow so the dialog animates in instead of appearing already opaque.
  void summonReminderOverlay.offsetWidth;
  summonReminderOverlay.classList.add("active");

  summonReminderChips.querySelector(".summon-reminder-chip")?.focus();
}

function closeSummonReminder() {
  if (!summonReminderOverlay) return;

  summonReminderOverlay.classList.remove("active");
  summonReminderChips?.classList.remove("is-busy");
  summonReminderEndsTurn = false;

  // Kept in the layout until the fade-out ends, then taken out of the page.
  window.setTimeout(() => {
    if (!isSummonReminderOpen()) summonReminderOverlay.classList.add("hidden");
  }, 300);
}

/** Summons the picked champion; the turn is ended once the server confirms it. */
function summonFromReminder(chipButton) {
  const championKey = chipButton?.dataset.championKey;
  if (!emitLineupSummon(championKey)) return;

  summonReminderEndsTurn = true;

  summonReminderChips.classList.add("is-busy");
  chipButton.classList.add("is-pending");
}

/** Called once the server confirms (or rejects) a summon requested from the reminder. */
function resolveSummonReminderRequest({ summoned }) {
  if (!isSummonReminderOpen()) {
    summonReminderEndsTurn = false;
    return;
  }

  if (!summoned) {
    // Rejected: hand the dialog back to the player instead of ending the turn.
    summonReminderEndsTurn = false;
    summonReminderChips?.classList.remove("is-busy");
    summonReminderChips
      ?.querySelector(".summon-reminder-chip.is-pending")
      ?.classList.remove("is-pending");
    return;
  }

  const shouldEndTurn = summonReminderEndsTurn;
  closeSummonReminder();
  if (shouldEndTurn) endTurn();
}

/**
 * End-of-turn gate: ends the turn straight away, unless the player still has a
 * line-up summon available — in that case the reminder is raised first.
 */
function requestEndTurn() {
  if(cardArena){if(!isResolvingTurn&&!gameEnded&&cardState?.turn>0)endTurn();return;}
  if (hasConfirmedEndTurn || isSummonReminderOpen()) return;

  const summonable = getSummonableLineupChampions();
  if (!summonable.length || summonReminderSuppressed) {
    endTurn();
    return;
  }

  openSummonReminder(summonable);
}

summonReminderDismiss?.addEventListener("click", () => {
  if (summonReminderDontShow?.checked) summonReminderSuppressed = true;

  closeSummonReminder();
  endTurn();
});

// Dismissing without choosing leaves the turn open — the End turn button in the
// header is the way back out, so the player is never cornered by the reminder.
summonReminderOverlay?.addEventListener("click", (event) => {
  if (event.target === summonReminderOverlay) closeSummonReminder();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && isSummonReminderOpen()) closeSummonReminder();
});

endTurnBtn?.addEventListener("click", () => requestEndTurn());

let firstChoiceLeaderId=null;
function openFirstChoiceOverlay() {
  if (!firstChoiceOverlay) return;
  firstChoiceOverlay.classList.remove("hidden");
  firstChoiceOverlay.focus?.();
  // render chips
  firstChoiceChips.innerHTML = "";
  (playerRoster || []).forEach((champKey, idx) => {
    const chip = document.createElement("div");
    chip.className = "lineup-chip";
    chip.dataset.index = idx;
    chip.dataset.championKey = champKey || "";
    chip.title = champKey
      ? championDB[champKey]?.name || champKey
      : `Slot ${idx + 1}`;

    chip.innerHTML=cardArena?cardMarkup(champKey,{cost:false,leader:champKey===firstChoiceLeaderId}):renderLineupChipContent(champKey&&championDB[champKey]?championDB[champKey]:null,idx);
    if(cardArena)chip.classList.add("arena-cardface");

    chip.addEventListener("click", (e) => {
      e.stopPropagation();
      const key = chip.dataset.championKey;
      if (!key) return;
      if(cardArena)openCardInspection(key,{leader:key===firstChoiceLeaderId,opening:true,canPlay:firstChoicePending,onPlay:()=>chooseFirstChampion(key)});
      else chooseFirstChampion(key);
    });

    firstChoiceChips.appendChild(chip);
  });
}

function closeFirstChoiceOverlay() {
  if (!firstChoiceOverlay) return;
  firstChoiceOverlay.classList.add("hidden");
}

function chooseFirstChampion(championKey) {
  if (!firstChoicePending) return;
  if (!championKey) return;
  socket.emit("chooseFirstChampion", { championKey });
  firstChoiceSelected = championKey;
  firstChoicePending = false; // disable further picks locally until server ack
  // show waiting state
  firstChoiceChips.innerHTML = `<div style="color:#e6fff2;">Waiting for opponent...</div>`;
  // highlight chosen chip in banner
  Array.from(lineupChips.children).forEach((c) => {
    c.classList.toggle("selected", c.dataset.championKey === championKey);
  });
}

function syncMaterializedLineupChampions(gameStateChampions = []) {
  gameStateChampions.forEach((champion) => {
    if (!champion?.championKey || champion.team == null) return;
    materializedLineupChampions.add(`${champion.team}:${champion.championKey}`);
  });

  if (!lineupChips || playerTeam === null) return;

  renderLineupBanner();
}

function resetLineupMaterializationState() {
  materializedLineupChampions.clear();
  lineupStatuses = {};
  enemyLineupStatuses = {};
  if (!lineupChips) return;
  Array.from(lineupChips.children).forEach((chip) => {
    chip.classList.remove("materialized", "is-dead", "in-nothingness");
  });
}

firstChoiceCancel?.addEventListener("click", () => {
  closeFirstChoiceOverlay();
});

// Socket events for first-choice flow
socket.on("requestFirstChampionSelection", ({ roster, team, leaderId }) => {
  firstChoiceLeaderId=leaderId??null;
  // roster: array of championKeys
  if (Array.isArray(roster)) playerRoster=cardArena?roster.slice():roster.slice(0,TEAM_SIZE);
  resetLineupMaterializationState();
  firstChoicePending = true;
  firstChoiceSelected = null;
  firstChoiceResolved = false;
  renderLineupBanner();
  openFirstChoiceOverlay();
});

socket.on("firstChampionChoicesFinalized", () => {
  firstChoicePending = false;
  firstChoiceResolved = true;
  closeFirstChoiceOverlay();
  // rebuild banner read-only, without the click listener that opens the overlay
  renderLineupBanner();
});

// ============================================================
//  CHAMPION MANAGEMENT
// ============================================================

socket.on("championArrived", (payload) => {
  combatAnimations.handleChampionArrived(payload);
});

socket.on("championRemoved", (payload) => {
  combatAnimations.handleChampionRemoved(payload);
  // After removal, re-sort DOM to match logical slot order
  sortTeamContainersByCombatSlot();
});

/** Creates and renders a new champion on the battlefield. */
function createNewChampion(championData) {
  const baseData = championDB[championData.championKey];
  if (!baseData) throw new Error("Invalid champion");

  const champion = Champion.fromBaseData(
    baseData,
    championData.id,
    championData.team,
    { combatSlot: championData.combatSlot ?? null },
  );
  champion.championKey=championData.championKey;
  if(cardArena){champion.runtime={...champion.runtime,...championData.runtime,cardBattle:true};champion.skills=ensureCombatantBasics(champion.skills); }
  champion.baseAttack = baseData.Attack;
  champion.baseDefense = baseData.Defense;
  champion.baseSpeed = baseData.Speed;
  champion.baseCritical = baseData.Critical ?? 0;
  champion.baseLifeSteal = baseData.LifeSteal ?? 0;

  activeChampions.set(champion.id, champion);

  const teamContainer = document.querySelector(`.team-${champion.team}`);
  champion.render(teamContainer, {
    onSkillClick: handleSkillUsage,
    onDelete: deleteChampion,
    onPortraitClick: openChampionOverlay,
    // Adds hover/touch overlay on the portrait
    onPortraitHover: (champ) => showQuickStatsOverlay(champ),
    onPortraitHoverOut: hideQuickStatsOverlay,
    // Adds hover/touch overlay on the skills
    showSkillOverlay: showSkillOverlay,
    removeSkillOverlay: removeSkillOverlay,
    editMode: editMode,
  });

  // Held out of sight until its own entrance plays: the state that draws the
  // portrait always reaches the client before the animation queue gets here.
  if (championData.runtime?.arrivalVfx) champion.el?.classList.add("arriving");

  // Adds listeners for hover/touch on the portrait
  setTimeout(() => {
    const el = teamContainer.querySelector(
      `.champion[data-champion-id='${champion.id}'] .portrait`,
    );
    if (el) {
      // Desktop: hover
      el.addEventListener("mouseenter", (e) => {
        if (window.ontouchstart === undefined) showQuickStatsOverlay(champion);
      });
      el.addEventListener("mouseleave", (e) => {
        if (window.ontouchstart === undefined) hideQuickStatsOverlay();
      });
      // Mobile: touch
      el.addEventListener(
        "touchstart",
        (e) => {
          showQuickStatsOverlay(champion);
          e.stopPropagation();
        },
        { passive: true },
      );
      el.addEventListener(
        "touchend",
        (e) => {
          hideQuickStatsOverlay();
          e.stopPropagation();
        },
        { passive: true },
      );
    }
  }, 0);

  // After creation, re-sort DOM to match logical slot order
  // (in case of respawn or debug add)
  sortTeamContainersByCombatSlot();

  return champion;
}

// Ensures the DOM order of .champion elements in each .team-X container matches logical combatSlot order
function sortTeamContainersByCombatSlot() {
  // For each team present in the DOM
  const teamNumbers = new Set(
    Array.from(activeChampions.values()).map((c) => c.team),
  );
  for (const team of teamNumbers) {
    const teamContainer = document.querySelector(`.team-${team}`);
    if (!teamContainer) continue;
    // Get all champion elements in this container
    const championEls = Array.from(teamContainer.querySelectorAll(".champion"));
    // Map: championId -> element
    const elById = new Map(
      championEls.map((el) => [el.dataset.championId, el]),
    );
    // Get all active champions for this team, sorted by combatSlot
    const sorted = Array.from(activeChampions.values())
      .filter((c) => c.team === team)
      .sort((a, b) => (a.combatSlot ?? 0) - (b.combatSlot ?? 0));
    championEls.forEach((el) => el.remove());
    teamContainer.querySelectorAll(".team-row").forEach((row) => row.remove());
    // Rows split on the same boundary the engine uses, so adjacency never crosses one.
    const rows = new Map();
    sorted.forEach((champ, index) => {
      const el = elById.get(champ.id?.toString() || champ.id);
      if (!el) return;
      const slot = Number.isInteger(champ.combatSlot) ? champ.combatSlot : index;
      const rowIndex = Math.floor(slot / ARENA_ROW_SIZE);
      if (!rows.has(rowIndex)) {
        const row = document.createElement("div");
        row.className = "team-row";
        rows.set(rowIndex, row);
      }
      rows.get(rowIndex).appendChild(el);
    });
    // A mid-turn resync (e.g. a DoT death at turn start) re-runs this while the
    // action bar is up: rows must go back above it, not after it.
    const actionBar = teamContainer.querySelector(".action-bar");
    [...rows.keys()]
      .sort((a, b) => a - b)
      .forEach((rowIndex) => teamContainer.insertBefore(rows.get(rowIndex), actionBar));
  }
}

/** Remove a champion from the local team (edit mode / debug). */
function deleteChampion(championId) {
  const champion = activeChampions.get(championId);
  if (!(champion instanceof Champion)) {
    console.error("Champion not found.");
    return;
  }
  if (champion.team !== playerTeam) {
    alert("You can only remove champions from your team.");
    return;
  }
  if (confirm("Are you sure you want to remove this champion?")) {
    socket.emit("removeChampion", { championId });
  }
}

// ============================================================
//  SKILL USAGE & TARGET SELECTION
// ============================================================

/** Extracts the context (champion + skill) from a skill button. */
function getSkillContext(button) {
  const userId = button.dataset.championId;
  const skillKey = button.dataset.skillKey;

  const user = activeChampions.get(userId);
  if (!user) return null;

  const skill = user.skills.find((s) => s.key === skillKey);
  if (!skill) return null;

  return { user, skill, userId, skillKey };
}

/** Main handler: validates and requests skill usage from the server. */
async function handleSkillUsage(button) {
  if (window.gameEnded) {
    alert("The game has ended. No actions can be performed.");
    return;
  }

  if (button.disabled) return;

  const ctx = getSkillContext(button);
  if (!ctx) return;

  const { user, userId, skillKey, skill } = ctx;

  if (user.team !== playerTeam) {
    alert("You can only use skills of champions on your team.");
    return;
  }

  if (!editMode.actMultipleTimesPerTurn && user.hasActedThisTurn) {
    alert(`${user.name} has already acted this turn.`);
    return;
  }

  const cost = user.getSkillCost(skill);

  if (!editMode.freeCostSkills && cost > (cardArena?currentEnergy(user):user.momentum)) {
    alert(cardArena?"Energia insuficiente.":"Not enough Momentum.");
    user.updateUI(currentTurn);
    return;
  }

  // Requests authorization from the server before resolving targets
  socket.emit("requestSkillUse", { userId, skillKey });
}

socket.on("skillDenied", (message) => {
  const text = resolveText(message, getLocale());
  console.warn("[SkillDenied]", text);
  alert(text);
});

socket.on("skillApproved", async ({ userId, skillKey }) => {
  const user = activeChampions.get(userId);
  if (!user) return;

  if (skillKey === CLAIM_ACTION_KEY) {
    if (!editMode.actMultipleTimesPerTurn) {
      user.markActionTaken();
      user.updateUI(currentTurn);
    }

    socket.emit("useSkill", { userId, skillKey, targetIds: {} });
    document.getElementById("undo-actions-btn").disabled = false;

    if (!editMode.actMultipleTimesPerTurn) {
      advanceActionBarSlot(userId);
    }

    return;
  }

  const skill = user.skills.find((s) => s.key === skillKey);
  if (!skill) return;

  // Collects targets on the client
  const targets = await collectClientTargets(user, skill);
  if (!targets) return;

  const targetIds = {};
  for (const role in targets) {
    targetIds[role] = targets[role].id;
  }

  // Marks the action only after resolving targets
  if (!editMode.actMultipleTimesPerTurn) {
    user.markActionTaken();
    user.updateUI(currentTurn);
  }

  socket.emit("useSkill", { userId, skillKey, targetIds });
  // Enables undo immediately after queuing the action
  document.getElementById("undo-actions-btn").disabled = false;
  if (!editMode.actMultipleTimesPerTurn) {
    advanceActionBarSlot(userId);
  }
});

// ============================================================
//  LINEUP BANNERS
// ============================================================
// Player's own banner stays owned by renderLineupBanner() (playerRoster-driven).
// This one only fills the opponent's read-only banner from server-authoritative rosters.

function paintCardRail(){
  if(!cardArena||!cardState)return;
  renderCardRail(cardState,playerTeam,{selectCardAlly,opening:firstChoicePending&&!firstChoiceResolved,locked:isResolvingTurn||gameEnded||hasConfirmedEndTurn,summon:(id,choices)=>{
    if(firstChoicePending&&!firstChoiceResolved)chooseFirstChampion(id);
    else if(choices)socket.emit("playCardTactic",{cardId:id,...choices});
    else emitLineupSummon(id);
  }});
}
function renderLineupBanners(lineupsByTeam = {}) {
  if(cardArena){paintCardRail();return;}
  const opponentBanner = document.getElementById("opponentLineupBanner");
  const opponentChipsContainer = document.getElementById("opponentLineupChips");
  if (!opponentBanner || !opponentChipsContainer || playerTeam === null) return;

  const enemyTeam = playerTeam === 1 ? 2 : 1;
  const enemyLineup = lineupsByTeam?.[enemyTeam] || [];

  if (enemyLineup.length === 0) {
    opponentBanner.classList.add("hidden");
    opponentBanner.setAttribute("aria-hidden", "true");
    return;
  }

  opponentBanner.classList.remove("hidden");
  opponentBanner.setAttribute("aria-hidden", "false");

  opponentChipsContainer.innerHTML = enemyLineup
    .map((champKey, idx) => {
      const champion = champKey ? championDB[champKey] : null;

      const status = champKey
        ? (enemyLineupStatuses[champKey] ?? "reserve")
        : "reserve";
      const isMaterialized = status !== "reserve";

      const chipClass = `lineup-chip${
        isMaterialized ? " materialized" : " unrevealed"
      }${status === "dead" ? " is-dead" : ""}${
        status === "nothingness" ? " in-nothingness" : ""
      }`;

      if (!isMaterialized) {
        return `
          <div
            class="${chipClass}"
            title="Champion not revealed"
            aria-label="Champion not revealed"
          >
            <span class="lineup-chip-unknown">?</span>
          </div>
        `;
      }

      const title = champion?.name || champKey;

      return `
        <div class="${chipClass}" title="${title}">
          ${renderLineupChipContent(champion, idx)}
        </div>
      `;
    })
    .join("");
}

// ============================================================
//  TURN MANAGEMENT
// ============================================================

socket.on("gameStateUpdate", (gameState) => {
  if(cardArena&&gameState.cardBattle){
    cardState=gameState.cardBattle;
    const own=cardState.teams.find(t=>t.team===playerTeam);
    if(pendingSummonChampionKey&&own&&cardCopyCount(own.hand,pendingSummonChampionKey)<pendingSummonHandCount){
      pendingSummonChampionKey=null;pendingSummonHandCount=0;
    }
    paintCardRail();
  }
  const serverEmblems = gameState?.playerEmblems?.[playerTeam] ?? [];
  if (
    playerTeam !== null &&
    Array.isArray(serverEmblems) &&
    serverEmblems.length
  ) {
    playerEmblems = serverEmblems.slice();
  }

  if (playerTeam !== null) {
    if (!gameState?.lineupSummons) {
      // Older server payload: without it the client can never tell that a summon
      // is still available, so the end-of-turn reminder would stay silent.
      console.warn(
        "[GAME STATE] Payload has no lineupSummons — is the server running the current build?",
      );
    }

    lineupSummonState = gameState?.lineupSummons?.[playerTeam] ?? {
      canSummon: false,
      champions: [],
    };

    lineupStatuses = gameState?.lineupStatus?.[playerTeam] ?? {};
    opponentEmblems =
      gameState?.playerEmblems?.[playerTeam === 1 ? 2 : 1] ?? [];
    enemyLineupStatuses =
      gameState?.lineupStatus?.[playerTeam === 1 ? 2 : 1] ?? {};
  }

  syncMaterializedLineupChampions(gameState?.champions || []);
  lastLineupsByTeam = gameState?.lineups ?? {};
  // Repainting here during a resolution would show a death on the banner while
  // the champion is still standing on the board.
  if (!isResolvingTurn && !cardArena) renderLineupBanners(lastLineupsByTeam); // card rail was painted above
  renderPlayerEmblemStrip();
  renderOpponentEmblemStrip();
  combatAnimations.handleGameStateUpdate(gameState);

  if (
    pendingSummonChampionKey &&
    playerTeam !== null &&
    materializedLineupChampions.has(`${playerTeam}:${pendingSummonChampionKey}`)
  ) {
    pendingSummonChampionKey = null;
    renderLineupBanner();
    resolveSummonReminderRequest({ summoned: true });
  }
});

socket.on("actionFailed", (message) => {
  console.warn("[ActionFailed]", message);
  pendingSummonChampionKey = null;
  resolveSummonReminderRequest({ summoned: false });
  combatAnimations.handleActionFailed(message);
});

socket.on("combatReset", ({ turn = 1, score, checkpoint } = {}) => {
  currentTurn = turn;
  hasConfirmedEndTurn = false;
  isResolvingTurn = false;
  gameEnded = false;
  pendingSummonChampionKey = null;
  summonReminderSuppressed = false;
  syncLineupBannerLock();

  closeSummonReminder();
  removeActionBar();
  combatAnimations.handleCombatReset({ turn, score, checkpoint });
});

socket.on("turnLocked", () => {
  pendingRotationSelection?.abort();
  document.getElementById("undo-actions-btn").disabled = true;
  hasConfirmedEndTurn = false;
  isResolvingTurn = true;
  syncLineupBannerLock();
  closeSummonReminder();
  removeActionBar();
});

socket.on("turnUpdate", (payload) => {
  combatAnimations.handleTurnUpdate(payload);
});

socket.on("gameOver", (data) => {
  combatAnimations.handleGameOver(data);
  gameEnded = true;
  syncLineupBannerLock();
  closeSummonReminder();

  // Stop music when game is over
  if (audioManager.stopMusic) audioManager.stopMusic();

  removeActionBar();
});

socket.on("actionsCanceled", () => {
  document.getElementById("undo-actions-btn").disabled = true;

  hasConfirmedEndTurn = false;

  activeChampions.forEach((champion) => {
    champion.resetActionStatus();
    const context = {
      freeCostSkills: editMode?.freeCostSkills === true,
    };
    champion.updateUI(context);
  });

  if (playerTeam !== null) initActionBar();
});

/** Applies the turn transition on the client: resets actions and updates the UI. */
function applyTurnUpdate(turn) {
  currentTurn = turn;
  combatAnimations.updateTurnDisplay(currentTurn);
  hasConfirmedEndTurn = false;
  isResolvingTurn = false;
  syncLineupBannerLock();
  pendingSummonChampionKey = null;
  closeSummonReminder();
  renderLineupBanners(lastLineupsByTeam);
  renderLineupBanner();

  activeChampions.forEach((champion) => champion.resetActionStatus());

  activeChampions.forEach((champion) => {
    const context = {
      freeCostSkills: editMode?.freeCostSkills === true,
    };
    champion.updateUI(context);
    requestAnimationFrame(() => {
      (StatusIndicator.updateChampionIndicators(champion),
        syncChampionVFX(champion));
    });
  });

  // Initializes action selection by slot
  if (playerTeam !== null) initActionBar();

  logCombat(`Start of Turn ${currentTurn}`);
}

function endTurn() {
  // Reached again by any state refresh that rebuilds an already-finished action
  // bar, so a repeat call is normal and stays silent.
  if (hasConfirmedEndTurn) return;

  socket.emit("endTurn");
  hasConfirmedEndTurn = true;
  if(cardArena)paintCardRail();
  removeActionBar();
  logCombat(
    "You have confirmed the end of the turn. Waiting for the other player...",
  );

  document.getElementById("undo-actions-btn").disabled = false;
}

socket.on("playerConfirmedEndTurn", (playerSlot) => {
  const playerName = playerNames.get(playerSlot);
  if (playerSlot !== playerTeam - 1) {
    logCombat(
      `${playerName} confirmed the end of the turn. Waiting for your confirmation.`,
    );
  }
});

socket.on("waitingForOpponentEndTurn", (message) => {
  logCombat(message);
});

// ============================================================
//  COMBAT LOG
// ============================================================

socket.on("combatAction", (envelope) => {
  combatAnimations.handleCombatAction(envelope);
});

socket.on("combatPhaseComplete", () => {
  combatAnimations.handleCombatPhaseComplete();
});

socket.on("combatLog", (message) => {
  logCombat(resolveText(message, getLocale()));
});

function logCombat(text) {
  if (typeof text !== "string" || !text) return;
  combatAnimations.handleCombatLog(text);
}

// ============================================================
//  ACTION BAR (slot-by-slot action selection)
// ============================================================

// Action bar state
let actionBarSlotOrder = []; // champion IDs for the player, sorted by combatSlot
let currentActionBarSlot = 0;
let actionBarEl = null; // reference to the .action-bar element in the DOM

function getCardEnergyPreparation(champion) {
  if(!cardArena||!champion?.alive||champion.team!==playerTeam||!cardState||cardState.turn<=0)return null;
  const field=cardState.teams.find(t=>t.team===playerTeam)?.field.find(f=>f.id===champion.id);
  if(!field)return null;
  const momentum=cardState.momentum[playerTeam-1];
  const reason=isResolvingTurn||gameEnded||hasConfirmedEndTurn?"Fora da fase de preparação":field.energyPreparedThisTurn?"Energia já preparada neste turno":momentum<CARD_BATTLE.ENERGY_COST?"Momentum insuficiente":"";
  return {allowed:!reason&&canPrepareCardEnergyFromView(cardState,playerTeam,champion.id),reason};
}
function requestCardEnergyPreparation(champion) {
  const live=activeChampions.get(champion?.id);
  if(!getCardEnergyPreparation(live)?.allowed)return false;
  socket.emit("prepareCardEnergy",{userId:live.id});
  return true;
}
function getActionBarChampion() {
  if (currentActionBarSlot >= actionBarSlotOrder.length) return null;
  return activeChampions.get(actionBarSlotOrder[currentActionBarSlot]) ?? null;
}

function isChampionAutoSkippedInActionBar(champion) {
  if (!champion || !champion.alive) return true;
  // A mid-turn summon refreshes the game state, which rebuilds the action bar
  // from slot 0 — champions that already locked in an action must not be asked
  // again, or the bar would rewind on every summon.
  if (!editMode.actMultipleTimesPerTurn && champion.hasActedThisTurn === true) {
    return true;
  }
  if (SpawnProtection.isActive(champion)) return true;
  if (champion.actionBlockedByHardCC === true) return true;
  return champion.isActionBlockedByHardCC?.() === true;
}

function initActionBar() {
  removeActionBar();
  if (!playerTeam || window.gameEnded) return;

  actionBarSlotOrder = Array.from(activeChampions.values())
    // A body with no skills has nothing to declare, CLAIM included.
    .filter((c) => c.team === playerTeam && c.skills?.length > 0)
    .sort((a, b) => (a.combatSlot ?? 0) - (b.combatSlot ?? 0))
    .map((c) => c.id);

  currentActionBarSlot = 0;
  // A rebuild is never allowed to end the turn on the player's behalf: every
  // state refresh re-runs this, and the previous turn's acted flags are still
  // set while the resolution is being animated, which would silently confirm
  // the end of the turn (or pop the summon reminder) with nobody clicking.
  showActionBarSlot({ playerAdvanced: false });
}

/**
 * @param {{ playerAdvanced?: boolean }} options - playerAdvanced is true only
 *   when the bar moved on because the player locked in or skipped a slot, which
 *   is the only situation where running out of slots may end the turn.
 */
// Small, hand-authored silhouettes stay recognizable after the 1920px stage
// is scaled down on a phone. They are decorative; the names remain accessible.
const actionBarGlyphs = {
  basic_strike: '<path fill="currentColor" d="M15 2 19 11 28 5 25 15 34 17 24 21 28 30 19 25 14 34 11 24 2 26 8 18 2 10 12 13Z"/><path d="m15 12 3 5 6-1-4 5-1 5-4-5-5-2 5-2Z" fill="#1c1c26"/>',
  basic_shot: '<path fill="currentColor" d="M27 3c3 0 6 3 6 6 0 3-2 6-5 7L7 29l9-13-13 6L21 5c2-1 4-2 6-2Z"/><path d="M27 7a3 3 0 1 0 .1 6A3 3 0 0 0 27 7Z" fill="#1c1c26"/><path d="m4 32 10-8M4 15l10-7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>',
  total_block: '<path fill="currentColor" d="M18 2 31 7v10c0 8-6 13-13 17C11 30 5 25 5 17V7Z"/><path d="M18 7 26 10v7c0 5-3 9-8 12-5-3-8-7-8-12v-7Z" fill="#1c1c26"/><path d="m13 18 4 4 7-9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
};
function actionBarGlyph(key) {
  return '<svg class="action-bar-glyph" viewBox="0 0 36 36" aria-hidden="true" focusable="false">' + actionBarGlyphs[key] + '</svg>';
}
function actionBarText(text, className) {
  const span=document.createElement("span");
  span.className=className;
  span.textContent=text;
  return span;
}
let actionBarHold=null;
let actionBarHeldKey=null;
function cancelActionBarHold(){
  if(actionBarHold){clearTimeout(actionBarHold.timer);actionBarHold=null;}
}
window.addEventListener("pointerup",cancelActionBarHold,true);
window.addEventListener("pointercancel",cancelActionBarHold,true);
window.addEventListener("pointermove",e=>{
  if(actionBarHold&&Math.hypot(e.clientX-actionBarHold.x,e.clientY-actionBarHold.y)>12)cancelActionBarHold();
},true);
function bindActionBarInspection(button, skill, champion) {
  const show=()=>showSkillOverlay(button,skill,champion);
  button.addEventListener("mouseenter",show);
  button.addEventListener("mouseleave",removeSkillOverlay);
  button.addEventListener("focus",()=>{if(button.matches(":focus-visible"))show();});
  button.addEventListener("blur",removeSkillOverlay);
  // Hold a touch to inspect without accidentally committing an action.
  // The shared controller survives a match snapshot rebuilding this button.
  const inspectionKey=champion.id+":"+skill.key;
  button.dataset.actionInspectionKey=inspectionKey;
  button.addEventListener("pointerdown",e=>{
    if(e.pointerType==="mouse")return;
    actionBarHeldKey=null;cancelActionBarHold();
    actionBarHold={x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
      actionBarHold=null;
      const current=Array.from(actionBarEl?.querySelectorAll("[data-action-inspection-key]")??[])
        .find(b=>b.dataset.actionInspectionKey===inspectionKey);
      if(!current)return;
      actionBarHeldKey={key:inspectionKey,until:performance.now()+1500};
      const live=activeChampions.get(champion.id)??champion;
      showSkillOverlay(current,skill,live);
    },425)};
  });
  button.addEventListener("contextmenu",e=>e.preventDefault());
  button.addEventListener("click",e=>{
    if(actionBarHeldKey?.key===inspectionKey&&actionBarHeldKey.until>performance.now()){
      actionBarHeldKey=null;e.preventDefault();e.stopImmediatePropagation();
    }else removeSkillOverlay();
  },true);
}

let pendingRotationSelection=null;
async function chooseCardRotation(champion){
  if(pendingRotationSelection||!cardState||hasConfirmedEndTurn||isResolvingTurn||gameEnded)return;
  const turn=cardState.turn,team=playerTeam,own=cardState.teams.find(t=>t.team===team);
  const ids=rotationCandidatesFromView(cardState,team,champion.id,cardCatalog);
  if(!ids.length)return;
  const controller=new AbortController();pendingRotationSelection=controller;
  try{
    const candidate=await selectTargetOverlay(ids.map(id=>({id,name:cardCatalog[id].name})),`Revezar ${champion.name}: escolha quem entra`,{signal:controller.signal,variant:"discard",renderCandidate:card=>{
      const el=document.createElement("button");el.className="arena-cardface target-discard-card";
      el.setAttribute("aria-label","Revezar com "+card.name);el.innerHTML=cardMarkup(card.id,{leader:card.id===own.leaderId});
      el.querySelector(".cardface-cost").textContent=String(cardPlayCost(cardCatalog[card.id],{discountAvailable:own.summonDiscountAvailable}));
      return el;
    }});
    if(!candidate||controller.signal.aborted||turn!==cardState?.turn||team!==playerTeam||hasConfirmedEndTurn||isResolvingTurn||gameEnded||champion.hasActedThisTurn)return;
    if(rotationCandidatesFromView(cardState,team,champion.id,cardCatalog).includes(candidate.id))socket.emit("prepareCardRotation",{userId:champion.id,cardId:candidate.id});
  }finally{if(pendingRotationSelection===controller)pendingRotationSelection=null;}
}
socket.on("rotationQueued",({userId})=>{
  const unit=activeChampions.get(userId);if(!unit||unit.team!==playerTeam)return;
  unit.markActionTaken();unit.updateUI(currentTurn);
  document.getElementById("undo-actions-btn").disabled=false;
  // The authoritative card view is sent before the acknowledgement.
  advanceActionBarSlot(userId);
});
socket.on("rotationRejected",message=>combatAnimations.handleActionFailed(message));

function showActionBarSlot({ playerAdvanced = true } = {}) {
  removeActionBar();
  const planningOpen=!hasConfirmedEndTurn&&!isResolvingTurn&&!gameEnded;
  if(cardArena&&!planningOpen)return;
  if(cardArena&&cardState?.turn>0)setEndTurnButtonVisible(true);
  if (currentActionBarSlot >= actionBarSlotOrder.length) {
    // Card-mode planning is not limited to combat declarations. A fresh
    // authoritative private view is required before auto-ending: a discount
    // can enable free summons, newcomers can receive Energy, and Tactics
    // may remain payable even after everyone has already chosen an attack.
    const cardPlanningRemains=cardArena&&(
      !cardState||cardState.turn!==currentTurn||pendingSummonChampionKey||
      hasLegalCardPlanningOption(cardState,playerTeam,cardCatalog));
    if (playerAdvanced && actionBarSlotOrder.length > 0 && !cardPlanningRemains) requestEndTurn();
    // Keep manual ending available while planning, even if the action bar
    // is exhausted or cards cannot currently be played.
    setEndTurnButtonVisible(planningOpen&&!hasConfirmedEndTurn&&(!cardArena||cardState?.turn>0));
    return;
  }

  const champion = getActionBarChampion();
  if (!champion) return;

  if (isChampionAutoSkippedInActionBar(champion)) {
    currentActionBarSlot++;
    showActionBarSlot({ playerAdvanced });
    return;
  }

  const teamContainer = document.querySelector(`.team-${playerTeam}`);
  if (!teamContainer) return;

  const slotNumber = currentActionBarSlot + 1;
  actionBarEl = document.createElement("div");
  actionBarEl.className = "action-bar";

  const header = document.createElement("div");
  header.className = "action-bar-header";
  header.textContent = `Choose your action for Slot ${slotNumber} (${champion.name})`;
  actionBarEl.appendChild(header);

  const skillsBar = document.createElement("div");
  skillsBar.className = "action-bar-skills";

  const claimSkill = getClaimInspectionSkill(champion);
  const cardClaimDescription = claimSkill.description;

  const claimBtn = document.createElement("button");
  claimBtn.className = "action-bar-skill-btn claim";
  const claimPoints=Math.min(champion.entityType==="minion"?4:6,2*currentEnergy(champion));
  if(cardArena){
    claimBtn.classList.add("action-compact","action-claim");
    claimBtn.append(actionBarText("C","action-bar-key"),actionBarText(claimPoints,"action-bar-claim-points"));
    claimBtn.setAttribute("aria-label","CLAIM · "+claimPoints+" pontos");
  }else claimBtn.textContent="CLAIM";
  claimBtn.title = resolveText(cardClaimDescription, getLocale());
  bindActionBarInspection(claimBtn,claimSkill,champion);

  claimBtn.addEventListener("click", () => handleClaimUsage(champion));

  skillsBar.appendChild(claimBtn);
  if(cardArena){
    const energy=document.createElement("button");
    energy.className="action-bar-skill-btn card-prepare action-compact action-energy";
    energy.textContent="⚡ +1";
    energy.title="Preparar 1 Energia — 15 Momentum";
    energy.setAttribute("aria-label","Preparar 1 Energia (15 Momentum)");
    const preparation=getCardEnergyPreparation(champion);
    energy.disabled=!preparation?.allowed;
    if(preparation?.reason)energy.title=preparation.reason;
    energy.dataset.championId=champion.id;
    energy.onclick=()=>{if(requestCardEnergyPreparation(champion))energy.disabled=true;};
    skillsBar.appendChild(energy);
    if(rotationCandidatesFromView(cardState,playerTeam,champion.id,cardCatalog).length){
      const rotate=document.createElement("button");rotate.type="button";
      rotate.className="action-bar-skill-btn action-compact action-rotation";
      rotate.textContent="↻";rotate.title="Revezamento: escolha um combatente da mão. Prioridade +6; uma vez por turno.";
      rotate.setAttribute("aria-label","Revezamento");rotate.onclick=()=>chooseCardRotation(champion);
      skillsBar.appendChild(rotate);
    }
  }

  champion.skills.forEach((skill) => {
    const isUlt = skill.isUltimate === true;
    const label = skill.name;

    const btn = document.createElement("button");
    btn.className = "action-bar-skill-btn" + (isUlt ? " ultimate" : "");
    btn.dataset.championId = champion.id;
    btn.dataset.skillKey = skill.key;
    if(cardArena){
      const cost=energyCost(skill);
      const glyph=actionBarGlyphs[skill.key];
      btn.setAttribute("aria-label",label+" · "+cost+" Energia");
      btn.title=label+" · "+cost+" Energia";
      if(glyph){
        btn.classList.add("action-compact","action-basic");
        btn.innerHTML=actionBarGlyph(skill.key);
        if(cost>0)btn.append(actionBarText(cost+"⚡","action-bar-cost"));
      }else if(isUlt){
        btn.classList.add("action-compact","action-ult");
        btn.append(actionBarText("ULT","action-bar-key"),actionBarText(cost+"⚡","action-bar-cost"));
      }else{
        btn.classList.add("action-named");
        btn.append(actionBarText(label,"action-bar-name"),actionBarText(cost+"⚡","action-bar-cost"));
      }
    }else btn.textContent=label;
    bindActionBarInspection(btn,skill,champion);
    btn.addEventListener("click", () => handleSkillUsage(btn));

    // Disable contact skill if champion is rooted or snared
    const hasMovementRestriction =
      champion.statusEffects &&
      champion.statusEffects.has &&
      (champion.statusEffects.has("rooted") || champion.statusEffects.has("snared"));
    if (skill.contact && hasMovementRestriction) {
      btn.disabled = true;
      btn.title = "Cannot use contact skills while restricted.";
    }

    if (isUlt||cardArena) {
      const cost=champion.getSkillCost(skill);
      const hasResource=editMode.freeCostSkills||(cardArena?currentEnergy(champion):champion.momentum)>=cost;
      if (!hasResource) btn.disabled = true;
    }

    // A skill may declare itself unavailable given the current board; the string
    // it returns doubles as the tooltip.
    const teammates = Array.from(activeChampions.values());
    const disabledReason = skill.disabledReason?.({
      user: champion,
      allies: teammates.filter((c) => c.team === champion.team),
      enemies: teammates.filter((c) => c.team !== champion.team),
    });
    if (disabledReason) {
      btn.disabled = true;
      btn.title = resolveText(disabledReason, getLocale());
    }

    skillsBar.appendChild(btn);
  });

  actionBarEl.appendChild(skillsBar);
  teamContainer.appendChild(actionBarEl);

  if (skipSlotBtn) skipSlotBtn.disabled = false;
}

function advanceActionBarSlot(champId) {
  if (actionBarSlotOrder[currentActionBarSlot] === champId) {
    currentActionBarSlot++;
    showActionBarSlot();
    // Enable undo whenever a slot advances (there is a pending action).
    document.getElementById("undo-actions-btn").disabled = false;
  }
}

async function handleClaimUsage(champion) {
  if (window.gameEnded) {
    alert("The game has already ended. No action can be taken.");
    return;
  }

  if (!champion) return;

  if (champion.team !== playerTeam) {
    alert("You can only act with champions on your team.");
    return;
  }

  if (!editMode.actMultipleTimesPerTurn && champion.hasActedThisTurn) {
    alert(`${champion.name} has already acted this turn.`);
    return;
  }

  socket.emit("requestSkillUse", {
    userId: champion.id,
    skillKey: CLAIM_ACTION_KEY,
  });
}

function skipCurrentSlot() {
  if (currentActionBarSlot >= actionBarSlotOrder.length) return;
  currentActionBarSlot++;
  showActionBarSlot();
}

function setEndTurnButtonVisible(visible) {
  endTurnBtn?.classList.toggle("hidden", !visible);
}

function removeActionBar() {
  removeSkillOverlay();

  if (actionBarEl) {
    actionBarEl.remove();
    actionBarEl = null;
  }
  if (skipSlotBtn) skipSlotBtn.disabled = true;
  setEndTurnButtonVisible(false);
}

// ============================================================
//  SURRENDER
// ============================================================

function openSurrenderDialog() {
  if (gameEnded || !playerTeam) return;
  if (settingsOverlay && settingsOverlay.classList.contains("active")) {
    hideOverlay(settingsOverlay);
  }
  showOverlay(surrenderOverlay);
}

function closeSurrenderDialog() {
  hideOverlay(surrenderOverlay);
}

function confirmSurrender() {
  closeSurrenderDialog();
  surrenderBtn.disabled = true;
  socket.emit("surrender");
}

if (surrenderBtn) surrenderBtn.addEventListener("click", openSurrenderDialog);
if (surrenderCancel)
  surrenderCancel.addEventListener("click", closeSurrenderDialog);
if (surrenderConfirm)
  surrenderConfirm.addEventListener("click", confirmSurrender);

// Close on overlay backdrop click
if (surrenderOverlay) {
  surrenderOverlay.addEventListener("click", (e) => {
    if (e.target === surrenderOverlay) closeSurrenderDialog();
  });
}

// Close on Escape key
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    surrenderOverlay &&
    surrenderOverlay.classList.contains("active")
  ) {
    closeSurrenderDialog();
  }
});

document.getElementById("undo-actions-btn").addEventListener("click", () => {
  socket.emit("requestUndoActions");
});
