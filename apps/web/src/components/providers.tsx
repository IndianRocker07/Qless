"use client";

import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { subscribeStore } from "@/lib/mock/store";
import { AuthProvider } from "@/lib/auth";
import { DemoPanel } from "@/components/common/demo-panel";

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 0,
        refetchOnWindowFocus: true,
        retry: 1,
      },
    },
  });
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(createQueryClient);

  React.useEffect(
    () =>
      subscribeStore(() => {
        void client.invalidateQueries();
      }),
    [client]
  );

  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        {children}
        <Toaster
          position="top-center"
          toastOptions={{
            className:
              "!rounded-2xl !border !border-line !bg-paper !text-ink !shadow-lift !font-sans",
          }}
        />
        <DemoPanel />
      </AuthProvider>
    </QueryClientProvider>
  );
}
