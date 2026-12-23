import {makeCardArenaCatalog} from "../shared/data/cardArenaCatalog.js";
// Test fixture only: retain every authored combat kit, but normalize its
// domain for unrelated combat/network regressions while the real pool grows.
export function makeTestArenaCatalog(){
 return Object.fromEntries(Object.entries(makeCardArenaCatalog()).map(([k,c])=>[k,{...c,domains:["furia"]}]));
}
