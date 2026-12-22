// ============================================================
//  IMPORTS
// ============================================================

import "../shared/data/champions/promoteScheduledReleases.js";

import "dotenv/config";
import express from "express";
import compression from "compression";
import { createServer } from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import livereload from "livereload";

// Explicit opt-in for a LAN-only playtest server. Never enabled on a hosted deployment.
const localPlay = process.env.CSA_LAN_PLAY === "1" && !process.env.RENDER && process.env.NODE_ENV !== "production";
const cardPreview=localPlay&&process.env.CSA_CARD_PREVIEW==="1",cardArena=cardPreview;
function isLanPeer(address = "") {
  const ip = String(address).replace(/^::ffff:/, "");
  return ip === "::1" || /^127\./.test(ip) || /^10\./.test(ip) ||
    /^192\.168\./.test(ip) || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(ip);
}
const liveReloadServer = localPlay ? null : livereload.createServer();
liveReloadServer?.watch("public");

process.on("SIGINT", () => {
  liveReloadServer?.close();
  process.exit(0);
});

process.on("SIGTERM", () => {
  liveReloadServer?.close();
  process.exit(0);
});

import { createMatchHost, createEditMode } from "../shared/engine/match/MatchHost.js";
import { isEditModeClean, recordMatchResult } from "./analytics/supabaseAnalytics.js";
import { getPlayerFromToken } from "./auth/verifyToken.js";
const editMode=createEditMode();

// ============================================================
//  HTTP SERVER & EXPRESS
// ============================================================

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

// On Render the files only change on redeploy (which restarts the server), so a
// day of caching is safe there; locally we keep serving fresh files.
const staticOpts = process.env.RENDER
  ? {
      maxAge: "1d",
      setHeaders(res, filePath) {
        if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    }
  : {};

if (localPlay) {
  app.use((req, res, next) => isLanPeer(req.socket.remoteAddress)
    ? next() : res.status(403).send("LAN only"));
}
app.use(compression());
app.use(express.static(path.join(__dirname, "..", "public"), staticOpts));
app.use("/shared", express.static(path.join(__dirname, "..", "shared"), staticOpts));

// Public Supabase settings for the browser (the anon key is meant to be public).
app.get("/config.js", (_req, res) => {
  res.type("application/javascript").set("Cache-Control", "no-cache");
  res.send(
    `window.CSA_CONFIG = ${JSON.stringify({
      localPlay,cardArena,cardPreview,
      supabaseUrl: localPlay ? "" : process.env.SUPABASE_URL || "",
      supabaseAnonKey: localPlay ? "" : process.env.SUPABASE_ANON_KEY || "",
    })};`,
  );
});

app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});


const PORTRAITS_DIR = path.join(process.cwd(), "public", "assets", "portraits");

function portraitBaseName(champion) {
  return champion.portrait.split("/").pop().replace(".webp", "");
}

/** Winter portrait for this champion when the roll hits and the asset exists; else null. */
function rollSeasonalSkin(champion) {
  if (Math.random() > 0.675) return null;

  const skinFile = `${portraitBaseName(champion)}_curtindo_o_inverno.webp`;
  return fs.existsSync(path.join(PORTRAITS_DIR, skinFile))
    ? `/assets/portraits/${skinFile}`
    : null;
}

/** A random hand-authored alt portrait for this champion when the roll hits; else null. */
function rollAltSkin(champion) {
  if (Math.random() > 0.35) return null;

  const baseName = portraitBaseName(champion);
  const altSkins = [];
  for (let index = 1; ; index += 1) {
    const skinFile = `${baseName}_alt_skin_${index}.webp`;
    if (!fs.existsSync(path.join(PORTRAITS_DIR, skinFile))) break;
    altSkins.push(skinFile);
  }
  if (altSkins.length === 0) return null;

  return `/assets/portraits/${altSkins[Math.floor(Math.random() * altSkins.length)]}`;
}

/** Server-only cosmetic portrait swap on spawn; a coin flip settles it when both skins roll in. */
function applyCosmeticSkin(champion) {
  const seasonal = rollSeasonalSkin(champion);
  const alt = rollAltSkin(champion);

  const chosen =
    seasonal && alt ? (Math.random() < 0.5 ? seasonal : alt) : seasonal ?? alt;
  if (chosen) champion.portrait = chosen;
}


// Every connection carries a Supabase access token; the account behind it, not
// anything the client types, decides who the player is. editMode.autoLogin is
// the development shortcut that lets a connection without one in as a guest.
io.use(async (socket, next) => {
  if (localPlay) {
    return isLanPeer(socket.conn.remoteAddress) ? next() : next(new Error("LAN only"));
  }
  const player = await getPlayerFromToken(socket.handshake.auth?.token);
  if (!player) {
    return editMode.enabled && editMode.autoLogin
      ? next()
      : next(new Error("unauthorized"));
  }

  socket.data.userId = player.userId;
  socket.data.displayName = player.displayName;
  next();
});


createMatchHost({io,cardArena,localPlay,editMode,applyCosmeticSkin,isEditModeClean,recordMatchResult});

// ============================================================
//  SERVER STARTUP
// ============================================================

const configuredPort = Number(process.env.PORT);
const hasExplicitPort = Number.isInteger(configuredPort) && configuredPort > 0;
const initialPort = hasExplicitPort ? configuredPort : 3000;

function startServer(port) {
  httpServer.once("error", (error) => {
    if (error.code === "EADDRINUSE" && !hasExplicitPort) {
      console.warn(`Port ${port} in use. Trying the next one...`);
      startServer(port + 1);
      return;
    }

    console.error("Failed to start the server:", error);
    process.exit(1);
  });

  httpServer.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
}

startServer(initialPort);
