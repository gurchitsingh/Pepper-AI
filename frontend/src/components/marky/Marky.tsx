import { useEffect, useRef, useState } from "react";
import { EXPRESSIONS, type MarkyExpression } from "./expressions";
import { POSE_EYES, poseImage } from "./poses";
import { createMarkyRig, type MarkyRig } from "./rig";

interface MarkyProps {
  expression: MarkyExpression;
  /** His height in pixels: 140 splash, 100-120 onboarding, 64 in the app. */
  size?: number;
  /** Where he looks, each axis from -1 (left / up) to 1 (right / down). */
  lookAt?: [number, number] | null;
  /** Change this to replay the expression's gesture without changing expression. */
  cue?: string | number;
  className?: string;
}

// The drawing fills y 162-894 of a 1024 square. The canvas overflows the box by
// that margin, so `size` is his real height and jumps have room above his head.
const ART_SCALE = 1024 / 732;
const ART_TOP = 162 / 732;

/** Marky, Pepper's mascot. Decorative: put his words in a <MarkyBubble>. */
export function Marky({ expression, size = 64, lookAt = null, cue, className = "" }: MarkyProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<MarkyRig | null>(null);
  const [still, setStill] = useState(false);
  const lookX = lookAt?.[0];
  const lookY = lookAt?.[1];

  useEffect(() => {
    if (!hostRef.current) return;
    const rig = createMarkyRig(hostRef.current, () => setStill(true));
    if (!rig) setStill(true);
    rigRef.current = rig;
    return () => {
      rig?.dispose();
      rigRef.current = null;
    };
  }, []);

  useEffect(() => rigRef.current?.resize(size * ART_SCALE), [size]);
  useEffect(() => rigRef.current?.show(expression), [expression, cue]);
  useEffect(() => {
    rigRef.current?.look(lookX === undefined || lookY === undefined ? null : [lookX, lookY]);
  }, [lookX, lookY]);

  return (
    <div
      aria-hidden="true"
      className={`relative shrink-0 pointer-events-none select-none transition-[width,height] duration-300 ease-out motion-reduce:transition-none ${className}`}
      style={{ width: size, height: size }}
    >
      <div
        ref={hostRef}
        className="absolute"
        style={{
          width: `${ART_SCALE * 100}%`,
          height: `${ART_SCALE * 100}%`,
          left: `${(1 - ART_SCALE) * 50}%`,
          top: `${-ART_TOP * 100}%`,
          display: still ? "none" : undefined,
        }}
      />
      {still && <MarkyStill expression={expression} />}
    </div>
  );
}

/** Shown without WebGL. The drawings have blank eyes, so the irises go on top. */
function MarkyStill({ expression }: { expression: MarkyExpression }) {
  const spec = EXPRESSIONS[expression];
  const pose = spec.eyesShut ? "saved" : spec.pose; // the one drawing with shut eyes
  const percent = (units: number) => `${(units / 1024) * 100}%`;
  return (
    <div
      className="absolute aspect-square"
      style={{ width: `${ART_SCALE * 100}%`, left: `${(1 - ART_SCALE) * 50}%`, top: `${-ART_TOP * 100}%` }}
    >
      <img src={poseImage(pose)} alt="" className="w-full" />
      {POSE_EYES[pose].map((eye) => (
        <img
          key={eye.iris}
          src={eye.iris}
          alt=""
          className="absolute"
          style={{ left: percent(eye.x - eye.r), top: percent(eye.y - eye.r), width: percent(eye.r * 2) }}
        />
      ))}
    </div>
  );
}
