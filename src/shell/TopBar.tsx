import { t } from '../i18n/t';
import { hrefFor } from './router';

interface Props {
  onAbout: () => void;
}

export function TopBar({ onAbout }: Props) {
  return (
    <header className="topbar">
      <a className="topbar__brand" href={hrefFor({ name: 'home' })}>
        <img src="./icon.svg" alt="" width={20} height={20} />
        {t('app.name')}
      </a>
      <div className="topbar__spacer" />
      <button type="button" className="btn btn--ghost" onClick={onAbout}>
        {t('menu.about')}
      </button>
    </header>
  );
}
