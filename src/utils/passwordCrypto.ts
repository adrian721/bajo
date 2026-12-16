const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0) {
    return new Uint8Array(0);
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    const byte = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) {
      return new Uint8Array(0);
    }
    out[i] = byte;
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function ensureCryptoSubtle(): SubtleCrypto {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('Browser tidak mendukung enkripsi Web Crypto API untuk password.');
  }
  return window.crypto.subtle;
}

async function derivePbkdf2Hex(password: string, saltBytes: Uint8Array): Promise<string> {
  const subtle = ensureCryptoSubtle();
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );

  const saltCopy = new Uint8Array(saltBytes.length);
  saltCopy.set(saltBytes);

  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy.buffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_BITS,
  );

  return bytesToHex(new Uint8Array(derivedBits));
}

export async function hashUserPassword(password: string): Promise<{
  passwordSalt: string;
  passwordHash: string;
}> {
  if (password.length < 6) {
    throw new Error('Password minimal 6 karakter.');
  }
  ensureCryptoSubtle();
  const saltBytes = new Uint8Array(SALT_BYTES);
  window.crypto.getRandomValues(saltBytes);
  const passwordSalt = bytesToHex(saltBytes);
  const passwordHash = await derivePbkdf2Hex(password, saltBytes);
  return { passwordSalt, passwordHash };
}

export async function verifyUserPassword(
  password: string,
  saltHex: string,
  expectedHashHex: string,
): Promise<boolean> {
  if (!password || !saltHex || !expectedHashHex) return false;
  const saltBytes = hexToBytes(saltHex);
  if (saltBytes.length !== SALT_BYTES) return false;
  const derivedHex = await derivePbkdf2Hex(password, saltBytes);
  return constantTimeEqual(derivedHex, expectedHashHex.trim().toLowerCase());
}
