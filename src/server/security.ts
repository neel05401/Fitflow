import crypto from 'node:crypto';
import type { SessionUser } from '../shared/types';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const envSecret = process.env.FITFLOW_SESSION_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

interface TokenPayload {
  user: SessionUser;
  exp: number;
}

export function signSessionToken(user: SessionUser): string {
  const payload: TokenPayload = {
    user,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): SessionUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.user || Date.now() > parsed.exp) return null;
    return parsed.user;
  } catch {
    return null;
  }
}

/**
 * Generates a rotating 60-second QR verification token so remote check-ins cannot reuse old codes.
 */
export function generateRotatingQrToken(stepOffset = 0): { code: string; expiresInSeconds: number } {
  const nowSec = Math.floor(Date.now() / 1000);
  const windowStep = Math.floor(nowSec / 60) + stepOffset;
  const hmac = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`fitflow-qr-${windowStep}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  const expiresInSeconds = 60 - (nowSec % 60);
  return {
    code: `FF-${hmac}`,
    expiresInSeconds,
  };
}

export function verifyQrCheckInCode(submittedCode: string, staticFallbackCode: string): boolean {
  const cleaned = submittedCode.trim().toUpperCase();
  if (!cleaned) return false;
  if (staticFallbackCode && cleaned === staticFallbackCode.trim().toUpperCase()) {
    return true;
  }
  const current = generateRotatingQrToken(0).code;
  const previous = generateRotatingQrToken(-1).code; // 60s grace window at rotation boundary
  return cleaned === current || cleaned === previous;
}
