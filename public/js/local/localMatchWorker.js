import { createLocalMatchEndpoint } from "/shared/engine/match/LocalMatchEndpoint.js";
const endpoint=createLocalMatchEndpoint({send:message=>self.postMessage(message)});
self.addEventListener("message",event=>endpoint.receive(event.data));
