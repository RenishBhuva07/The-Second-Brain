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

export type OsFamily =
  | 'macOS'
  | 'iOS'
  | 'iPadOS'
  | 'Windows'
  | 'Android'
  | 'Linux'
  | 'ChromeOS'
  | 'Unknown';

export type BrowserFamily =
  | 'Arc'
  | 'Brave'
  | 'Edge'
  | 'Chrome'
  | 'Firefox'
  | 'Safari'
  | 'Opera'
  | 'Unknown';

export type DeviceClass = 'desktop' | 'mobile' | 'tablet' | 'unknown';

export interface CoarseDeviceMetadata {
  os_family: OsFamily;
  browser_family: BrowserFamily;
  device_class: DeviceClass;
}

interface NavigatorUADataLike {
  platform?: string;
  mobile?: boolean;
  brands?: Array<{ brand?: string }>;
}

/**
 * Best-effort, privacy-first coarse device metadata detector.
 * Returns only allowlisted OS family, browser family, and device class.
 * Never collects raw user-agent strings, IPs, or hardware fingerprints.
 */
export function detectCoarseDeviceMetadata(input?: {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  userAgentData?: NavigatorUADataLike | null;
}): CoarseDeviceMetadata {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { userAgentData?: NavigatorUADataLike })
      : undefined;

  const ua = input?.userAgent ?? nav?.userAgent ?? '';
  const plat = input?.platform ?? nav?.platform ?? '';
  const touchPoints = input?.maxTouchPoints ?? nav?.maxTouchPoints ?? 0;
  const uaData = input?.userAgentData !== undefined ? input.userAgentData : nav?.userAgentData;

  const os_family = detectOsFamily(ua, plat, touchPoints, uaData);
  const browser_family = detectBrowserFamily(ua, uaData);
  const device_class = detectDeviceClass(ua, os_family, uaData);

  return { os_family, browser_family, device_class };
}

function detectOsFamily(
  ua: string,
  plat: string,
  touchPoints: number,
  uaData?: NavigatorUADataLike | null
): OsFamily {
  const hintPlatform = (uaData?.platform || '').toLowerCase();

  if (/\bCrOS\b/i.test(ua) || hintPlatform.includes('chrome os')) {
    return 'ChromeOS';
  }
  if (/Android/i.test(ua) || hintPlatform === 'android') {
    return 'Android';
  }
  if (isIPhoneDevice(ua, plat)) {
    return 'iOS';
  }
  if (/\biPad\b/i.test(ua) || plat === 'iPad' || (plat === 'MacIntel' && touchPoints > 1)) {
    return 'iPadOS';
  }
  if (/\biPod\b/i.test(ua)) {
    return 'iOS';
  }
  if (
    /Macintosh|Mac OS X/i.test(ua) ||
    plat.startsWith('Mac') ||
    hintPlatform === 'macos'
  ) {
    return 'macOS';
  }
  if (/Windows/i.test(ua) || plat.startsWith('Win') || hintPlatform === 'windows') {
    return 'Windows';
  }
  if (/Linux/i.test(ua) || plat.startsWith('Linux') || hintPlatform === 'linux') {
    return 'Linux';
  }
  return 'Unknown';
}

function detectBrowserFamily(
  ua: string,
  uaData?: NavigatorUADataLike | null
): BrowserFamily {
  const brands = (uaData?.brands || []).map((b) => (b.brand || '').toLowerCase());

  if (brands.some((b) => b.includes('brave')) || /\bBrave\b/i.test(ua)) {
    return 'Brave';
  }
  if (/\bArc\b/i.test(ua)) {
    return 'Arc';
  }
  if (brands.some((b) => b.includes('edge')) || /\bEdg(?:A|iOS|e)?\//i.test(ua)) {
    return 'Edge';
  }
  if (brands.some((b) => b.includes('opera')) || /\bOPR\/|\bOpera\b/i.test(ua)) {
    return 'Opera';
  }
  if (/\bFirefox\/|\bFxiOS\//i.test(ua)) {
    return 'Firefox';
  }
  if (
    brands.some((b) => b.includes('google chrome') || b.includes('chromium')) ||
    /\bChrome\/|\bCriOS\//i.test(ua)
  ) {
    return 'Chrome';
  }
  if (/\bSafari\//i.test(ua) && !/\bChrome\/|\bCriOS\/|\bChromium\//i.test(ua)) {
    return 'Safari';
  }
  return 'Unknown';
}

