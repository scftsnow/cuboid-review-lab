const classificationKey = "boxcraft.workshop.classified.v1";
const partsKey = "boxcraft.workshop.found-parts.v2";

type FoundParts = { ids: string[]; reviewId: string | null };

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function save(key: string, value: number | FoundParts) {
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

export function readFoundParts(validIds: readonly string[]): FoundParts {
  const saved = read(partsKey);
  const record =
    saved && typeof saved === "object" && !Array.isArray(saved)
      ? (saved as Record<string, unknown>)
      : null;
  const value = record?.ids ?? saved;
  if (!Array.isArray(value)) return { ids: [], reviewId: null };
  const ids = [
    ...new Set(
      value.filter(
        (id): id is string => typeof id === "string" && validIds.includes(id),
      ),
    ),
  ];
  const review = record?.reviewId;
  return {
    ids,
    reviewId:
      typeof review === "string" && ids.includes(review) ? review : null,
  };
}

export function saveFoundParts(parts: FoundParts) {
  save(partsKey, parts);
}
