/**
 * Automated verification suite covering specification test cases (TC-001 to TC-010)
 * plus input sanitization and IP restriction safeguards.
 *
 * NOTE: Simulated packet arrays are used exclusively inside these automated tests
 * to verify mathematical packet-loss and latency formulas (TC-007 and TC-008).
 */

import assert from 'node:assert/strict';
import {
  buildErrorResult,
  calculateLatencyStats,
  calculatePacketStats,
  formatMs,
  formatPercent,
  interpretPingResult,
  parseIputilsReply,
  parseWindowsPingReply,
  parseWindowsPingReplyLines,
  validateTarget,
  type PingReply,
} from '../src/lib/pingCore.ts';
import { isRestrictedHostname, isRestrictedIp } from '../src/lib/ipPolicy.ts';

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; error?: string }> = [];

function runCase(name: string, fn: () => void) {
  try {
    fn();
    results.push({ name, status: 'PASS' });
  } catch (err: unknown) {
    results.push({
      name,
      status: 'FAIL',
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

runCase('TC-001: Valid IPv4 address (8.8.8.8) with surrounding whitespace trimmed', () => {
  const res = validateTarget('  8.8.8.8  ');
  assert.deepEqual(res, { valid: true, normalized: '8.8.8.8', inputType: 'ipv4' });
});

runCase('TC-002: Valid hostname (google.com) normalized to lowercase', () => {
  const res = validateTarget('  Google.COM ');
  assert.deepEqual(res, { valid: true, normalized: 'google.com', inputType: 'hostname' });
});

runCase('TC-003: Empty or whitespace-only input rejected', () => {
  const empty = validateTarget('');
  assert.equal(empty.valid, false);
  if (!empty.valid) assert.equal(empty.error, 'Please enter an IP address or hostname.');

  const spaces = validateTarget('    ');
  assert.equal(spaces.valid, false);
});

runCase('TC-004: Invalid IPv4 addresses rejected (999.999.999.999, leading zero, short)', () => {
  for (const badIp of ['999.999.999.999', '256.1.1.1', '08.8.8.8', '1.2.3', '1.2.3.4.5', '1..2.3']) {
    const res = validateTarget(badIp);
    assert.equal(res.valid, false, `Expected ${badIp} to be rejected`);
    if (!res.valid) assert.equal(res.error, 'The IP address entered is invalid.');
  }
});

runCase('Security: Shell injection, flags, URLs, and spaces rejected', () => {
  for (const unsafe of [
    '8.8.8.8; ls -la',
    'google.com && whoami',
    '$(id)',
    '-c 100 8.8.8.8',
    'https://google.com',
    'google.com/path',
    'google.com:80',
    'invalid host.com',
    'bad_host.com',
  ]) {
    const res = validateTarget(unsafe);
    assert.equal(res.valid, false, `Expected unsafe input "${unsafe}" to be rejected`);
  }
});

runCase('Security: Restricted private, loopback, metadata, and internal destinations blocked', () => {
  for (const blockedIp of [
    '127.0.0.1',
    '10.0.0.1',
    '172.16.5.4',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    'fe80::1',
    'fc00::1',
    '::ffff:169.254.169.254',
    '::ffff:127.0.0.1',
  ]) {
    assert.equal(isRestrictedIp(blockedIp), true, `Expected IP ${blockedIp} to be blocked`);
  }

  for (const allowedIp of ['8.8.8.8', '1.1.1.1', '192.0.2.1', '2606:4700:4700::1111']) {
    assert.equal(isRestrictedIp(allowedIp), false, `Expected public IP ${allowedIp} to be allowed`);
  }

  assert.equal(isRestrictedHostname('localhost'), true);
  assert.equal(isRestrictedHostname('metadata.google.internal'), true);
  assert.equal(isRestrictedHostname('printer.local'), true);
  assert.equal(isRestrictedHostname('google.com'), false);
});

runCase('TC-005: iputils Echo Reply parsing for IPv4 and IPv6 output', () => {
  const ipv4Out = 'PING 8.8.8.8 (8.8.8.8) 56(84) bytes of data.\n64 bytes from 8.8.8.8: icmp_seq=1 ttl=120 time=1.70 ms\n';
  const r1 = parseIputilsReply(ipv4Out, 1);
  assert.ok(r1);
  assert.equal(r1.status, 'reply');
  assert.equal(r1.rttMs, 1.7);
  assert.equal(r1.ttl, 120);
  assert.equal(r1.bytes, 64);

  const ipv6Out = '64 bytes from 2a00:1450:4009:c15::8b: icmp_seq=2 ttl=118 time=1.32 ms\n';
  const r2 = parseIputilsReply(ipv6Out, 2);
  assert.ok(r2);
  assert.equal(r2.rttMs, 1.32);

  const noReply = parseIputilsReply('PING 192.0.2.1 (192.0.2.1) 56(84) bytes of data.\n', 1);
  assert.equal(noReply, null);
});

runCase('Windows ping reply parsing extracts metrics and ignores timeouts', () => {
  const output = 'Pinging 8.8.8.8 with 32 bytes of data:\r\nReply from 8.8.8.8: bytes=32 time=17ms TTL=118\r\n';
  const reply = parseWindowsPingReply(output, 1);
  assert.deepEqual(reply, {
    sequence: 1,
    status: 'reply',
    rttMs: 17,
    ttl: 118,
    bytes: 32,
    message: 'Reply received',
  });

  const fastReply = parseWindowsPingReply('Reply from 8.8.8.8: bytes=32 time<1ms TTL=118\r\n', 2);
  assert.equal(fastReply?.rttMs, 1);
  assert.equal(parseWindowsPingReply('Request timed out.\r\n', 1), null);
});

runCase('Windows ping batch parsing preserves replies and timeout sequence numbers', () => {
  const replies = parseWindowsPingReplyLines(
    [
      'Pinging 8.8.8.8 with 32 bytes of data:',
      'Reply from 8.8.8.8: bytes=32 time=17ms TTL=118',
      'Request timed out.',
      'Reply from 8.8.8.8: bytes=32 time<1ms TTL=118',
      'Request timed out.',
      '',
    ].join('\r\n')
  );

  assert.deepEqual(
    replies.map(({ sequence, status }) => ({ sequence, status })),
    [
      { sequence: 1, status: 'reply' },
      { sequence: 2, status: 'timeout' },
      { sequence: 3, status: 'reply' },
      { sequence: 4, status: 'timeout' },
    ]
  );
  assert.equal(replies[0].rttMs, 17);
  assert.equal(replies[2].rttMs, 1);
});

runCase('TC-006: Unresponsive destination reports No response with firewall caveat', () => {
  const timeouts: PingReply[] = [1, 2, 3, 4].map((sequence) => ({
    sequence,
    status: 'timeout',
    rttMs: null,
    ttl: null,
    bytes: null,
    message: 'Request timed out',
  }));
  const packets = calculatePacketStats(timeouts);
  const latency = calculateLatencyStats(timeouts);
  const interpretation = interpretPingResult('192.0.2.1', packets, latency);

  assert.equal(packets.lossPercent, 100);
  assert.equal(latency.minMs, null);
  assert.equal(latency.avgMs, null);
  assert.equal(latency.maxMs, null);
  assert.equal(interpretation.status, 'no_response');
  assert.match(interpretation.guidance ?? '', /firewall|network policy/i);
  assert.match(interpretation.guidance ?? '', /does not confirm.*offline/i);
});

runCase('TC-007: Packet loss calculation (4 sent, 3 received, 1 lost = 25%) [simulated test data]', () => {
  const simulated: PingReply[] = [
    { sequence: 1, status: 'reply', rttMs: 12, ttl: 64, bytes: 64, message: 'Reply received' },
    { sequence: 2, status: 'reply', rttMs: 15, ttl: 64, bytes: 64, message: 'Reply received' },
    { sequence: 3, status: 'timeout', rttMs: null, ttl: null, bytes: null, message: 'Request timed out' },
    { sequence: 4, status: 'reply', rttMs: 18, ttl: 64, bytes: 64, message: 'Reply received' },
  ];
  const packets = calculatePacketStats(simulated);
  assert.equal(packets.sent, 4);
  assert.equal(packets.received, 3);
  assert.equal(packets.lost, 1);
  assert.equal(packets.lossPercent, 25);
  assert.equal(formatPercent(packets.lossPercent), '25%');

  const latency = calculateLatencyStats(simulated);
  const interpretation = interpretPingResult('8.8.8.8', packets, latency);
  assert.equal(interpretation.status, 'partial');
  assert.equal(interpretation.label, 'Partial response');
});

runCase('TC-008: Latency calculation (10, 20, 30, 40 ms -> min 10, max 40, avg 25) [simulated test data]', () => {
  const simulated: PingReply[] = [10, 20, 30, 40].map((rttMs, idx) => ({
    sequence: idx + 1,
    status: 'reply',
    rttMs,
    ttl: 64,
    bytes: 64,
    message: 'Reply received',
  }));
  const latency = calculateLatencyStats(simulated);
  assert.equal(latency.minMs, 10);
  assert.equal(latency.maxMs, 40);
  assert.equal(latency.avgMs, 25);
  assert.equal(formatMs(latency.minMs), '10 ms');
  assert.equal(formatMs(latency.maxMs), '40 ms');
  assert.equal(formatMs(latency.avgMs), '25 ms');

  const packets = calculatePacketStats(simulated);
  const interpretation = interpretPingResult('8.8.8.8', packets, latency);
  assert.equal(interpretation.status, 'success');
  assert.match(interpretation.summary, /25 ms/);
});

runCase('TC-010: Error result construction for unavailable network', () => {
  const errResult = buildErrorResult({
    target: '8.8.8.8',
    inputType: 'ipv4',
    errorCode: 'NETWORK_UNAVAILABLE',
    message: 'No network connection is available.',
    guidance: 'Turn on Wi-Fi or mobile data, then select Test Again.',
  });
  assert.equal(errResult.status, 'error');
  assert.equal(errResult.label, 'Error');
  assert.equal(errResult.packets.sent, 0);
  assert.equal(errResult.latency.avgMs, null);
});

let failed = 0;
for (const entry of results) {
  if (entry.status === 'PASS') {
    console.log(`PASS  ${entry.name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${entry.name}: ${entry.error}`);
  }
}

console.log(`\n${results.length - failed}/${results.length} tests passed.`);
if (failed > 0) {
  process.exit(1);
}
