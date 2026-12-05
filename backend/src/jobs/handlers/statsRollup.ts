import { rollupStats } from '../../usecases/stats';

export async function statsRollup(): Promise<void> {
  await rollupStats({ fromHoursAgo: 2 });
}
