import { afterEach, expect, it, vi } from "vitest";
import { createVillageNameTag } from "../../src/village/villageNameTag";

afterEach(() => vi.unstubAllGlobals());

it("paints character names again with the actual Galmuri face after it loads", async () => {
  let ready!: (faces: FontFace[]) => void;
  const loaded = new Promise<FontFace[]>((resolve) => {
    ready = resolve;
  });
  const context = {
    font: "",
    clearRect: vi.fn(),
    measureText: vi.fn(() => ({ width: 100 })),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
  };
  const load = vi.fn(() => loaded);
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => context }),
    fonts: { load },
  });

  const tag = createVillageNameTag("학생", 1);
  try {
    expect(load).toHaveBeenCalledWith('700 52px "Galmuri11"', "학생");
    expect(context.font).toContain('"Galmuri11"');
    expect(context.fillText).toHaveBeenCalledOnce();
    ready([{} as FontFace]);
    await loaded;
    expect(context.fillText).toHaveBeenCalledTimes(2);
  } finally {
    tag.dispose();
  }
});
