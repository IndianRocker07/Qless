import { generateSlots } from '../../usecases/slots';
import type { JobData } from '../names';

export async function slotsGenerate(data: JobData<'slots.generate'>): Promise<void> {
  await generateSlots(data?.serviceId);
}
