'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { focalToObjectPosition } from '@/features/moves/lib/focal';

const BOX_HEIGHT = 220;

const overlayBtnStyle: React.CSSProperties = {
  background: 'rgba(0,0,0,0.75)',
  border: '1px solid rgba(75,68,80,0.5)',
  borderRadius: 6,
  padding: '5px 12px',
  fontFamily: 'var(--font-manrope)',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
};

export function FocalPointPicker({
  src,
  focalX,
  focalY,
  onFocalChange,
  onChangeImage,
  onRemove,
}: {
  src: string;
  focalX: number;
  focalY: number;
  onFocalChange: (x: number, y: number) => void;
  onChangeImage: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations('admin');
  const imageRef = useRef<HTMLImageElement>(null);
  const [ratio, setRatio] = useState<number | null>(null);

  // Measured on the image itself: the focal point is a fraction of the picture, not of the black bars around it.
  function pickFocal(e: React.PointerEvent<HTMLDivElement>) {
    const image = imageRef.current;
    if (!image) return;
    const r = image.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    onFocalChange(x, y);
  }

  return (
    <>
      <div
        data-testid="focal-box"
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          pickFocal(e);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) pickFocal(e);
        }}
        style={{
          position: 'relative',
          height: BOX_HEIGHT,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#000',
          borderRadius: 8,
          overflow: 'hidden',
          border: '1px solid rgba(75,68,80,0.3)',
          cursor: 'crosshair',
          touchAction: 'none',
        }}
      >
        {/* Sized to the picture once its ratio is known, so the marker's percentages match the image. */}
        <div
          style={
            ratio
              ? {
                  position: 'relative',
                  width: `min(100%, ${BOX_HEIGHT * ratio}px)`,
                  aspectRatio: ratio,
                }
              : { position: 'relative', width: '100%', height: '100%' }
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imageRef}
            src={src}
            alt=""
            draggable={false}
            data-testid="focal-image"
            onLoad={(e) => {
              const { naturalWidth, naturalHeight } = e.currentTarget;
              if (naturalWidth && naturalHeight) setRatio(naturalWidth / naturalHeight);
            }}
            style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: `${focalX * 100}%`,
              top: `${focalY * 100}%`,
              width: 22,
              height: 22,
              marginLeft: -11,
              marginTop: -11,
              borderRadius: '50%',
              border: '2px solid #fff',
              background: 'rgba(220,184,255,0.45)',
              boxShadow: '0 0 0 2px rgba(0,0,0,0.5)',
              pointerEvents: 'none',
            }}
          />
        </div>
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ position: 'absolute', bottom: 8, right: 8, display: 'flex', gap: 6 }}
        >
          <button
            type="button"
            onClick={onChangeImage}
            style={{ ...overlayBtnStyle, color: '#e2e2e2' }}
          >
            {t('moves.fields.imageChange')}
          </button>
          <button
            type="button"
            onClick={onRemove}
            style={{ ...overlayBtnStyle, color: '#f87171', borderColor: 'rgba(248,113,113,0.4)' }}
          >
            {t('moves.fields.imageRemove')}
          </button>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 12, color: '#8a8190', fontFamily: 'var(--font-manrope)' }}>
          {t('moves.fields.focalHint')}
        </span>
        <div
          style={{
            position: 'relative',
            width: 56,
            aspectRatio: '4 / 5',
            borderRadius: 6,
            overflow: 'hidden',
            border: '1px solid rgba(75,68,80,0.3)',
            flexShrink: 0,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt=""
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: focalToObjectPosition(focalX, focalY),
            }}
          />
        </div>
      </div>
    </>
  );
}
