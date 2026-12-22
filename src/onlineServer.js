import "dotenv/config";
import {createOnlineServer} from "./onlineMatchServer.js";
const allowLanGuests=process.env.CSA_LAN_GUESTS==="1"&&!process.env.RENDER&&process.env.NODE_ENV!=="production";
const permitted=(process.env.CSA_CLIENT_ORIGINS||"").split(",").map(x=>x.trim()).filter(Boolean);
const port=Number(process.env.PORT)||3521;
const server=createOnlineServer({allowLanGuests,allowedOrigins:permitted});
server.http.listen(port,"0.0.0.0",()=>console.log("CSA match server listening on "+port+(allowLanGuests?" (LAN guests)":" (authenticated)")));
for(const signal of ["SIGINT","SIGTERM"])process.on(signal,()=>server.close().then(()=>process.exit(0)));
