import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  MapPin,
  Mic,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
  Trash2,
  Type,
  WifiOff,
} from 'lucide-react';
import type {
  DemoSampleNote,
  GpsLocation,
  ObservationLanguage,
  PendingObservation,
  Study,
} from '../types';
import { DEMO_SAMPLE_NOTES } from '../data/demoStudy';
import {
  MAX_RECORDING_SECONDS,
  base64ToDataUrl,
  blobToBase64,
  formatDuration,
  normalizeBaseMimeType,
  pickSupportedAudioMimeType,
} from '../services/audio';
import { describeFieldConstraints } from '../utils/schema';

interface RecordViewProps {
  study: Study;
  pendingItems: PendingObservation[];
  isProcessing: boolean;
  isOnline: boolean;
  processError: string | null;
  onSubmitObservation: (input: {
    mode: 'audio' | 'text';
    language: ObservationLanguage;
    audioBase64?: string;
    mimeType?: string;
    durationSeconds?: number;
    textNote?: string;
    location?: GpsLocation | null;
    isSample?: boolean;
  }) => Promise<void>;
  onRetryPending: (item: PendingObservation) => Promise<void>;
  onDeletePending: (id: string) => void;
}

export function RecordView({
  study,
  pendingItems,
  isProcessing,
  isOnline,
  processError,
  onSubmitObservation,
  onRetryPending,
  onDeletePending,
}: RecordViewProps) {
  const [mode, setMode] = useState<'voice' | 'text'>('voice');
  const [language, setLanguage] = useState<ObservationLanguage>('en');
  const [textNote, setTextNote] = useState('');
  const [includeGps, setIncludeGps] = useState(false);
  const [location, setLocation] = useState<GpsLocation | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'error'>('idle');
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedAudio, setRecordedAudio] = useState<{
    base64: string;
    mimeType: string;
    durationSeconds: number;
  } | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const cleanupMedia = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      analyserRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      cleanupMedia();
    };
  }, []);

  const drawWaveform = () => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    const barCount = 32;

    const render = () => {
      if (!analyserRef.current || !canvasRef.current) return;
      analyser.getByteFrequencyData(dataArray);

      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      const step = Math.max(1, Math.floor(bufferLength / barCount));
      const gap = 4;
      const barWidth = Math.max(3, (width - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i += 1) {
        const value = dataArray[i * step] ?? 0;
        const normalized = Math.max(0.08, value / 255);
        const barHeight = Math.max(4, normalized * (height - 8));
        const x = i * (barWidth + gap);
        const y = (height - barHeight) / 2;
        ctx.fillStyle = value > 18 ? '#B91C1C' : '#CBD5CE';
        ctx.fillRect(x, y, barWidth, barHeight);
      }

      rafRef.current = window.requestAnimationFrame(render);
    };

    render();
  };

  const handleToggleGps = () => {
    if (includeGps) {
      setIncludeGps(false);
      setLocation(null);
      setGpsStatus('idle');
      setGpsMessage(null);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('error');
      setGpsMessage('Location is not available in this browser.');
      return;
    }

    setIncludeGps(true);
    setGpsStatus('locating');
    setGpsMessage('Getting GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
          capturedAt: new Date().toISOString(),
        });
        setGpsStatus('idle');
        setGpsMessage(null);
      },
      () => {
        setGpsStatus('error');
        setIncludeGps(false);
        setLocation(null);
        setGpsMessage('Location permission denied. Rows will save without GPS.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    setMicError(null);
    setFormError(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone recording is not supported in this browser. Switch to Type note.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredMime = pickSupportedAudioMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, { mimeType: preferredMime });
      } catch {
        recorder = new MediaRecorder(stream);
      }

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;
      startTimeRef.current = Date.now();
      setElapsedSeconds(0);
      setRecordedAudio(null);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const durationSeconds = Math.max(
          1,
          Math.round((Date.now() - startTimeRef.current) / 1000)
        );
        const rawMime = recorder.mimeType || preferredMime;
        const mimeType = normalizeBaseMimeType(rawMime);
        const blob = new Blob(chunksRef.current, { type: mimeType });
        cleanupMedia();

        if (blob.size === 0) {
          setMicError('No audio was captured. Please try again or type your observation.');
          return;
        }
        try {
          const base64 = await blobToBase64(blob);
          setRecordedAudio({ base64, mimeType, durationSeconds });
        } catch {
          setMicError('Could not read the recorded audio file. Try again.');
        }
      };

      // Live level analyser for visual confirmation while recording outdoors.
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const audioCtx = new AudioCtx();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 128;
          source.connect(analyser);
          audioCtxRef.current = audioCtx;
          analyserRef.current = analyser;
          window.requestAnimationFrame(drawWaveform);
        }
      } catch {
        // Proceed recording even if level visualization is unavailable.
      }

      recorder.start(250);
      setIsRecording(true);

      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startTimeRef.current) / 1000);
        setElapsedSeconds(secs);
        if (secs >= MAX_RECORDING_SECONDS) {
          stopRecording();
        }
      }, 250);
    } catch {
      cleanupMedia();
      setMicError('Microphone access was blocked. Allow mic permission or switch to Type note.');
    }
  };

  const handleProcessAudio = async () => {
    if (!recordedAudio) return;
    setFormError(null);
    await onSubmitObservation({
      mode: 'audio',
      language,
      audioBase64: recordedAudio.base64,
      mimeType: recordedAudio.mimeType,
      durationSeconds: recordedAudio.durationSeconds,
      location: includeGps ? location : null,
    });
    setRecordedAudio(null);
    setElapsedSeconds(0);
  };

  const handleProcessText = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = textNote.trim();
    if (trimmed.length < 3) {
      setFormError('Enter a short observation before extracting a row.');
      return;
    }
    setFormError(null);
    await onSubmitObservation({
      mode: 'text',
      language,
      textNote: trimmed,
      location: includeGps ? location : null,
    });
    setTextNote('');
  };

  const handleRunSample = async (sample: DemoSampleNote) => {
    setFormError(null);
    await onSubmitObservation({
      mode: 'text',
      language: sample.language,
      textNote: sample.spokenText,
      location: includeGps ? location : null,
      isSample: true,
    });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-6 md:py-10">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-ink-subtle tabular-nums">
            {study.title} · {study.fields.length} fields
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink md:text-3xl">
            Record observation
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Observation language"
            className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5"
          >
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`min-h-[38px] rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                language === 'en' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('sw')}
              className={`min-h-[38px] rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                language === 'sw' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Swahili
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleGps}
            aria-pressed={includeGps}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
              includeGps && location
                ? 'border-forest/30 bg-forest-tint text-forest'
                : 'border-line bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            {gpsStatus === 'locating' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {location
                ? `${location.latitude.toFixed(3)}, ${location.longitude.toFixed(3)}`
                : 'Add GPS'}
            </span>
          </button>
        </div>
      </div>

      {!isOnline && (
        <div
          role="status"
          className="mt-5 flex items-start gap-3 rounded-xl border border-warn-line bg-warn-bg px-4 py-3 text-sm text-warn"
        >
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            You are offline. Recordings and notes are saved to this device and ready to process
            when you reconnect.
          </p>
        </div>
      )}

      {gpsMessage && (
        <p className="mt-3 text-xs text-ink-muted">{gpsMessage}</p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-line bg-surface p-5 md:p-7 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div
              role="tablist"
              aria-label="Capture method"
              className="inline-flex rounded-lg bg-surface-muted p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'voice'}
                onClick={() => {
                  setMode('voice');
                  setFormError(null);
                }}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-md px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                  mode === 'voice'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>Voice</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'text'}
                onClick={() => {
                  if (isRecording) stopRecording();
                  setMode('text');
                  setFormError(null);
                }}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-md px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                  mode === 'text'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Type className="h-4 w-4" aria-hidden="true" />
                <span>Type note</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <ShieldAlert className="h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
              <span>Do not record personal names or sensitive details.</span>
            </div>
          </div>

          {processError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-danger-line bg-danger-bg px-4 py-3 text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{processError}</span>
            </div>
          )}

          {(micError || formError) && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-warn-line bg-warn-bg px-4 py-3 text-sm text-warn"
            >
              {micError || formError}
            </div>
          )}

          {mode === 'voice' ? (
            <div className="mt-6 flex flex-col items-center text-center">
              <p className="font-mono text-3xl font-semibold tracking-tight text-ink tabular-nums">
                {formatDuration(recordedAudio ? recordedAudio.durationSeconds : elapsedSeconds)}
                <span className="text-base font-normal text-ink-subtle"> / 1:00</span>
              </p>

              <p className="mt-1.5 text-sm text-ink-muted">
                {isProcessing
                  ? 'Sending audio to Gemini and checking values...'
                  : isRecording
                    ? 'Listening—speak clearly and state measurements with units.'
                    : recordedAudio
                      ? 'Listen back or send to Gemini to fill the row.'
                      : 'Tap to record up to 60 seconds. Saved on this device until confirmed.'}
              </p>

              <div className="mt-5 w-full max-w-sm">
                <canvas
                  ref={canvasRef}
                  width={360}
                  height={56}
                  aria-hidden="true"
                  className={`mx-auto h-14 w-full rounded-lg bg-canvas ${
                    isRecording ? 'block' : 'hidden'
                  }`}
                />
              </div>

              {!recordedAudio ? (
                <div className="mt-5 flex flex-col items-center gap-3">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={isRecording ? stopRecording : () => void startRecording()}
                    aria-label={isRecording ? 'Stop recording' : 'Start voice recording'}
                    className={`inline-flex min-h-[76px] min-w-[220px] items-center justify-center gap-3 rounded-2xl px-8 text-base font-semibold text-white transition-colors active:scale-[0.98] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-4 ${
                      isRecording
                        ? 'bg-danger hover:bg-danger/90 focus-visible:outline-danger'
                        : 'bg-forest hover:bg-forest-hover focus-visible:outline-forest'
                    }`}
                  >
                    {isRecording ? (
                      <>
                        <Square className="h-5 w-5 fill-current" aria-hidden="true" />
                        <span>Stop recording</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-6 w-6" aria-hidden="true" />
                        <span>Start recording</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="mt-5 w-full max-w-md space-y-4">
                  <audio
                    controls
                    preload="metadata"
                    src={base64ToDataUrl(recordedAudio.base64, recordedAudio.mimeType)}
                    className="w-full"
                  />
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => void handleProcessAudio()}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-forest-hover disabled:opacity-60"
                    >
                      {isProcessing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>Filling row...</span>
                        </>
                      ) : (
                        <span>Fill row from audio</span>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => {
                        setRecordedAudio(null);
                        setElapsedSeconds(0);
                      }}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      <span>Re-record</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleProcessText} className="mt-5 space-y-4">
              <div>
                <label htmlFor="typed-observation" className="block text-sm font-semibold text-ink">
                  Observation note ({language === 'sw' ? 'Swahili' : 'English'})
                </label>
                <p className="mt-0.5 text-xs text-ink-subtle">
                  Handy beside busy roads or when you prefer typing. Unsaid fields stay blank.
                </p>
                <textarea
                  id="typed-observation"
                  value={textNote}
                  onChange={(e) => {
                    setTextNote(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  rows={4}
                  maxLength={3000}
                  placeholder={
                    language === 'sw'
                      ? 'Mfano: Kisima cha nane, pH saba nukta mbili, maji ni safi, kasi ishirini na tatu, inafanya kazi ndio.'
                      : 'Example: Borehole 5, hand pump, pH 7.1, flow rate 18.4, water is clear, functioning yes.'
                  }
                  className="mt-2 w-full rounded-xl border border-line-strong bg-canvas px-4 py-3 text-base leading-relaxed text-ink placeholder:text-ink-subtle/75 focus:border-forest focus:bg-surface focus:outline-2 focus:outline-forest/25"
                />
              </div>

              <button
                type="submit"
                disabled={isProcessing}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-forest-hover disabled:opacity-60 sm:w-auto"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Filling row...</span>
                  </>
                ) : (
                  <span>Fill row from note</span>
                )}
              </button>
            </form>
          )}

          <div className="mt-7 border-t border-line pt-4">
            <p className="text-xs font-semibold text-ink">Fields expected in this study</p>
            <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-xs text-ink-muted sm:grid-cols-2">
              {study.fields.map((field) => (
                <li key={field.id} className="truncate">
                  <span className="font-medium text-ink">{field.name}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{describeFieldConstraints(field)}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <aside className="space-y-5 lg:col-span-5">
          {pendingItems.length > 0 && (
            <section className="rounded-2xl border border-warn-line bg-warn-bg/60 p-5">
              <h2 className="text-sm font-semibold text-ink">
                Saved on device ({pendingItems.length} waiting)
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                These recordings or notes stay here until you confirm their row or remove them.
              </p>
              <ul className="mt-3 divide-y divide-warn-line/70">
                {pendingItems.map((item) => (
                  <li key={item.id} className="py-3 first:pt-1 last:pb-0">
                    <p className="text-sm font-medium text-ink">
                      {item.mode === 'audio'
                        ? `Audio clip (${formatDuration(item.durationSeconds ?? 0)})`
                        : item.textNote?.slice(0, 72) +
                          ((item.textNote?.length ?? 0) > 72 ? '...' : '')}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-subtle tabular-nums">
                      {new Date(item.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      <span aria-hidden="true"> · </span>
                      {item.language === 'sw' ? 'Swahili' : 'English'}
                      {item.status === 'error' ? ' · Needs retry' : ' · Queued'}
                    </p>
                    {item.lastError && (
                      <p className="mt-1 text-xs text-danger">{item.lastError}</p>
                    )}
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => void onRetryPending(item)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-forest px-3 text-xs font-semibold text-white hover:bg-forest-hover disabled:opacity-60"
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        <span>{item.status === 'error' ? 'Retry' : 'Process now'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePending(item.id)}
                        aria-label="Discard saved pending observation"
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink-muted hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {study.isDemo && (
            <section className="rounded-2xl border border-line bg-surface p-5">
              <h2 className="text-base font-semibold text-ink">Sample notes for live testing</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                No microphone needed—tap any field note to run it live through Gemini and inspect
                the extracted row and checks.
              </p>
              <div className="mt-4 divide-y divide-line">
                {DEMO_SAMPLE_NOTES.map((sample) => (
                  <div key={sample.id} className="py-3.5 first:pt-1 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-ink">{sample.label}</p>
                        <p className="mt-0.5 text-xs text-ink-subtle">
                          {sample.context}
                          <span aria-hidden="true"> · </span>
                          {sample.language === 'sw' ? 'Swahili' : 'English'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => void handleRunSample(sample)}
                        className="min-h-[38px] shrink-0 rounded-lg border border-line-strong bg-canvas px-3 text-xs font-semibold text-forest transition-colors hover:border-forest hover:bg-forest-tint disabled:opacity-50"
                      >
                        Run live
                      </button>
                    </div>
                    <p className="mt-2 font-mono text-xs text-ink-muted">{sample.highlights}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
