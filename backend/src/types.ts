import type { MinionPermissions, StaffRole } from '@qless/shared';
import type { Logger } from './lib/logger';

export interface AuthUser {
  id: string;
  /** E.164 with leading '+' */
  phone: string;
  name: string | null;
}

export interface StaffCtx {
  id: string;
  branchId: string;
  role: StaffRole;
  /** Admins get ADMIN_PERMISSIONS (all true). */
  permissions: MinionPermissions;
  userId: string;
  name: string;
}

export interface AppVariables {
  requestId: string;
  log: Logger;
  user?: AuthUser;
  staff?: StaffCtx;
  branchId?: string;
}

export type AppEnv = { Variables: AppVariables };
