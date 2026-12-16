import dns from 'dns/promises';
import net from 'net';
import zlib from 'zlib';

const MAX_COMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_DECOMPRESSED_BYTES = 120 * 1024 * 1024; // 120 MB
const FETCH_TIMEOUT_MS = 25000;
const MAX_REDIRECTS = 3;

function ipv4ToInt(ip: string): number {
  const [a = 0, b = 0, c = 0, d = 0] = ip.split('.').map((p) => Number(p));
  return (((a << 24) >>> 0) + (b << 16) + (c << 8) + d) >>> 0;
}

function isBlockedIPv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  const ranges: Array<[number, number]> = [
    [0x00000000, 0x00ffffff], // 0.0.0.0/8
    [0x0a000000, 0x0affffff], // 10.0.0.0/8 (Private)
    [0x64400000, 0x647fffff], // 100.64.0.0/10 (CGNAT)
    [0x7f000000, 0x7fffffff], // 127.0.0.0/8 (Loopback)
    [0xa9fe0000, 0xa9feffff], // 169.254.0.0/16 (Link-local / Cloud Metadata)
    [0xac100000, 0xac1fffff], // 172.16.0.0/12 (Private)
    [0xc0000000, 0xc00000ff], // 192.0.0.0/24
    [0xc0a80000, 0xc0a8ffff], // 192.168.0.0/16 (Private)
    [0xc6120000, 0xc613ffff], // 198.18.0.0/15
    [0xe0000000, 0xffffffff], // Multicast & Reserved
  ];
  return ranges.some(([start, end]) => n >= start && n <= end);
}

function isBlockedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) {
      return isBlockedIPv4(mapped);
    }
  }
  if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
    return true;
  }
  if (lower.startsWith('ff')) {
    return true; // multicast
  }
  return false;
}

function isBlockedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIPv4(ip);
  if (version === 6) return isBlockedIPv6(ip);
  return true;
}

async function assertSafeUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format. Provide a full http:// or https:// URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Local or internal hostnames are not permitted.');
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new Error('Private, loopback, or reserved IP addresses are not permitted.');
    }
    return parsed;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(`Could not resolve hostname: ${hostname}`);
  }

  if (!records || records.length === 0) {
    throw new Error(`No DNS records found for hostname: ${hostname}`);
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new Error('Resolved destination points to a private or restricted network.');
    }
  }

  return parsed;
}

async function readLimitedResponse(response: Response): Promise<Buffer> {
  const contentLength = response.headers.get('content-length');
  if (contentLength && Number(contentLength) > MAX_COMPRESSED_BYTES) {
    throw new Error('Remote EPG file exceeds the 50 MB download limit.');
  }

  if (!response.body) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > MAX_COMPRESSED_BYTES) {
      throw new Error('Remote EPG file exceeds the 50 MB download limit.');
    }
    return Buffer.from(ab);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_COMPRESSED_BYTES) {
        await reader.cancel();
        throw new Error('Remote EPG file exceeds the 50 MB download limit.');
      }
      chunks.push(value);
    }
  }

  return Buffer.concat(chunks);
}

export async function fetchEpgXmlFromUrl(rawUrl: string): Promise<string> {
  let currentUrl = await assertSafeUrl(rawUrl);
  let response: Response | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'EPG-Studio-XMLTV-Parser/1.0',
          Accept: 'application/xml, text/xml, application/gzip, application/x-gzip, */*',
        },
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Request timed out while downloading the EPG source.');
      }
      throw new Error(
        `Failed to fetch EPG source: ${err instanceof Error ? err.message : 'Network error'}`,
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error(`Redirect response (${response.status}) missing Location header.`);
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error('Too many redirects while fetching the EPG source.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = await assertSafeUrl(nextUrl);
      continue;
    }

    break;
  }

  if (!response || !response.ok) {
    throw new Error(
      `Remote server responded with HTTP ${response ? response.status : 'error'}.`,
    );
  }

  const rawBuffer = await readLimitedResponse(response);
  if (rawBuffer.length === 0) {
    throw new Error('Downloaded EPG file is empty.');
  }

  const isGzipMagic = rawBuffer.length >= 2 && rawBuffer[0] === 0x1f && rawBuffer[1] === 0x8b;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const isGzipType =
    contentType.includes('application/gzip') ||
    contentType.includes('application/x-gzip') ||
    currentUrl.pathname.toLowerCase().endsWith('.gz');

  if (isGzipMagic || (isGzipType && isGzipMagic)) {
    try {
      const decompressed = zlib.gunzipSync(rawBuffer, {
        maxOutputLength: MAX_DECOMPRESSED_BYTES,
      });
      return decompressed.toString('utf8');
    } catch {
      throw new Error('Failed to decompress .xml.gz payload (corrupt or oversized archive).');
    }
  }

  return rawBuffer.toString('utf8');
}
