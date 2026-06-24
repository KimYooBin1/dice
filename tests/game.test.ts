import { describe, expect, it } from "vitest";
import {
  applyRollResult,
  createGameSession,
  joinPlayer,
  selectScore,
  setHeldDice,
  startGame
} from "../shared/game";

describe("game session flow", () => {
  it("creates join tokens and starts when all requested players are connected", () => {
    let session = createGameSession(2);

    expect(session.players).toHaveLength(2);
    expect(session.phase).toBe("lobby");
    expect(session.players[0]?.token).not.toBe(session.players[1]?.token);

    session = joinPlayer(session, session.players[0]!.token, "socket-a");
    expect(session.phase).toBe("lobby");

    session = joinPlayer(session, session.players[1]!.token, "socket-b");
    session = startGame(session);

    expect(session.phase).toBe("playing");
    expect(session.currentPlayerIndex).toBe(0);
    expect(session.turn.playerId).toBe(session.players[0]!.id);
    expect(session.players.every((player) => player.connected)).toBe(true);
  });

  it("rejects invalid join tokens", () => {
    const session = createGameSession(1);

    expect(() => joinPlayer(session, "bad-token", "socket-a")).toThrow(/invalid token/i);
  });

  it("limits turns to three rolls and preserves held dice", () => {
    let session = createGameSession(1);
    session = startGame(joinPlayer(session, session.players[0]!.token, "socket-a"));

    session = applyRollResult(session, [1, 2, 3, 4, 5]);
    session = setHeldDice(session, session.players[0]!.id, [0, 2]);
    session = applyRollResult(session, [6, 6, 6, 6, 6]);
    session = applyRollResult(session, [5, 5, 5, 5, 5]);

    expect(session.turn.rollIndex).toBe(3);
    expect(session.turn.diceValues).toEqual([1, 5, 3, 5, 5]);
    expect(() => applyRollResult(session, [4, 4, 4, 4, 4])).toThrow(/three rolls/i);
  });

  it("records a score and advances to the next player", () => {
    let session = createGameSession(2);
    session = joinPlayer(session, session.players[0]!.token, "socket-a");
    session = joinPlayer(session, session.players[1]!.token, "socket-b");
    session = startGame(session);
    session = applyRollResult(session, [6, 6, 6, 2, 1]);

    session = selectScore(session, session.players[0]!.id, "sixes");

    expect(session.scoreSheets[session.players[0]!.id]?.categories.sixes).toBe(18);
    expect(session.currentPlayerIndex).toBe(1);
    expect(session.turn.rollIndex).toBe(0);
    expect(session.turn.playerId).toBe(session.players[1]!.id);
  });
});
