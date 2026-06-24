import type { DiceValue, ScoreCategory, ScoreSheet, ScoreSummary } from "./types";

export const ALL_CATEGORIES: ScoreCategory[] = [
  "ones",
  "twos",
  "threes",
  "fours",
  "fives",
  "sixes",
  "threeKind",
  "fourKind",
  "fullHouse",
  "smallStraight",
  "largeStraight",
  "fiveKind",
  "chance"
];

export const CATEGORY_LABELS: Record<ScoreCategory, string> = {
  ones: "Ones",
  twos: "Twos",
  threes: "Threes",
  fours: "Fours",
  fives: "Fives",
  sixes: "Sixes",
  threeKind: "3 Kind",
  fourKind: "4 Kind",
  fullHouse: "Full House",
  smallStraight: "Small Straight",
  largeStraight: "Large Straight",
  fiveKind: "Five Dice",
  chance: "Chance"
};

const UPPER_FACE_BY_CATEGORY: Partial<Record<ScoreCategory, DiceValue>> = {
  ones: 1,
  twos: 2,
  threes: 3,
  fours: 4,
  fives: 5,
  sixes: 6
};

export function createEmptyScoreSheet(): ScoreSheet {
  return {
    categories: Object.fromEntries(ALL_CATEGORIES.map((category) => [category, null])) as Record<
      ScoreCategory,
      number | null
    >
  };
}

export function scoreCategory(category: ScoreCategory, dice: DiceValue[]): number {
  const counts = countDice(dice);
  const sum = dice.reduce((total, value) => total + value, 0);
  const upperFace = UPPER_FACE_BY_CATEGORY[category];

  if (upperFace) {
    return dice.filter((value) => value === upperFace).reduce((total, value) => total + value, 0);
  }

  if (category === "threeKind") {
    return Object.values(counts).some((count) => count >= 3) ? sum : 0;
  }

  if (category === "fourKind") {
    return Object.values(counts).some((count) => count >= 4) ? sum : 0;
  }

  if (category === "fullHouse") {
    const sortedCounts = Object.values(counts).filter(Boolean).sort();
    return sortedCounts.length === 2 && sortedCounts[0] === 2 && sortedCounts[1] === 3 ? 25 : 0;
  }

  if (category === "smallStraight") {
    return hasStraight(dice, 4) ? 30 : 0;
  }

  if (category === "largeStraight") {
    return hasStraight(dice, 5) ? 40 : 0;
  }

  if (category === "fiveKind") {
    return Object.values(counts).some((count) => count === 5) ? 50 : 0;
  }

  return sum;
}

export function getAvailableScores(sheet: ScoreSheet, dice: DiceValue[]): Partial<Record<ScoreCategory, number>> {
  return Object.fromEntries(
    ALL_CATEGORIES.filter((category) => sheet.categories[category] === null).map((category) => [
      category,
      scoreCategory(category, dice)
    ])
  ) as Partial<Record<ScoreCategory, number>>;
}

export function getBestHandLabel(dice: DiceValue[]): string {
  if (scoreCategory("fiveKind", dice) > 0) {
    return "Five Dice";
  }
  if (scoreCategory("largeStraight", dice) > 0) {
    return "Large Straight";
  }
  if (scoreCategory("smallStraight", dice) > 0) {
    return "Small Straight";
  }
  if (scoreCategory("fullHouse", dice) > 0) {
    return "Full House";
  }
  if (scoreCategory("fourKind", dice) > 0) {
    return "4 Kind";
  }
  if (scoreCategory("threeKind", dice) > 0) {
    return "3 Kind";
  }
  return "Chance";
}

export function summarizeScoreSheet(sheet: ScoreSheet): ScoreSummary {
  const upperCategories: ScoreCategory[] = ["ones", "twos", "threes", "fours", "fives", "sixes"];
  const upperSubtotal = upperCategories.reduce((total, category) => total + (sheet.categories[category] ?? 0), 0);
  const lowerSubtotal = ALL_CATEGORIES.filter((category) => !upperCategories.includes(category)).reduce(
    (total, category) => total + (sheet.categories[category] ?? 0),
    0
  );
  const upperBonus = upperSubtotal >= 63 ? 35 : 0;

  return {
    upperSubtotal,
    upperBonus,
    lowerSubtotal,
    total: upperSubtotal + upperBonus + lowerSubtotal
  };
}

export function isScoreSheetComplete(sheet: ScoreSheet): boolean {
  return ALL_CATEGORIES.every((category) => sheet.categories[category] !== null);
}

function countDice(dice: DiceValue[]): Record<DiceValue, number> {
  return dice.reduce(
    (counts, value) => {
      counts[value] += 1;
      return counts;
    },
    { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 } as Record<DiceValue, number>
  );
}

function hasStraight(dice: DiceValue[], length: number): boolean {
  const unique = Array.from(new Set(dice)).sort((a, b) => a - b);
  let run = 1;
  for (let index = 1; index < unique.length; index += 1) {
    run = unique[index] === unique[index - 1]! + 1 ? run + 1 : 1;
    if (run >= length) {
      return true;
    }
  }
  return false;
}
