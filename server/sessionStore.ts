import { getAvailableScores } from "../shared/scoring";
import {
  applyRollResult,
  createGameSession,
  disconnectPlayer,
  joinPlayer,
  selectScore,
  setHeldDice,
  startGame,
  toPublicSession
} from "../shared/game";
import type { DiceValue, GameSession, ScoreCategory } from "../shared/types";

export class SessionStore {
  private readonly sessions = new Map<string, GameSession>();

  create(playerCount: number): GameSession {
    const session = createGameSession(playerCount);
    this.sessions.set(session.id, session);
    return session;
  }

  get(sessionId: string): GameSession {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error("Session not found.");
    }
    return session;
  }

  join(sessionId: string, token: string, socketId: string): GameSession {
    const session = joinPlayer(this.get(sessionId), token, socketId);
    const nextSession =
      session.phase === "lobby" && session.players.every((player) => player.connected) ? startGame(session) : session;
    this.sessions.set(sessionId, nextSession);
    return nextSession;
  }

  disconnect(socketId: string): GameSession | undefined {
    for (const [sessionId, session] of this.sessions) {
      if (session.players.some((player) => player.socketId === socketId)) {
        const nextSession = disconnectPlayer(session, socketId);
        this.sessions.set(sessionId, nextSession);
        return nextSession;
      }
    }
    return undefined;
  }

  holdDice(sessionId: string, playerId: string, heldIndexes: number[]): GameSession {
    const session = setHeldDice(this.get(sessionId), playerId, heldIndexes);
    this.sessions.set(sessionId, session);
    return session;
  }

  roll(sessionId: string, playerId: string, dice: DiceValue[]): GameSession {
    const current = this.get(sessionId);
    if (current.turn.playerId !== playerId) {
      throw new Error("Only the current player can roll.");
    }
    const session = applyRollResult(current, dice);
    this.sessions.set(sessionId, session);
    return session;
  }

  score(sessionId: string, playerId: string, category: ScoreCategory): GameSession {
    const session = selectScore(this.get(sessionId), playerId, category);
    this.sessions.set(sessionId, session);
    return session;
  }

  getScoreOptions(sessionId: string, playerId: string) {
    const session = this.get(sessionId);
    const sheet = session.scoreSheets[playerId];
    if (!sheet) {
      throw new Error("Missing score sheet.");
    }
    return getAvailableScores(sheet, session.turn.diceValues);
  }

  public(sessionId: string) {
    return toPublicSession(this.get(sessionId));
  }
}
