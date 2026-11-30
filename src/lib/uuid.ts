/**
 * Deterministic UUID v5 generation based on RFC 4122.
 * Pure TypeScript implementation without external dependencies.
 */

// Fixed namespace UUID for Notely / The Second Brain library topics
const NOTELY_NAMESPACE = '7b4e859e-e8b2-4d2a-b673-9a4891b292c2';

function parseUuidToBytes(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, '');
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function stringToUtf8Bytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  // Fallback for UTF-8 encoding
  const utf8: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let charcode = str.charCodeAt(i);
    if (charcode < 0x80) utf8.push(charcode);
    else if (charcode < 0x800) {
      utf8.push(0xc0 | (charcode >> 6), 0x80 | (charcode & 0x3f));
    } else if (charcode < 0xd800 || charcode >= 0xe000) {
      utf8.push(0xe0 | (charcode >> 12), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f));
    } else {
      i++;
      charcode = 0x10000 + (((charcode & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
      utf8.push(
        0xf0 | (charcode >> 18),
        0x80 | ((charcode >> 12) & 0x3f),
        0x80 | ((charcode >> 6) & 0x3f),
        0x80 | (charcode & 0x3f)
      );
    }
  }
  return new Uint8Array(utf8);
}

/**
 * Standard SHA-1 implementation (synchronous).
 */
function sha1(data: Uint8Array): Uint8Array {
  const dataLen = data.length;
  const bitLen = dataLen * 8;
  const newLen = (((dataLen + 8) >> 6) + 1) << 4;
  const words = new Int32Array(newLen);

  for (let i = 0; i < dataLen; i++) {
    words[i >> 2] |= data[i] << (24 - (i % 4) * 8);
  }
  words[dataLen >> 2] |= 0x80 << (24 - (dataLen % 4) * 8);
  words[newLen - 1] = bitLen;

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const w = new Int32Array(80);

  for (let i = 0; i < newLen; i += 16) {
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let t = 0; t < 80; t++) {
      if (t < 16) {
        w[t] = words[i + t];
      } else {
        const num = w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16];
        w[t] = (num << 1) | (num >>> 31);
      }

      let f: number;
      let k: number;

      if (t < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (t < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (t < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }

      const temp = (((a << 5) | (a >>> 27)) + f + e + k + w[t]) | 0;
      e = d;
      d = c;
      c = (b << 30) | (b >>> 2);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  const result = new Uint8Array(20);
  const hashes = [h0, h1, h2, h3, h4];
  for (let i = 0; i < 5; i++) {
    result[i * 4] = (hashes[i] >>> 24) & 0xff;
    result[i * 4 + 1] = (hashes[i] >>> 16) & 0xff;
    result[i * 4 + 2] = (hashes[i] >>> 8) & 0xff;
    result[i * 4 + 3] = hashes[i] & 0xff;
  }
  return result;
}

/**
 * Generates a deterministic RFC 4122 UUID v5 for a given string (e.g., a note slug).
 */
export function slugToUUID(slug: string, namespace = NOTELY_NAMESPACE): string {
  const nsBytes = parseUuidToBytes(namespace);
  const nameBytes = stringToUtf8Bytes(slug);

  const combined = new Uint8Array(nsBytes.length + nameBytes.length);
  combined.set(nsBytes, 0);
  combined.set(nameBytes, nsBytes.length);

  const digest = sha1(combined);

  // Set version to 5 (0b0101 in upper 4 bits of octet 6)
  digest[6] = (digest[6] & 0x0f) | 0x50;
  // Set variant to RFC 4122 (0b10 in upper 2 bits of octet 8)
  digest[8] = (digest[8] & 0x3f) | 0x80;

  const hex: string[] = [];
  for (let i = 0; i < 16; i++) {
    hex.push(digest[i].toString(16).padStart(2, '0'));
  }

  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}

/**
 * Generates a random v4 UUID for user-created notes.
 */
export function generateRandomUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Standard v4 fallback if crypto.randomUUID is unavailable
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
