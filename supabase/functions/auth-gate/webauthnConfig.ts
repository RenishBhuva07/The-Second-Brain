// ==============================================================================
// Pure WebAuthn Origin Allowlist, RP ID Resolution & Challenge Binding Helpers
// ==============================================================================

export interface TrustedOriginEntry {
  origin: string;
  rpId: string;
}

export interface AllowlistEnvInput {
  allowedOriginsRaw?: string | null;
  rpIdOverride?: string | null;
  rpIdMapRaw?: string | null;
  isLocalSupabaseDev: boolean;
}

export type ResolvedOriginResult =
  | {
      allowed: true;
      origin: string;
      rpId: string;
      requestOrigin: string;
    }
  | {
      allowed: false;
      requestOrigin: string | null;
      reason: string;
    };

export interface StoredChallengePayload {
  challenge: string;
  origin: string;
  rpId: string;
  purpose: 'registration' | 'authentication';
}

export class WebAuthnConfigError extends Error {
  statusCode = 500;
  constructor(message: string) {
    super(message);
    this.name = 'WebAuthnConfigError';
  }
}

const DISALLOWED_PUBLIC_SUFFIXES = new Set([
  'vercel.app',
  'netlify.app',
  'github.io',
  'herokuapp.com',
  'pages.dev',
  'web.app',
  'firebaseapp.com',
  'supabase.co',
  'cloudfront.net',
  'amazonaws.com',
]);

export function isLocalSupabaseEnvironment(params: {
  supabaseUrl?: string | null;
  denoDeploymentId?: string | null;
}): boolean {
  if (params.denoDeploymentId && params.denoDeploymentId.trim().length > 0) {
    return false;
  }
  const urlStr = (params.supabaseUrl || '').trim();
  if (!urlStr) return false;

  try {
    const parsed = new URL(urlStr);
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === 'kong')
    );
  } catch {
    return false;
  }
}

export function isValidRpIdForHostname(hostname: string, candidateRpId: string): boolean {
  const host = hostname.trim().toLowerCase();
  const rpId = candidateRpId.trim().toLowerCase();

  if (!host || !rpId) return false;
  if (rpId.includes('*') || rpId.includes(':') || rpId.includes('/')) return false;
  if (DISALLOWED_PUBLIC_SUFFIXES.has(rpId)) return false;

  if (host === 'localhost') {
    return rpId === 'localhost';
  }

  if (rpId === 'localhost') {
    return false;
  }

  // Require at least two DNS labels for non-localhost domains
  if (!rpId.includes('.')) {
    return false;
  }

  return host === rpId || host.endsWith(`.${rpId}`);
}

export function parseRpIdMap(rawMap?: string | null): Map<string, string> {
  const map = new Map<string, string>();
  const trimmed = (rawMap || '').trim();
  if (!trimmed) return map;

  if (trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new WebAuthnConfigError('Invalid JSON in WEBAUTHN_RP_ID_MAP');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new WebAuthnConfigError('WEBAUTHN_RP_ID_MAP JSON must be an object of origin -> rpId');
    }
    for (const [originKey, rpIdVal] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof rpIdVal !== 'string') {
        throw new WebAuthnConfigError(`Invalid RP ID value for origin "${originKey}"`);
      }
      map.set(originKey.trim(), rpIdVal.trim().toLowerCase());
    }
    return map;
  }

  for (const pair of trimmed.split(',')) {
    const cleanPair = pair.trim();
    if (!cleanPair) continue;
    const eqIndex = cleanPair.indexOf('=');
    if (eqIndex <= 0) {
      throw new WebAuthnConfigError(`Malformed WEBAUTHN_RP_ID_MAP entry: "${cleanPair}"`);
    }
    const originKey = cleanPair.slice(0, eqIndex).trim();
    const rpIdVal = cleanPair.slice(eqIndex + 1).trim().toLowerCase();
    map.set(originKey, rpIdVal);
  }

  return map;
}

