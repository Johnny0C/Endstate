// Hash routes (spike c finding 1): they work offline on any host path and from the zip launcher.
import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'project'; projectId: string }
  | { name: 'sketch'; projectId: string; sketchId: string }
  | { name: 'notFound'; hash: string };

const SEGMENT = /^[A-Za-z0-9_-]+$/;

/** Parses a location hash such as "#/project/abc/sketch/def". Pure, so it is unit-tested. */
export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '').replace(/\/+$/, '');
  if (path === '' || path === '/') return { name: 'home' };
  const parts = path.split('/').slice(1);
  if (parts.some((p) => !SEGMENT.test(p))) return { name: 'notFound', hash };
  const [kind, projectId, sub, sketchId, ...rest] = parts;
  if (kind === 'project' && projectId && rest.length === 0) {
    if (sub === undefined) return { name: 'project', projectId };
    if (sub === 'sketch' && sketchId) return { name: 'sketch', projectId, sketchId };
  }
  return { name: 'notFound', hash };
}

export function hrefFor(route: Exclude<Route, { name: 'notFound' }>): string {
  switch (route.name) {
    case 'home':
      return '#/';
    case 'project':
      return `#/project/${route.projectId}`;
    case 'sketch':
      return `#/project/${route.projectId}/sketch/${route.sketchId}`;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseHash(hash);
}
