import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBadgeProps {
  payload: string;
  label?: string;
  caption?: string;
}

/**
 * Renders a crisp, 100% offline SVG QR code (works even without venue internet).
 */
export function QrCodeBadge({ payload, label, caption }: QrCodeBadgeProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toString(payload, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#07090f',
        light: '#ffffff',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup('');
      });

    return () => {
      active = false;
    };
  }, [payload]);

  return (
    <div className="callout-qr-box" title={`QR Payload: ${payload}`}>
      <div
        className="callout-qr-svg"
        dangerouslySetInnerHTML={{ __html: svgMarkup }}
      />
      {label && <span className="callout-qr-label">{label}</span>}
      {caption && <span className="callout-qr-caption">{caption}</span>}
    </div>
  );
}
