/**
 * Resolves the primary "Back to My Brain" destination based on authentication state.
 */
export function resolveBrainHomeTarget(isAuthenticated: boolean): '/' | '/unlock' {
  return isAuthenticated ? '/' : '/unlock';
}

/**
 * Determines whether there is a valid prior in-app route in React Router history.
 * Prevents "Go Back" from navigating out to an external origin when landed directly.
 */
export function canNavigateBackInApp(historyState: unknown): boolean {
  if (!historyState || typeof historyState !== 'object') return false;
  const idx = (historyState as { idx?: unknown }).idx;
  return typeof idx === 'number' && idx > 0;
}
