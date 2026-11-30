import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { TOO_MANY_REQUESTS } from '@/shared/lib/error-codes';

import AvatarUpload from './AvatarUpload';

vi.mock('next-auth/react', () => ({ useSession: () => ({ update: vi.fn() }) }));
vi.mock('next/image', () => ({ default: () => null }));
vi.mock('../actions', () => ({ uploadAvatarAction: vi.fn(), removeAvatarAction: vi.fn() }));

import { uploadAvatarAction } from '../actions';
const mockUpload = uploadAvatarAction as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});

async function pickAndUpload() {
  const user = userEvent.setup();
  const { container } = render(<AvatarUpload currentImage={null} onUploadSuccess={vi.fn()} />);
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
  await user.click(screen.getByRole('button', { name: 'uploadPhoto' }));
}

describe('AvatarUpload server errors', () => {
  it('translates the rate-limit error', async () => {
    mockUpload.mockResolvedValue({ success: false, error: TOO_MANY_REQUESTS });
    await pickAndUpload();
    expect(await screen.findByRole('alert')).toHaveTextContent('avatarTooManyUploads');
  });

  it('translates the not-an-image error', async () => {
    mockUpload.mockResolvedValue({ success: false, error: 'Only image files are allowed' });
    await pickAndUpload();
    expect(await screen.findByRole('alert')).toHaveTextContent('avatarOnlyImages');
  });

  it('falls back to the generic message for an unknown error', async () => {
    mockUpload.mockResolvedValue({ success: false, error: 'Something odd' });
    await pickAndUpload();
    expect(await screen.findByRole('alert')).toHaveTextContent('avatarUploadFailed');
  });
});
