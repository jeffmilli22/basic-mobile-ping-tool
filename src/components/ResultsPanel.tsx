import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_PING_COUNT,
  formatMs,
  formatPercent,
  type PingReply,
  type PingResult,
  type PingStatus,
} from '../lib/pingCore';

export interface LivePingState {
  target: string;
  resolvedIp: string | null;
  protocol: 'ICMP' | 'ICMPv6';
  totalCount: number;
  replies: PingReply[];
}

interface ResultsPanelProps {
  isRunning: boolean;
  liveRun: LivePingState | null;
  result: PingResult | null;
  standalone?: boolean;
  onRepeat: () => void;
  onClear: () => void;
  onBackToPing?: () => void;
}

const STATUS_STYLES: Record<
  PingStatus,
  {
    banner: string;
    iconClass: string;
    labelClass: string;
    inlineText: string;
    Icon: typeof CheckCircle2;
  }
> = {
  success: {
    banner: 'border-emerald-200 bg-emerald-50/80 text-emerald-950',
    iconClass: 'text-emerald-700',
    labelClass: 'text-emerald-800',
    inlineText: 'text-emerald-700',
    Icon: CheckCircle2,
  },
  partial: {
    banner: 'border-amber-200 bg-amber-50/80 text-amber-950',
    iconClass: 'text-amber-700',
    labelClass: 'text-amber-800',
    inlineText: 'text-amber-700',
    Icon: AlertTriangle,
  },
  no_response: {
    banner: 'border-red-200 bg-red-50/80 text-red-950',
    iconClass: 'text-red-700',
    labelClass: 'text-red-800',
    inlineText: 'text-red-700',
    Icon: XCircle,
  },
  error: {
    banner: 'border-red-200 bg-red-50/80 text-red-950',
    iconClass: 'text-red-700',
    labelClass: 'text-red-800',
    inlineText: 'text-red-700',
    Icon: AlertCircle,
  },
};

