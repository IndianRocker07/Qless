import { SignJWT } from 'jose';

export const TEST_JWT_SECRET = 'test-jwt-secret-test-jwt-secret-1234567890';

/** Mint a Supabase-like HS256 access token. `phone` may be given with or without '+'. */
export async function mintToken(opts: { sub: string; phone: string; expiresIn?: string }): Promise<string> {
  return new SignJWT({ phone: opts.phone.replace(/^\+/, ''), role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(opts.sub)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime(opts.expiresIn ?? '1h')
    .sign(new TextEncoder().encode(TEST_JWT_SECRET));
}

export const bearer = (token: string): Record<string, string> => ({ Authorization: `Bearer ${token}` });
