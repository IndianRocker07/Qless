export const queryKeys = {
  branch: (slug: string) => ['branch', slug] as const,
  serviceSlots: (serviceId: string, date: string) => ['slots', serviceId, date] as const,
  heatmap: (serviceId: string) => ['heatmap', serviceId] as const,
  ticket: (id: string) => ['ticket', id] as const,
  myTickets: (scope: 'active' | 'recent' = 'active') => ['myTickets', scope] as const,
  me: ['me'] as const,
  staffMe: ['staffMe'] as const,
  console: (counterId: string) => ['console', counterId] as const,
  display: (slug: string) => ['display', slug] as const,
  devInbox: ['devInbox'] as const,
};
