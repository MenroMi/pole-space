'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { FocalPointPicker } from './FocalPointPicker';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Only this page's own blob: URLs and Cloudinary images are rendered as the preview. */
function safePreviewUrl(previewUrl: string): string {
  if (!previewUrl) return '';
  try {
    const url = new URL(previewUrl);
    const isAllowedBlob = url.protocol === 'blob:' && url.origin === window.location.origin;
    const isAllowedCloudinary = url.protocol === 'https:' && url.hostname === 'res.cloudinary.com';
    return isAllowedBlob || isAllowedCloudinary ? url.href : '';
  } catch {
    return '';
  }
}

export function ImageDropZone({
  previewUrl,
  onFileSelect,
  onRemove,
  focalX,
  focalY,
  onFocalChange,
}: {
  previewUrl: string;
  onFileSelect: (file: File) => void;
  onRemove: () => void;
  focalX: number;
  focalY: number;
  onFocalChange: (x: number, y: number) => void;
}) {
  const t = useTranslations('admin');
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const src = safePreviewUrl(previewUrl);

  function handleFile(file: File) {
    if (!file.type.startsWith('image/')) {
      setError(t('moves.fields.imageOnlyImages'));
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError(t('moves.fields.imageMaxSize'));
      return;
    }
    setError(null);
    // The old point was picked on a different picture, so a new one starts centred.
    onFocalChange(0.5, 0.5);
    onFileSelect(file);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        data-testid="image-input"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
          e.target.value = '';
        }}
      />
      {src ? (
        <FocalPointPicker
          key={src}
          src={src}
          focalX={focalX}
          focalY={focalY}
          onFocalChange={onFocalChange}
          onChangeImage={() => inputRef.current?.click()}
          onRemove={onRemove}
        />
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files[0];
            if (file) handleFile(file);
          }}
          onClick={() => inputRef.current?.click()}
          style={{
            border: `1px dashed ${dragging ? 'rgba(220,184,255,0.6)' : 'rgba(75,68,80,0.4)'}`,
            borderRadius: 8,
            padding: '28px 20px',
            textAlign: 'center',
            cursor: 'pointer',
            background: dragging ? 'rgba(220,184,255,0.04)' : 'rgba(255,255,255,0.02)',
            transition: 'all 150ms',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            fill="none"
            stroke={dragging ? '#dcb8ff' : '#4b4450'}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ transition: 'stroke 150ms' }}
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <span
            style={{
              color: dragging ? '#dcb8ff' : '#6b6270',
              fontFamily: 'var(--font-manrope)',
              fontSize: 13,
              transition: 'color 150ms',
            }}
          >
            {t('moves.fields.imageDrop')}
          </span>
        </div>
      )}
      {error && (
        <span style={{ color: '#f87171', fontSize: 12, fontFamily: 'var(--font-manrope)' }}>
          {error}
        </span>
      )}
    </div>
  );
}
