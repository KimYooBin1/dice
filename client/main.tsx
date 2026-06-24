import { Canvas, useFrame } from "@react-three/fiber";
import { CuboidCollider, Physics, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import { ContactShadows, Environment, RoundedBox } from "@react-three/drei";
import { ChevronLeft, ChevronRight, Dices, Link as LinkIcon, Smartphone } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { io, type Socket } from "socket.io-client";
import { DoubleSide, Group, Quaternion, Vector3 } from "three";
import { CATEGORY_LABELS, ALL_CATEGORIES, getBestHandLabel, summarizeScoreSheet } from "../shared/scoring";
import type {
  ClientToServerEvents,
  ControllerPayload,
  HostSessionPayload,
  ScoreOptionsPayload,
  ServerToClientEvents
} from "../shared/socket";
import type { DiceValue, PublicGameSession, ScoreCategory } from "../shared/types";
import {
  DICE_SIZE,
  HELD_SLOT_SIZE,
  TRAY_FLOOR_Y,
  TRAY_HALF_DEPTH,
  TRAY_HALF_WIDTH,
  TRAY_WALL_HEIGHT,
  getHeldDiePosition,
  getPourImpulse,
  getPourStartPosition,
  getTrayDiePosition
} from "./tableTuning";
import "./styles.css";

type DiceSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const socket: DiceSocket = io();

function App() {
  const joinMatch = window.location.pathname.match(/^\/join\/([^/]+)\/([^/]+)/);
  if (joinMatch) {
    return <Controller sessionId={joinMatch[1]!} token={joinMatch[2]!} />;
  }
  return <Host />;
}

function Host() {
  const [playerCount, setPlayerCount] = useState(2);
  const [payload, setPayload] = useState<HostSessionPayload | null>(null);
  const [scoreOpen, setScoreOpen] = useState(true);
  const [rollingFor, setRollingFor] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [handFlash, setHandFlash] = useState("");
  const session = payload?.session ?? null;

  useEffect(() => {
    socket.on("session-updated", (nextPayload) => {
      if ("qrCodes" in nextPayload) {
        setPayload(nextPayload);
      }
    });
    socket.on("roll-started", ({ playerId }) => {
      setRollingFor(playerId);
    });
    socket.on("shake-feedback", ({ intensity }) => {
      setShake((value) => value + intensity);
    });
    return () => {
      socket.off("session-updated");
      socket.off("roll-started");
      socket.off("shake-feedback");
    };
  }, []);

  function createSession() {
    socket.emit("create-session", { playerCount }, setPayload);
  }

  function sendRollResult(dice: DiceValue[]) {
    if (!session || !rollingFor) {
      return;
    }
    socket.emit("roll-result", { sessionId: session.id, playerId: rollingFor, dice });
    setHandFlash(getBestHandLabel(dice));
    window.setTimeout(() => setHandFlash(""), 1900);
    setRollingFor(null);
  }

  function toggleHeld(index: number) {
    if (!session || session.phase !== "playing") {
      return;
    }
    const heldIndexes = session.turn.heldDice
      .map((held, heldIndex) => (held ? heldIndex : -1))
      .filter((heldIndex) => heldIndex >= 0);
    const nextHeld = session.turn.heldDice[index]
      ? heldIndexes.filter((heldIndex) => heldIndex !== index)
      : [...heldIndexes, index];
    socket.emit("hold-dice", { sessionId: session.id, playerId: session.turn.playerId, heldIndexes: nextHeld });
  }

  if (!session) {
    return (
      <main className="setup">
        <section className="brand-panel">
          <Dices size={42} />
          <h1>dice</h1>
          <p>Local phone-controlled dice table</p>
        </section>
        <section className="setup-panel">
          <h2>Players</h2>
          <div className="player-picker">
            {[1, 2, 3, 4].map((count) => (
              <button className={playerCount === count ? "selected" : ""} key={count} onClick={() => setPlayerCount(count)}>
                {count}
              </button>
            ))}
          </div>
          <button className="primary" onClick={createSession}>
            Create table
          </button>
        </section>
      </main>
    );
  }

  if (session.phase === "lobby") {
    return <Lobby payload={payload!} />;
  }

  return (
    <main className={scoreOpen ? "game" : "game score-hidden"}>
      {scoreOpen ? (
        <ScoreBoard session={session} onToggle={() => setScoreOpen(false)} />
      ) : (
        <button className="score-tab" onClick={() => setScoreOpen(true)} aria-label="Show score board">
          <ChevronRight />
        </button>
      )}

      <section className="table-area">
        <div className="table-hud">
          <div>
            <span className="eyebrow">dice</span>
            <h1>{session.phase === "ended" ? "Game complete" : `${currentPlayerName(session)} turn`}</h1>
          </div>
          <div className="throw-status">
            <Dices size={22} />
            <strong>{Math.max(0, 3 - session.turn.rollIndex)} left</strong>
          </div>
        </div>
        <DiceScene
          dice={session.turn.diceValues}
          heldDice={session.turn.heldDice}
          rolling={Boolean(rollingFor)}
          shakeSignal={shake}
          onRollSettled={sendRollResult}
          onToggleHeld={toggleHeld}
        />
        {handFlash ? <div className="hand-flash">{handFlash}</div> : null}
        <div className="table-actions">
          <span>{rollingFor ? "Throwing..." : "Shake cup"}</span>
          <span>Return</span>
        </div>
      </section>
    </main>
  );
}

function Lobby({ payload }: { payload: HostSessionPayload }) {
  return (
    <main className="lobby">
      <header>
        <span className="eyebrow">Join table</span>
        <h1>Scan each player slot</h1>
      </header>
      <section className="qr-grid">
        {payload.session.players.map((player) => (
          <article className={player.connected ? "qr-card connected" : "qr-card"} key={player.id}>
            <div className="slot-title">
              <Smartphone />
              <strong>{player.name}</strong>
            </div>
            <img alt={`${player.name} QR`} src={payload.qrCodes[player.id]} />
            <a className="join-link" href={payload.joinLinks[player.id]}>
              Open controller
            </a>
            <span>{player.connected ? "Connected" : "Waiting"}</span>
          </article>
        ))}
      </section>
    </main>
  );
}

function DiceScene({
  dice,
  heldDice,
  rolling,
  shakeSignal,
  onRollSettled,
  onToggleHeld
}: {
  dice: DiceValue[];
  heldDice: boolean[];
  rolling: boolean;
  shakeSignal: number;
  onRollSettled: (dice: DiceValue[]) => void;
  onToggleHeld: (index: number) => void;
}) {
  const [displayDice, setDisplayDice] = useState<DiceValue[]>(dice);
  const bodies = useRef<Array<RapierRigidBody | null>>([]);

  useEffect(() => {
    if (!rolling) {
      setDisplayDice(dice);
    }
  }, [dice, rolling]);

  useEffect(() => {
    if (!rolling) {
      return;
    }
    bodies.current.forEach((body, index) => {
      if (!body || heldDice[index]) {
        return;
      }
      const startRotation = randomQuaternion();
      const [x, y, z] = getPourStartPosition(index);
      const [vx, vy, vz] = getPourImpulse(index);
      body.setTranslation({ x, y, z }, true);
      body.setRotation({ x: startRotation.x, y: startRotation.y, z: startRotation.z, w: startRotation.w }, true);
      body.setLinvel({ x: vx, y: vy, z: vz }, true);
      body.setAngvel({ x: Math.random() * 6 - 3, y: Math.random() * 7 - 3.5, z: Math.random() * 6 - 3 }, true);
    });
    const settleTimer = window.setTimeout(() => {
      const result = displayDice.map((value, index) => {
        if (heldDice[index]) {
          return value;
        }
        const body = bodies.current[index];
        return body ? getTopFaceValue(body) : randomDie();
      }) as DiceValue[];
      setDisplayDice(result);
      onRollSettled(result);
    }, 1450);
    return () => window.clearTimeout(settleTimer);
  }, [rolling]);

  useEffect(() => {
    bodies.current.forEach((body, index) => {
      if (!body || heldDice[index]) {
        return;
      }
      body.applyImpulse({ x: Math.sin(shakeSignal + index) * 0.18, y: 0.08, z: Math.cos(shakeSignal + index) * 0.18 }, true);
    });
  }, [shakeSignal]);

  return (
    <Canvas camera={{ position: [0, 7.2, 7.2], fov: 42 }} shadows>
      <color attach="background" args={["#bd7830"]} />
      <ambientLight intensity={0.8} />
      <directionalLight position={[4, 9, 5]} intensity={1.7} castShadow />
      <Physics gravity={[0, -9.81, 0]}>
        <DiceTray />
        <HeldRackSlots heldDice={heldDice} />
        <Cup rolling={rolling} shakeSignal={shakeSignal} />
        {displayDice.map((value, index) => (
          <TableDie
            key={index}
            bodyRef={(body) => {
              bodies.current[index] = body;
            }}
            held={heldDice[index] ?? false}
            index={index}
            onClick={() => onToggleHeld(index)}
          />
        ))}
      </Physics>
      <ContactShadows position={[0, -0.25, 0]} opacity={0.38} blur={2.6} far={7} />
      <Environment preset="apartment" />
    </Canvas>
  );
}

function DiceTray() {
  return (
    <RigidBody type="fixed">
      <CuboidCollider args={[TRAY_HALF_WIDTH, 0.18, TRAY_HALF_DEPTH]} position={[0, TRAY_FLOOR_Y - 0.18, 0]} />
      <CuboidCollider args={[TRAY_HALF_WIDTH + 0.28, TRAY_WALL_HEIGHT, 0.22]} position={[0, TRAY_FLOOR_Y + 0.45, -TRAY_HALF_DEPTH - 0.2]} />
      <CuboidCollider args={[TRAY_HALF_WIDTH + 0.28, TRAY_WALL_HEIGHT, 0.22]} position={[0, TRAY_FLOOR_Y + 0.45, TRAY_HALF_DEPTH + 0.2]} />
      <CuboidCollider args={[0.22, TRAY_WALL_HEIGHT, TRAY_HALF_DEPTH + 0.22]} position={[-TRAY_HALF_WIDTH - 0.2, TRAY_FLOOR_Y + 0.45, 0]} />
      <CuboidCollider args={[0.22, TRAY_WALL_HEIGHT, TRAY_HALF_DEPTH + 0.22]} position={[TRAY_HALF_WIDTH + 0.2, TRAY_FLOOR_Y + 0.45, 0]} />
      <mesh receiveShadow position={[0, -0.36, 0]}>
        <boxGeometry args={[9.6, 0.28, 6.4]} />
        <meshStandardMaterial color="#b97834" roughness={0.64} metalness={0.03} />
      </mesh>
      <mesh receiveShadow position={[0, TRAY_FLOOR_Y - 0.12, 0]}>
        <boxGeometry args={[6.65, 0.22, 4.35]} />
        <meshStandardMaterial color="#9b2f29" roughness={0.98} />
      </mesh>
      <RoundedBox castShadow receiveShadow args={[7.15, 0.54, 4.75]} radius={0.24} smoothness={8} position={[0, TRAY_FLOOR_Y + 0.06, 0]}>
        <meshStandardMaterial color="#2a3133" roughness={0.48} metalness={0.22} />
      </RoundedBox>
      <RoundedBox receiveShadow args={[6.34, 0.2, 3.86]} radius={0.18} smoothness={6} position={[0, TRAY_FLOOR_Y + 0.23, 0]}>
        <meshStandardMaterial color="#b33a32" roughness={0.96} metalness={0.01} />
      </RoundedBox>
    </RigidBody>
  );
}

function HeldRackSlots({ heldDice }: { heldDice: boolean[] }) {
  return (
    <group position={[0, 0.92, 0]}>
      {Array.from({ length: 5 }, (_, index) => (
        <RoundedBox key={index} args={[HELD_SLOT_SIZE + 0.24, 0.14, HELD_SLOT_SIZE + 0.18]} radius={0.06} smoothness={4} position={getHeldDiePosition(index)} receiveShadow>
          <meshStandardMaterial color={heldDice[index] ? "#545d5f" : "#242a2c"} roughness={0.68} metalness={0.12} />
        </RoundedBox>
      ))}
    </group>
  );
}

function Cup({ rolling, shakeSignal }: { rolling: boolean; shakeSignal: number }) {
  const group = useRef<Group>(null);
  const lastSignal = useRef(shakeSignal);
  const lastShakeAt = useRef(0);

  useFrame(({ clock }) => {
    if (!group.current) {
      return;
    }
    if (shakeSignal !== lastSignal.current) {
      lastSignal.current = shakeSignal;
      lastShakeAt.current = clock.elapsedTime;
    }
    const shakeAge = clock.elapsedTime - lastShakeAt.current;
    const shakeStrength = rolling ? 0.05 : Math.max(0, 1 - shakeAge / 0.55) * 0.18;
    const wobble = Math.sin(clock.elapsedTime * 18 + shakeSignal) * shakeStrength;
    group.current.position.x = rolling ? 3.15 : 2.62 + wobble * 0.28;
    group.current.position.y = rolling ? 1.16 : 1.18;
    group.current.position.z = rolling ? 0.0 : 0.82 + wobble * 0.16;
    group.current.rotation.z = rolling ? -Math.PI / 2.15 : wobble * 0.45;
    group.current.rotation.x = rolling ? 0.12 : wobble * 0.25;
  });

  return (
    <group ref={group} position={[2.62, 1.18, 0.82]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.72, 0.88, 1.32, 56, 1, true]} />
        <meshStandardMaterial color="#161616" roughness={0.5} metalness={0.04} />
      </mesh>
      <mesh position={[0, -0.67, 0]}>
        <cylinderGeometry args={[0.88, 0.88, 0.08, 56]} />
        <meshStandardMaterial color="#101010" roughness={0.56} metalness={0.04} />
      </mesh>
      <mesh position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.57, 0.76, 1.18, 56, 1, true]} />
        <meshStandardMaterial color="#b82422" roughness={0.88} metalness={0.01} side={DoubleSide} />
      </mesh>
    </group>
  );
}

