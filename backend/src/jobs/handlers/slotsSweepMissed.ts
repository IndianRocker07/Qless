import { sweepMissed } from '../../usecases/slots';

export async function slotsSweepMissed(): Promise<void> {
  await sweepMissed();
}
