// @vitest-environment jsdom
// The About page: the owner's text (2026-12-21), with live counts and the limits folded.
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { loadCodeList } from '../symbols/codelist';
import { drawingCounts, isGraphic } from '../symbols/validate';
import { AboutDialog } from './AboutDialog';

afterEach(cleanup);
HTMLDialogElement.prototype.showModal ??= vi.fn();
HTMLDialogElement.prototype.close ??= vi.fn();

it('has its headings in order, the limits closed, and the counts of the code list', async () => {
  render(<AboutDialog open onClose={vi.fn()} />);
  const line = await screen.findByTestId('drawing-counts');
  const list = await loadCodeList();
  const [symbols, graphics] = [drawingCounts(list), drawingCounts(list, isGraphic)];
  expect(line.textContent).toMatch(
    new RegExp(`^Single symbols: ${symbols.checked} of ${symbols.total}\\. ${symbols.missing} (has|have) no drawing`),
  );
  expect(screen.getByTestId('graphic-counts').textContent).toMatch(
    new RegExp(`^Lines and areas: ${graphics.checked} of ${graphics.total}\\. ${graphics.missing} (has|have) no approved`),
  );

  const details = screen.getByTestId<HTMLDetailsElement>('about-limits');
  expect(details.open).toBe(false);
  expect(details.querySelector('summary')?.textContent).toBe('Known limits');
  const texts = (selector: string) => [...document.querySelectorAll(`.dialog__body ${selector}`)].map((e) => e.textContent);
  expect(texts('h3')).toEqual(['Features', 'Good to know', 'Sources and licences']);
  expect(texts('h4')).toEqual([
    'Drawings checked by a person',
    'Check these yourself',
    'Exports and browsers',
    'Not supported',
  ]);
  expect(within(details).getAllByRole('listitem', { hidden: true })).toHaveLength(2 + 12 + 3 + 4);
  // The bold words are bold, and no ** or {…} is left.
  expect(texts('strong')).toEqual(expect.arrayContaining(['Your data:', 'Symbols:', 'Known limits']));
  expect(document.querySelector('.dialog__body')!.textContent).not.toMatch(/\*\*|[{}]/);
  expect(screen.getByTestId('nato-acknowledgement').textContent).toMatch(/acknowledgement to NATO\.$/);
});
