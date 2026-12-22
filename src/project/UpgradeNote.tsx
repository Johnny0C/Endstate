import { useState } from 'react';
import { t } from '../i18n/t';
import { CURRENT_SCHEMA_VERSION } from '../model/schema';
import type { Upgrade } from './upgrades';

/** Says that the project was made with an older version and has been updated; it can be closed. */
export function UpgradeNote({ upgrade }: { upgrade: Upgrade }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  const versions = { from: upgrade.from, to: CURRENT_SCHEMA_VERSION };
  return (
    <div className="update-banner update-banner--left" role="status" data-testid="upgrade-note">
      <span>
        {upgrade.app === undefined
          ? t('upgrade.stored', versions)
          : t('upgrade.imported', { ...versions, app: upgrade.app })}
      </span>
      <button type="button" className="btn btn--ghost" onClick={() => setOpen(false)}>
        {t('upgrade.close')}
      </button>
    </div>
  );
}
