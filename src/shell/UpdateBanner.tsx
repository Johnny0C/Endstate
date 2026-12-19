import { useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { t } from '../i18n/t';
import { flushAllSaves } from '../project/saveOnChange';

/**
 * Offers a new version; never applies it on its own (spike c finding 3), so code never changes
 * under the user mid-edit. "Reload" first commits text being typed and saves every open project,
 * and reloads only when all of it is stored (stage 7.4): a reload never loses a change.
 */
export function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);

  const reload = async () => {
    setBusy(true);
    setRefused(false);
    const el = document.activeElement;
    if (el instanceof HTMLElement && el.matches('input, textarea')) el.blur();
    if (!(await flushAllSaves())) {
      setRefused(true);
      setBusy(false);
      return;
    }
    await updateServiceWorker(true);
  };

  if (!needRefresh) return null;
  return (
    <div className="update-banner" role="status" data-testid="update-banner">
      <span>{refused ? t('update.notSaved') : t('update.available')}</span>
      <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void reload()}>
        {busy ? t('update.saving') : t('update.reload')}
      </button>
      <button type="button" className="btn btn--ghost" onClick={() => setNeedRefresh(false)}>
        {t('update.later')}
      </button>
    </div>
  );
}
