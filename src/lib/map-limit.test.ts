import { describe, expect, it } from "vitest";
import { mapLimit } from "./map-limit";

describe("mapLimit", () => {
  it("keeps the order of the items", async () => {
    const out = await mapLimit([30, 10, 20], 2, (ms, i) => new Promise<string>((r) => setTimeout(() => r(`${i}:${ms}`), ms)));
    expect(out).toEqual(["0:30", "1:10", "2:20"]);
  });

  it("never runs more than the limit at once", async () => {
    let running = 0;
    let most = 0;
    await mapLimit(Array.from({ length: 20 }, (_, i) => i), 4, async () => {
      running++;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, 2));
      running--;
    });
    expect(most).toBe(4);
  });

  it("handles an empty list and a limit larger than the list", async () => {
    expect(await mapLimit([], 5, async (x) => x)).toEqual([]);
    expect(await mapLimit([1, 2], 10, async (x) => x * 2)).toEqual([2, 4]);
  });

  it("rejects on the first failure", async () => {
    await expect(mapLimit([1, 2, 3], 2, async (x) => { if (x === 2) throw new Error("no"); return x; })).rejects.toThrow("no");
  });
});
