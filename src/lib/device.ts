/**
 * Reliably detects whether the app is accessed from an iPhone (across Safari, Chrome, etc.),
 * without relying on viewport width and without matching iPads, Macs, or Android devices.
 */
export function isIPhoneDevice(
  userAgent?: string,
  platform?: string
): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  const plat =
    platform ?? (typeof navigator !== 'undefined' ? navigator.platform || '' : '');

  if (!ua && !plat) return false;

  // Exclude Android / Windows Mobile user agents that may contain compatibility tokens
  if (/Windows Phone|IEMobile|Android/i.test(ua)) {
    return false;
  }

  if (plat === 'iPhone') {
    return true;
  }

  return /\biPhone\b/i.test(ua) && !/\biPad\b/i.test(ua);
}
