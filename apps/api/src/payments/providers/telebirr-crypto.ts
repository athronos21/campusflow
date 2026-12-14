import * as crypto from 'crypto';

/**
 * Telebirr (Ethio Telecom) merchant signatures use RSA-SHA256 over a
 * canonical, alphabetically sorted `k=v&k=v` string.
 *
 * NOTE: the exact canonicalization rules and field names must be confirmed
 * against the signed merchant integration document. Everything that depends on
 * that document is isolated here and in `telebirr-h5.provider.ts` so it can be
 * adjusted in one place.
 */
export function buildCanonicalString(params: Record<string, unknown>): string {
  return Object.keys(params)
    .filter((key) => key !== 'sign' && key !== 'sign_type')
    .filter((key) => {
      const value = params[key];
      return value !== undefined && value !== null && String(value) !== '';
    })
    .sort()
    .map((key) => `${key}=${String(params[key])}`)
    .join('&');
}

/** Sign a canonical string with the merchant private key (base64 signature). */
export function signWithPrivateKey(canonical: string, privateKeyPem: string): string {
  return crypto
    .sign('RSA-SHA256', Buffer.from(canonical, 'utf8'), privateKeyPem)
    .toString('base64');
}

/**
 * Verify a base64 signature with Telebirr's public key.
 * Returns false (never throws) on malformed keys or signatures.
 */
export function verifyWithPublicKey(
  canonical: string,
  signature: string,
  publicKeyPem: string,
): boolean {
  if (!canonical || !signature || !publicKeyPem) return false;
  try {
    return crypto.verify(
      'RSA-SHA256',
      Buffer.from(canonical, 'utf8'),
      publicKeyPem,
      Buffer.from(signature, 'base64'),
    );
  } catch {
    return false;
  }
}