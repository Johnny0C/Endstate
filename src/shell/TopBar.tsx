import mark from '../../brand/svg/mark-tiny-dark.svg';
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
        <img src={mark} alt="" width={26} height={26} />
        {t('app.name')}
      </a>
      <div className="topbar__slot" ref={slotRef} />
      <button type="button" className="btn btn--ghost" onClick={onAbout}>
        {t('menu.about')}
      </button>
    </header>
  );
}
