// @vitest-environment jsdom
// Component tests for the new-project form: validation messages and what Create sends.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewProjectForm, type NewProjectRequest } from './NewProjectDialog';

afterEach(cleanup);

function setup() {
  const onCreate = vi.fn<(r: NewProjectRequest) => Promise<void>>(() => Promise.resolve());
  const onCancel = vi.fn();
  render(<NewProjectForm onCreate={onCreate} onCancel={onCancel} />);
  const create = () => fireEvent.click(screen.getByRole('button', { name: 'Create' }));
  const choosePaper = (value: string) =>
    fireEvent.change(screen.getByLabelText('Paper'), { target: { value } });
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  return { onCreate, onCancel, create, choosePaper, type };
}

describe('new-project form', () => {
  it('lists A4 and A3 first, then the other ISO sizes, then Custom (decision 10)', () => {
    setup();
    const options = [...(screen.getByLabelText('Paper') as HTMLSelectElement).options].map((o) => o.value);
    expect(options).toEqual(['A4', 'A3', 'A0', 'A1', 'A2', 'A5', 'A6', 'custom']);
    expect(screen.getByRole('option', { name: 'A4 · 210 × 297 mm' })).toBeTruthy();
  });

  it('preselects the planning sheet in landscape, and shows the printing note', () => {
    setup();
    expect(
      (screen.getByRole('radio', { name: /Operational planning sheet/ }) as HTMLInputElement).checked,
    ).toBe(true);
    expect((screen.getByRole('radio', { name: 'Landscape' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/Printing from the browser cannot guarantee/)).toBeTruthy();
  });

  it('creates with what was chosen', async () => {
    const { onCreate, create, choosePaper, type } = setup();
    type('Title', 'Brigade attack');
    fireEvent.click(screen.getByRole('radio', { name: /Blank canvas/ }));
    choosePaper('A3');
    fireEvent.click(screen.getByRole('radio', { name: 'Portrait' }));
    create();
    await vi.waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Brigade attack',
      mode: 'blankCanvas',
      paper: { kind: 'iso', size: 'A3', orientation: 'portrait' },
    });
  });

  it('shows a page preview with the true size', () => {
    const { choosePaper } = setup();
    choosePaper('A3');
    const paper = screen.getByRole('img', { name: 'Page preview, 420 × 297 mm' });
    expect(paper.getAttribute('viewBox')).toBe('0 0 420 297');
  });

  it('custom: no messages while the user has not left a field', () => {
    const { choosePaper, type } = setup();
    choosePaper('custom');
    type('Width', '6000');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('custom: a side out of range gets a clear message on leaving the field, and Create is refused', () => {
    const { onCreate, create, choosePaper, type } = setup();
    choosePaper('custom');
    type('Width', '6000');
    fireEvent.blur(screen.getByLabelText('Width'));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(
      'Width: Each side must be between 10 and 5080 mm. 5080 mm is the largest page a PDF can hold.',
    );
    expect(screen.getByLabelText('Width').getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByRole('img', { name: /Page preview/ })).toBeNull();
    create();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('custom: Create shows every problem at once and moves focus to the first', () => {
    const { onCreate, create, choosePaper, type } = setup();
    choosePaper('custom');
    type('Width', 'abc');
    type('Height', '');
    create();
    const messages = screen.getAllByRole('alert').map((a) => a.textContent);
    expect(messages).toEqual([
      'Width: Enter a number of millimetres, for example 297.',
      'Height: Enter a size in millimetres.',
    ]);
    expect(document.activeElement).toBe(screen.getByLabelText('Width'));
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('custom: a valid size is sent in mm, comma decimals accepted', async () => {
    const { onCreate, create, choosePaper, type } = setup();
    choosePaper('custom');
    type('Width', '1500');
    type('Height', '600,5');
    create();
    await vi.waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
    expect(onCreate.mock.calls[0]![0].paper).toEqual({ kind: 'custom', widthMm: 1500, heightMm: 600.5 });
  });

  it('shows a failure to create and keeps the form', async () => {
    const { onCreate, create } = setup();
    onCreate.mockRejectedValueOnce(new Error('QuotaExceededError'));
    create();
    expect((await screen.findByRole('alert')).textContent).toContain('QuotaExceededError');
    expect((screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('Cancel calls back', () => {
    const { onCancel } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
