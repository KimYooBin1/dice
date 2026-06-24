import type { DiceValue, PublicGameSession, ScoreCategory } from "./types";

export type HostSessionPayload = {
  session: PublicGameSession;
  joinLinks: Record<string, string>;
  qrCodes: Record<string, string>;
};

export type ControllerPayload = {
  session: PublicGameSession;
  playerId: string;
};

export type ScoreOptionsPayload = {
  playerId: string;
  scores: Partial<Record<ScoreCategory, number>>;
};

export type ServerToClientEvents = {
  "session-updated": (payload: HostSessionPayload | ControllerPayload) => void;
  "turn-started": (payload: { playerId: string }) => void;
  "shake-feedback": (payload: { playerId: string; intensity: number }) => void;
  "roll-started": (payload: { playerId: string }) => void;
  "roll-settled": (payload: { playerId: string; dice: DiceValue[] }) => void;
  "score-options": (payload: ScoreOptionsPayload) => void;
  "game-ended": (payload: PublicGameSession) => void;
  error: (payload: { message: string }) => void;
};

export type ClientToServerEvents = {
  "create-session": (payload: { playerCount: number }, callback: (payload: HostSessionPayload) => void) => void;
  "join-session": (
    payload: { sessionId: string; playerToken: string },
    callback: (payload: ControllerPayload | { error: string }) => void
  ) => void;
  "controller-ready": (payload: { sessionId: string; playerId: string }) => void;
  shake: (payload: { sessionId: string; playerId: string; intensity: number }) => void;
  "roll-request": (payload: { sessionId: string; playerId: string }) => void;
  "roll-result": (payload: { sessionId: string; playerId: string; dice: DiceValue[] }) => void;
  "hold-dice": (payload: { sessionId: string; playerId: string; heldIndexes: number[] }) => void;
  "select-score": (payload: { sessionId: string; playerId: string; category: ScoreCategory }) => void;
  reconnect: (
    payload: { sessionId: string; playerToken: string },
    callback: (payload: ControllerPayload | { error: string }) => void
  ) => void;
};
