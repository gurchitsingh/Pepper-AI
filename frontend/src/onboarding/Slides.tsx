import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Marky } from "../components/marky/Marky";
import { MarkyBubble } from "../components/marky/MarkyBubble";
import { saveAnswers } from "./answers";
import { DemoCard } from "./DemoCard";
import { NextButton } from "./NextButton";
import { OnboardingChat, SkipButton } from "./OnboardingChat";

const REACTIONS = ["Ooh, a good one.", "Got it!", "Found it."];

function ShowItWorking({ onNext }: { onNext: () => void }) {
  const [scene, setScene] = useState(0);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-[max(8px,env(safe-area-inset-top))]">
      <h1 className="sr-only">How Pepper works</h1>
      <SkipButton onClick={onNext} />
      <div className="mt-1">
        <DemoCard scene={scene} onScene={setScene} />
      </div>
      <div className="mt-auto flex items-center gap-3 pb-5 pt-5">
        <Marky expression="Watching" size={100} />
        <MarkyBubble text={REACTIONS[scene]} />
      </div>
      <NextButton label="Got it" onClick={onNext} arrow />
    </main>
  );
}

/** First visit: see it work, then Marky's two questions, then sign up. The step
 * lives in the URL so the phone's back button moves one screen, not all of them. */
export function Slides() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const step = params.get("step");

  if (step !== "topics" && step !== "source") {
    return (
      <ShowItWorking
        onNext={() => {
          saveAnswers({ complete: false });
          setParams({ step: "topics" });
        }}
      />
    );
  }
  return (
    <OnboardingChat
      step={step}
      onTopicsDone={() => setParams({ step: "source" })}
      onSourceDone={() => navigate("/signup")}
    />
  );
}
