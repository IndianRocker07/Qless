'use client';

import { useEffect, useRef } from 'react';
import { RT_EVENTS, branchTopic, ticketTopic } from '@qless/shared';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { realtimeEnabled, supabase } from './supabase';

const POLL_MS = 20_000;

/** Refetch on any branch signal; falls back to polling when realtime is off. */
export function useBranchRealtime(branchId: string | null | undefined, onSignal: () => void, enabled = true) {
  const cb = useRef(onSignal);
  cb.current = onSignal;

  useEffect(() => {
    if (!enabled || !branchId) return;
    let channel: RealtimeChannel | null = null;
    let subscribed = false;

    if (realtimeEnabled && supabase) {
      channel = supabase.channel(branchTopic(branchId));
      for (const event of [
        RT_EVENTS.queueUpdated,
        RT_EVENTS.announcement,
        RT_EVENTS.serviceStatus,
        RT_EVENTS.counterUpdated,
      ]) {
        channel.on('broadcast', { event }, () => cb.current());
      }
      channel.subscribe((status) => {
        subscribed = status === 'SUBSCRIBED';
        if (subscribed) cb.current();
      });
    }

    const id = window.setInterval(() => {
      if (!subscribed) cb.current();
    }, POLL_MS);

    const onVisible = () => {
      if (document.visibilityState === 'visible') cb.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [branchId, enabled]);
}

export function useTicketRealtime(ticketId: string | null | undefined, onSignal: () => void, enabled = true) {
  const cb = useRef(onSignal);
  cb.current = onSignal;

  useEffect(() => {
    if (!enabled || !ticketId) return;
    let channel: RealtimeChannel | null = null;
    let subscribed = false;

    if (realtimeEnabled && supabase) {
      channel = supabase.channel(ticketTopic(ticketId));
      channel.on('broadcast', { event: RT_EVENTS.ticketUpdated }, () => cb.current());
      channel.subscribe((status) => {
        subscribed = status === 'SUBSCRIBED';
        if (subscribed) cb.current();
      });
    }

    const id = window.setInterval(() => {
      if (!subscribed) cb.current();
    }, 8_000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') cb.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [ticketId, enabled]);
}

/** Display board: exposes the counter payload so it can speak new calls. */
export function useDisplayRealtime(
  branchId: string | null | undefined,
  handlers: { onCounter?: (payload: unknown) => void; onQueue?: (payload: unknown) => void },
  enabled = true,
) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!enabled || !branchId) return;
    let channel: RealtimeChannel | null = null;
    let subscribed = false;

    if (realtimeEnabled && supabase) {
      channel = supabase.channel(branchTopic(branchId));
      channel.on('broadcast', { event: RT_EVENTS.counterUpdated }, ({ payload }) => ref.current.onCounter?.(payload));
      channel.on('broadcast', { event: RT_EVENTS.queueUpdated }, ({ payload }) => ref.current.onQueue?.(payload));
      channel.on('broadcast', { event: RT_EVENTS.announcement }, ({ payload }) => ref.current.onQueue?.(payload));
      channel.subscribe((status) => {
        subscribed = status === 'SUBSCRIBED';
      });
    }

    const id = window.setInterval(() => {
      if (!subscribed) ref.current.onQueue?.(null);
    }, POLL_MS);

    return () => {
      window.clearInterval(id);
      if (channel && supabase) supabase.removeChannel(channel);
    };
  }, [branchId, enabled]);
}
