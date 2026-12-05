import { z } from 'zod';
import { StaffRole, CounterStatus } from '../enums';
import { MinionPermissions } from '../config';
import { Uuid } from './common';

export const Me = z.object({
  id: Uuid,
  phone: z.string(),
  name: z.string().nullable(),
  staffMemberships: z.array(z.object({ branchId: Uuid, branchName: z.string(), role: StaffRole })),
});
export type Me = z.infer<typeof Me>;

export const UpdateMeBody = z.object({ name: z.string().trim().min(1).max(80) });
export type UpdateMeBody = z.infer<typeof UpdateMeBody>;

export const StaffMe = z.object({
  memberships: z.array(
    z.object({
      staffId: Uuid,
      branch: z.object({ id: Uuid, name: z.string(), slug: z.string() }),
      role: StaffRole,
      permissions: MinionPermissions,
      counters: z.array(z.object({ id: Uuid, name: z.string(), status: CounterStatus })),
    }),
  ),
});
export type StaffMe = z.infer<typeof StaffMe>;

export const PushSubscriptionBody = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});
export type PushSubscriptionBody = z.infer<typeof PushSubscriptionBody>;

export const DeletePushSubscriptionBody = z.object({ endpoint: z.string().url() });
export type DeletePushSubscriptionBody = z.infer<typeof DeletePushSubscriptionBody>;
