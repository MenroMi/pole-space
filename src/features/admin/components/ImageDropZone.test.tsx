import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ImageDropZone } from './ImageDropZone';

const OLD_IMAGE = 'https://res.cloudinary.com/demo/image/upload/old.jpg';

function renderZone() {
  const onFocalChange = vi.fn();
  const onFileSelect = vi.fn();
  render(
    <ImageDropZone
      previewUrl={OLD_IMAGE}
      focalX={0.1}
      focalY={0.9}
      onFocalChange={onFocalChange}
      onFileSelect={onFileSelect}
      onRemove={vi.fn()}
    />,
  );
  const choose = (file: File) =>
    fireEvent.change(screen.getByTestId('image-input'), { target: { files: [file] } });
  return { onFocalChange, onFileSelect, choose };
}

describe('ImageDropZone', () => {
  it('recentres the focal point when a new image replaces the old one', () => {
    const { onFocalChange, onFileSelect, choose } = renderZone();
    const file = new File(['x'], 'new.png', { type: 'image/png' });
    choose(file);
    expect(onFileSelect).toHaveBeenCalledWith(file);
    expect(onFocalChange).toHaveBeenCalledWith(0.5, 0.5);
  });

  it('keeps the focal point when the chosen file is rejected', () => {
    const { onFocalChange, onFileSelect, choose } = renderZone();
    choose(new File(['x'], 'notes.txt', { type: 'text/plain' }));
    expect(onFileSelect).not.toHaveBeenCalled();
    expect(onFocalChange).not.toHaveBeenCalled();
    expect(screen.getByText('moves.fields.imageOnlyImages')).toBeInTheDocument();
  });
});
