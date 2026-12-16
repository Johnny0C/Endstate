import lockup from '../../brand/svg/lockup-on-dark.svg';
import { t } from '../i18n/t';

/** The logo with the tagline, in About. The variant for dark backgrounds, because the interface is dark. */
export function BrandBlock() {
  return (
    <div className="brand-block">
      <img className="brand-block__logo" src={lockup} alt={t('app.name')} width={273} height={80} />
      <p className="brand-block__tagline">{t('app.tagline')}</p>
    </div>
  );
}

/** The footer line at the bottom of About. Elsewhere the footer bar shows it. */
export function BrandLine() {
  return <p className="brand-line">{t('app.descriptor')}</p>;
}
