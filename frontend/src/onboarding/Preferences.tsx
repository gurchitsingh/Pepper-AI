import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Marky } from "../components/marky/Marky";
import { MarkyBubble } from "../components/marky/MarkyBubble";
import { useTheme } from "../theme/ThemeContext";
import { finishOnboarding, readAnswers } from "./answers";
import { OnboardingChat } from "./OnboardingChat";

/** Marky's questions for someone who signed in without answering them. If they
 * did answer before signing in (e.g. with Google), this only saves the answers. */
export function Preferences() {
  const { themeId } = useTheme();
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [answered] = useState(() => readAnswers().complete);
  const [finishing, setFinishing] = useState(false);

  async function finish() {
    setFinishing(true);
    await finishOnboarding(themeId, refreshUser);
    navigate("/", { replace: true });
  }

  useEffect(() => {
    if (answered) void finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A page refresh can land finished users here before their profile has loaded.
  if (user?.onboarding_completed && !finishing) return <Navigate to="/" replace />;
  if (answered) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-bg px-5">
        <MarkyBubble text="Setting up your shelf..." />
        <Marky expression="Thinking" size={110} />
      </main>
    );
  }
  return (
    <OnboardingChat
      step={params.get("step") === "source" ? "source" : "topics"}
      onTopicsDone={() => setParams({ step: "source" })}
      onSourceDone={finish}
      finishing={finishing}
    />
  );
}