function TableDie({
  bodyRef,
  held,
  index,
  onClick
}: {
  bodyRef: (body: RapierRigidBody | null) => void;
  held: boolean;
  index: number;
  onClick: () => void;
}) {
  const position = held ? getHeldDiePosition(index) : getTrayDiePosition(index);

  return (
    <RigidBody
      angularDamping={1.6}
      colliders="cuboid"
      friction={1.35}
      linearDamping={0.45}
      ref={bodyRef}
      position={position}
      restitution={0.12}
      type={held ? "fixed" : "dynamic"}
    >
      <Die held={held} onClick={onClick} />
    </RigidBody>
  );
}

function Die({ held, onClick }: { held: boolean; onClick: () => void }) {
  const face = DICE_SIZE / 2 + 0.008;
  return (
    <group onClick={onClick} scale={held ? 0.92 : 1}>
      <RoundedBox args={[DICE_SIZE, DICE_SIZE, DICE_SIZE]} radius={0.055} smoothness={5}>
        <meshStandardMaterial color={held ? "#ffe188" : "#f7f5e9"} roughness={0.42} metalness={0.02} />
      </RoundedBox>
      <PipFace value={1} position={[0, face, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <PipFace value={6} position={[0, -face, 0]} rotation={[Math.PI / 2, 0, 0]} />
      <PipFace value={3} position={[face, 0, 0]} rotation={[0, Math.PI / 2, 0]} />
      <PipFace value={4} position={[-face, 0, 0]} rotation={[0, -Math.PI / 2, 0]} />
      <PipFace value={2} position={[0, 0, face]} rotation={[0, 0, 0]} />
      <PipFace value={5} position={[0, 0, -face]} rotation={[0, Math.PI, 0]} />
    </group>
  );
}

function PipFace({
  value,
  position,
  rotation
}: {
  value: DiceValue;
  position: [number, number, number];
  rotation: [number, number, number];
}) {
  return (
    <group position={position} rotation={rotation}>
      {pipPositions(value).map(([x, y], index) => (
        <mesh key={index} position={[x, y, 0.02]}>
          <circleGeometry args={[0.032, 16]} />
          <meshStandardMaterial color="#111827" />
        </mesh>
      ))}
    </group>
  );
}

function ScoreBoard({ session, onToggle }: { session: PublicGameSession; onToggle: () => void }) {
  const upperCategories: ScoreCategory[] = ["ones", "twos", "threes", "fours", "fives", "sixes"];
  const lowerCategories: ScoreCategory[] = ["chance", "threeKind", "fourKind", "fullHouse", "smallStraight", "largeStraight", "fiveKind"];
  const firstSheet = session.scoreSheets[session.players[0]?.id ?? ""];
  const filledRows = firstSheet ? Object.values(firstSheet.categories).filter((score) => score !== null).length : 0;

  return (
    <aside className="scoreboard">
      <div className="score-head">
        <div>
          <span>Turn</span>
          <strong>{Math.min(filledRows + 1, ALL_CATEGORIES.length)}/{ALL_CATEGORIES.length}</strong>
        </div>
        <button className="score-hide" onClick={onToggle} aria-label="Hide score board">
          <ChevronLeft />
        </button>
      </div>
      <div className="score-table" style={{ gridTemplateColumns: `minmax(112px, 1.15fr) repeat(${session.players.length}, minmax(58px, 0.75fr))` }}>
        <div className="score-cell category-header">Categories</div>
        {session.players.map((player) => (
          <div className={session.turn.playerId === player.id ? "score-cell player-header active-player" : "score-cell player-header"} key={player.id}>
            {player.name.replace("Player ", "P")}
          </div>
        ))}
        {upperCategories.map((category) => (
          <ScoreTableRow category={category} key={category} session={session} />
        ))}
        <SummaryRow label="Subtotal" session={session} value={(summary) => `${summary.upperSubtotal}/63`} />
        <SummaryRow label="+35 Bonus" session={session} value={(summary) => summary.upperBonus} />
        <div className="score-cell bonus-note">Bonus if upper rows are over 63 points</div>
        {session.players.map((player) => (
          <div className="score-cell bonus-note" key={player.id} />
        ))}
        {lowerCategories.map((category) => (
          <ScoreTableRow category={category} key={category} session={session} />
        ))}
        <SummaryRow label="Total" session={session} value={(summary) => summary.total} variant="total" />
      </div>
    </aside>
  );
}

function ScoreTableRow({ category, session }: { category: ScoreCategory; session: PublicGameSession }) {
  return (
    <>
      <div className="score-cell category-name">{CATEGORY_LABELS[category]}</div>
      {session.players.map((player) => {
        const sheet = session.scoreSheets[player.id]!;
        const value = sheet.categories[category];
        const selectable = session.turn.playerId === player.id && value === null && session.turn.rollIndex > 0;
        return (
          <div className={selectable ? "score-cell score-value selectable" : "score-cell score-value"} key={player.id}>
            {value ?? ""}
          </div>
        );
      })}
    </>
  );
}

function SummaryRow({
  label,
  session,
  value,
  variant
}: {
  label: string;
  session: PublicGameSession;
  value: (summary: ReturnType<typeof summarizeScoreSheet>) => string | number;
  variant?: "total";
}) {
  return (
    <>
      <div className={variant === "total" ? "score-cell summary-label total" : "score-cell summary-label"}>{label}</div>
      {session.players.map((player) => {
        const summary = summarizeScoreSheet(session.scoreSheets[player.id]!);
        return (
          <div className={variant === "total" ? "score-cell summary-value total" : "score-cell summary-value"} key={player.id}>
            {value(summary)}
          </div>
        );
      })}
    </>
  );
}

function Controller({ sessionId, token }: { sessionId: string; token: string }) {
  const [payload, setPayload] = useState<ControllerPayload | null>(null);
  const [scores, setScores] = useState<ScoreOptionsPayload["scores"]>({});
  const [message, setMessage] = useState("Connecting...");
  const [motionEnabled, setMotionEnabled] = useState(false);

  useEffect(() => {
    socket.emit("join-session", { sessionId, playerToken: token }, (nextPayload) => {
      if ("error" in nextPayload) {
        setMessage(nextPayload.error);
      } else {
        setPayload(nextPayload);
        setMessage("Connected");
      }
    });
    socket.on("session-updated", (nextPayload) => {
      if (!("qrCodes" in nextPayload)) {
        setPayload(nextPayload);
      }
    });
    socket.on("score-options", (nextScores) => setScores(nextScores.scores));
    socket.on("shake-feedback", ({ intensity }) => vibrate(Math.min(70, 12 + intensity * 8)));
    socket.on("error", ({ message: errorMessage }) => setMessage(errorMessage));
    return () => {
      socket.off("session-updated");
      socket.off("score-options");
      socket.off("shake-feedback");
      socket.off("error");
    };
  }, [sessionId, token]);

  useEffect(() => {
    if (!motionEnabled || !payload) {
      return;
    }
    let lastShake = 0;
    const handler = (event: DeviceMotionEvent) => {
      const acceleration = event.accelerationIncludingGravity;
      const intensity =
        Math.abs(acceleration?.x ?? 0) + Math.abs(acceleration?.y ?? 0) + Math.abs(acceleration?.z ?? 0);
      if (intensity > 24 && Date.now() - lastShake > 180) {
        lastShake = Date.now();
        socket.emit("shake", { sessionId, playerId: payload.playerId, intensity });
        vibrate([18, 25, 18]);
      }
    };
    window.addEventListener("devicemotion", handler);
    return () => window.removeEventListener("devicemotion", handler);
  }, [motionEnabled, payload, sessionId]);

  useEffect(() => {
    if (!payload) {
      return;
    }
    const session = payload.session;
    const isTurn = session.turn.playerId === payload.playerId && session.phase === "playing";
    if (!isTurn || session.turn.rollIndex >= 3) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (["Enter", " ", "Spacebar", "VolumeUp", "VolumeDown"].includes(event.key)) {
        event.preventDefault();
        socket.emit("roll-request", { sessionId, playerId: payload.playerId });
        setScores({});
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [payload, sessionId]);

  async function enableMotion() {
    const permissionApi = DeviceMotionEvent as typeof DeviceMotionEvent & {
      requestPermission?: () => Promise<PermissionState>;
    };
    if (permissionApi.requestPermission) {
      const permission = await permissionApi.requestPermission();
      setMotionEnabled(permission === "granted");
      setMessage(permission === "granted" ? "Motion ready" : "Motion permission denied");
    } else {
      setMotionEnabled(true);
      setMessage("Motion ready");
    }
  }

  if (!payload) {
    return (
      <main className="controller">
        <Dices size={46} />
        <h1>dice</h1>
        <p>{message}</p>
      </main>
    );
  }

  const session = payload.session;
  const isTurn = session.turn.playerId === payload.playerId && session.phase === "playing";
  const heldIndexes = session.turn.heldDice
    .map((held, index) => (held ? index : -1))
    .filter((index) => index >= 0);

  function toggleHeld(index: number) {
    const nextHeld = session.turn.heldDice[index]
      ? heldIndexes.filter((heldIndex) => heldIndex !== index)
      : [...heldIndexes, index];
    socket.emit("hold-dice", { sessionId, playerId: payload!.playerId, heldIndexes: nextHeld });
  }

  function roll() {
    socket.emit("roll-request", { sessionId, playerId: payload!.playerId });
    setScores({});
  }

  function chooseScore(category: ScoreCategory) {
    socket.emit("select-score", { sessionId, playerId: payload!.playerId, category });
    setScores({});
  }

  return (
    <main className={isTurn ? "controller active-turn" : "controller"}>
      <header>
        <span className="eyebrow">{isTurn ? "Your turn" : "Waiting"}</span>
        <h1>{session.players.find((player) => player.id === payload.playerId)?.name}</h1>
      </header>
      <button className="secondary" onClick={enableMotion}>
        <LinkIcon />
        {motionEnabled ? "Motion enabled" : "Enable motion"}
      </button>
      <section className="phone-dice">
        {session.turn.diceValues.map((value, index) => (
          <button className={session.turn.heldDice[index] ? "held" : ""} disabled={!isTurn} key={index} onClick={() => toggleHeld(index)}>
            {value}
          </button>
        ))}
      </section>
      <button className="throw-button" disabled={!isTurn || session.turn.rollIndex >= 3} onClick={roll}>
        Throw dice
      </button>
      <section className="score-options">
        {Object.entries(scores).map(([category, value]) => (
          <button disabled={!isTurn} key={category} onClick={() => chooseScore(category as ScoreCategory)}>
            <span>{CATEGORY_LABELS[category as ScoreCategory]}</span>
            <strong>{value}</strong>
          </button>
        ))}
      </section>
      <p className="message">{message}</p>
    </main>
  );
}

function currentPlayerName(session: PublicGameSession): string {
  return session.players.find((player) => player.id === session.turn.playerId)?.name ?? "Player";
}

function randomDie(): DiceValue {
  return (Math.floor(Math.random() * 6) + 1) as DiceValue;
}

function randomQuaternion(): Quaternion {
  const u1 = Math.random();
  const u2 = Math.random();
  const u3 = Math.random();
  return new Quaternion(
    Math.sqrt(1 - u1) * Math.sin(2 * Math.PI * u2),
    Math.sqrt(1 - u1) * Math.cos(2 * Math.PI * u2),
    Math.sqrt(u1) * Math.sin(2 * Math.PI * u3),
    Math.sqrt(u1) * Math.cos(2 * Math.PI * u3)
  );
}

function getTopFaceValue(body: RapierRigidBody): DiceValue {
  const rotation = body.rotation();
  const quaternion = new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w);
  const faces: Array<{ value: DiceValue; normal: Vector3 }> = [
    { value: 1, normal: new Vector3(0, 1, 0) },
    { value: 6, normal: new Vector3(0, -1, 0) },
    { value: 3, normal: new Vector3(1, 0, 0) },
    { value: 4, normal: new Vector3(-1, 0, 0) },
    { value: 2, normal: new Vector3(0, 0, 1) },
    { value: 5, normal: new Vector3(0, 0, -1) }
  ];

  return faces
    .map((face) => ({ value: face.value, y: face.normal.clone().applyQuaternion(quaternion).y }))
    .sort((a, b) => b.y - a.y)[0]!.value;
}

function pipPositions(value: DiceValue): Array<[number, number]> {
  const left = -0.13;
  const right = 0.13;
  const top = 0.13;
  const bottom = -0.13;
  const center = 0;
  const positions: Record<DiceValue, Array<[number, number]>> = {
    1: [[center, center]],
    2: [
      [left, top],
      [right, bottom]
    ],
    3: [
      [left, top],
      [center, center],
      [right, bottom]
    ],
    4: [
      [left, top],
      [right, top],
      [left, bottom],
      [right, bottom]
    ],
    5: [
      [left, top],
      [right, top],
      [center, center],
      [left, bottom],
      [right, bottom]
    ],
    6: [
      [left, top],
      [right, top],
      [left, center],
      [right, center],
      [left, bottom],
      [right, bottom]
    ]
  };
  return positions[value];
}

function vibrate(pattern: VibratePattern) {
  if ("vibrate" in navigator) {
    navigator.vibrate(pattern);
  }
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
