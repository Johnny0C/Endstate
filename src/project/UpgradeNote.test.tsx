// @vitest-environment jsdom
// The note that a project came from an older version of Endstate (owner, 2026-12-22, 1.0.1).
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION } from '../model/schema';
import { UpgradeNote } from './UpgradeNote';
import { leaveUpgradeNote, takeUpgradeNote } from './upgrades';

afterEach(cleanup);

describe('the note on an upgraded project', () => {
  it('names the stored format and the current one, and can be closed', () => {
    render(<UpgradeNote upgrade={{ from: 2 }} />);
    const note = screen.getByTestId('upgrade-note');
    expect(note.textContent).toContain('older version of Endstate (stored format 2)');
    expect(note.textContent).toContain(`current format (${CURRENT_SCHEMA_VERSION})`);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('upgrade-note')).toBeNull();
  });

  it('names the app of an imported file', () => {
    render(<UpgradeNote upgrade={{ from: 1, app: '0.7.0' }} />);
    expect(screen.getByTestId('upgrade-note').textContent).toContain('made with Endstate 0.7.0 (format 1)');
  });

  it('an import leaves its note for the project page once', () => {
    leaveUpgradeNote('p1', { from: 1, app: '0.7.0' });
    expect(takeUpgradeNote('p1')).toEqual({ from: 1, app: '0.7.0' });
    expect(takeUpgradeNote('p1')).toBeUndefined();
  });
});
