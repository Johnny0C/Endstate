import { useState } from 'react';
import { t } from '../i18n/t';
import { AboutDialog } from './AboutDialog';
import { hrefFor, useRoute, type Route } from './router';
import { TopBar } from './TopBar';
import { UpdateBanner } from './UpdateBanner';

export function App() {
  const route = useRoute();
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <div className="app" data-app-version={__APP_VERSION__}>
      <TopBar onAbout={() => setAboutOpen(true)} />
      <main className="main" data-route={route.name}>
        <RouteView route={route} />
      </main>
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <UpdateBanner />
    </div>
  );
}

function RouteView({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return (
        <>
          <h1 className="page-title">{t('home.title')}</h1>
          <p className="note">{t('home.stageNote')}</p>
        </>
      );
    // Projects and sketches can't exist until stage 2.2, so these routes have nothing to show yet.
    case 'project':
    case 'sketch':
    case 'notFound':
      return (
        <>
          <h1 className="page-title">{t('nav.notFound.title')}</h1>
          <p className="note">{t('nav.notFound.body')}</p>
          <p>
            <a href={hrefFor({ name: 'home' })}>{t('nav.notFound.back')}</a>
          </p>
        </>
      );
  }
}
