import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Bookmark, Heart, MessageCircle, Play, Send } from "lucide-react";
import { Mark } from "../components/Mark";

const DEMO_CAPTIONS = ["You see a good reel", "Share it to Pepper", "Ask for it later"];

/** The demo clip: 9:16, under 15 s, its three scenes of equal length. There is no
 * recording yet, so the still cards play instead. To add one, drop the files in
 * public/ and set this to e.g. { src: "/marky/demo.mp4", poster: "/marky/demo.webp" }. */
const DEMO_VIDEO = null as { src: string; poster: string } | null;

const STILL_MS = 3200;

function ReelScene() {
  return (
    <div className="flex h-full items-center justify-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-accent-contrast">
        <Play size={28} fill="currentColor" />
      </span>
      <div className="absolute bottom-24 right-4 flex flex-col gap-5 text-text-secondary">
        <Heart size={24} />
        <MessageCircle size={24} />
        <Send size={24} />
      </div>
    </div>
  );
}

function ShareScene() {
  return (
    <div className="flex h-full flex-col justify-center px-5">
      <div className="rounded-2xl border border-line bg-bg p-4">
        <p className="mb-4 text-xs text-text-secondary">Share to</p>
        <div className="flex items-start justify-between">
          <div className="flex flex-col items-center gap-2">
            <Mark size={64} ringTint />
            <span className="text-xs font-semibold text-text-primary">Pepper</span>
          </div>
          {[MessageCircle, Bookmark].map((Icon, i) => (
            <span
              key={i}
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-text-secondary/15 text-text-secondary"
            >
              <Icon size={20} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function AskScene() {
  return (
    <div className="flex h-full flex-col justify-center gap-3 px-5 text-left text-sm">
      <p className="self-end rounded-2xl bg-accent px-3.5 py-2.5 text-accent-contrast">What was that pasta recipe?</p>
      <p className="text-text-primary">Garlic, chilli, pasta water. Ready in 15 minutes.</p>
      <p className="flex items-center gap-2 rounded-xl border border-line bg-bg p-2.5 text-xs text-text-secondary">
        <Play size={14} className="text-accent" />
        From your saved reel
      </p>
    </div>
  );
}

const SCENES = [ReelScene, ShareScene, AskScene];

/** Shows how Pepper works in three captioned scenes, looping. Tap for the next. */
export function DemoCard({ scene, onScene }: { scene: number; onScene: (scene: number) => void }) {
  const reduceMotion = useReducedMotion();
  const [videoFailed, setVideoFailed] = useState(false);
  const video = videoFailed ? null : DEMO_VIDEO;
  const Scene = SCENES[scene];

  useEffect(() => {
    if (video || reduceMotion) return;
    const timer = setTimeout(() => onScene((scene + 1) % SCENES.length), STILL_MS);
    return () => clearTimeout(timer);
  }, [scene, onScene, video, reduceMotion]);

  return (
    <div
      className="glass-card relative mx-auto aspect-[9/16] h-[min(56dvh,500px)] overflow-hidden rounded-3xl"
      onClick={video ? undefined : () => onScene((scene + 1) % SCENES.length)}
    >
      {video ? (
        <video
          src={video.src}
          poster={video.poster}
          autoPlay={!reduceMotion}
          controls={!!reduceMotion}
          muted
          loop
          playsInline
          onError={() => setVideoFailed(true)}
          onTimeUpdate={({ currentTarget: v }) => {
            if (v.duration) onScene(Math.min(2, Math.floor((v.currentTime / v.duration) * 3)));
          }}
          className="h-full w-full object-cover"
        />
      ) : (
        <motion.div
          key={scene}
          aria-hidden="true"
          initial={reduceMotion ? false : { opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          className="h-full"
        >
          <Scene />
        </motion.div>
      )}

      <div className="absolute inset-x-3 top-2 flex gap-1.5">
        {DEMO_CAPTIONS.map((caption, i) => (
          <button
            key={caption}
            type="button"
            disabled={!!video}
            aria-label={`Step ${i + 1}: ${caption}`}
            aria-current={i === scene ? "step" : undefined}
            onClick={(e) => {
              e.stopPropagation();
              onScene(i);
            }}
            className="flex h-6 flex-1 items-center focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span
              className={`h-1 w-full rounded-full transition-colors duration-300 ${
                i <= scene ? "bg-accent" : "bg-text-secondary/30"
              }`}
            />
          </button>
        ))}
      </div>

      <p className="absolute inset-x-4 bottom-5 rounded-2xl bg-bg/85 px-3 py-2.5 text-center font-semibold text-text-primary">
        {DEMO_CAPTIONS[scene]}
      </p>
    </div>
  );
}
