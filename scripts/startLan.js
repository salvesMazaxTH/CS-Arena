// Explicit guest-only LAN test launch; normal npm start remains authenticated.
if (process.env.RENDER || process.env.NODE_ENV === "production") {
  throw new Error("LAN guest mode is not available in production.");
}
process.env.CSA_LAN_PLAY = "1";
process.env.PORT ||= "3517";
await import("../src/server.js");
