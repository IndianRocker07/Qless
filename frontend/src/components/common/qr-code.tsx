'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { cn } from '@/lib/utils';

export function QrCode({
  value,
  size = 180,
  className,
  alt = 'QR code',
}: {
  value: string;
  size?: number;
  className?: string;
  alt?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      color: { dark: '#0a0a0a', light: '#fffdf6' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (alive) setSrc(url);
      })
      .catch(() => {
        if (alive) setSrc(null);
      });
    return () => {
      alive = false;
    };
  }, [value, size]);

  return (
    <div
      className={cn('grid place-items-center border-[3px] border-ink bg-surface p-2', className)}
      style={{ width: size + 20, height: size + 20 }}
    >
      {src ? <img src={src} width={size} height={size} alt={alt} className="block" /> : <span className="brutal-label">QR</span>}
    </div>
  );
}
