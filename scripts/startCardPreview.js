if(process.env.RENDER||process.env.NODE_ENV==="production")throw new Error("LAN preview only");
process.env.CSA_LAN_PLAY="1";
process.env.CSA_CARD_PREVIEW="1";
process.env.PORT||="3518";
await import("../src/server.js");
