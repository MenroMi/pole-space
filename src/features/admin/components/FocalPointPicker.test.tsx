import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { FocalPointPicker } from './FocalPointPicker';

const SRC = 'https://res.cloudinary.com/demo/image/upload/move.jpg';

const rect = (left: number, top: number, width: number, height: number) =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
  }) as DOMRect;

beforeAll(() => {
  // jsdom has no pointer capture; the picker calls it on pointerdown.
  Element.prototype.setPointerCapture ??= () => {};
});

function renderPicker() {
  const onFocalChange = vi.fn();
  render(
    <FocalPointPicker
      src={SRC}
      focalX={0.5}
      focalY={0.5}
      onFocalChange={onFocalChange}
      onChangeImage={vi.fn()}
      onRemove={vi.fn()}
    />,
  );
  // A 16:9 image letterboxed in a 600×220 box: drawn 391 px wide, 104.5 px of black on each side.
  vi.spyOn(screen.getByTestId('focal-box'), 'getBoundingClientRect').mockReturnValue(
    rect(0, 0, 600, 220),
  );
  vi.spyOn(screen.getByTestId('focal-image'), 'getBoundingClientRect').mockReturnValue(
    rect(104.5, 0, 391, 220),
  );
  return onFocalChange;
}

describe('FocalPointPicker', () => {
  it('measures the click on the image, not the letterboxed box around it', () => {
    const onFocalChange = renderPicker();
    fireEvent.pointerDown(screen.getByTestId('focal-box'), {
      pointerId: 1,
      clientX: 104.5 + 39.1,
      clientY: 55,
    });
    const [x, y] = onFocalChange.mock.calls[0];
    expect(x).toBeCloseTo(0.1);
    expect(y).toBeCloseTo(0.25);
  });

  it('clamps a click on the black bars to the image edge', () => {
    const onFocalChange = renderPicker();
    fireEvent.pointerDown(screen.getByTestId('focal-box'), {
      pointerId: 1,
      clientX: 20,
      clientY: 110,
    });
    expect(onFocalChange).toHaveBeenCalledWith(0, 0.5);
  });
});
