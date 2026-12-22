import { useEffect, useRef, useState } from "react";
import { Pause, Play, Square, Trash2, Mic } from "lucide-react";
import { Sheet } from "../Sheet";

interface VoiceSheetProps {
  onClose: () => void;
  onSave: (blob: Blob, filename: string) => void;
  saving: boolean;
  error: string | null;
}

const BARS = 40;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function VoiceSheet({ onClose, onSave, saving, error }: VoiceSheetProps) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [clip, setClip] = useState<{ blob: Blob; url: string } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [micError, setMicError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const stopRef = useRef<() => void>(() => {});
  const attemptRef = useRef(0);

  async function start() {
    const attempt = ++attemptRef.current;
    setMicError(false);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // The sheet may have closed while the permission prompt was open.
      if (attempt !== attemptRef.current) return stream.getTracks().forEach((t) => t.stop());

      const recorder = new MediaRecorder(stream);
      const context = new AudioContext();
      void context.resume();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const chunks: Blob[] = [];
      const startedAt = Date.now();

      const timer = setInterval(() => {
        analyser.getByteTimeDomainData(samples);
        const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v - 128)), 0) / 128;
        setLevels((l) => [...l.slice(1 - BARS), peak]);
        setSeconds((Date.now() - startedAt) / 1000);
      }, 100);

      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        clearInterval(timer);
        stream?.getTracks().forEach((t) => t.stop());
        void context.close();
      };

      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        release();
        if (attempt !== attemptRef.current) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        setClip({ blob, url: URL.createObjectURL(blob) });
        setRecording(false);
      };
      stopRef.current = () => {
        if (recorder.state !== "inactive") recorder.stop();
        release();
      };
      recorder.start();
      setLevels([]);
      setSeconds(0);
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setMicError(true);
    }
  }

  useEffect(
    () => () => {
      attemptRef.current += 1;
      stopRef.current();
    },
    [],
  );

  useEffect(() => {
    if (!clip) return;
    return () => URL.revokeObjectURL(clip.url);
  }, [clip]);

  function discard() {
    setClip(null);
    setPlaying(false);
    setLevels([]);
    setSeconds(0);
  }

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) audio.pause();
    else void audio.play();
  }

  function save() {
    if (!clip) return;
    const ext = clip.blob.type.includes("mp4") ? "m4a" : clip.blob.type.includes("ogg") ? "ogg" : "webm";
    onSave(clip.blob, `voice-note.${ext}`);
  }

  const round = "w-14 h-14 rounded-full flex items-center justify-center";

  return (
    <Sheet title="Voice note" onClose={onClose}>
      <p className="font-heading text-text-primary text-[40px] text-center tabular-nums">{clock(seconds)}</p>
      <div aria-hidden className="h-12 flex items-center justify-center gap-[3px]">
        {Array.from({ length: BARS }, (_, i) => {
          const level = levels[levels.length - BARS + i] ?? 0;
          return <span key={i} className="w-[3px] rounded-full bg-accent" style={{ height: `${Math.max(3, level * 48)}px` }} />;
        })}
      </div>

      {clip && <audio ref={audioRef} src={clip.url} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />}

      <div className="flex justify-center gap-4">
        {clip ? (
          <>
            <button onClick={togglePlay} aria-label={playing ? "Pause" : "Play"} className={`${round} bg-tint text-accent-ink`}>
              {playing ? <Pause size={22} /> : <Play size={22} />}
            </button>
            <button onClick={discard} disabled={saving} aria-label="Delete recording" className={`${round} bg-tint text-error disabled:opacity-50`}>
              <Trash2 size={22} />
            </button>
          </>
        ) : (
          <button
            onClick={recording ? () => stopRef.current() : start}
            aria-label={recording ? "Stop recording" : "Start recording"}
            className={`${round} btn-accent`}
          >
            {recording ? <Square size={20} fill="currentColor" /> : <Mic size={24} />}
          </button>
        )}
      </div>

      {micError && <p role="alert" className="text-error text-sm text-center">Allow microphone access in your browser, then try again.</p>}
      {error && <p role="alert" className="text-error text-sm text-center">{error}</p>}

      <button onClick={save} disabled={!clip || saving} className="btn-accent h-[52px] rounded-full font-medium disabled:opacity-50">
        {saving ? "Saving..." : error ? "Retry" : "Save"}
      </button>
    </Sheet>
  );
}
