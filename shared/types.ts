export type DiceValue = 1 | 2 | 3 | 4 | 5 | 6;

export type ScoreCategory =
  | "ones"
  | "twos"
  | "threes"
  | "fours"
  | "fives"
  | "sixes"
  | "threeKind"
  | "fourKind"
  | "fullHouse"
  | "smallStraight"
  | "largeStraight"
  | "fiveKind"
  | "chance";

export type ScoreSheet = {
  categories: Record<ScoreCategory, number | null>;
};

export type ScoreSummary = {
  upperSubtotal: number;
  upperBonus: number;
  lowerSubtotal: number;
  total: number;
};

export type Player = {
  id: string;
  slot: number;
  name: string;
  token: string;
  connected: boolean;
  socketId?: string;
};

export type TurnPhase = "waiting-roll" | "rolling" | "selecting-score" | "complete";

export type TurnState = {
  playerId: string;
  rollIndex: number;
  diceValues: DiceValue[];
  heldDice: boolean[];
  phase: TurnPhase;
};

export type GamePhase = "setup" | "lobby" | "playing" | "ended";

export type GameSession = {
  id: string;
  playerCount: number;
  phase: GamePhase;
  players: Player[];
  currentPlayerIndex: number;
  turn: TurnState;
  scoreSheets: Record<string, ScoreSheet>;
  createdAt: number;
  updatedAt: number;
};

export type PublicPlayer = Omit<Player, "token"> & {
  joined: boolean;
};

export type PublicGameSession = Omit<GameSession, "players"> & {
  players: PublicPlayer[];
};
