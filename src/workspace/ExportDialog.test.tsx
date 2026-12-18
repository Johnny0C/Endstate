// @vitest-environment jsdom
// Component tests for the export form and the import password form (stage 7.2).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PasswordForm } from '../project/PasswordDialog';
import { ExportForm } from './ExportDialog';

afterEach(cleanup);

function setup() {
  const onExport = vi.fn<(password?: string) => Promise<void>>(() => Promise.resolve());
  render(<ExportForm onExport={onExport} onCancel={() => {}} />);
  const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Export' }));
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  return { onExport, submit, type };
}

describe('export form', () => {
  it('exports without a password by default, and says the file is not encrypted', async () => {
    const { onExport, submit } = setup();
    expect(screen.queryByLabelText('Password')).toBeNull();
    expect(screen.getByText(/not encrypted/)).toBeTruthy();
    submit();
    await waitFor(() => expect(onExport).toHaveBeenCalledWith(undefined));
  });

  it('asks for the password twice and warns that it cannot be recovered', () => {
    setup();
    fireEvent.click(screen.getByLabelText('Protect with a password'));
    expect(screen.getByLabelText('Password')).toBeTruthy();
    expect(screen.getByLabelText('Repeat password')).toBeTruthy();
    expect(screen.getByText(/cannot be recovered/)).toBeTruthy();
  });

  it('refuses fewer than 8 characters and passwords that differ', async () => {
    const { onExport, submit, type } = setup();
    fireEvent.click(screen.getByLabelText('Protect with a password'));
    type('Password', 'kort');
    submit();
    expect(screen.getByRole('alert').textContent).toBe('Use at least 8 characters.');
    type('Password', 'lang genoeg');
    type('Repeat password', 'lang genoeg!');
    submit();
    expect(screen.getByRole('alert').textContent).toBe('The passwords are not the same.');
    expect(onExport).not.toHaveBeenCalled();
    type('Repeat password', 'lang genoeg');
    submit();
    await waitFor(() => expect(onExport).toHaveBeenCalledWith('lang genoeg'));
  });

  it('shows a failure and stays open', async () => {
    const onExport = vi.fn(() => Promise.reject(new Error('disk full')));
    render(<ExportForm onExport={onExport} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('disk full'));
    expect((screen.getByRole('button', { name: 'Export' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('import password form', () => {
  it('names the file, tries the password, and keeps a wrong one visible as an error', async () => {
    const onOpen = vi.fn((p: string) => Promise.resolve(p === 'goed wachtwoord' ? undefined : 'Wrong password'));
    render(<PasswordForm fileName="Brug.endstate" onOpen={onOpen} onCancel={() => {}} />);
    expect(screen.getByText('"Brug.endstate" is protected with a password.')).toBeTruthy();
    const open = screen.getByRole('button', { name: 'Open' }) as HTMLButtonElement;
    expect(open.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'fout' } });
    fireEvent.click(open);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Wrong password'));
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'goed wachtwoord' } });
    fireEvent.click(open);
    await waitFor(() => expect(onOpen).toHaveBeenLastCalledWith('goed wachtwoord'));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
