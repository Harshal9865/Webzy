export * from './schema';
export * from './data/launchThemes';
export * from './data/payloadBuilder';
export * from './catalogPricing';
export * from './components/TapToOpenCover';
export * from './components/ThemeCardArt';
export * from './components/ThemeRenderer';
export * from './occasions/shared/OccasionPrimitives';
// Individual occasion sites are lazy-loaded inside ThemeRenderer.tsx so pages do not
// eagerly download every theme renderer into First Load JS.
export * from './weddings';

export function getThemesRegistrySummary(): {
  schemaVersion: string;
  status: 'phase1_themes_ready';
} {
  return {
    schemaVersion: '1.0',
    status: 'phase1_themes_ready',
  };
}
