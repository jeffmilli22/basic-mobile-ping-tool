import express from 'express';
import { spawn, type ChildProcess } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { access, constants as fsConstants } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PING_COUNT,
  DEFAULT_TIMEOUT_SECONDS,
  calculateLatencyStats,
  calculatePacketStats,
  interpretPingResult,
  parseIputilsReply,
  parseWindowsPingReplyLines,
  validateTarget,
  type IcmpCapability,
  type PingErrorCode,
  type PingReply,
  type PingStreamEvent,
} from './src/lib/pingCore.ts';
import { isRestrictedHostname, isRestrictedIp } from './src/lib/ipPolicy.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_WINDOWS = process.platform === 'win32';
const PING_BINARY_PATH = IS_WINDOWS
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'ping.exe')
  : '/usr/bin/ping';
const INTER_PACKET_DELAY_MS = 250;
const RATE_WINDOW_MS = 60_000;
const MAX_TESTS_PER_WINDOW = 12;
const MAX_GLOBAL_CONCURRENT = 4;
const allowedCorsOrigins = new Set(
  (process.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean)
);

const clientHistory = new Map<string, number[]>();
const activeClients = new Set<string>();
let globalActiveTests = 0;

function getClientKey(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'local';
}

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  if (clientHistory.size > 500) {
    for (const [key, times] of clientHistory.entries()) {
      const fresh = times.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (fresh.length === 0) {
        clientHistory.delete(key);
      } else {
        clientHistory.set(key, fresh);
      }
    }
  }
  const timestamps = (clientHistory.get(clientKey) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= MAX_TESTS_PER_WINDOW) {
    clientHistory.set(clientKey, timestamps);
    return false;
  }
  timestamps.push(now);
  clientHistory.set(clientKey, timestamps);
  return true;
}

async function checkPingBinary(): Promise<boolean> {
  try {
    await access(PING_BINARY_PATH, IS_WINDOWS ? fsConstants.F_OK : fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

interface SingleProbeOutcome {
  reply?: PingReply;
  fatalCode?: PingErrorCode;
  fatalMessage?: string;
  fatalGuidance?: string;
  cancelled?: boolean;
}

function runSingleIcmpProbe(
  resolvedIp: string,
  family: 4 | 6,
  sequence: number,
  signal: AbortSignal
): Promise<SingleProbeOutcome> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve({ cancelled: true });
      return;
    }

    const familyFlag = family === 6 ? '-6' : '-4';
    // Never invoke a shell; the destination is a validated, resolved IP address.
    const args = [familyFlag, '-n', '-c', '1', '-W', String(DEFAULT_TIMEOUT_SECONDS), '--', resolvedIp];

    let child: ChildProcess;
    try {
      child = spawn(PING_BINARY_PATH, args, {
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch {
      resolve({
        fatalCode: 'ICMP_UNAVAILABLE',
        fatalMessage: 'ICMP ping functionality is not available on this device or environment.',
        fatalGuidance: 'The operating system did not allow starting an ICMP echo request.',
      });
      return;
    }

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (outcome: SingleProbeOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      signal.removeEventListener('abort', onAbort);
      resolve(outcome);
    };

    const killChild = () => {
      if (!child.killed) {
        child.kill('SIGTERM');
        setTimeout(() => {
          if (!child.killed) {
            child.kill('SIGKILL');
          }
        }, 300).unref();
      }
    };

    const onAbort = () => {
      killChild();
      finish({ cancelled: true });
    };

    signal.addEventListener('abort', onAbort, { once: true });

    const watchdog = setTimeout(() => {
      killChild();
      finish({
        reply: {
          sequence,
          status: 'timeout',
          rttMs: null,
          ttl: null,
          bytes: null,
          message: 'Request timed out',
        },
      });
    }, (DEFAULT_TIMEOUT_SECONDS + 1) * 1000);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < 4096) {
        stdout += chunk.toString('utf8');
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 2048) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT' || err.code === 'EACCES' || err.code === 'EPERM') {
        finish({
          fatalCode: 'ICMP_UNAVAILABLE',
          fatalMessage: 'ICMP ping functionality is not available in this environment.',
          fatalGuidance: 'The required system ping capability is missing or restricted.',
        });
        return;
      }
      finish({
        fatalCode: 'INTERNAL_ERROR',
        fatalMessage: 'The ping request could not be completed.',
        fatalGuidance: 'Please try again in a moment.',
      });
    });

    child.on('close', () => {
      const combined = `${stdout}\n${stderr}`;

      if (/operation not permitted|permission denied|socket:\s*permission/i.test(combined)) {
        finish({
          fatalCode: 'ICMP_UNAVAILABLE',
          fatalMessage: 'ICMP ping requests are blocked by system permissions.',
          fatalGuidance: 'This environment does not permit sending raw or datagram ICMP packets.',
        });
        return;
      }

      if (/network is unreachable|cannot assign requested address|no route to host/i.test(combined)) {
        finish({
          fatalCode: 'NETWORK_UNAVAILABLE',
          fatalMessage: 'The network is currently unreachable.',
          fatalGuidance: 'Check your Wi-Fi or mobile data connection and select Test Again.',
        });
        return;
      }

      const parsed = parseIputilsReply(stdout, sequence);
      if (parsed) {
        finish({ reply: parsed });
        return;
      }

      finish({
        reply: {
          sequence,
          status: 'timeout',
          rttMs: null,
          ttl: null,
          bytes: null,
          message: 'Request timed out',
        },
      });
    });
  });
}

