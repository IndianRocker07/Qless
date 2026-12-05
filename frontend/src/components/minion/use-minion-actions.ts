'use client';

import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { MinionConsole } from '@qless/shared';
import { api } from '@/lib/api';
import { errorCode, errorMessage } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';
import { useToast } from '@/components/ui/toast';
import { vibrate } from './utils';

export type MinionAction =
  | 'next'
  | 'complete'
  | 'skip'
  | 'recall'
  | 'transfer'
  | 'callSpecific'
  | 'pause'
  | 'resume'
  | 'close'
  | 'open'
  | 'checkIn';

/**
 * All console mutations in one place. Every successful action swaps the
 * cached console directly so the panel updates instantly (no skeleton flash).
 */
export function useMinionActions(counterId: string) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [pending, setPending] = useState<MinionAction | null>(null);
  const busy = useRef(false);

  const getConsole = useCallback(
    () => queryClient.getQueryData<MinionConsole>(queryKeys.console(counterId)),
    [queryClient, counterId],
  );

  const setConsole = useCallback(
    async (next: MinionConsole) => {
      // An older in-flight refetch (poll / realtime) must not overwrite the fresher action result.
      await queryClient.cancelQueries({ queryKey: queryKeys.console(counterId) });
      queryClient.setQueryData(queryKeys.console(counterId), next);
    },
    [queryClient, counterId],
  );

  const run = useCallback(
    async (action: MinionAction, fn: () => Promise<void>): Promise<boolean> => {
      if (busy.current) return false;
      busy.current = true;
      setPending(action);
      try {
        await fn();
        return true;
      } catch (err) {
        if (errorCode(err) === 'VERSION_CONFLICT') {
          void queryClient.invalidateQueries({ queryKey: queryKeys.console(counterId) });
        }
        toast({ title: 'That didn’t work', description: errorMessage(err), tone: 'error' });
        return false;
      } finally {
        busy.current = false;
        setPending(null);
      }
    },
    [counterId, queryClient, toast],
  );

  const callNext = useCallback(
    (serviceId?: string) =>
      run('next', async () => {
        const current = getConsole();
        const result = await api.callNext({
          params: { counterId },
          body: {
            expectedCurrentTicketId: current?.current?.id ?? null,
            ...(serviceId ? { serviceId } : {}),
          },
        });
        await setConsole(result.console);
        if (result.outcome === 'called' && result.called) {
          vibrate(40);
          toast({ title: `Called ${result.called.tokenLabel}`, description: result.called.name, tone: 'success' });
        } else if (result.outcome === 'empty') {
          toast({ title: 'Queue is empty', description: 'No one is waiting right now.' });
        }
        // 'stale' is expected: silently swap in the returned console.
      }),
    [counterId, getConsole, run, setConsole, toast],
  );

  const complete = useCallback(
    () =>
      run('complete', async () => {
        const current = getConsole()?.current;
        if (!current) return;
        const result = await api.completeTicket({ params: { id: current.id } });
        await setConsole(result.console);
        toast({ title: `Completed ${current.tokenLabel}`, description: current.name, tone: 'success' });
      }),
    [getConsole, run, setConsole, toast],
  );

  const skip = useCallback(
    () =>
      run('skip', async () => {
        const current = getConsole()?.current;
        if (!current) return;
        const result = await api.skipTicket({ params: { id: current.id } });
        await setConsole(result.console);
        toast({ title: `Skipped ${current.tokenLabel}`, description: 'No-show policy applied.' });
      }),
    [getConsole, run, setConsole, toast],
  );

  const recall = useCallback(
    () =>
      run('recall', async () => {
        const current = getConsole()?.current;
        if (!current) return;
        const result = await api.recallTicket({ params: { id: current.id } });
        await setConsole(result.console);
        toast({ title: `Recalled ${current.tokenLabel}`, description: 'The customer has been notified again.' });
      }),
    [getConsole, run, setConsole, toast],
  );

  const transfer = useCallback(
    (toServiceId: string) =>
      run('transfer', async () => {
        const consoleData = getConsole();
        const current = consoleData?.current;
        if (!current) return;
        const targetName = consoleData?.services.find((s) => s.id === toServiceId)?.name ?? 'another service';
        const result = await api.transferTicket({ params: { id: current.id }, body: { toServiceId } });
        await setConsole(result.console);
        toast({ title: `Transferred ${current.tokenLabel}`, description: targetName, tone: 'success' });
      }),
    [getConsole, run, setConsole, toast],
  );

  const callSpecific = useCallback(
    (ticketId: string) =>
      run('callSpecific', async () => {
        const current = getConsole();
        const result = await api.callSpecific({
          params: { counterId, ticketId },
          body: { expectedCurrentTicketId: current?.current?.id ?? null },
        });
        await setConsole(result.console);
        if (result.outcome === 'called' && result.called) {
          vibrate(40);
          toast({ title: `Called ${result.called.tokenLabel}`, description: result.called.name, tone: 'success' });
        } else if (result.outcome === 'empty') {
          toast({ title: 'Queue is empty', description: 'No one is waiting right now.' });
        }
      }),
    [counterId, getConsole, run, setConsole, toast],
  );

  const pause = useCallback(
    () =>
      run('pause', async () => {
        const next = await api.pauseCounter({ params: { counterId } });
        await setConsole(next);
        toast({ title: 'Counter paused', description: 'Calls are on hold until you resume.' });
      }),
    [counterId, run, setConsole, toast],
  );

  const resume = useCallback(
    () =>
      run('resume', async () => {
        const next = await api.resumeCounter({ params: { counterId } });
        await setConsole(next);
        toast({ title: 'Counter resumed', description: 'You can call the queue again.', tone: 'success' });
      }),
    [counterId, run, setConsole, toast],
  );

  const open = useCallback(
    () =>
      run('open', async () => {
        const next = await api.openCounter({ params: { counterId }, body: { force: false } });
        await setConsole(next);
        await queryClient.invalidateQueries({ queryKey: queryKeys.console(counterId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.staffMe });
        toast({ title: 'Counter open', description: 'You are ready to call the next person.', tone: 'success' });
      }),
    [counterId, queryClient, run, setConsole, toast],
  );

  const close = useCallback(
    () =>
      run('close', async () => {
        await api.closeCounter({ params: { counterId } });
        await queryClient.invalidateQueries({ queryKey: queryKeys.staffMe });
        queryClient.removeQueries({ queryKey: queryKeys.console(counterId) });
        toast({ title: 'Counter closed' });
      }),
    [counterId, queryClient, run, toast],
  );

  const checkIn = useCallback(
    (ticketId: string) =>
      run('checkIn', async () => {
        const result = await api.staffCheckIn({ params: { id: ticketId } });
        toast({ title: `Checked in ${result.ticket.tokenLabel}`, description: result.ticket.name, tone: 'success' });
        await queryClient.invalidateQueries({ queryKey: queryKeys.console(counterId) });
        await queryClient.invalidateQueries({ queryKey: ['minion', 'search'] });
      }),
    [counterId, queryClient, run, toast],
  );

  return {
    pending,
    callNext,
    complete,
    skip,
    recall,
    transfer,
    callSpecific,
    pause,
    resume,
    open,
    close,
    checkIn,
  };
}
