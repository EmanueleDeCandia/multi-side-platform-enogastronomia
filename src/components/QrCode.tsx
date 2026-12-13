'use client';

import { useEffect, useState } from 'react';

export default function QrCode({ value, size = 120, label }: { value: string; size?: number; label?: string }) {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    let alive = true;
    // I QR devono contenere un URL scansionabile (non il token grezzo):
    // i path relativi vengono risolti sull'origine corrente.
    const target =
      value.startsWith('/') && typeof window !== 'undefined'
        ? `${window.location.origin}${value}`
        : value;
    import('qrcode')
      .then((QRCode) => QRCode.toDataURL(target, { width: size * 2, margin: 1 }))
      .then((url) => {
        if (alive) setSrc(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [value, size]);

  return (
    <figure style={{ margin: 0, textAlign: 'center' }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="qr-img" src={src} alt={label ?? 'QR Code'} width={size} height={size} />
      ) : (
        <div className="qr-img" style={{ width: size, height: size, display: 'inline-block' }} />
      )}
      {label ? (
        <figcaption style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', marginTop: 6 }}>{label}</figcaption>
      ) : null}
    </figure>
  );
}
