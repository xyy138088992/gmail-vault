import type { TotpCodeDTO } from '../../shared/types';
import { AppError } from './response';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_PERIOD = 30;
const TOTP_DIGITS = 6;

function decodeBase32(input: string): ArrayBuffer {
  const cleaned = input.replace(/[\s=-]+/g, '').toUpperCase();
  if (!cleaned) {
    throw new AppError(400, 'INVALID_TOTP_SECRET', '2FA 密钥为空');
  }

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) {
      throw new AppError(400, 'INVALID_TOTP_SECRET', '2FA 密钥包含非法 Base32 字符');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  const buf = new ArrayBuffer(output.length);
  new Uint8Array(buf).set(output);
  return buf;
}

export async function generateTotp(secret: string, nowMs = Date.now()): Promise<TotpCodeDTO> {
  const keyBuf = decodeBase32(secret);
  const epochSeconds = Math.floor(nowMs / 1000);
  const counter = Math.floor(epochSeconds / TOTP_PERIOD);
  const remainingSeconds = TOTP_PERIOD - (epochSeconds % TOTP_PERIOD);

  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  const high = Math.floor(counter / 0x1_0000_0000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);

  const hmacKey = await crypto.subtle.importKey(
    'raw',
    keyBuf,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, counterBuf));
  const offset = signature[signature.length - 1] & 0x0f;
  const binary =
    ((signature[offset] & 0x7f) << 24) |
    ((signature[offset + 1] & 0xff) << 16) |
    ((signature[offset + 2] & 0xff) << 8) |
    (signature[offset + 3] & 0xff);

  const code = String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
  return {
    code,
    remainingSeconds,
    period: TOTP_PERIOD,
  };
}
