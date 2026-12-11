import type { FormEvent, RefObject } from 'react';
import { AlertCircle, RotateCcw, Send, Square, WifiOff, X } from 'lucide-react';
import { DEFAULT_PING_COUNT, DEFAULT_TIMEOUT_SECONDS } from '../lib/pingCore';

interface PingFormCardProps {
  inputRef: RefObject<HTMLInputElement | null>;
  inputValue: string;
  validationError: string | null;
  isRunning: boolean;
  isOnline: boolean;
  hasResult: boolean;
  lastTarget: string | null;
  onInputChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onStop: () => void;
  onRepeat: () => void;
  onClear: () => void;
  onPickExample: (value: string) => void;
}

const EXAMPLE_TARGETS: ReadonlyArray<{ value: string; note: string }> = [
  { value: '8.8.8.8', note: 'Google DNS' },
  { value: '1.1.1.1', note: 'Cloudflare DNS' },
  { value: 'google.com', note: 'Website' },
];

export function PingFormCard({
  inputRef,
  inputValue,
  validationError,
  isRunning,
  isOnline,
  hasResult,
  lastTarget,
  onInputChange,
  onSubmit,
  onStop,
  onRepeat,
  onClear,
  onPickExample,
}: PingFormCardProps) {
  const canClear = !isRunning && (inputValue.length > 0 || validationError !== null || hasResult);

  return (
    <section
      aria-labelledby="ping-heading"
      className="rounded-2xl border border-slate-200 bg-white p-6"
    >
      <div className="space-y-1.5">
        <h1
          id="ping-heading"
          className="text-2xl font-bold tracking-tight text-slate-900 text-balance"
        >
          Test network connection
        </h1>
        <p className="text-[15px] leading-relaxed text-slate-600">
          Enter an IPv4 address or hostname to check whether it responds and measure reply speed.
        </p>
      </div>

      {!isOnline && (
        <div
          role="status"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-800"
        >
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
          <p>Your device appears to be offline. Reconnect Wi-Fi or mobile data before testing.</p>
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
        <div>
          <label
            htmlFor="ping-target"
            className="block text-sm font-semibold text-slate-800"
          >
            IP address or hostname
          </label>
          <div className="relative mt-2">
            <input
              ref={inputRef}
              id="ping-target"
              name="target"
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              disabled={isRunning}
              value={inputValue}
              onChange={(e) => onInputChange(e.target.value)}
              placeholder="e.g. 8.8.8.8 or google.com"
              aria-invalid={validationError ? 'true' : 'false'}
              aria-describedby={validationError ? 'ping-target-error' : 'ping-target-hint'}
              className={`h-12 w-full rounded-xl border bg-white pl-4 pr-11 font-mono text-[15px] text-slate-900 placeholder:font-sans placeholder:text-slate-400 transition-colors duration-150 focus:outline-none focus:ring-3 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${
                validationError
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
                  : 'border-slate-300 focus:border-[#0F4C81] focus:ring-[#0F4C81]/15'
              }`}
            />
            {inputValue.length > 0 && !isRunning && (
              <button
                type="button"
                onClick={() => onInputChange('')}
                aria-label="Clear destination field"
                className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-[#0F4C81]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {validationError ? (
            <p
              id="ping-target-error"
              role="alert"
              className="mt-2 flex items-start gap-1.5 text-sm font-medium text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{validationError}</span>
            </p>
          ) : (
            <p id="ping-target-hint" className="mt-2 text-xs text-slate-500">
              Spaces at the start or end are trimmed automatically.
            </p>
          )}
        </div>

        <div className="space-y-2.5">
          {isRunning ? (
            <button
              type="button"
              onClick={onStop}
              className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-red-700 px-6 py-3 text-[15px] font-semibold text-white transition-transform duration-150 hover:bg-red-800 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
            >
              <Square className="h-4 w-4 fill-current" aria-hidden="true" />
              Stop Test
            </button>
          ) : (
            <button
              type="submit"
              className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0F4C81] px-6 py-3 text-[15px] font-semibold text-white transition-colors transition-transform duration-150 hover:bg-[#0B3A63] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              Ping
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRepeat}
              disabled={isRunning || !lastTarget}
              className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors duration-150 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Test Again
            </button>
            <button
              type="button"
              onClick={onClear}
              disabled={!canClear}
              className="flex min-h-[44px] cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors duration-150 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
            >
              Clear
            </button>
          </div>
        </div>
      </form>

      <div className="mt-6 border-t border-slate-100 pt-5">
        <p className="text-xs font-medium text-slate-500">Try a sample destination</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {EXAMPLE_TARGETS.map((item) => (
            <button
              key={item.value}
              type="button"
              disabled={isRunning}
              onClick={() => onPickExample(item.value)}
              className="min-h-[40px] cursor-pointer whitespace-nowrap text-left text-sm font-medium text-[#0F4C81] underline-offset-4 transition-colors duration-150 hover:text-[#0B3A63] hover:underline disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
            >
              <span className="font-mono">{item.value}</span>
              <span className="ml-1.5 font-sans text-xs font-normal text-slate-500">{item.note}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-4 text-xs text-slate-500">
        <span>ICMP Echo</span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">{DEFAULT_PING_COUNT} requests</span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">{DEFAULT_TIMEOUT_SECONDS} s timeout</span>
      </div>
    </section>
  );
}
