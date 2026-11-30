import { render, waitFor } from '@testing-library/react';
import { useSearchParams } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EndRejectedSession } from './EndRejectedSession';

const mockReplace = vi.fn();

vi.mock('next/navigation', () => ({ useSearchParams: vi.fn() }));
vi.mock('next-auth/react', () => ({ signOut: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ replace: mockReplace }) }));

const mockUseSearchParams = useSearchParams as ReturnType<typeof vi.fn>;
const mockSignOut = signOut as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  mockSignOut.mockResolvedValue(undefined);
});

describe('EndRejectedSession', () => {
  it('clears the rejected session cookie, then drops the marker from the URL', async () => {
    mockUseSearchParams.mockReturnValue(new URLSearchParams('session=ended'));
    render(<EndRejectedSession />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(mockSignOut).toHaveBeenCalledWith({ redirect: false });
    expect(mockSignOut.mock.invocationCallOrder[0]).toBeLessThan(
      mockReplace.mock.invocationCallOrder[0],
    );
  });

  it('does nothing on a plain login page', async () => {
    mockUseSearchParams.mockReturnValue(new URLSearchParams());
    render(<EndRejectedSession />);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
