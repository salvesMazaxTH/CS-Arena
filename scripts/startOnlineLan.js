if(process.env.RENDER||process.env.NODE_ENV==="production")throw Error("LAN playtest only");
process.env.CSA_LAN_GUESTS="1";
process.env.PORT||="3521";
await import("../src/onlineServer.js");
