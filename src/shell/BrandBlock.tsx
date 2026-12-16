import lockup from '../../brand/svg/lockup-dark.svg';
import { t } from '../i18n/t';

/** The full logo with the descriptor line. The dark variant, because the interface is dark. */
export function BrandBlock() {
  return (
    <div className="brand-block">
      <img className="brand-block__logo" src={lockup} alt={t('app.name')} width={220} height={70} />
      <p className="brand-block__descriptor">{t('app.descriptor')}</p>
    </div>
  );
}