function runWindowsIcmpBatch(
  resolvedIp: string,
  family: 4 | 6,
  totalCount: number,
  signal: AbortSignal,
  onReply: (reply: PingReply) => void
): Promise<SingleProbeOutcome> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve({ cancelled: true });
      return;
    }

    const familyFlag = family === 6 ? '-6' : '-4';
    const args = [
      familyFlag,
      '-n',
      String(totalCount),
      '-w',
      String(DEFAULT_TIMEOUT_SECONDS * 1000),
      resolvedIp,
    ];

    let child: ChildProcess;
    try {
      child = spawn(PING_BINARY_PATH, args, {
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch {
      resolve({
        fatalCode: 'ICMP_UNAVAILABLE',
        fatalMessage: 'ICMP ping functionality is not available on this device or environment.',
        fatalGuidance: 'The operating system did not allow starting an ICMP echo request.',
      });
      return;
    }

    let stdout = '';
    let stderr = '';
    let lineBuffer = '';
    let nextSequence = 1;
    let settled = false;

    const emitTimeouts = () => {
      while (nextSequence <= totalCount) {
        onReply({
          sequence: nextSequence,
          status: 'timeout',
          rttMs: null,
          ttl: null,
          bytes: null,
          message: 'Request timed out',
        });
        nextSequence += 1;
      }
    };

    const consumeLine = (line: string) => {
      if (nextSequence > totalCount) return;
      const parsed = parseWindowsPingReplyLines(line, nextSequence);
      for (const reply of parsed) {
        onReply(reply);
        nextSequence += 1;
      }
    };

    const finish = (outcome: SingleProbeOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      signal.removeEventListener('abort', onAbort);
      resolve(outcome);
    };

    const killChild = () => {
      if (!child.killed) {
        child.kill('SIGTERM');
        setTimeout(() => {
          if (!child.killed) {
            child.kill('SIGKILL');
          }
        }, 300).unref();
      }
    };

    const onAbort = () => {
      killChild();
      finish({ cancelled: true });
    };

    signal.addEventListener('abort', onAbort, { once: true });

    const watchdog = setTimeout(() => {
      killChild();
      emitTimeouts();
      finish({});
    }, (DEFAULT_TIMEOUT_SECONDS * totalCount + 2) * 1000);

    child.stdout?.on('data', (chunk: Buffer) => {
      const data = chunk.toString('utf8');
      if (stdout.length < 4096) {
        stdout += data;
      }
      lineBuffer += data;
      const lines = lineBuffer.split(/\r?\n/);
      lineBuffer = lines.pop() ?? '';
      for (const line of lines) {
        consumeLine(line);
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 2048) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT' || err.code === 'EACCES' || err.code === 'EPERM') {
        finish({
          fatalCode: 'ICMP_UNAVAILABLE',
          fatalMessage: 'ICMP ping functionality is not available in this environment.',
          fatalGuidance: 'The required system ping capability is missing or restricted.',
        });
        return;
      }
      finish({
        fatalCode: 'INTERNAL_ERROR',
        fatalMessage: 'The ping request could not be completed.',
        fatalGuidance: 'Please try again in a moment.',
      });
    });

    child.on('close', () => {
      if (lineBuffer.trim()) {
        consumeLine(lineBuffer);
      }

      const combined = `${stdout}\n${stderr}`;
      if (/operation not permitted|permission denied|socket:\s*permission/i.test(combined)) {
        finish({
          fatalCode: 'ICMP_UNAVAILABLE',
          fatalMessage: 'ICMP ping requests are blocked by system permissions.',
          fatalGuidance: 'This environment does not permit sending raw or datagram ICMP packets.',
        });
        return;
      }

      if (/network is unreachable|cannot assign requested address|no route to host/i.test(combined)) {
        finish({
          fatalCode: 'NETWORK_UNAVAILABLE',
          fatalMessage: 'The network is currently unreachable.',
          fatalGuidance: 'Check your Wi-Fi or mobile data connection and select Test Again.',
        });
        return;
      }

      emitTimeouts();
      finish({});
    });
  });
}

