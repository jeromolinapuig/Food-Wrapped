import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { PrivacyPage } from './PrivacyPage';

describe('PrivacyPage', () => {
  it('muestra textos legales principales y contacto', () => {
    render(<MemoryRouter><PrivacyPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'legal.privacyTitle' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'legal.dataTitle' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'legal.deleteTitle' })[0]).toHaveAttribute('href', '/delete-account');
    expect(screen.getByRole('link', { name: 'burgerwrapped@gmail.com' })).toHaveAttribute(
      'href',
      'mailto:burgerwrapped@gmail.com'
    );
  });
});
