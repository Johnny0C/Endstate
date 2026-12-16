// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Footer } from './Footer';

afterEach(cleanup);

it('shows the version, where it is made, and both flags', () => {
  render(<Footer />);
  const footer = screen.getByRole('contentinfo');
  expect(footer.textContent).toContain(`Version ${__APP_VERSION__}`);
  expect(footer.textContent).toContain('Made in NL');
  expect(footer.textContent).toContain('Operational sketching with APP-6(E) symbology');
  expect(screen.getAllByRole('img').map((f) => f.getAttribute('aria-label'))).toEqual([
    'Flag of the Netherlands',
    'Flag of Ukraine',
  ]);
});
