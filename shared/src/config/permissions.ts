import { z } from 'zod';

export const MinionPermissions = z.object({
  canChooseService: z.boolean(),
  canCallOutOfOrder: z.boolean(),
  canTransfer: z.boolean(),
  canCheckIn: z.boolean(),
  canPauseCounter: z.boolean(),
});
export type MinionPermissions = z.infer<typeof MinionPermissions>;

export const DEFAULT_MINION_PERMISSIONS: MinionPermissions = {
  canChooseService: false,
  canCallOutOfOrder: false,
  canTransfer: false,
  canCheckIn: true,
  canPauseCounter: true,
};

export const ADMIN_PERMISSIONS: MinionPermissions = {
  canChooseService: true,
  canCallOutOfOrder: true,
  canTransfer: true,
  canCheckIn: true,
  canPauseCounter: true,
};
