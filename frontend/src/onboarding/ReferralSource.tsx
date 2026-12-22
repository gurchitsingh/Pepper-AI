import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/ThemeContext";
import { finishOnboarding } from "./answers";
import { OnboardingChat } from "./OnboardingChat";

/** The second question on its own, for anyone who lands on /source directly. */
export function ReferralSource() {
  const { themeId } = useTheme();
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const [finishing, setFinishing] = useState(false);

  async function finish() {
    setFinishing(true);
    await finishOnboarding(themeId, refreshUser);
    navigate("/", { replace: true });
  }

  return <OnboardingChat step="source" onTopicsDone={() => {}} onSourceDone={finish} finishing={finishing} />;
}
