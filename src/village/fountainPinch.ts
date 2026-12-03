type Point = { x: number; y: number };
type Phase = "move" | "end" | "cancel";

export function createFountainPinch() {
  const contacts = new Map<number, Point>();
  let locked = false;
  let distance = 0;

  function span() {
    const [first, second] = contacts.values();
    return second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
  }

  return {
    start(id: number, point: Point) {
      contacts.set(id, point);
      if (contacts.size >= 2) {
        locked = true;
        distance = span();
      }
      return locked;
    },
    update(id: number, phase: Phase, point: Point): number | undefined {
      if (!contacts.has(id)) return;
      if (phase !== "move") {
        const wasLocked = locked;
        contacts.delete(id);
        distance = span();
        if (!contacts.size) locked = false;
        return wasLocked ? 1 : undefined;
      }
      contacts.set(id, point);
      if (!locked) return undefined;
      const next = span();
      const scale = distance >= 1 && next >= 1 ? next / distance : 1;
      distance = next;
      return scale;
    },
    reset() {
      contacts.clear();
      locked = false;
      distance = 0;
    },
  };
}
