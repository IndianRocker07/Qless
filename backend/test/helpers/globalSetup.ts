import { startTestPg, stopTestPg } from './pg';

export async function setup(): Promise<void> {
  await startTestPg();
}
export async function teardown(): Promise<void> {
  await stopTestPg();
}
