import { AppError } from './response';

export const PBKDF2_ITERATIONS = 100_000;
export const CURRENT_KEY_VERSION = 1;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64.trim());
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(byteLength = 32): string {
  const bytes = new Uint8Array(new ArrayBuffer(byteLength));
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(encoder.encode(input)));
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(password)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') {
    return false;
  }
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > PBKDF2_ITERATIONS) {
    return false;
  }

  let salt: Uint8Array;
  let expected: Uint8Array;
  try {
    salt = base64ToBytes(parts[2]);
    expected = base64ToBytes(parts[3]);
  } catch {
    return false;
  }

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(password)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    expected.byteLength * 8,
  );
  return timingSafeEqual(new Uint8Array(bits), expected);
}

async function importMasterKey(
  masterKeyBase64: string,
  usage: Array<'encrypt' | 'decrypt'>,
): Promise<CryptoKey> {
  if (!masterKeyBase64) {
    throw new AppError(500, 'MISSING_MASTER_KEY', '服务端未配置 MASTER_ENCRYPTION_KEY');
  }
  let keyBytes: Uint8Array;
  try {
    keyBytes = base64ToBytes(masterKeyBase64);
  } catch {
    throw new AppError(500, 'INVALID_MASTER_KEY', 'MASTER_ENCRYPTION_KEY 不是合法 Base64');
  }
  if (keyBytes.byteLength !== 32) {
    throw new AppError(500, 'INVALID_MASTER_KEY', 'MASTER_ENCRYPTION_KEY 必须为 32 字节');
  }
  return crypto.subtle.importKey('raw', toArrayBuffer(keyBytes), { name: 'AES-GCM' }, false, usage);
}

export async function encryptField(
  plaintext: string,
  aad: string,
  masterKeyBase64: string,
): Promise<string> {
  const key = await importMasterKey(masterKeyBase64, ['encrypt']);
  const iv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(iv);
  const cipherBuf = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(encoder.encode(aad)),
      tagLength: 128,
    },
    key,
    toArrayBuffer(encoder.encode(plaintext)),
  );
  return `v${CURRENT_KEY_VERSION}:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

export async function decryptField(
  packed: string,
  aad: string,
  masterKeyBase64: string,
): Promise<string> {
  if (!packed) {
    return '';
  }
  const parts = packed.split(':');
  if (parts.length !== 3 || !parts[0].startsWith('v')) {
    throw new AppError(500, 'DECRYPT_FAILED', '密文格式异常');
  }
  const key = await importMasterKey(masterKeyBase64, ['decrypt']);
  try {
    const iv = base64ToBytes(parts[1]);
    const cipherBytes = base64ToBytes(parts[2]);
    const plainBuf = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(encoder.encode(aad)),
        tagLength: 128,
      },
      key,
      toArrayBuffer(cipherBytes),
    );
    return decoder.decode(plainBuf);
  } catch {
    throw new AppError(500, 'DECRYPT_FAILED', '密文解密失败，请检查主密钥是否匹配');
  }
}

export async function encryptRawPayload(
  plaintext: string,
  aad: string,
  masterKeyBase64: string,
): Promise<{ iv: string; ciphertext: string }> {
  const key = await importMasterKey(masterKeyBase64, ['encrypt']);
  const iv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(iv);
  const cipherBuf = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(encoder.encode(aad)),
      tagLength: 128,
    },
    key,
    toArrayBuffer(encoder.encode(plaintext)),
  );
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptRawPayload(
  ivBase64: string,
  ciphertextBase64: string,
  aad: string,
  masterKeyBase64: string,
): Promise<string> {
  const key = await importMasterKey(masterKeyBase64, ['decrypt']);
  try {
    const plainBuf = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(base64ToBytes(ivBase64)),
        additionalData: toArrayBuffer(encoder.encode(aad)),
        tagLength: 128,
      },
      key,
      toArrayBuffer(base64ToBytes(ciphertextBase64)),
    );
    return decoder.decode(plainBuf);
  } catch {
    throw new AppError(400, 'BACKUP_DECRYPT_FAILED', '备份解密失败：主密钥不匹配或文件已损坏');
  }
}
