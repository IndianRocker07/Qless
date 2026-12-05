import { z } from 'zod';

export const Uuid = z.string().uuid();
export const IsoDateTime = z.string().datetime({ offset: true });
/** Branch-local date, `YYYY-MM-DD`. */
export const LocalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
export const E164Phone = z.string().regex(/^\+[1-9]\d{6,14}$/, 'Expected E.164 phone');

/** Geofence input sent with join / book / check-in (SPEC §7.11). */
export const LocationInput = z.union([
  z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0) }),
  z.object({ unavailable: z.literal(true), reason: z.enum(['denied', 'timeout', 'unsupported']) }),
]);
export type LocationInput = z.infer<typeof LocationInput>;

/** `{ items }` list envelope. */
export const listOf = <T extends z.ZodTypeAny>(item: T) => z.object({ items: z.array(item) });

/** Expected-version body shared by ticket mutations. */
export const ExpectedVersionBody = z.object({ expectedVersion: z.number().int().min(0).optional() });
export type ExpectedVersionBody = z.infer<typeof ExpectedVersionBody>;

export const IdParams = z.object({ id: Uuid });
export type IdParams = z.infer<typeof IdParams>;
