import type { PoseName } from "./poses";

export type MarkyExpression =
  | "Hello"
  | "Happy"
  | "Watching"
  | "Asking"
  | "Thinking"
  | "Nod"
  | "Cheer"
  | "Eyes closed"
  | "Worried";

export type Gesture = "wave" | "hop" | "nod" | "cheer" | "shake";

export interface ExpressionSpec {
  pose: PoseName;
  /** Played once each time the expression starts (or its cue changes). */
  gesture?: Gesture;
  /** Resting lean, in art units. Positive leans right. */
  tilt?: number;
  /** Where he looks when the caller doesn't say, as [x, y] from -1 to 1. */
  gaze?: [number, number];
  eyesShut?: boolean;
}

export const EXPRESSIONS: Record<MarkyExpression, ExpressionSpec> = {
  Hello: { pose: "saved", gesture: "wave" },
  Happy: { pose: "idle", gesture: "hop" },
  Watching: { pose: "idle", tilt: 10, gaze: [0.7, -0.9] },
  Asking: { pose: "empty" },
  Thinking: { pose: "thinking" },
  Nod: { pose: "idle", gesture: "nod" },
  Cheer: { pose: "saved", gesture: "cheer" },
  "Eyes closed": { pose: "idle", tilt: -22, eyesShut: true },
  Worried: { pose: "error", gesture: "shake" },
};
