import { useState } from 'react';
import { t } from '../i18n/t';
import { ProjectScreen } from '../project/ProjectScreen';
import { StartScreen } from '../project/StartScreen';
import { AboutDialog } from './AboutDialog';
import { hrefFor, useRoute, type Route } from './router';
import { TopBar } from './TopBar';
import { TopBarSlotContext } from './topbarSlot';
import { UpdateBanner } from './UpdateBanner';

export function App() {
  const route = useRoute();
  const [aboutOpen, setAboutOpen] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  return (
    <div className="app" data-app-version={__APP_VERSION__}>
      <TopBar onAbout={() => setAboutOpen(true)} slotRef={setSlot} />
      <TopBarSlotContext.Provider value={slot}>
        <main className="main" data-route={route.name}>
          <RouteView route={route} />
        </main>
      </TopBarSlotContext.Provider>
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <UpdateBanner />
    </div>
  );
}

function RouteView({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <StartScreen />;
    case 'project':
      return <ProjectScreen projectId={route.projectId} />;
    // The full-size sketch view is built in stage 2.5.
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