function detectDeviceClass(
  ua: string,
  osFamily: OsFamily,
  uaData?: NavigatorUADataLike | null
): DeviceClass {
  if (osFamily === 'iPadOS' || /\biPad\b|\bTablet\b/i.test(ua)) {
    return 'tablet';
  }
  if (osFamily === 'Android' && !/\bMobile\b/i.test(ua) && uaData?.mobile !== true) {
    return 'tablet';
  }
  if (osFamily === 'iOS' || uaData?.mobile === true || /\bMobile\b|\biPhone\b/i.test(ua)) {
    return 'mobile';
  }
  if (
    osFamily === 'macOS' ||
    osFamily === 'Windows' ||
    osFamily === 'Linux' ||
    osFamily === 'ChromeOS'
  ) {
    return 'desktop';
  }
  return 'unknown';
}

export function suggestDeviceName(meta: CoarseDeviceMetadata): string {
  const osLabel =
    meta.os_family === 'macOS'
      ? 'Mac'
      : meta.os_family === 'iOS'
        ? 'iPhone'
        : meta.os_family === 'iPadOS'
          ? 'iPad'
          : meta.os_family === 'Windows'
            ? 'Windows PC'
            : meta.os_family === 'Unknown'
              ? 'Device'
              : meta.os_family;

  if (meta.browser_family !== 'Unknown') {
    return `${osLabel} · ${meta.browser_family}`;
  }
  return osLabel === 'Device' ? 'Primary Device' : osLabel;
}

export type SessionActivityStatus = 'Current Session' | 'Recently Active' | 'Authorized';

export const RECENTLY_ACTIVE_WINDOW_MS = 5 * 60 * 1000;

/**
 * Classifies an authorized session accurately without claiming "Online"
 * merely from database presence.
 */
export function classifySessionStatus(params: {
  isCurrent: boolean;
  lastActiveAt: string | null;
  nowMs?: number;
}): SessionActivityStatus {
  if (params.isCurrent) {
    return 'Current Session';
  }
  if (params.lastActiveAt) {
    const ts = new Date(params.lastActiveAt).getTime();
    const now = params.nowMs ?? Date.now();
    if (Number.isFinite(ts) && now - ts <= RECENTLY_ACTIVE_WINDOW_MS && now - ts >= -60_000) {
      return 'Recently Active';
    }
  }
  return 'Authorized';
}

export function formatFallbackDeviceName(meta: {
  browser_family?: string | null;
  os_family?: string | null;
}): string {
  const browser =
    meta.browser_family && meta.browser_family !== 'Unknown' ? meta.browser_family : null;
  const os = meta.os_family && meta.os_family !== 'Unknown' ? meta.os_family : null;

  if (browser && os) return `${browser} on ${os}`;
  if (browser) return `${browser} browser`;
  if (os) return `${os} device`;
  return 'Unknown device';
}

export function formatBrowserOsLabel(meta: {
  browser_family?: string | null;
  os_family?: string | null;
}): string {
  const browser =
    meta.browser_family && meta.browser_family !== 'Unknown' ? meta.browser_family : null;
  const os = meta.os_family && meta.os_family !== 'Unknown' ? meta.os_family : null;
  if (browser && os) return `${browser} · ${os}`;
  return browser || os || 'Browser';
}

export function formatLastActiveLabel(
  iso: string | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!iso) return 'Activity unavailable';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Activity unavailable';

  const diffMs = Math.max(0, nowMs - ts);
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'Last active just now';
  if (diffMins === 1) return 'Last active 1 minute ago';
  if (diffMins < 60) return `Last active ${diffMins} minutes ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours === 1) return 'Last active 1 hour ago';
  if (diffHours < 24) return `Last active ${diffHours} hours ago`;

  const today = new Date(nowMs);
  const yesterday = new Date(nowMs - 86_400_000);
  const target = new Date(ts);
  if (
    target.getFullYear() === yesterday.getFullYear() &&
    target.getMonth() === yesterday.getMonth() &&
    target.getDate() === yesterday.getDate() &&
    (target.getFullYear() !== today.getFullYear() ||
      target.getMonth() !== today.getMonth() ||
      target.getDate() !== today.getDate())
  ) {
    return 'Last active yesterday';
  }

  return `Last active ${target.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })}`;
}
