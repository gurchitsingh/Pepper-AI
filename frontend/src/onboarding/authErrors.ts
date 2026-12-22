import { useSyncExternalStore } from "react";
import { ApiError } from "../api/client";

/** Which input an error belongs under; "form" means none in particular. */
export type AuthField = "username" | "email" | "password" | "form";
export type AuthErrors = Partial<Record<AuthField, string>>;

export const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;
export const BAD_EMAIL = "That email looks off.";
export const OFFLINE = "You're offline. Try again once you're back.";

/** Turns a failed sign-up or log-in into a short message under the right field. */
export function describeAuthError(err: unknown): AuthErrors {
  if (!(err instanceof ApiError)) {
    // fetch() rejects without a response: no connection, or the server is down.
    return { form: navigator.onLine ? "Couldn't reach Pepper. Try again." : OFFLINE };
  }
  const { status, message } = err;
  if (status === 401) return { password: "Wrong email or password." };
  if (status === 429) return { form: "Too many tries. Wait a minute." };
  if (status === 409) {
    if (/^username/i.test(message)) return { username: "Username taken." };
    if (/or username/i.test(message)) return { form: "That email or username is taken." };
    return { email: "That email already has an account." };
  }
  if ((status === 400 || status === 422) && /email/i.test(message)) {
    // 400s are written for people; 422s are raw validator output.
    return { email: status === 400 && message.length < 90 ? message : BAD_EMAIL };
  }
  return { form: "Something went wrong. Try again." };
}

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine);
}
