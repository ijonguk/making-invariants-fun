const days = ["monday", "tuesday", "wednesday", "thursday", "friday"];
const files = [1, 2].flatMap(week => days.map(day => `week${week}-${day}.json`));

async function loadDay(file) {
  if (typeof window === "undefined") {
    const {readFile} = await import("node:fs/promises");
    return JSON.parse(await readFile(new URL(file, import.meta.url), "utf8"));
  }
  // Keep patient files editable without requiring JSON module import attributes.
  const response = await fetch(new URL("./patients/" + file, import.meta.url));
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return response.json();
}

export const patients = (await Promise.all(files.map(loadDay))).flat();
