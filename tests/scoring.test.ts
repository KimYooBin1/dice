import { describe, expect, it } from "vitest";
import {
  ALL_CATEGORIES,
  createEmptyScoreSheet,
  getAvailableScores,
  getBestHandLabel,
  scoreCategory,
  summarizeScoreSheet
} from "../shared/scoring";

describe("Yahtzee-style scoring", () => {
  it("scores upper categories and applies the 63 point upper bonus", () => {
    const sheet = createEmptyScoreSheet();
    sheet.categories.ones = 3;
    sheet.categories.twos = 6;
    sheet.categories.threes = 9;
    sheet.categories.fours = 12;
    sheet.categories.fives = 15;
    sheet.categories.sixes = 18;

    const summary = summarizeScoreSheet(sheet);

    expect(summary.upperSubtotal).toBe(63);
    expect(summary.upperBonus).toBe(35);
    expect(summary.total).toBe(98);
  });

  it("scores lower section categories using fixed and sum-based rules", () => {
    expect(scoreCategory("threeKind", [2, 2, 2, 5, 6])).toBe(17);
    expect(scoreCategory("fourKind", [4, 4, 4, 4, 2])).toBe(18);
    expect(scoreCategory("fullHouse", [3, 3, 3, 6, 6])).toBe(25);
    expect(scoreCategory("smallStraight", [1, 2, 3, 4, 6])).toBe(30);
    expect(scoreCategory("largeStraight", [2, 3, 4, 5, 6])).toBe(40);
    expect(scoreCategory("fiveKind", [5, 5, 5, 5, 5])).toBe(50);
    expect(scoreCategory("chance", [1, 3, 4, 5, 6])).toBe(19);
  });

  it("returns zero when a category condition is not met", () => {
    expect(scoreCategory("fullHouse", [3, 3, 3, 3, 3])).toBe(0);
    expect(scoreCategory("smallStraight", [1, 1, 3, 4, 6])).toBe(0);
    expect(scoreCategory("largeStraight", [1, 2, 3, 4, 6])).toBe(0);
    expect(scoreCategory("fiveKind", [6, 6, 6, 6, 5])).toBe(0);
  });

  it("offers scores only for unused categories", () => {
    const sheet = createEmptyScoreSheet();
    sheet.categories.chance = 21;

    const scores = getAvailableScores(sheet, [6, 6, 6, 2, 1]);

    expect(Object.keys(scores)).toHaveLength(ALL_CATEGORIES.length - 1);
    expect(scores.chance).toBeUndefined();
    expect(scores.sixes).toBe(18);
    expect(scores.threeKind).toBe(21);
  });

  it("labels the best visible hand by display priority", () => {
    expect(getBestHandLabel([5, 5, 5, 5, 5])).toBe("Five Dice");
    expect(getBestHandLabel([2, 3, 4, 5, 6])).toBe("Large Straight");
    expect(getBestHandLabel([1, 2, 3, 4, 6])).toBe("Small Straight");
    expect(getBestHandLabel([3, 3, 3, 6, 6])).toBe("Full House");
    expect(getBestHandLabel([4, 4, 4, 4, 2])).toBe("4 Kind");
    expect(getBestHandLabel([2, 2, 2, 5, 6])).toBe("3 Kind");
    expect(getBestHandLabel([1, 1, 3, 5, 6])).toBe("Chance");
  });
});
