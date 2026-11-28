import { Tooltip } from 'radix-ui';
import { lazy, Suspense } from 'react';
import { ShelfScreen } from '../../src/features/shelf/ShelfScreen';
import { I18nProvider } from '../../src/i18n/provider';
import { PalingoDialog } from '../../src/palingo/dialog';
import { useRoute } from '../../src/router';
import { useApplyTheme } from '../../src/settings/hooks';

// The reader and the engine load on demand, so the shelf does not pay for them.
const ReaderScreen = lazy(() => import('../../src/features/reader/ReaderScreen'));
const OpenScreen = lazy(() => import('../../src/features/open/OpenScreen'));

function Screens() {
  const route = useRoute();
  useApplyTheme();
  if (route.name === 'book') {
    return (
      <Suspense fallback={<div className="h-full bg-paper" />}>
        <ReaderScreen key={route.bookId} bookId={route.bookId} />
      </Suspense>
    );
  }
  if (route.name === 'open') {
    return (
      <Suspense fallback={<div className="h-full bg-page" />}>
        <OpenScreen key={`${route.token ?? ''} ${route.url}`} url={route.url} token={route.token} />
      </Suspense>
    );
  }
  return <ShelfScreen />;
}

export function App() {
  return (
    <I18nProvider>
      <Tooltip.Provider delayDuration={500} skipDelayDuration={200}>
        <Screens />
        <PalingoDialog />
      </Tooltip.Provider>
    </I18nProvider>
  );
}
