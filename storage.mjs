// Keep playing in memory if browser privacy settings or quota prevent saves.
const temporary = new Map();
function rememberFailure(error) {
  console.warn("Game progress may not persist after reload.", error);
  document.getElementById("saveWarning").hidden = false;
}

export function readSetting(key) {
  if (temporary.has(key)) return temporary.get(key);
  try {
    return localStorage.getItem(key);
  } catch (error) {
    rememberFailure(error);
    temporary.set(key, null);
    return null;
  }
}

export function writeSetting(key, value) {
  if (!temporary.has(key)) {
    try {
      localStorage.setItem(key, value);
      return;
    } catch (error) {
      rememberFailure(error);
    }
  }
  temporary.set(key, value);
}

export function readCampaign(key) {
  try {
    const save = JSON.parse(readSetting(key));
    if (save === null || (Number.isInteger(save.seed) && Number.isInteger(save.number)
        && save.number >= 0 && Array.isArray(save.tokens))) return save;
    throw new Error("Invalid campaign data");
  } catch (error) {
    // Leave the original save intact for recovery.
    rememberFailure(error);
    temporary.set(key, null);
    return null;
  }
}
