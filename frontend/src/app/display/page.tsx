'use client';

import { Suspense } from 'react';
import { useParam } from '@/lib/useParam';
import { DisplayBoardView } from '@/components/display/display-board-view';
import { DisplayLoading } from '@/components/display/display-states';

function DisplayInner() {
  const slug = useParam('s');
  return <DisplayBoardView slug={slug} />;
}

export default function DisplayPage() {
  return (
    <Suspense fallback={<DisplayLoading />}>
      <DisplayInner />
    </Suspense>
  );
}
