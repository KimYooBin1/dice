import { describe, expect, it } from "vitest";
import { DICE_SIZE, HELD_SLOT_SIZE, TRAY_HALF_DEPTH, TRAY_HALF_WIDTH, getHeldDiePosition, getTrayDiePosition } from "../client/tableTuning";

describe("3D dice table tuning", () => {
  it("keeps dice smaller than the held rack slots", () => {
    expect(DICE_SIZE).toBeLessThan(HELD_SLOT_SIZE);
  });

  it("places resting dice inside the tray bounds", () => {
    for (let index = 0; index < 5; index += 1) {
      const [x, _y, z] = getTrayDiePosition(index);
      expect(Math.abs(x) + DICE_SIZE / 2).toBeLessThan(TRAY_HALF_WIDTH);
      expect(Math.abs(z) + DICE_SIZE / 2).toBeLessThan(TRAY_HALF_DEPTH);
    }
  });

  it("places held dice inside the top rack row", () => {
    for (let index = 0; index < 5; index += 1) {
      const [x, _y, z] = getHeldDiePosition(index);
      expect(Math.abs(x) + DICE_SIZE / 2).toBeLessThan(TRAY_HALF_WIDTH);
      expect(Math.abs(z) + DICE_SIZE / 2).toBeLessThan(TRAY_HALF_DEPTH);
    }
  });
});
