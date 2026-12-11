import { AlertCircle, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { DEFAULT_PING_COUNT, DEFAULT_TIMEOUT_SECONDS } from '../lib/pingCore';

export function HelpView() {
  return (
    <article className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
      <header className="space-y-2 border-b border-slate-100 pb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 text-balance">
          About Basic Mobile Ping Tool
        </h1>
        <p className="text-[15px] leading-relaxed text-slate-600">
          This tool lets you check whether an IPv4 address or website domain responds over the
          network without opening a command prompt or memorizing technical commands.
        </p>
        <p className="pt-1 text-xs text-slate-500">
          MVP 1.0 · ICMP Echo · {DEFAULT_PING_COUNT} requests per test · {DEFAULT_TIMEOUT_SECONDS} s
          timeout
        </p>
      </header>

      <section aria-labelledby="help-steps" className="border-b border-slate-100 py-6">
        <h2 id="help-steps" className="text-base font-semibold text-slate-900">
          How to run a test
        </h2>
        <ol className="mt-3 space-y-2.5 text-[15px] leading-relaxed text-slate-600">
          <li>
            <span className="font-semibold text-slate-900">1. Enter a destination.</span> Type an
            IPv4 address (such as <span className="font-mono text-sm text-slate-800">8.8.8.8</span>)
            or a domain name (such as{' '}
            <span className="font-mono text-sm text-slate-800">google.com</span>).
          </li>
          <li>
            <span className="font-semibold text-slate-900">2. Select Ping.</span> The tool sends{' '}
            {DEFAULT_PING_COUNT} ICMP Echo requests one by one and displays each reply as it
            arrives.
          </li>
          <li>
            <span className="font-semibold text-slate-900">3. Review the summary.</span> Use{' '}
            <span className="font-medium text-slate-900">Test Again</span> to repeat the same check,
            or <span className="font-medium text-slate-900">Clear</span> to start fresh.
          </li>
        </ol>
      </section>

      <section aria-labelledby="help-statuses" className="border-b border-slate-100 py-6">
        <h2 id="help-statuses" className="text-base font-semibold text-slate-900">
          Understanding result statuses
        </h2>
        <dl className="mt-4 space-y-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <dt className="text-sm font-semibold text-emerald-800">Successful</dt>
              <dd className="mt-0.5 text-sm leading-relaxed text-slate-600">
                Every ping request received a reply from the destination with no packet loss.
              </dd>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <dt className="text-sm font-semibold text-amber-800">Partial response</dt>
              <dd className="mt-0.5 text-sm leading-relaxed text-slate-600">
                Some requests received replies while others timed out. This can point to temporary
                network instability, congestion, or traffic filtering.
              </dd>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <div>
              <dt className="text-sm font-semibold text-red-800">No response</dt>
              <dd className="mt-0.5 text-sm leading-relaxed text-slate-600">
                None of the ping requests returned a reply before the timeout. This does not confirm
                that the destination is offline—many networks and firewalls block ICMP ping traffic
                while normal websites and services remain available.
              </dd>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <div>
              <dt className="text-sm font-semibold text-red-800">Error</dt>
              <dd className="mt-0.5 text-sm leading-relaxed text-slate-600">
                The test could not be run—for example, when a hostname cannot be found, the network
                is disconnected, or the destination is restricted.
              </dd>
            </div>
          </div>
        </dl>
      </section>

      <section aria-labelledby="help-metrics" className="border-b border-slate-100 py-6">
        <h2 id="help-metrics" className="text-base font-semibold text-slate-900">
          What the measurements mean
        </h2>
        <dl className="mt-3.5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm font-semibold text-slate-900">Response time (ms)</dt>
            <dd className="mt-1 text-sm leading-relaxed text-slate-600">
              How long a single request took to travel to the destination and back, measured in
              milliseconds. Lower values feel faster and more responsive.
            </dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-slate-900">Packet loss (%)</dt>
            <dd className="mt-1 text-sm leading-relaxed text-slate-600">
              The share of requests that did not return a reply. Zero percent is ideal for a healthy
              connection.
            </dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-slate-900">Minimum and maximum</dt>
            <dd className="mt-1 text-sm leading-relaxed text-slate-600">
              The fastest and slowest successful replies during the test. A wide gap can indicate a
              fluctuating connection.
            </dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-slate-900">Average</dt>
            <dd className="mt-1 text-sm leading-relaxed text-slate-600">
              The mean response time across all requests that received a reply.
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="help-platform" className="pt-6 space-y-3">
        <h2 id="help-platform" className="text-base font-semibold text-slate-900">
          How ICMP testing works here
        </h2>
        <p className="text-sm leading-relaxed text-slate-600">
          Every test executes genuine ICMP Echo Request and Echo Reply packets and never reports a
          TCP connection test as ICMP. Because web browsers cannot open raw ICMP sockets directly,
          this responsive web edition runs ICMP probes through the app&apos;s local host runtime on
          your behalf and restricts loopback, private, and cloud-internal addresses.
        </p>
        <p className="text-sm leading-relaxed text-slate-600">
          No account is required, and your destinations and results are kept only in your active
          screen session without being stored in a database.
        </p>
      </section>

      <section aria-labelledby="help-install" className="mt-6 border-t border-slate-100 pt-6">
        <h2 id="help-install" className="text-base font-semibold text-slate-900">
          Add this app to your home screen
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          On Android, open your browser menu and select <span className="font-medium text-slate-900">Install app</span> or <span className="font-medium text-slate-900">Add to Home screen</span>. On iPhone or iPad, open this page in Safari, tap Share, then choose <span className="font-medium text-slate-900">Add to Home Screen</span>. Installation requires a secure HTTPS connection.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          The app interface can reopen offline after it has loaded once, but ping tests require an
          internet connection and the ping service to be available.
        </p>
      </section>
    </article>
  );
}
