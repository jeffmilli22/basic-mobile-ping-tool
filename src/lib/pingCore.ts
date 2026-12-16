/**
 * Core validation, statistics calculation, and plain-language interpretation
 * logic for Basic Mobile Ping Tool. Shared between the browser interface,
 * server ICMP runner, and automated verification suite.
 */

export const DEFAULT_PING_COUNT = 4;
export const DEFAULT_TIMEOUT_SECONDS = 2;
export const MAX_HOSTNAME_LENGTH = 253;

export type TargetInputType = 'ipv4' | 'hostname';

export type ValidationResult =
  | {
      valid: true;
      normalized: string;
      inputType: TargetInputType;
    }
  | {
      valid: false;
      error: string;
    };

export type ReplyStatus = 'reply' | 'timeout';

export interface PingReply {
  sequence: number;
  status: ReplyStatus;
  rttMs: number | null;
  ttl: number | null;
  bytes: number | null;
  message: string;
}

export interface PacketStats {
  sent: number;
  received: number;
  lost: number;
  lossPercent: number;
}

export interface LatencyStats {
  minMs: number | null;
  maxMs: number | null;
  avgMs: number | null;
}

export type PingStatus = 'success' | 'partial' | 'no_response' | 'error';

export type PingErrorCode =
  | 'INVALID_TARGET'
  | 'DNS_FAILED'
  | 'NETWORK_UNAVAILABLE'
  | 'ICMP_UNAVAILABLE'
  | 'RESTRICTED_TARGET'
  | 'RATE_LIMITED'
  | 'CONCURRENT_TEST'
  | 'CANCELLED'
  | 'INTERNAL_ERROR';

export interface ResultInterpretation {
  status: PingStatus;
  label: string;
  summary: string;
  guidance?: string;
}

export interface PingResult {
  target: string;
  inputType: TargetInputType | null;
  resolvedIp: string | null;
  addressFamily: 4 | 6 | null;
  protocol: 'ICMP' | 'ICMPv6';
  status: PingStatus;
  label: string;
  summary: string;
  guidance?: string;
  errorCode?: PingErrorCode;
  packets: PacketStats;
  latency: LatencyStats;
  replies: PingReply[];
  completedAt: string;
}

export type PingStreamEvent =
  | {
      type: 'start';
      target: string;
      inputType: TargetInputType;
      resolvedIp: string;
      addressFamily: 4 | 6;
      protocol: 'ICMP' | 'ICMPv6';
      totalCount: number;
      timeoutSeconds: number;
      startedAt: string;
    }
  | {
      type: 'reply';
      reply: PingReply;
    }
  | {
      type: 'complete';
      result: PingResult;
    }
  | {
      type: 'error';
      errorCode: PingErrorCode;
      message: string;
      guidance?: string;
      target: string;
      resolvedIp?: string | null;
    };

export interface IcmpCapability {
  available: boolean;
  protocol: string;
  defaultCount: number;
  timeoutSeconds: number;
  note: string;
}

const IPV4_LIKE_PATTERN = /^[0-9.]+$/;
const HOSTNAME_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const NUMERIC_LABEL_PATTERN = /^[0-9]+$/;

/**
 * Rounds numeric diagnostic metrics cleanly to at most one decimal place.
 */
export function roundMetric(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Formats a latency measurement in milliseconds for display.
 * Exact integers display without trailing decimals (e.g. "25 ms").
 */
export function formatMs(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  const rounded = value < 0.1 && value > 0 ? Math.round(value * 100) / 100 : roundMetric(value);
  return `${rounded} ms`;
}

/**
 * Formats packet loss percentage with clean precision (e.g. "0%", "25%").
 */
export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) {
    return '0%';
  }
  return `${roundMetric(value)}%`;
}

/**
 * Validates and normalizes an IPv4 address or hostname supplied by the user.
 * Rejects empty input, URL syntax, whitespace inside targets, leading dashes,
 * shell metacharacters, malformed IPv4 octets, and invalid hostname labels.
 */
