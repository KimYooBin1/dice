import express from "express";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { Server } from "socket.io";
import type { ClientToServerEvents, HostSessionPayload, ServerToClientEvents } from "../shared/socket";
import type { DiceValue, GameSession } from "../shared/types";
import { SessionStore } from "./sessionStore";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const distClientPath = path.resolve(process.cwd(), "dist/client");
const store = new SessionStore();

app.get("/health", (_request, response) => {
  response.json({ ok: true, name: "dice" });
});

if (fs.existsSync(distClientPath)) {
  app.use(express.static(distClientPath));
  app.get("*", (_request, response) => {
    response.sendFile(path.join(distClientPath, "index.html"));
  });
}

const server = createHttpServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: {
    origin: true
  }
});

io.on("connection", (socket) => {
  socket.on("create-session", async ({ playerCount }, callback) => {
    try {
      const session = store.create(playerCount);
      socket.join(hostRoom(session.id));
      callback(await createHostPayload(session));
    } catch (error) {
      socket.emit("error", { message: getErrorMessage(error) });
    }
  });

  socket.on("join-session", async ({ sessionId, playerToken }, callback) => {
    await joinController(sessionId, playerToken, socket.id, callback);
  });

  socket.on("reconnect", async ({ sessionId, playerToken }, callback) => {
    await joinController(sessionId, playerToken, socket.id, callback);
  });

  socket.on("controller-ready", ({ sessionId, playerId }) => {
    socket.join(controllerRoom(sessionId, playerId));
  });

  socket.on("shake", ({ sessionId, playerId, intensity }) => {
    io.to(hostRoom(sessionId)).emit("shake-feedback", { playerId, intensity });
    io.to(controllerRoom(sessionId, playerId)).emit("shake-feedback", { playerId, intensity });
  });

  socket.on("hold-dice", async ({ sessionId, playerId, heldIndexes }) => {
    try {
      store.holdDice(sessionId, playerId, heldIndexes);
      await emitSession(sessionId);
    } catch (error) {
      socket.emit("error", { message: getErrorMessage(error) });
    }
  });

  socket.on("roll-request", ({ sessionId, playerId }) => {
    try {
      const session = store.get(sessionId);
      if (session.turn.playerId !== playerId) {
        throw new Error("Only the current player can roll.");
      }
      io.to(hostRoom(sessionId)).emit("roll-started", { playerId });
    } catch (error) {
      socket.emit("error", { message: getErrorMessage(error) });
    }
  });

  socket.on("roll-result", async ({ sessionId, playerId, dice }) => {
    try {
      const session = store.roll(sessionId, playerId, dice as DiceValue[]);
      const scores = store.getScoreOptions(sessionId, playerId);
      io.to(hostRoom(sessionId)).emit("roll-settled", { playerId, dice: session.turn.diceValues });
      io.to(controllerRoom(sessionId, playerId)).emit("roll-settled", { playerId, dice: session.turn.diceValues });
      io.to(controllerRoom(sessionId, playerId)).emit("score-options", { playerId, scores });
      await emitSession(sessionId);
    } catch (error) {
      socket.emit("error", { message: getErrorMessage(error) });
    }
  });

  socket.on("select-score", async ({ sessionId, playerId, category }) => {
    try {
      const session = store.score(sessionId, playerId, category);
      await emitSession(sessionId);
      if (session.phase === "ended") {
        io.to(hostRoom(sessionId)).emit("game-ended", store.public(sessionId));
      } else {
        io.to(hostRoom(sessionId)).emit("turn-started", { playerId: session.turn.playerId });
        io.to(controllerRoom(sessionId, session.turn.playerId)).emit("turn-started", { playerId: session.turn.playerId });
      }
    } catch (error) {
      socket.emit("error", { message: getErrorMessage(error) });
    }
  });

  socket.on("disconnect", async () => {
    const session = store.disconnect(socket.id);
    if (session) {
      await emitSession(session.id);
    }
  });
});

async function joinController(
  sessionId: string,
  playerToken: string,
  socketId: string,
  callback: (payload: { session: ReturnType<SessionStore["public"]>; playerId: string } | { error: string }) => void
): Promise<void> {
  try {
    const session = store.join(sessionId, playerToken, socketId);
    const player = session.players.find((candidate) => candidate.token === playerToken);
    if (!player) {
      throw new Error("Invalid token.");
    }
    const connectedSocket = io.sockets.sockets.get(socketId);
    connectedSocket?.join(controllerRoom(sessionId, player.id));
    callback({ session: store.public(sessionId), playerId: player.id });
    await emitSession(sessionId);
    io.to(hostRoom(sessionId)).emit("turn-started", { playerId: session.turn.playerId });
    io.to(controllerRoom(sessionId, session.turn.playerId)).emit("turn-started", { playerId: session.turn.playerId });
  } catch (error) {
    callback({ error: getErrorMessage(error) });
  }
}

const port = Number(process.env.PORT ?? 3000);
server.listen(port, "0.0.0.0", () => {
  const protocol = server instanceof https.Server ? "https" : "http";
  console.log(`dice server listening on ${protocol}://localhost:${port}`);
  for (const address of getLocalAddresses()) {
    console.log(`network: ${protocol}://${address}:${port}`);
  }
});

async function emitSession(sessionId: string): Promise<void> {
  io.to(hostRoom(sessionId)).emit("session-updated", await createHostPayload(store.get(sessionId)));
  const session = store.get(sessionId);
  for (const player of session.players) {
    io.to(controllerRoom(sessionId, player.id)).emit("session-updated", {
      session: store.public(sessionId),
      playerId: player.id
    });
  }
}

async function createHostPayload(session: GameSession): Promise<HostSessionPayload> {
  const baseUrl = process.env.PUBLIC_URL ?? getBaseUrl();
  const joinLinks: Record<string, string> = {};
  const qrCodes: Record<string, string> = {};
  for (const player of session.players) {
    const url = `${baseUrl}/join/${session.id}/${player.token}`;
    joinLinks[player.id] = url;
    qrCodes[player.id] = await QRCode.toDataURL(url, { margin: 1, width: 220 });
  }
  return {
    session: store.public(session.id),
    joinLinks,
    qrCodes
  };
}

function createHttpServer(handler: express.Express): http.Server | https.Server {
  const keyPath = process.env.HTTPS_KEY;
  const certPath = process.env.HTTPS_CERT;
  if (keyPath && certPath && fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return https.createServer(
      {
        key: fs.readFileSync(keyPath),
        cert: fs.readFileSync(certPath)
      },
      handler
    );
  }
  return http.createServer(handler);
}

function getBaseUrl(): string {
  const protocol = server instanceof https.Server ? "https" : "http";
  const host = getLocalAddresses()[0] ?? "localhost";
  return `${protocol}://${host}:${port}`;
}

function getLocalAddresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((details): details is os.NetworkInterfaceInfo => Boolean(details && details.family === "IPv4" && !details.internal))
    .map((details) => details.address);
}

function hostRoom(sessionId: string): string {
  return `host:${sessionId}`;
}

function controllerRoom(sessionId: string, playerId: string): string {
  return `controller:${sessionId}:${playerId}`;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unexpected server error.";
}
