import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { LandingPage } from './LandingPage';

describe('LandingPage', () => {
  it('renderiza contenido principal y dispara login desde CTA', () => {
    const onLogin = vi.fn();
    render(<MemoryRouter><LandingPage onLogin={onLogin} /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'Burger Wrapped' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'landing.cta' }));
    expect(onLogin).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'landing.privacy' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'legal.deleteTitle' })).toHaveAttribute('href', '/delete-account');
  });
});
