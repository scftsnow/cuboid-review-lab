const classificationKey = "boxcraft.workshop.classified.v1";
const partsKey = "boxcraft.workshop.found-parts.v1";

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function save(key: string, value: number | readonly string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The exercise can still continue in the current tab.
  }
}

export function readClassifiedCount(total: number): number {
  const saved = read(classificationKey);
  return typeof saved === "number" &&
    Number.isInteger(saved) &&
    saved >= 0 &&
    saved <= total
    ? saved
    : 0;
}

export function saveClassifiedCount(count: number) {
  save(classificationKey, count);
}

export function readFoundParts(validIds: readonly string[]): string[] {
  const saved = read(partsKey);
  if (!Array.isArray(saved)) return [];
  return [
    ...new Set(
      saved.filter(
        (id): id is string => typeof id === "string" && validIds.includes(id),
      ),
    ),
  ];
}

export function saveFoundParts(ids: readonly string[]) {
  save(partsKey, ids);
}
