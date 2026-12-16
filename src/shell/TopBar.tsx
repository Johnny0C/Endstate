import lockup from '../../brand/svg/lockup-on-dark.svg';
import { t } from '../i18n/t';
import { hrefFor } from './router';

interface Props {
  onAbout: () => void;
  /** Receives the element where a screen can put its own controls (see topbarSlot.ts). */
  slotRef: (el: HTMLDivElement | null) => void;
}

export function TopBar({ onAbout, slotRef }: Props) {
  return (
    <header className="topbar">
      <a className="topbar__brand" href={hrefFor({ name: 'home' })}>
        <img src={lockup} alt={t('app.name')} width={109} height={32} />
      </a>
      <div className="topbar__slot" ref={slotRef} />
      <button type="button" className="btn btn--ghost" onClick={onAbout}>
        {t('menu.about')}
      </button>
    </header>
  );
}