function delayWithAbort(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function runIcmpProbes(
  resolvedIp: string,
  family: 4 | 6,
  totalCount: number,
  signal: AbortSignal,
  onReply: (reply: PingReply) => void
): Promise<SingleProbeOutcome> {
  if (IS_WINDOWS) {
    return runWindowsIcmpBatch(resolvedIp, family, totalCount, signal, onReply);
  }

  for (let sequence = 1; sequence <= totalCount; sequence += 1) {
    if (signal.aborted) {
      return { cancelled: true };
    }

    const outcome = await runSingleIcmpProbe(resolvedIp, family, sequence, signal);
    if (outcome.cancelled || outcome.fatalCode) {
      return outcome;
    }
    if (outcome.reply) {
      onReply(outcome.reply);
    }

    if (sequence < totalCount) {
      const shouldContinue = await delayWithAbort(INTER_PACKET_DELAY_MS, signal);
      if (!shouldContinue) {
        return { cancelled: true };
      }
    }
  }

  return {};
}

function writeNdjson(res: express.Response, event: PingStreamEvent): void {
  if (!res.writableEnded && !res.destroyed) {
    res.write(`${JSON.stringify(event)}\n`);
  }
}

async function resolveDestination(
  normalized: string,
  inputType: 'ipv4' | 'hostname'
): Promise<{ ip: string; family: 4 | 6 }> {
  if (inputType === 'ipv4') {
    return { ip: normalized, family: 4 };
  }

  try {
    const ipv4 = await lookup(normalized, { family: 4, all: false });
    if (net.isIP(ipv4.address) === 4) {
      return { ip: ipv4.address, family: 4 };
    }
  } catch {
    // Fall through to check if hostname has an IPv6 address only.
  }

  const anyRecord = await lookup(normalized, { all: false });
  const family = net.isIP(anyRecord.address);
  if (family === 4 || family === 6) {
    return { ip: anyRecord.address, family };
  }

  throw Object.assign(new Error('DNS lookup returned an unrecognized address'), { code: 'ENOTFOUND' });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (omit X-Frame-Options to remain compatible with preview iframe embedding).
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');

    const origin = req.get('Origin');
    if (!origin) {
      next();
      return;
    }

    const requestOrigin = `${req.protocol}://${req.get('host')}`;
    if (origin !== requestOrigin && !allowedCorsOrigins.has(origin)) {
      res.status(403).json({ message: 'This web origin is not allowed to use the ping service.' });
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', req.get('Access-Control-Request-Headers') ?? 'Content-Type');
    res.setHeader('Vary', 'Origin');

    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }

    next();
  });

  app.use(express.json({ limit: '1kb' }));

  // Malformed JSON error handler
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError) {
      res.status(400).json({
        errorCode: 'INVALID_TARGET',
        message: 'Invalid request payload.',
      });
      return;
    }
    next(err);
  });

  app.get('/api/ping/capability', async (_req, res) => {
    const available = await checkPingBinary();
    const payload: IcmpCapability = {
      available,
      protocol: 'ICMP Echo',
      defaultCount: DEFAULT_PING_COUNT,
      timeoutSeconds: DEFAULT_TIMEOUT_SECONDS,
      note: available
        ? 'Genuine ICMP echo requests are executed locally without substituting TCP checks.'
        : 'ICMP ping capability is currently unavailable in this host environment.',
    };
    res.json(payload);
  });

  app.post('/api/ping', async (req, res) => {
    const rawTarget = typeof req.body?.target === 'string' ? req.body.target : '';
    const validation = validateTarget(rawTarget);

    if (!validation.valid) {
      res.status(400).json({
        errorCode: 'INVALID_TARGET' satisfies PingErrorCode,
        message: validation.error,
        target: rawTarget.trim(),
      });
      return;
    }

    const { normalized, inputType } = validation;

    if (inputType === 'hostname' && isRestrictedHostname(normalized)) {
      res.status(403).json({
        errorCode: 'RESTRICTED_TARGET' satisfies PingErrorCode,
        message: 'Testing local or internal network hostnames is restricted in this hosted preview.',
        guidance: 'Try a public IPv4 address (such as 8.8.8.8) or a public domain name (such as google.com).',
        target: normalized,
      });
      return;
    }

    if (inputType === 'ipv4' && isRestrictedIp(normalized)) {
      res.status(403).json({
        errorCode: 'RESTRICTED_TARGET' satisfies PingErrorCode,
        message: 'Testing private, loopback, or reserved internal IP addresses is restricted in this hosted preview.',
        guidance: 'Try a public IPv4 address (such as 8.8.8.8 or 1.1.1.1) or a public hostname.',
        target: normalized,
      });
      return;
    }

    const clientKey = getClientKey(req);
    if (activeClients.has(clientKey)) {
      res.status(409).json({
        errorCode: 'CONCURRENT_TEST' satisfies PingErrorCode,
        message: 'A ping test is already in progress.',
        guidance: 'Wait for the current test to finish or stop it before starting a new one.',
        target: normalized,
      });
      return;
    }

    if (globalActiveTests >= MAX_GLOBAL_CONCURRENT) {
      res.status(429).json({
        errorCode: 'RATE_LIMITED' satisfies PingErrorCode,
        message: 'Too many connectivity checks are running right now.',
        guidance: 'Please wait a few seconds and try again.',
        target: normalized,
      });
      return;
    }

    if (!checkRateLimit(clientKey)) {
      res.status(429).json({
        errorCode: 'RATE_LIMITED' satisfies PingErrorCode,
        message: 'Rate limit reached to avoid excessive network traffic.',
        guidance: 'Please wait a moment before running another ping test.',
        target: normalized,
      });
      return;
    }

    const binaryAvailable = await checkPingBinary();
    if (!binaryAvailable) {
      res.status(503).json({
        errorCode: 'ICMP_UNAVAILABLE' satisfies PingErrorCode,
        message: 'ICMP ping functionality is not available in this environment.',
        guidance: 'This tool does not substitute TCP checks for ICMP.',
        target: normalized,
      });
      return;
    }

    let resolvedIp: string;
    let addressFamily: 4 | 6;
    try {
      const resolved = await resolveDestination(normalized, inputType);
      resolvedIp = resolved.ip;
      addressFamily = resolved.family;
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      const isTempFailure = code === 'EAI_AGAIN';
      res.status(422).json({
        errorCode: (isTempFailure ? 'NETWORK_UNAVAILABLE' : 'DNS_FAILED') satisfies PingErrorCode,
        message: isTempFailure
          ? `Could not look up ${normalized} because DNS did not respond.`
          : `Could not find an address for "${normalized}".`,
        guidance: isTempFailure
          ? 'Check your internet connection and select Test Again.'
          : 'Check the spelling of the hostname and try again.',
        target: normalized,
      });
      return;
    }

    if (isRestrictedIp(resolvedIp)) {
      res.status(403).json({
        errorCode: 'RESTRICTED_TARGET' satisfies PingErrorCode,
        message: 'That hostname resolves to a private or internal address, which is restricted here.',
        guidance: 'Enter a public IPv4 address or public domain name instead.',
        target: normalized,
      });
      return;
    }

    // Stream real-time ICMP Echo results as NDJSON.
    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    activeClients.add(clientKey);
    globalActiveTests += 1;

    const controller = new AbortController();
    const onDisconnect = () => {
      if (!controller.signal.aborted) {
        controller.abort();
      }
    };
    req.on('aborted', onDisconnect);
    res.on('close', () => {
      if (!res.writableEnded) {
        onDisconnect();
      }
    });

    const protocol: 'ICMP' | 'ICMPv6' = addressFamily === 6 ? 'ICMPv6' : 'ICMP';
    const totalCount = DEFAULT_PING_COUNT;
    const replies: PingReply[] = [];

    try {
      writeNdjson(res, {
        type: 'start',
        target: normalized,
        inputType,
        resolvedIp,
        addressFamily,
        protocol,
        totalCount,
        timeoutSeconds: DEFAULT_TIMEOUT_SECONDS,
        startedAt: new Date().toISOString(),
      });

      const outcome = await runIcmpProbes(
        resolvedIp,
        addressFamily,
        totalCount,
        controller.signal,
        (reply) => {
          replies.push(reply);
          writeNdjson(res, {
            type: 'reply',
            reply,
          });
        }
      );

      if (outcome.cancelled) {
        return;
      }

      if (outcome.fatalCode) {
        writeNdjson(res, {
          type: 'error',
          errorCode: outcome.fatalCode,
          message: outcome.fatalMessage ?? 'The ping test could not be completed.',
          guidance: outcome.fatalGuidance,
          target: normalized,
          resolvedIp,
        });
        res.end();
        return;
      }

      if (!controller.signal.aborted) {
        const packets = calculatePacketStats(replies);
        const latency = calculateLatencyStats(replies);
        const interpretation = interpretPingResult(normalized, packets, latency);

        writeNdjson(res, {
          type: 'complete',
          result: {
            target: normalized,
            inputType,
            resolvedIp,
            addressFamily,
            protocol,
            status: interpretation.status,
            label: interpretation.label,
            summary: interpretation.summary,
            guidance: interpretation.guidance,
            packets,
            latency,
            replies,
            completedAt: new Date().toISOString(),
          },
        });
      }
    } finally {
      activeClients.delete(clientKey);
      globalActiveTests = Math.max(0, globalActiveTests - 1);
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Basic Mobile Ping Tool server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
