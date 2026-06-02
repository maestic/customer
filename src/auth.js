// 인증/세션 유틸 - node:crypto 기반 (외부 라이브러리 없음)
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';

const SESSION_TTL_HOURS = 12;

export function hashSecret(secret, salt = randomBytes(16).toString('hex')) {
  const hash = scryptSync(String(secret), salt, 64).toString('hex');
  return { hash, salt };
}

export function verifySecret(secret, salt, expectedHash) {
  const { hash } = hashSecret(secret, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createSession(subjectType, subjectId) {
  const token = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString();
  db.prepare(
    'INSERT INTO sessions (token, subject_type, subject_id, expires_at) VALUES (?, ?, ?, ?)'
  ).run(token, subjectType, subjectId, expires);
  return token;
}

export function getSession(token) {
  if (!token) return null;
  const row = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return row;
}

export function destroySession(token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

// PIN은 정확히 4자리 숫자
export function isValidPin(pin) {
  return /^\d{4}$/.test(String(pin || ''));
}
