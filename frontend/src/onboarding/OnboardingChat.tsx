import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Plus } from "lucide-react";
import { Marky } from "../components/marky/Marky";
import { MarkyBubble } from "../components/marky/MarkyBubble";
import type { MarkyExpression } from "../components/marky/expressions";
import { readAnswers, saveAnswers } from "./answers";
import { NextButton } from "./NextButton";

export type ChatStep = "topics" | "source";

const TOPICS = ["Fitness", "Food", "Coding", "Money", "Travel", "Study", "Design", "Movies", "Startups"];
const MIN_TOPICS = 3;

const ELSEWHERE = "Somewhere else";
const SOURCE_REPLIES: Record<string, string> = {
  Instagram: "Reels brought you. Fitting.",
  "A friend": "Good friend. Keep them.",
  College: "Campus word travels fast.",
  LinkedIn: "Very professional of you.",
  [ELSEWHERE]: "Mysterious. I like it.",
};

const THINKING_MS = 800;
const LOOK_MS = 700;
const WALK_SECONDS = 0.6; // matches duration-600 below
const MARKY_SIZE = 110;

interface Line {
  expression: MarkyExpression;
  text: string;
}

const OPENING: Record<ChatStep, Line> = {
  topics: { expression: "Asking", text: "What do you save most?" },
  source: { expression: "Asking", text: "So... who told you about me?" },
};

function topicsButton(count: number) {
  if (count >= MIN_TOPICS) return "Next";
  return count === 0 ? `Pick ${MIN_TOPICS}` : `Pick ${MIN_TOPICS - count} more`;
}

function Chip({ label, selected, onClick }: { label: string; selected: boolean; onClick: (el: HTMLElement) => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={(e) => onClick(e.currentTarget)}
      className={`relative min-h-11 max-w-full overflow-hidden rounded-full border px-4 text-[15px] transition-[scale,color,border-color] duration-200 outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent active:scale-95 ${
        selected ? "border-accent text-accent-contrast" : "border-text-secondary/25 bg-surface text-text-primary"
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-0 origin-left bg-accent transition-transform duration-250 ease-out motion-reduce:transition-none ${
          selected ? "scale-x-100" : "scale-x-0"
        }`}
      />
      <span className="relative block truncate">{label}</span>
    </button>
  );
}

const TEXT_FIELD =
  "h-[52px] min-w-0 flex-1 rounded-[14px] border border-text-secondary/25 bg-surface px-4 text-base text-text-primary outline-none placeholder:text-text-secondary focus:border-accent focus:ring-1 focus:ring-accent";

interface OnboardingChatProps {
  step: ChatStep;
  onTopicsDone: () => void;
  onSourceDone: () => void;
  finishing?: boolean;
}

/** Marky asks two questions. One component for both, so he can walk across
 * between them. Answers are kept via answers.ts as they are given. */
