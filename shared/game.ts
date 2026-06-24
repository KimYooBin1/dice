import { createEmptyScoreSheet, isScoreSheetComplete, scoreCategory } from "./scoring";
import type { DiceValue, GameSession, Player, PublicGameSession, ScoreCategory, TurnState } from "./types";

const EMPTY_TURN: TurnState = {
  playerId: "",
  rollIndex: 0,
  diceValues: [1, 1, 1, 1, 1],
  heldDice: [false, false, false, false, false],
  phase: "waiting-roll"
};

export function createGameSession(playerCount: number, id = createId()): GameSession {
  if (!Number.isInteger(playerCount) || playerCount < 1 || playerCount > 4) {
    throw new Error("Player count must be between 1 and 4.");
  }

  const players: Player[] = Array.from({ length: playerCount }, (_, index) => ({
    id: `player-${index + 1}`,
    slot: index + 1,
    name: `Player ${index + 1}`,
    token: id === "test" ? `player-${index + 1}-token` : createToken(index),
    connected: false
  }));

  return {
    id,
    playerCount,
    phase: "lobby",
    players,
    currentPlayerIndex: 0,
    turn: { ...EMPTY_TURN, playerId: players[0]!.id },
    scoreSheets: Object.fromEntries(players.map((player) => [player.id, createEmptyScoreSheet()])),
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}

export function joinPlayer(session: GameSession, token: string, socketId: string): GameSession {
  const player = session.players.find((candidate) => candidate.token === token);
  if (!player) {
    throw new Error("Invalid token.");
  }

  return touch({
    ...session,
    players: session.players.map((candidate) =>
      candidate.id === player.id ? { ...candidate, connected: true, socketId } : candidate
    )
  });
}

export function disconnectPlayer(session: GameSession, socketId: string): GameSession {
  return touch({
    ...session,
    players: session.players.map((player) =>
      player.socketId === socketId ? { ...player, connected: false, socketId: undefined } : player
    )
  });
}

export function startGame(session: GameSession): GameSession {
  if (!session.players.every((player) => player.connected)) {
    throw new Error("All players must connect before starting.");
  }

  return touch({
    ...session,
    phase: "playing",
    currentPlayerIndex: 0,
    turn: createTurn(session.players[0]!.id)
  });
}

export function applyRollResult(session: GameSession, rolledDice: DiceValue[]): GameSession {
  assertPlaying(session);
  if (session.turn.rollIndex >= 3) {
    throw new Error("A turn cannot exceed three rolls.");
  }
  if (rolledDice.length !== 5) {
    throw new Error("Roll result must contain five dice.");
  }

  const nextDice = rolledDice.map((value, index) => (session.turn.heldDice[index] ? session.turn.diceValues[index]! : value));

  return touch({
    ...session,
    turn: {
      ...session.turn,
      rollIndex: session.turn.rollIndex + 1,
      diceValues: nextDice as DiceValue[],
      phase: "selecting-score"
    }
  });
}

export function setHeldDice(session: GameSession, playerId: string, heldIndexes: number[]): GameSession {
  assertCurrentPlayer(session, playerId);
  const heldDice = [false, false, false, false, false];
  for (const index of heldIndexes) {
    if (index < 0 || index > 4) {
      throw new Error("Held dice index must be between 0 and 4.");
    }
    heldDice[index] = true;
  }

  return touch({
    ...session,
    turn: {
      ...session.turn,
      heldDice
    }
  });
}

export function selectScore(session: GameSession, playerId: string, category: ScoreCategory): GameSession {
  assertCurrentPlayer(session, playerId);
  const sheet = session.scoreSheets[playerId];
  if (!sheet) {
    throw new Error("Missing score sheet.");
  }
  if (sheet.categories[category] !== null) {
    throw new Error("Score category is already used.");
  }
  if (session.turn.rollIndex === 0) {
    throw new Error("A score can only be selected after rolling.");
  }

  const nextSheet = {
    categories: {
      ...sheet.categories,
      [category]: scoreCategory(category, session.turn.diceValues)
    }
  };
  const nextScoreSheets = {
    ...session.scoreSheets,
    [playerId]: nextSheet
  };
  const currentPlayerComplete = isScoreSheetComplete(nextSheet);
  const everyPlayerComplete = Object.values(nextScoreSheets).every(isScoreSheetComplete);

  if (everyPlayerComplete) {
    return touch({
      ...session,
      phase: "ended",
      turn: { ...session.turn, phase: "complete" },
      scoreSheets: nextScoreSheets
    });
  }

  const nextPlayerIndex = findNextPlayerIndex(session, currentPlayerComplete ? session.currentPlayerIndex + 1 : session.currentPlayerIndex + 1, nextScoreSheets);
  const nextPlayer = session.players[nextPlayerIndex]!;

  return touch({
    ...session,
    currentPlayerIndex: nextPlayerIndex,
    turn: createTurn(nextPlayer.id),
    scoreSheets: nextScoreSheets
  });
}

export function toPublicSession(session: GameSession): PublicGameSession {
  return {
    ...session,
    players: session.players.map(({ token: _token, ...player }) => ({
      ...player,
      joined: player.connected
    }))
  };
}

function createTurn(playerId: string): TurnState {
  return {
    playerId,
    rollIndex: 0,
    diceValues: [1, 1, 1, 1, 1],
    heldDice: [false, false, false, false, false],
    phase: "waiting-roll"
  };
}

function assertPlaying(session: GameSession): void {
  if (session.phase !== "playing") {
    throw new Error("Game is not playing.");
  }
}

function assertCurrentPlayer(session: GameSession, playerId: string): void {
  assertPlaying(session);
  if (session.turn.playerId !== playerId) {
    throw new Error("Only the current player can perform this action.");
  }
}

function findNextPlayerIndex(session: GameSession, startIndex: number, scoreSheets: GameSession["scoreSheets"]): number {
  for (let offset = 0; offset < session.players.length; offset += 1) {
    const index = (startIndex + offset) % session.players.length;
    const player = session.players[index]!;
    if (!isScoreSheetComplete(scoreSheets[player.id]!)) {
      return index;
    }
  }
  return session.currentPlayerIndex;
}

function createId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function createToken(index: number): string {
  return `player-${index + 1}-${Math.random().toString(36).slice(2, 12)}`;
}

function touch(session: GameSession): GameSession {
  return {
    ...session,
    updatedAt: Date.now()
  };
}
