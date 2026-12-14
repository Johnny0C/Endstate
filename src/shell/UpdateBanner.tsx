import { useRegisterSW } from 'virtual:pwa-register/react';
import { t } from '../i18n/t';

/**
 * Offers a new version; never applies it on its own (spike c finding 3), so code never changes
 * under the user mid-edit. From stage 2.2 on, open projects must be flushed to storage before
 * the reload; that hook is added together with saving.
 */
export function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;
  return (
    <div className="update-banner" role="status" data-testid="update-banner">
      <span>{t('update.available')}</span>
      <button type="button" className="btn btn--primary" onClick={() => void updateServiceWorker(true)}>
        {t('update.reload')}
      </button>
      <button type="button" className="btn btn--ghost" onClick={() => setNeedRefresh(false)}>
        {t('update.later')}
      </button>
    </div>
  );
}
