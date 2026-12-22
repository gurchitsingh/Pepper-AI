import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { GoogleSignInButton } from "../auth/GoogleSignInButton";
import { Marky } from "../components/marky/Marky";
import { MarkyBubble } from "../components/marky/MarkyBubble";
import type { MarkyExpression } from "../components/marky/expressions";
import { OFFLINE, useOnline, type AuthErrors } from "./authErrors";
import { NextButton } from "./NextButton";

/** What the person is doing right now, so Marky can react to it. */
export interface TypingState {
  field: string;
  length: number;
  line: string;
}

interface AuthScreenProps {
  title: string;
  greeting: string;
  submitLabel: string;
  submitting: boolean;
  errors: AuthErrors;
  /** Goes up on every failed attempt: refocuses the bad field, replays Marky's shake. */
  attempt: number;
  typing: TypingState | null;
  onSubmit: () => void;
  children: ReactNode;
  footer: ReactNode;
}

/** Shared frame for sign-up and log-in: Marky, Google, fields, one button. */
export function AuthScreen({
  title,
  greeting,
  submitLabel,
  submitting,
  errors,
  attempt,
  typing,
  onSubmit,
  children,
  footer,
}: AuthScreenProps) {
  const online = useOnline();
  const formRef = useRef<HTMLFormElement>(null);
  // Shrinks once the on-screen keyboard has been used, and stays small: growing
  // back on blur would move the submit button out from under the tapping finger.
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    if (!attempt || !formRef.current) return;
    const invalid = formRef.current.querySelector<HTMLElement>("[aria-invalid=true]");
    const target = invalid ?? formRef.current.querySelector<HTMLElement>("[role=alert]");
    invalid?.focus({ preventScroll: true });
    // Centre the whole field, so its message clears the keyboard too.
    (target?.closest("[data-field]") ?? target)?.scrollIntoView({ block: "center" });
  }, [attempt]);

  const problem = errors.username ?? errors.email ?? errors.password ?? errors.form;
  const formError = errors.form ?? (online ? undefined : OFFLINE);

  let expression: MarkyExpression = "Happy";
  let line = greeting;
  let lookAt: [number, number] | null = null;
  if (problem) {
    expression = "Worried";
    line = problem;
  } else if (submitting) {
    expression = "Thinking";
    line = "One second...";
  } else if (typing) {
    line = typing.line;
    if (typing.field === "password") expression = "Eyes closed";
    else lookAt = [-0.8 + Math.min(1, typing.length / 22) * 1.6, 1]; // follows the text
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!submitting) onSubmit();
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col bg-bg px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(12px,env(safe-area-inset-top))] sm:justify-center">
      <h1 className="sr-only">{title}</h1>
      <div className="flex flex-col items-center gap-2 pb-4">
        <MarkyBubble text={line} className="flex min-h-11 items-end text-center" />
        <Marky expression={expression} size={compact ? 72 : 110} lookAt={lookAt} cue={attempt} />
      </div>

      <GoogleSignInButton />
      <div className="my-3 flex items-center gap-3 text-xs text-text-secondary" aria-hidden="true">
        <span className="h-px flex-1 bg-text-secondary/20" />
        or
        <span className="h-px flex-1 bg-text-secondary/20" />
      </div>

      {/* noValidate: our own messages replace the browser's tooltips. */}
      <form
        ref={formRef}
        noValidate
        onSubmit={handleSubmit}
        onFocus={(e) => {
          if (e.target instanceof HTMLInputElement && window.matchMedia("(pointer: coarse)").matches) setCompact(true);
        }}
        className="flex flex-col gap-3"
      >
        {children}
        {formError && (
          <p role="alert" className="text-center text-sm font-medium text-error">
            {formError}
          </p>
        )}
        <div className="mt-1 flex flex-col">
          <NextButton type="submit" label={submitLabel} busy={submitting} />
        </div>
      </form>
      <div className="mt-1 text-center text-sm">{footer}</div>
    </main>
  );
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "onFocus" | "onBlur"> {
  id: string;
  label: string;
  value: string;
  error?: string;
  hint?: ReactNode;
  onValue: (value: string) => void;
  onActive: (active: boolean) => void;
}

/** A labelled input with its error directly underneath. Password fields get a
 * show / hide button. */
export function Field({ id, label, value, error, hint, type = "text", onValue, onActive, ...input }: FieldProps) {
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === "password";
  return (
    <div data-field className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-text-secondary">
        {label}
      </label>
      <div className="relative">
        <input
          {...input}
          id={id}
          type={isPassword && revealed ? "text" : type}
          value={value}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          onChange={(e) => onValue(e.target.value)}
          onFocus={() => onActive(true)}
          onBlur={() => onActive(false)}
          className={`h-[52px] w-full rounded-[14px] border bg-surface px-4 text-base text-text-primary outline-none transition-colors placeholder:text-text-secondary/70 focus:ring-1 ${
            isPassword ? "pr-13" : ""
          } ${
            error
              ? "border-error focus:ring-error"
              : "border-text-secondary/25 focus:border-accent focus:ring-accent"
          }`}
        />
        {isPassword && (
          <button
            type="button"
            aria-label={revealed ? "Hide password" : "Show password"}
            // Keep focus (and the phone keyboard) in the input.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setRevealed((r) => !r)}
            className="absolute inset-y-0 right-1 flex w-11 items-center justify-center rounded-full text-text-secondary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent"
          >
            {revealed ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} className="text-[13px] font-medium text-error">
          {error}
        </p>
      )}
      {hint && <div id={`${id}-hint`}>{hint}</div>}
    </div>
  );
}