export function OnboardingChat({ step, onTopicsDone, onSourceDone, finishing = false }: OnboardingChatProps) {
  const reduceMotion = useReducedMotion();
  const [picked, setPicked] = useState<string[]>(() => readAnswers().interests);
  const [custom, setCustom] = useState<string[]>(() => picked.filter((t) => !TOPICS.includes(t)));
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");

  const [source, setSource] = useState<string | null>(null);
  const [elsewhere, setElsewhere] = useState("");

  // Marky's reply belongs to the step it was said in; a new step opens fresh.
  const [reply, setReply] = useState<(Line & { step: ChatStep; cue: number }) | null>(null);
  const [lookAt, setLookAt] = useState<[number, number] | null>(null);
  const markyRef = useRef<HTMLDivElement>(null);
  const replyTimer = useRef<number | undefined>(undefined);
  const lookTimer = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(replyTimer.current);
      clearTimeout(lookTimer.current);
    },
    [step],
  );

  const line = reply?.step === step ? reply : { ...OPENING[step], cue: 0 };

  function say(expression: MarkyExpression, text: string) {
    clearTimeout(replyTimer.current);
    setReply((prev) => ({ step, expression, text, cue: (prev?.cue ?? 0) + 1 }));
  }

  function lookToward(el: HTMLElement) {
    const marky = markyRef.current?.getBoundingClientRect();
    if (!marky) return;
    const chip = el.getBoundingClientRect();
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    setLookAt([
      clamp((chip.left + chip.width / 2 - marky.left - marky.width / 2) / 150),
      clamp((chip.top - marky.top - marky.height * 0.4) / 220),
    ]);
    clearTimeout(lookTimer.current);
    lookTimer.current = window.setTimeout(() => setLookAt(null), LOOK_MS);
  }

  function updatePicked(next: string[]) {
    const removed = next.length < picked.length;
    setPicked(next);
    saveAnswers({ interests: next });
    if (removed) say("Asking", "Changed your mind?");
    else if (next.length === 1) say("Happy", "Ooh, nice.");
    else if (next.length === 2) say("Happy", "One more.");
    else if (next.length === MIN_TOPICS) say("Cheer", "Three! Great taste.");
    else say("Happy", "Noted!");
  }

  function toggleTopic(topic: string, el: HTMLElement) {
    lookToward(el);
    updatePicked(picked.includes(topic) ? picked.filter((t) => t !== topic) : [...picked, topic]);
  }

  function addCustom(e: FormEvent) {
    e.preventDefault();
    const topic = draft.trim();
    setDraft("");
    setAdding(false);
    if (!topic) return;
    const known = [...TOPICS, ...custom].find((t) => t.toLowerCase() === topic.toLowerCase());
    if (!known) setCustom([...custom, topic]);
    if (!picked.includes(known ?? topic)) updatePicked([...picked, known ?? topic]);
  }

  function pickSource(label: string, el: HTMLElement) {
    lookToward(el);
    setSource(label);
    say("Thinking", "Hmm...");
    replyTimer.current = window.setTimeout(() => say("Nod", SOURCE_REPLIES[label]), THINKING_MS);
  }

  function finishSource() {
    saveAnswers({ source: source === ELSEWHERE ? elsewhere.trim() || ELSEWHERE : source, complete: true });
    onSourceDone();
  }

  function skip() {
    if (step === "topics") {
      saveAnswers({ interests: [] });
      onTopicsDone();
    } else {
      saveAnswers({ source: null, complete: true });
      onSourceDone();
    }
  }

  const onRight = step === "source";
  let choices: ReactNode;
  if (step === "topics") {
    choices = (
      <>
        <div className="flex flex-wrap justify-center gap-2.5">
          {[...TOPICS, ...custom].map((topic) => (
            <Chip
              key={topic}
              label={topic}
              selected={picked.includes(topic)}
              onClick={(el) => toggleTopic(topic, el)}
            />
          ))}
          {!adding && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-text-secondary/50 px-4 text-[15px] text-text-secondary transition-[scale] duration-150 outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent active:scale-95"
            >
              <Plus size={16} aria-hidden="true" />
              Add your own
            </button>
          )}
        </div>
        {adding && (
          <form onSubmit={addCustom} className="mt-4 flex gap-2">
            <input
              autoFocus
              aria-label="Your own topic"
              placeholder="Anything you save"
              maxLength={30}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className={TEXT_FIELD}
            />
            <button
              type="submit"
              className="h-[52px] rounded-full border border-text-secondary/25 bg-surface px-5 font-medium text-text-primary outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent"
            >
              Add
            </button>
          </form>
        )}
      </>
    );
  } else {
    choices = (
      <>
        <div className="flex flex-wrap justify-center gap-2.5">
          {Object.keys(SOURCE_REPLIES).map((label) => (
            <Chip key={label} label={label} selected={source === label} onClick={(el) => pickSource(label, el)} />
          ))}
        </div>
        {source === ELSEWHERE && (
          <div className="mt-4 flex">
            <input
              autoFocus
              aria-label="Where did you hear about Pepper?"
              placeholder="Where was it? (optional)"
              maxLength={80}
              value={elsewhere}
              onChange={(e) => setElsewhere(e.target.value)}
              className={TEXT_FIELD}
            />
          </div>
        )}
      </>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-bg px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-[max(8px,env(safe-area-inset-top))]">
      <h1 className="sr-only">{OPENING[step].text}</h1>
      <SkipButton onClick={skip} disabled={finishing} />

      <div className="relative mt-6 h-[110px]">
        <div
          ref={markyRef}
          className="absolute top-0 transition-[left] duration-600 ease-in-out motion-reduce:transition-none"
          style={{ left: onRight ? `calc(100% - ${MARKY_SIZE}px)` : 0 }}
        >
          <Marky expression={line.expression} size={MARKY_SIZE} lookAt={lookAt} cue={`${step}-${line.cue}`} />
        </div>
        <div
          className={`absolute inset-y-0 flex items-center ${onRight ? "left-0 justify-end" : "right-0 justify-start"}`}
          style={{ width: `calc(100% - ${MARKY_SIZE + 12}px)` }}
        >
          <MarkyBubble text={line.text} delay={onRight && line.cue === 0 ? WALK_SECONDS : 0} />
        </div>
      </div>

      <motion.div
        key={step}
        initial={reduceMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="my-10"
      >
        {choices}
      </motion.div>

      <div className="mt-auto">
        {step === "topics" ? (
          <NextButton
            label={topicsButton(picked.length)}
            disabled={picked.length < MIN_TOPICS}
            onClick={onTopicsDone}
            arrow
          />
        ) : (
          <NextButton
            label={finishing ? "Finishing..." : "Continue"}
            disabled={!source}
            busy={finishing}
            onClick={finishSource}
            arrow
          />
        )}
      </div>
    </main>
  );
}

export function SkipButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="-mr-3 min-h-11 self-end rounded-full px-3 text-sm text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-45"
    >
      Skip
    </button>
  );
}