export function validateTarget(rawInput: string): ValidationResult {
  if (typeof rawInput !== 'string') {
    return { valid: false, error: 'Please enter an IP address or hostname.' };
  }

  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: 'Please enter an IP address or hostname.' };
  }

  // Reject whitespace anywhere inside the destination or control characters.
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) {
    return { valid: false, error: 'Please enter a valid hostname without spaces.' };
  }

  // Reject URLs, paths, ports, or option flags rather than silently rewriting them.
  if (trimmed.includes('://') || trimmed.includes('/') || trimmed.includes(':') || trimmed.startsWith('-')) {
    return {
      valid: false,
      error: 'Enter only an IP address (such as 8.8.8.8) or hostname (such as google.com).',
    };
  }

  // Remove a single trailing FQDN dot if present (e.g. "google.com.")
  const candidate = trimmed.endsWith('.') && trimmed.length > 1 ? trimmed.slice(0, -1) : trimmed;
  const normalized = candidate.toLowerCase();

  // If the input contains only digits and dots, treat and validate strictly as IPv4.
  if (IPV4_LIKE_PATTERN.test(trimmed)) {
    const parts = trimmed.split('.');
    if (parts.length !== 4) {
      return { valid: false, error: 'The IP address entered is invalid.' };
    }

    for (const part of parts) {
      if (part.length === 0 || part.length > 3) {
        return { valid: false, error: 'The IP address entered is invalid.' };
      }
      if (part.length > 1 && part.startsWith('0')) {
        return { valid: false, error: 'The IP address entered is invalid.' };
      }
      const octet = Number(part);
      if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
        return { valid: false, error: 'The IP address entered is invalid.' };
      }
    }

    return {
      valid: true,
      normalized: trimmed,
      inputType: 'ipv4',
    };
  }

  if (normalized.length > MAX_HOSTNAME_LENGTH || normalized.includes('..') || normalized.startsWith('.')) {
    return { valid: false, error: 'Please enter a valid hostname.' };
  }

  const labels = normalized.split('.');
  // Allow "localhost" through syntax validation so policy handling can give an accurate message;
  // all other hostnames require at least two dot-separated labels.
  if (labels.length < 2 && normalized !== 'localhost') {
    return { valid: false, error: 'Please enter a valid hostname.' };
  }

  for (const label of labels) {
    if (!HOSTNAME_LABEL_PATTERN.test(label)) {
      return { valid: false, error: 'Please enter a valid hostname.' };
    }
  }

  // Top-level domain in a hostname cannot be purely numeric.
  const tld = labels[labels.length - 1];
  if (NUMERIC_LABEL_PATTERN.test(tld)) {
    return { valid: false, error: 'Please enter a valid hostname.' };
  }

  return {
    valid: true,
    normalized,
    inputType: 'hostname',
  };
}

/**
 * Calculates sent, received, lost packet counts and packet-loss percentage.
 */
export function calculatePacketStats(replies: readonly PingReply[]): PacketStats {
  const sent = replies.length;
  const received = replies.filter((r) => r.status === 'reply').length;
  const lost = Math.max(0, sent - received);
  const lossPercent = sent === 0 ? 0 : roundMetric((lost / sent) * 100);

  return {
    sent,
    received,
    lost,
    lossPercent,
  };
}

/**
 * Calculates minimum, maximum, and average round-trip latency in milliseconds
 * from successful ICMP replies.
 */
export function calculateLatencyStats(replies: readonly PingReply[]): LatencyStats {
  const times = replies
    .filter((r): r is PingReply & { rttMs: number } => r.status === 'reply' && r.rttMs !== null && Number.isFinite(r.rttMs) && r.rttMs >= 0)
    .map((r) => r.rttMs);

  if (times.length === 0) {
    return {
      minMs: null,
      maxMs: null,
      avgMs: null,
    };
  }

  let min = times[0];
  let max = times[0];
  let sum = 0;

  for (const time of times) {
    if (time < min) min = time;
    if (time > max) max = time;
    sum += time;
  }

  return {
    minMs: roundMetric(min),
    maxMs: roundMetric(max),
    avgMs: roundMetric(sum / times.length),
  };
}

/**
 * Produces clear, non-technical status descriptions suitable for general staff.
 * Never claims a destination is offline based solely on ping timeouts.
 */
export function interpretPingResult(
  target: string,
  packets: PacketStats,
  latency: LatencyStats
): ResultInterpretation {
  if (packets.sent === 0) {
    return {
      status: 'error',
      label: 'Error',
      summary: `The connection test for ${target} could not be completed.`,
      guidance: 'Check your network connection and select Test Again.',
    };
  }

  if (packets.received === packets.sent) {
    return {
      status: 'success',
      label: 'Successful',
      summary: `Your device successfully received responses from ${target}. The average response time was ${formatMs(latency.avgMs)}.`,
      guidance: 'All test packets were returned without loss.',
    };
  }

  if (packets.received > 0) {
    return {
      status: 'partial',
      label: 'Partial response',
      summary: `Some ping requests did not receive responses (${packets.received} of ${packets.sent} replied, ${formatPercent(packets.lossPercent)} loss). This may indicate network instability or filtering.`,
      guidance: `Average response time for replies received was ${formatMs(latency.avgMs)}. Try running the test again in a moment to compare.`,
    };
  }

  return {
    status: 'no_response',
    label: 'No response',
    summary: `No ping replies were received from ${target} after ${packets.sent} attempts.`,
    guidance:
      'A timeout does not confirm that the destination is offline. ICMP ping traffic may be blocked by a firewall or network policy.',
  };
}

