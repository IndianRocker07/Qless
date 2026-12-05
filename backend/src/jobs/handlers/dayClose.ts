import { closeDay } from '../../usecases/dayClose';

export async function dayClose(): Promise<void> {
  await closeDay();
}
