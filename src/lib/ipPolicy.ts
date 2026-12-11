import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
]);

const BLOCKED_HOSTNAME_SUFFIXES = ['.localhost', '.local', '.internal'];

/**
 * Checks whether a normalized hostname targets a local or cloud-internal name.
 */
export function isRestrictedHostname(normalizedHostname: string): boolean {
  const lower = normalizedHostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(lower)) {
    return true;
  }
  return BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

function parseIpv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
      return null;
    }
    value = ((value << 8) | octet) >>> 0;
  }
  return value;
}

function inIpv4Cidr(ipInt: number, baseIp: string, prefixLength: number): boolean {
  const baseInt = parseIpv4ToInt(baseIp);
  if (baseInt === null) return false;
  const mask = prefixLength === 0 ? 0 : (~0 << (32 - prefixLength)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

const RESTRICTED_IPV4_CIDRS: ReadonlyArray<readonly [string, number]> = [
  ['0.0.0.0', 8],       // Unspecified / current network
  ['10.0.0.0', 8],      // Private network (RFC 1918)
  ['100.64.0.0', 10],   // Shared address space / CGNAT
  ['127.0.0.0', 8],     // Loopback
  ['169.254.0.0', 16],  // Link-local & cloud metadata endpoint
  ['172.16.0.0', 12],   // Private network (RFC 1918)
  ['192.168.0.0', 16],  // Private network (RFC 1918)
  ['224.0.0.0', 4],     // Multicast
  ['240.0.0.0', 4],     // Reserved / broadcast
];

/**
 * Checks whether a canonical IPv4 or IPv6 address falls within loopback,
 * private, link-local, metadata, multicast, or reserved ranges that must not
 * be probed from the hosted server runtime.
 */
export function isRestrictedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) {
    const ipInt = parseIpv4ToInt(ip);
    if (ipInt === null) return true;
    return RESTRICTED_IPV4_CIDRS.some(([base, prefix]) => inIpv4Cidr(ipInt, base, prefix));
  }

  if (family === 6) {
    const normalized = ip.toLowerCase();
    // Unspecified or loopback
    if (normalized === '::' || normalized === '::1') {
      return true;
    }

    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:169.254.169.254)
    const mappedMatch = normalized.match(/^::ffff:([0-9.]+)$/);
    if (mappedMatch) {
      return isRestrictedIp(mappedMatch[1]);
    }

    // Hex-encoded IPv4-mapped IPv6 (e.g. ::ffff:a9fe:a9fe)
    const mappedHexMatch = normalized.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHexMatch) {
      const hi = Number.parseInt(mappedHexMatch[1], 16);
      const lo = Number.parseInt(mappedHexMatch[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isRestrictedIp(dotted);
    }

    // Unique local addresses (fc00::/7)
    if (/^f[cd][0-9a-f]{2}:/.test(normalized)) {
      return true;
    }

    // Link-local unicast (fe80::/10)
    if (/^fe[89ab][0-9a-f]:/.test(normalized)) {
      return true;
    }

    // Multicast (ff00::/8)
    if (/^ff[0-9a-f]{2}:/.test(normalized)) {
      return true;
    }

    return false;
  }

  // Unrecognized address strings are always blocked.
  return true;
}
