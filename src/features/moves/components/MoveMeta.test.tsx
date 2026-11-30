import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import MoveMeta from './MoveMeta';

describe('MoveMeta', () => {
  it('shows the difficulty and the translated category', () => {
    render(<MoveMeta difficulty="BEGINNER" category="SPINS" />);
    expect(screen.getByText('difficulty.BEGINNER')).toBeInTheDocument();
    expect(screen.getByText('category.SPINS')).toBeInTheDocument();
  });

  it('applies the caller class so the page can show it per breakpoint', () => {
    const { container } = render(
      <MoveMeta difficulty="ADVANCED" category="HOLDS" className="hidden sm:flex" />,
    );
    expect(container.firstChild).toHaveClass('hidden', 'sm:flex');
  });
});