/**
 * Helper to construct an Error PingResult object with consistent empty metrics.
 */
export function buildErrorResult(params: {
  target: string;
  inputType?: TargetInputType | null;
  resolvedIp?: string | null;
  errorCode: PingErrorCode;
  message: string;
  guidance?: string;
}): PingResult {
  return {
    target: params.target,
    inputType: params.inputType ?? null,
    resolvedIp: params.resolvedIp ?? null,
    addressFamily: null,
    protocol: 'ICMP',
    status: 'error',
    label: 'Error',
    summary: params.message,
    guidance: params.guidance,
    errorCode: params.errorCode,
    packets: { sent: 0, received: 0, lost: 0, lossPercent: 0 },
    latency: { minMs: null, maxMs: null, avgMs: null },
    replies: [],
    completedAt: new Date().toISOString(),
  };
}

/**
 * Parses a single iputils ping command output line to extract genuine ICMP Echo Reply metrics.
 */
export function parseIputilsReply(stdout: string, sequence: number): PingReply | null {
  const lines = stdout.split(/\r?\n/);
  for (const line of lines) {
    // Matches standard iputils IPv4/IPv6 echo reply output:
    // "64 bytes from 8.8.8.8: icmp_seq=1 ttl=120 time=1.70 ms"
    // "64 bytes from 2a00:1450:...: icmp_seq=1 ttl=118 time=1.32 ms"
    // "64 bytes from 8.8.8.8: icmp_seq=1 ttl=120 time<1 ms"
    const timeMatch = line.match(/time\s*([=<])\s*([0-9]+(?:\.[0-9]+)?)\s*ms/i);
    if (!timeMatch || !/icmp_seq=/i.test(line)) {
      continue;
    }

    const comparator = timeMatch[1];
    const parsedTime = Number.parseFloat(timeMatch[2]);
    if (!Number.isFinite(parsedTime) || parsedTime < 0) {
      continue;
    }

    const bytesMatch = line.match(/^(\d+)\s+bytes\s+from/i);
    const ttlMatch = line.match(/ttl=(\d+)/i);

    const rttMs = comparator === '<' ? Math.max(0.1, parsedTime) : parsedTime;
    return {
      sequence,
      status: 'reply',
      rttMs,
      ttl: ttlMatch ? Number.parseInt(ttlMatch[1], 10) : null,
      bytes: bytesMatch ? Number.parseInt(bytesMatch[1], 10) : null,
      message: comparator === '<' ? `Reply received (<${parsedTime} ms)` : 'Reply received',
    };
  }

  return null;
}

/**
 * Parses a single Windows ping reply, e.g.
 * "Reply from 8.8.8.8: bytes=32 time=12ms TTL=118".
 */
export function parseWindowsPingReply(stdout: string, sequence: number): PingReply | null {
  for (const line of stdout.split(/\r?\n/)) {
    if (!/^Reply from\s/i.test(line)) {
      continue;
    }

    const timeMatch = line.match(/\btime\s*([=<])?\s*(\d+)\s*ms\b/i);
    if (!timeMatch) {
      continue;
    }

    const parsedTime = Number.parseInt(timeMatch[2], 10);
    const comparator = timeMatch[1];
    const bytesMatch = line.match(/\bbytes[=:]\s*(\d+)/i);
    const ttlMatch = line.match(/\bTTL[=:]\s*(\d+)/i);
    return {
      sequence,
      status: 'reply',
      rttMs: comparator === '<' ? Math.max(0.1, parsedTime) : parsedTime,
      ttl: ttlMatch ? Number.parseInt(ttlMatch[1], 10) : null,
      bytes: bytesMatch ? Number.parseInt(bytesMatch[1], 10) : null,
      message: comparator === '<' ? `Reply received (<${parsedTime} ms)` : 'Reply received',
    };
  }

  return null;
}

/**
 * Parses the per-request result lines from one Windows ping process.
 */
export function parseWindowsPingReplyLines(stdout: string, firstSequence = 1): PingReply[] {
  const replies: PingReply[] = [];
  let sequence = firstSequence;

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^Reply from\s/i.test(line)) {
      replies.push(
        parseWindowsPingReply(line, sequence) ?? {
          sequence,
          status: 'timeout',
          rttMs: null,
          ttl: null,
          bytes: null,
          message: 'Request timed out',
        }
      );
      sequence += 1;
    } else if (/^Request timed out\./i.test(line)) {
      replies.push({
        sequence,
        status: 'timeout',
        rttMs: null,
        ttl: null,
        bytes: null,
        message: 'Request timed out',
      });
      sequence += 1;
    }
  }

  return replies;
}
