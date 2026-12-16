import { t } from '../i18n/t';

/** A flag as a picture: Windows has no flag emoji. Bands from top to bottom, all of the same height. */
function Flag({ name, bands }: { name: string; bands: readonly string[] }) {
  return (
    <svg className="footer__flag" viewBox="0 0 18 12" role="img" aria-label={name}>
      <title>{name}</title>
      {bands.map((color, i) => (
        <rect key={color} y={(i * 12) / bands.length} width={18} height={12 / bands.length} fill={color} />
      ))}
    </svg>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <span className="footer__about">
        <span>{t('app.version', { version: __APP_VERSION__ })}</span>
        <span className="footer__line">{t('app.descriptor')}</span>
      </span>
      <span className="footer__made">
        {t('footer.madeIn')}
        <Flag name={t('footer.flag.nl')} bands={['#AE1C28', '#FFFFFF', '#21468B']} />
        <Flag name={t('footer.flag.ua')} bands={['#0057B7', '#FFD700']} />
      </span>
    </footer>
  );
}
