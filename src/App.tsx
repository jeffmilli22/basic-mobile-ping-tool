import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { BottomNav } from './components/BottomNav';
import { HelpView } from './components/HelpView';
import { PingFormCard } from './components/PingFormCard';
import { ResultsPanel, type LivePingState } from './components/ResultsPanel';
import { TopBar, type AppTab } from './components/TopBar';
import {
  DEFAULT_PING_COUNT,
  buildErrorResult,
  validateTarget,
  type PingErrorCode,
  type PingResult,
  type PingStreamEvent,
} from './lib/pingCore';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const PING_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('ping');
  const [inputValue, setInputValue] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [liveRun, setLiveRun] = useState<LivePingState | null>(null);
  const [result, setResult] = useState<PingResult | null>(null);
  const [lastTarget, setLastTarget] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleAppInstalled = () => setInstallPrompt(null);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      abortRef.current?.abort();
    };
  }, []);

  const handleInstall = useCallback(async () => {
    if (!installPrompt) return;

    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
      setInstallError(null);
    } catch (error: unknown) {
      console.error('Failed to show the app install prompt:', error);
      setInstallError('Could not start installation. Use your browser menu to add this app to your home screen.');
    }
  }, [installPrompt]);

  const stopTest = useCallback(() => {
    if (!runningRef.current) return;
    abortRef.current?.abort();
    abortRef.current = null;
    runningRef.current = false;
    setIsRunning(false);
    setLiveRun(null);
  }, []);

  const executePing = useCallback(async (rawDestination: string) => {
    if (runningRef.current) {
      return;
    }

    const validation = validateTarget(rawDestination);
    if (!validation.valid) {
      setValidationError(validation.error);
      inputRef.current?.focus();
      return;
    }

    const { normalized, inputType } = validation;
    setValidationError(null);
    setInputValue(normalized);
    setLastTarget(normalized);
    setResult(null);

    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setActiveTab('results');
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setResult(
        buildErrorResult({
          target: normalized,
          inputType,
          errorCode: 'NETWORK_UNAVAILABLE',
          message: 'No network connection is available.',
          guidance: 'Turn on Wi-Fi or mobile data, then select Test Again.',
        })
      );
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    runningRef.current = true;
    setIsRunning(true);
    setLiveRun({
      target: normalized,
      resolvedIp: inputType === 'ipv4' ? normalized : null,
      protocol: 'ICMP',
      totalCount: DEFAULT_PING_COUNT,
      replies: [],
    });

    try {
      const response = await fetch(`${PING_API_BASE_URL}/api/ping`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: normalized }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let errorCode: PingErrorCode = 'INTERNAL_ERROR';
        let message = 'The ping test could not be completed.';
        let guidance: string | undefined = 'Check the destination and select Test Again.';

        try {
          const payload = (await response.json()) as {
            errorCode?: PingErrorCode;
            message?: string;
            guidance?: string;
          };
          if (payload.errorCode) errorCode = payload.errorCode;
          if (payload.message) message = payload.message;
          guidance = payload.guidance;
        } catch {
          // Keep default plain-language message if response body is not JSON.
        }

        if (errorCode === 'INVALID_TARGET') {
          setValidationError(message);
          setActiveTab('ping');
        } else {
          setResult(
            buildErrorResult({
              target: normalized,
              inputType,
              errorCode,
              message,
              guidance,
            })
          );
        }
        return;
      }

      if (!response.body) {
        setResult(
          buildErrorResult({
            target: normalized,
            inputType,
            errorCode: 'INTERNAL_ERROR',
            message: 'Unable to read live ping responses.',
            guidance: 'Select Test Again to retry the connection test.',
          })
        );
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let receivedFinalEvent = false;

      const processLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const event = JSON.parse(trimmed) as PingStreamEvent;

        if (event.type === 'start') {
          setLiveRun({
            target: event.target,
            resolvedIp: event.resolvedIp,
            protocol: event.protocol,
            totalCount: event.totalCount,
            replies: [],
          });
        } else if (event.type === 'reply') {
          setLiveRun((prev) =>
            prev ? { ...prev, replies: [...prev.replies, event.reply] } : prev
          );
        } else if (event.type === 'complete') {
          receivedFinalEvent = true;
          setResult(event.result);
        } else if (event.type === 'error') {
          receivedFinalEvent = true;
          setResult(
            buildErrorResult({
              target: event.target,
              inputType,
              resolvedIp: event.resolvedIp ?? null,
              errorCode: event.errorCode,
              message: event.message,
              guidance: event.guidance,
            })
          );
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          processLine(line);
        }
      }

      buffer += decoder.decode();
      if (buffer.trim().length > 0) {
        processLine(buffer);
      }

      if (!receivedFinalEvent && !controller.signal.aborted) {
        setResult(
          buildErrorResult({
            target: normalized,
            inputType,
            errorCode: 'NETWORK_UNAVAILABLE',
            message: 'The ping test was interrupted before finishing.',
            guidance: 'Check your network connection and select Test Again.',
          })
        );
      }
    } catch (err: unknown) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      setResult(
        buildErrorResult({
          target: normalized,
          inputType,
          errorCode: 'NETWORK_UNAVAILABLE',
          message: 'Could not reach the network testing service.',
          guidance: 'Check your Wi-Fi or mobile data connection and select Test Again.',
        })
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      runningRef.current = false;
      setIsRunning(false);
      setLiveRun(null);
    }
  }, []);

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void executePing(inputValue);
    },
    [executePing, inputValue]
  );

  const handleRepeat = useCallback(() => {
    if (!lastTarget || runningRef.current) return;
    void executePing(lastTarget);
  }, [executePing, lastTarget]);

  const handleClear = useCallback(() => {
    if (runningRef.current) return;
    setInputValue('');
    setValidationError(null);
    setResult(null);
    setLiveRun(null);
    setLastTarget(null);
    setActiveTab('ping');
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const handleInputChange = useCallback((value: string) => {
    setInputValue(value);
    setValidationError((prev) => (prev ? null : prev));
  }, []);

  const handlePickExample = useCallback((value: string) => {
    setInputValue(value);
    setValidationError(null);
    inputRef.current?.focus();
  }, []);

  const handleNewTest = useCallback(() => {
    setActiveTab('ping');
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  return (
    <div className="min-h-screen bg-[#F6F8FA] text-slate-900 pb-[calc(76px+env(safe-area-inset-bottom))] md:pb-12">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isRunning={isRunning}
        hasLastTarget={lastTarget !== null}
        onRepeat={handleRepeat}
        onStop={stopTest}
        onNewTest={handleNewTest}
        canInstall={installPrompt !== null}
        onInstall={() => void handleInstall()}
      />

      {installError && (
        <div
          role="alert"
          className="mx-auto mt-3 flex max-w-5xl items-center justify-between gap-3 px-4 text-sm text-red-700 sm:px-6"
        >
          <span>{installError}</span>
          <button
            type="button"
            onClick={() => setInstallError(null)}
            className="shrink-0 rounded px-2 py-1 font-semibold focus-visible:outline-2 focus-visible:outline-[#0F4C81]"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 md:pt-10">
        {activeTab === 'ping' && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
            <div className="lg:col-span-5">
              <PingFormCard
                inputRef={inputRef}
                inputValue={inputValue}
                validationError={validationError}
                isRunning={isRunning}
                isOnline={isOnline}
                hasResult={result !== null}
                lastTarget={lastTarget}
                onInputChange={handleInputChange}
                onSubmit={handleSubmit}
                onStop={stopTest}
                onRepeat={handleRepeat}
                onClear={handleClear}
                onPickExample={handlePickExample}
              />
            </div>

            <div className="hidden md:block lg:col-span-7">
              <ResultsPanel
                isRunning={isRunning}
                liveRun={liveRun}
                result={result}
                onRepeat={handleRepeat}
                onClear={handleClear}
              />
            </div>

            {/* On mobile, also surface an existing result directly under the form if the user taps back to Ping */}
            {(isRunning || result) && (
              <div className="md:hidden">
                <ResultsPanel
                  isRunning={isRunning}
                  liveRun={liveRun}
                  result={result}
                  onRepeat={handleRepeat}
                  onClear={handleClear}
                />
              </div>
            )}
          </div>
        )}

        {activeTab === 'results' && (
          <div className="mx-auto max-w-3xl">
            <ResultsPanel
              isRunning={isRunning}
              liveRun={liveRun}
              result={result}
              standalone
              onRepeat={handleRepeat}
              onClear={handleClear}
              onBackToPing={handleNewTest}
            />
          </div>
        )}

        {activeTab === 'help' && <HelpView />}
      </main>

      <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}
