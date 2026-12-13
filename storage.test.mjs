import assert from "node:assert/strict";
import {readCampaign, readSetting, writeSetting} from "./storage.mjs";

const warning = {hidden:true};
globalThis.document = {getElementById: () => warning};
const data = new Map();
Object.defineProperty(globalThis, "localStorage", {configurable:true, value:{
  getItem: key => data.get(key) ?? null,
  setItem(key, value) {
    if (key === "full") throw new DOMException("Full", "QuotaExceededError");
    data.set(key, value);
  }
}});
const campaign = {seed:0, number:0, tokens:[]};
assert.equal(readCampaign("save"), null);
writeSetting("save", JSON.stringify(campaign));
assert.deepEqual(readCampaign("save"), campaign);
assert.equal(warning.hidden, true);

const warn = console.warn;
console.warn = () => {};
for (const invalid of ["{", "{}"]) {
  warning.hidden = true;
  data.set(invalid, invalid);
  assert.equal(readCampaign(invalid), null);
  writeSetting(invalid, JSON.stringify(campaign));
  assert.equal(data.get(invalid), invalid);
  assert.equal(warning.hidden, false);
}
warning.hidden = true;
writeSetting("full", "yes");
assert.equal(readSetting("full"), "yes");
assert.equal(warning.hidden, false);

warning.hidden = true;
Object.defineProperty(globalThis, "localStorage", {get() {
  throw new DOMException("Blocked", "SecurityError");
}});
assert.equal(readCampaign("blocked"), null);
writeSetting("mute", "yes");
assert.equal(readSetting("mute"), "yes");
assert.equal(warning.hidden, false);
console.warn = warn;
console.log("Campaign saves and storage fallback passed.");
