import { updateMe } from "../api/endpoints";
import { setOnboarded } from "./onboardingStatus";

/** What the visitor told Marky. They answer before they have an account, so it
 * waits in this tab until sign-up or log-in can save it to their profile. */
export interface OnboardingAnswers {
  interests: string[];
  source: string | null;
  /** True once they reached the end (answering or skipping), so we never ask twice. */
  complete: boolean;
}

const KEY = "pepper_onboarding_answers";
const EMPTY: OnboardingAnswers = { interests: [], source: null, complete: false };

export function readAnswers(): OnboardingAnswers {
  try {
    return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(KEY) ?? "{}") };
  } catch {
    return EMPTY;
  }
}

export function saveAnswers(patch: Partial<OnboardingAnswers>): void {
  sessionStorage.setItem(KEY, JSON.stringify({ ...readAnswers(), ...patch }));
}

export function clearAnswers(): void {
  sessionStorage.removeItem(KEY);
}

let inFlight: Promise<void> | null = null;

/** Saves the answers to the signed-in user's profile and marks onboarding done.
 * Never rejects: a failed save must not lock anyone out of the app. */
export function finishOnboarding(theme: string, refreshUser: () => Promise<void>): Promise<void> {
  inFlight ??= (async () => {
    const { interests, source } = readAnswers();
    try {
      await updateMe({
        theme,
        ...(interests.length > 0 && { interests }),
        ...(source && { referral_source: source }),
        onboarding_completed: true,
      });
      await refreshUser();
    } catch {
      // The local flag below still lets them in on this device.
    }
    clearAnswers();
    setOnboarded();
    inFlight = null;
  })();
  return inFlight;
}