export function ResultsPanel({
  isRunning,
  liveRun,
  result,
  standalone = false,
  onRepeat,
  onClear,
  onBackToPing,
}: ResultsPanelProps) {
  if (isRunning && liveRun) {
    const completed = liveRun.replies.length;
    const total = liveRun.totalCount || DEFAULT_PING_COUNT;
    const currentStep = Math.min(completed + 1, total);
    const progressRatio = liveRun.resolvedIp ? Math.max(0.08, completed / total) : 0.05;
    const slots = Array.from({ length: total }, (_, index) => index + 1);

    return (
      <section
        aria-live="polite"
        aria-busy="true"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
      >
        <div className="border-b border-slate-200 bg-slate-50 px-6 py-5">
          <div className="flex items-start gap-3">
            <Loader2
              className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-[#0F4C81]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-slate-900">Testing connection</h2>
              <p className="mt-1 text-sm text-slate-600 tabular-nums">
                {liveRun.resolvedIp
                  ? `Sending request ${currentStep} of ${total} to ${liveRun.target}`
                  : `Looking up address for ${liveRun.target}`}
              </p>
            </div>
            <span className="shrink-0 font-mono text-sm font-medium text-slate-600 tabular-nums">
              {completed}/{total}
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={completed}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-label="Ping progress"
            className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
          >
            <svg
              viewBox="0 0 100 6"
              preserveAspectRatio="none"
              className="block h-full w-full"
              aria-hidden="true"
            >
              <rect
                x="0"
                y="0"
                width={Math.round(progressRatio * 100)}
                height="6"
                className="fill-[#0F4C81]"
              />
            </svg>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 border-b border-slate-100 px-6 py-4 sm:grid-cols-3">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Destination</p>
            <p className="mt-0.5 truncate font-mono text-sm font-medium text-slate-900">
              {liveRun.target}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Resolved IP</p>
            <p className="mt-0.5 truncate font-mono text-sm font-medium text-slate-900">
              {liveRun.resolvedIp ?? 'Resolving...'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Protocol</p>
            <p className="mt-0.5 text-sm font-medium text-slate-900">{liveRun.protocol}</p>
          </div>
        </div>

        <div className="px-6 py-5">
          <h3 className="text-sm font-semibold text-slate-900">Individual responses</h3>
          <ol className="mt-3 divide-y divide-slate-100">
            {slots.map((seq) => {
              const reply = liveRun.replies.find((item) => item.sequence === seq);
              const isCurrent = !reply && seq === currentStep && liveRun.resolvedIp !== null;

              return (
                <li
                  key={seq}
                  className="flex min-h-[48px] items-center justify-between gap-4 py-2.5 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-20 font-medium text-slate-600 tabular-nums">
                      Request {seq}
                    </span>
                    {reply ? (
                      <span
                        className={
                          reply.status === 'reply'
                            ? 'text-slate-800'
                            : 'font-medium text-red-700'
                        }
                      >
                        {reply.message}
                      </span>
                    ) : isCurrent ? (
                      <span className="text-slate-500">Waiting for reply...</span>
                    ) : (
                      <span className="text-slate-400">Queued</span>
                    )}
                  </div>
                  <span
                    className={`shrink-0 font-mono text-sm tabular-nums ${
                      reply?.status === 'reply'
                        ? 'font-semibold text-emerald-700'
                        : reply?.status === 'timeout'
                          ? 'font-medium text-red-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {reply ? (reply.status === 'reply' ? formatMs(reply.rttMs) : 'Timed out') : '—'}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section
        aria-label="Ping test results"
        className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8"
      >
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">
          No test results yet
        </h2>
        <p className="mt-2 max-w-md text-[15px] leading-relaxed text-slate-600">
          Run a ping check to see whether the destination responds, along with packet delivery counts
          and reply times in milliseconds.
        </p>

        <dl className="mt-8 grid grid-cols-1 gap-6 border-t border-slate-100 pt-6 sm:grid-cols-3">
          <div>
            <dt className="text-sm font-semibold text-slate-900">Plain-language status</dt>
            <dd className="mt-1 text-sm leading-relaxed text-slate-600">
              Clearly shows Successful, Partial response, No response, or Error.
            </dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-slate-900">Packet delivery</dt>
            <dd className="mt-1 text-sm leading-relaxed text-slate-600">
              Counts packets sent, received, lost, and overall packet loss percentage.
            </dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-slate-900">Response times</dt>
            <dd className="mt-1 text-sm leading-relaxed text-slate-600">
              Measures each individual reply plus minimum, average, and maximum speed.
            </dd>
          </div>
        </dl>

        {standalone && onBackToPing && (
          <div className="mt-8 border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={onBackToPing}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl bg-[#0F4C81] px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#0B3A63] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Go to Ping
            </button>
          </div>
        )}
      </section>
    );
  }

  const style = STATUS_STYLES[result.status];
  const StatusIcon = style.Icon;
  const maxReplyRtt = result.replies.reduce(
    (highest, item) => (item.rttMs !== null && item.rttMs > highest ? item.rttMs : highest),
    0
  );
  const completedTimeLabel = new Date(result.completedAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <section
      aria-live="polite"
      aria-label="Ping test results"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
    >
      {/* Status Summary Banner */}
      <div className={`border-b px-6 py-5 ${style.banner}`}>
        <div className="flex items-start gap-3">
          <StatusIcon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconClass}`} aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className={`text-base font-bold ${style.labelClass}`}>{result.label}</h2>
              <span className="text-xs text-slate-600 tabular-nums">
                Checked at {completedTimeLabel}
              </span>
            </div>
            <p className="text-[15px] leading-relaxed text-slate-900">{result.summary}</p>
            {result.guidance && (
              <p className="pt-0.5 text-sm leading-relaxed text-slate-700">{result.guidance}</p>
            )}
          </div>
        </div>
      </div>

      {/* Connection Information */}
      <div className="grid grid-cols-1 gap-4 border-b border-slate-100 px-6 py-4 sm:grid-cols-3">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">Destination</p>
          <p className="mt-0.5 truncate font-mono text-sm font-semibold text-slate-900">
            {result.target}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-slate-500">Resolved IP</p>
          <p className="mt-0.5 truncate font-mono text-sm font-medium text-slate-900">
            {result.resolvedIp ?? 'Unavailable'}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Connection status</p>
          <p className="mt-0.5 text-sm font-medium text-slate-900">
            <span className={style.inlineText}>{result.label}</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <span className="text-slate-600">{result.protocol}</span>
          </p>
        </div>
      </div>

      {result.packets.sent > 0 && (
        <>
          {/* Packet Statistics */}
          <div className="border-b border-slate-100 px-6 py-5">
            <h3 className="text-sm font-semibold text-slate-900">Packet statistics</h3>
            <dl className="mt-3.5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
              <div>
                <dt className="text-xs text-slate-500">Sent</dt>
                <dd className="mt-1 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                  {result.packets.sent}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Received</dt>
                <dd className="mt-1 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
                  {result.packets.received}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Lost</dt>
                <dd
                  className={`mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums ${
                    result.packets.lost > 0 ? 'text-red-700' : 'text-slate-900'
                  }`}
                >
                  {result.packets.lost}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Packet loss</dt>
                <dd
                  className={`mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums ${
                    result.packets.lossPercent === 0
                      ? 'text-emerald-700'
                      : result.packets.lossPercent < 100
                        ? 'text-amber-700'
                        : 'text-red-700'
                  }`}
                >
                  {formatPercent(result.packets.lossPercent)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Latency Statistics */}
          <div className="border-b border-slate-100 px-6 py-5">
            <h3 className="text-sm font-semibold text-slate-900">Response time</h3>
            <dl className="mt-3.5 grid grid-cols-3 gap-x-4 gap-y-4">
              <div>
                <dt className="text-xs text-slate-500">Minimum</dt>
                <dd className="mt-1 font-mono text-xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                  {formatMs(result.latency.minMs)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Average</dt>
                <dd className="mt-1 font-mono text-xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                  {formatMs(result.latency.avgMs)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Maximum</dt>
                <dd className="mt-1 font-mono text-xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
                  {formatMs(result.latency.maxMs)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Individual Echo Responses */}
          <div className="border-b border-slate-100 px-6 py-5">
            <h3 className="text-sm font-semibold text-slate-900">Individual responses</h3>
            <ol className="mt-3 divide-y divide-slate-100">
              {result.replies.map((reply) => {
                const isReply = reply.status === 'reply';
                const ratio =
                  isReply && reply.rttMs !== null && maxReplyRtt > 0
                    ? Math.max(0.08, Math.min(1, reply.rttMs / maxReplyRtt))
                    : 0;

                return (
                  <li
                    key={reply.sequence}
                    className="flex min-h-[48px] items-center justify-between gap-4 py-2.5 text-sm"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-20 shrink-0 font-medium text-slate-600 tabular-nums">
                        Request {reply.sequence}
                      </span>
                      <span
                        className={`truncate ${
                          isReply ? 'text-slate-800' : 'font-medium text-red-700'
                        }`}
                      >
                        {reply.message}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-4">
                      {isReply && (
                        <div
                          aria-hidden="true"
                          className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-slate-100 sm:block"
                        >
                          <svg
                            viewBox="0 0 100 6"
                            preserveAspectRatio="none"
                            className="block h-full w-full"
                          >
                            <rect
                              x="0"
                              y="0"
                              width={Math.round(ratio * 100)}
                              height="6"
                              className="fill-emerald-600/80"
                            />
                          </svg>
                        </div>
                      )}
                      <span
                        className={`w-20 text-right font-mono text-sm tabular-nums ${
                          isReply ? 'font-semibold text-emerald-700' : 'font-medium text-red-700'
                        }`}
                      >
                        {isReply ? formatMs(reply.rttMs) : 'Timed out'}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </>
      )}

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRepeat}
            className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81] ${
              standalone
                ? 'bg-[#0F4C81] text-white hover:bg-[#0B3A63]'
                : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Test Again
          </button>
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors duration-150 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
          >
            Clear
          </button>
        </div>

        {standalone && onBackToPing && (
          <button
            type="button"
            onClick={onBackToPing}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap text-sm font-medium text-[#0F4C81] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F4C81]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Change destination
          </button>
        )}
      </div>
    </section>
  );
}