export function buildTrustedWebAuthnAllowlist(
  env: AllowlistEnvInput
): Map<string, TrustedOriginEntry> {
  let rawOrigins = (env.allowedOriginsRaw || '').trim();

  if (!rawOrigins) {
    if (env.isLocalSupabaseDev) {
      rawOrigins = 'http://localhost:5173,http://localhost:4173';
    } else {
      throw new WebAuthnConfigError(
        'Server WebAuthn configuration error: ALLOWED_ORIGIN is not configured'
      );
    }
  }

  const rpIdMap = parseRpIdMap(env.rpIdMapRaw);
  const rpIdOverride = (env.rpIdOverride || '').trim().toLowerCase();
  const allowlist = new Map<string, TrustedOriginEntry>();

  for (const token of rawOrigins.split(',')) {
    const entry = token.trim();
    if (!entry) continue;

    if (entry.includes('*')) {
      throw new WebAuthnConfigError(
        `Wildcard origins are not permitted in ALLOWED_ORIGIN: "${entry}"`
      );
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(entry);
    } catch {
      throw new WebAuthnConfigError(`Invalid origin URL in ALLOWED_ORIGIN: "${entry}"`);
    }

    if (parsedUrl.origin !== entry) {
      throw new WebAuthnConfigError(
        `ALLOWED_ORIGIN entries must be exact origins without trailing slash or path: "${entry}"`
      );
    }

    const isHttps = parsedUrl.protocol === 'https:';
    const isLocalHttp = parsedUrl.protocol === 'http:' && parsedUrl.hostname === 'localhost';
    if (!isHttps && !isLocalHttp) {
      throw new WebAuthnConfigError(
        `Insecure WebAuthn origin "${entry}": HTTPS is required for non-localhost domains`
      );
    }

    let resolvedRpId = parsedUrl.hostname.toLowerCase();

    const mappedRpId = rpIdMap.get(parsedUrl.origin);
    if (mappedRpId) {
      if (!isValidRpIdForHostname(parsedUrl.hostname, mappedRpId)) {
        throw new WebAuthnConfigError(
          `Mapped RP ID "${mappedRpId}" is not valid for origin "${parsedUrl.origin}"`
        );
      }
      resolvedRpId = mappedRpId;
    } else if (
      rpIdOverride &&
      rpIdOverride !== 'localhost' &&
      isValidRpIdForHostname(parsedUrl.hostname, rpIdOverride)
    ) {
      resolvedRpId = rpIdOverride;
    }

    if (!isValidRpIdForHostname(parsedUrl.hostname, resolvedRpId)) {
      throw new WebAuthnConfigError(
        `Resolved RP ID "${resolvedRpId}" is not valid for origin "${parsedUrl.origin}"`
      );
    }

    allowlist.set(parsedUrl.origin, {
      origin: parsedUrl.origin,
      rpId: resolvedRpId,
    });
  }

  if (allowlist.size === 0) {
    throw new WebAuthnConfigError(
      'Server WebAuthn configuration error: ALLOWED_ORIGIN contains no valid origins'
    );
  }

  return allowlist;
}

export function extractRequestOrigin(headers: Pick<Headers, 'get'>): string | null {
  const originHeader = headers.get('origin')?.trim();
  if (originHeader && originHeader !== 'null') {
    try {
      return new URL(originHeader).origin;
    } catch {
      return null;
    }
  }

  const refererHeader = headers.get('referer')?.trim();
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin;
    } catch {
      return null;
    }
  }

  return null;
}

export function resolveRequestOriginConfig(
  headers: Pick<Headers, 'get'>,
  allowlist: Map<string, TrustedOriginEntry>
): ResolvedOriginResult {
  const requestOrigin = extractRequestOrigin(headers);
  if (!requestOrigin) {
    return {
      allowed: false,
      requestOrigin: null,
      reason: 'Missing request origin for WebAuthn verification',
    };
  }

  const entry = allowlist.get(requestOrigin);
  if (!entry) {
    return {
      allowed: false,
      requestOrigin,
      reason: `Untrusted origin "${requestOrigin}". Access is restricted to configured application domains.`,
    };
  }

  return {
    allowed: true,
    origin: entry.origin,
    rpId: entry.rpId,
    requestOrigin,
  };
}

export function serializeChallengePayload(payload: StoredChallengePayload): string {
  return JSON.stringify(payload);
}

export function parseStoredChallengePayload(
  raw: string | null | undefined
): StoredChallengePayload | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<StoredChallengePayload>;
      if (
        typeof parsed.challenge === 'string' &&
        typeof parsed.origin === 'string' &&
        typeof parsed.rpId === 'string' &&
        (parsed.purpose === 'registration' || parsed.purpose === 'authentication')
      ) {
        return {
          challenge: parsed.challenge,
          origin: parsed.origin,
          rpId: parsed.rpId,
          purpose: parsed.purpose,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  return null;
}
