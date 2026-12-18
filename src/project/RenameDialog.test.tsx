// @vitest-environment jsdom
// Component tests for renaming a project from the start screen (stage 7.3).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RenameForm } from './RenameDialog';

afterEach(cleanup);

function setup(onRename = vi.fn<(title: string) => Promise<string | undefined>>(() => Promise.resolve(undefined))) {
  const onCancel = vi.fn();
  render(<RenameForm title="Brug Noord" onRename={onRename} onCancel={onCancel} />);
  const type = (value: string) => fireEvent.change(screen.getByLabelText('Title'), { target: { value } });
  const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
  return { onRename, onCancel, type, submit };
}

describe('rename form', () => {
  it('starts with the current title and stores the new one, trimmed', async () => {
    const { onRename, type, submit } = setup();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Brug Noord');
    type('  Brug Zuid ');
    submit();
    await waitFor(() => expect(onRename).toHaveBeenCalledWith('Brug Zuid'));
  });

  it('refuses an empty title and stores nothing', () => {
    const { onRename, type, submit } = setup();
    type('   ');
    submit();
    expect(screen.getByRole('alert').textContent).toBe('Type a title.');
    expect(onRename).not.toHaveBeenCalled();
  });

  it('closes without a change when the title is the same', () => {
    const { onRename, onCancel, submit } = setup();
    submit();
    expect(onCancel).toHaveBeenCalled();
    expect(onRename).not.toHaveBeenCalled();
  });

  it('shows a failure and stays open', async () => {
    const { type, submit } = setup(vi.fn(() => Promise.resolve('Stored data is damaged')));
    type('Brug Zuid');
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe('Stored data is damaged');
  });
});
