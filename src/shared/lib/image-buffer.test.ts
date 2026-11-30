import { describe, it, expect } from 'vitest';

import { isImageBuffer } from './image-buffer';

const bytes = (...b: number[]) => Buffer.from([...b, ...Array(16).fill(0)]);

describe('isImageBuffer', () => {
  it.each([
    ['JPEG', bytes(0xff, 0xd8, 0xff, 0xe0)],
    ['PNG', bytes(0x89, 0x50, 0x4e, 0x47)],
    ['GIF', bytes(0x47, 0x49, 0x46, 0x38)],
    ['WebP', bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50)],
  ])('accepts %s', (_, buf) => {
    expect(isImageBuffer(buf)).toBe(true);
  });

  it.each([
    ['PDF', bytes(0x25, 0x50, 0x44, 0x46)],
    ['plain text', Buffer.from('<svg onload="alert(1)">')],
    ['RIFF that is not WebP', bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45)],
    ['an empty buffer', Buffer.alloc(0)],
  ])('rejects %s', (_, buf) => {
    expect(isImageBuffer(buf)).toBe(false);
  });
});
