import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { HeroBrainElement } from './HeroBrainElement';
import { NeuralSynapseCanvas } from './NeuralSynapseCanvas';
import { PinInput } from './PinInput';
import { BiometricIcon } from './BiometricIcon';
import {
  AlertCircle,
  Loader2,
  ArrowLeft,
  Mail,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';

type ScreenMode = 'unlock' | 'recovery';
type RecoveryStep = 'request-link' | 'check-email' | 'enter-pin' | 'confirm-pin';

interface WelcomeQuoteConfig {
  quote: string;
  highlight?: string;
  subtitle?: string;
}

const LAST_QUOTE_INDEX_KEY = 'second-brain.last-welcome-quote-index';

/**
 * Returns the owner's first name dynamically extracted from user profile, email, or metadata.
 */
function resolveOwnerDisplayName(userEmail?: string | null, userName?: string | null): string {
  if (userName && userName.trim().length > 0) {
    return userName.trim().split(' ')[0];
  }
  if (userEmail && userEmail.includes('@')) {
    const handle = userEmail.split('@')[0];
    const match = handle.match(/^([a-zA-Z]+)/);
    if (match && match[1]) {
      return match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
    }
  }
  return 'Renish';
}

/**
 * Curated intellectual quotes designed to sit gracefully under the 'Hey [Name]' headline.
 */
function getWelcomeQuoteTemplates(): WelcomeQuoteConfig[] {
  return [
    {
      quote: 'Welcome to the mind beyond your mind.',
      highlight: 'mind beyond your mind',
      subtitle: 'Synchronizing neural pathways and personal knowledge.',
    },
    {
      quote: 'Your Second Brain awaits.',
      highlight: 'Second Brain awaits',
      subtitle: 'Unlock your consciousness to continue where you left off.',
    },
    {
      quote: 'Step inside your intellectual universe.',
      highlight: 'intellectual universe',
      subtitle: 'Your memories, architectures, and synthesis are ready.',
    },
    {
      quote: 'Your neural universe is awake.',
      highlight: 'neural universe is awake',
      subtitle: 'Enter your 6-digit PIN to access your workspace.',
    },
    {
      quote: 'Unlock another dimension of your mind.',
      highlight: 'dimension of your mind',
      subtitle: 'Every thought preserved, indexed, and timeless.',
    },
    {
      quote: 'Where your thoughts become timeless.',
      highlight: 'thoughts become timeless',
      subtitle: 'Where human intellect meets digital intelligence.',
    },
  ];
}

/**
 * Selects a random quote avoiding consecutive repetition using sessionStorage.
 */
function pickNonConsecutiveQuote(): WelcomeQuoteConfig {
  const templates = getWelcomeQuoteTemplates();
  let lastIndex = -1;
  try {
    const stored = sessionStorage.getItem(LAST_QUOTE_INDEX_KEY);
    if (stored !== null) lastIndex = parseInt(stored, 10);
  } catch {
    // sessionStorage unavailable
  }

  let nextIndex = Math.floor(Math.random() * templates.length);
  if (templates.length > 1 && nextIndex === lastIndex) {
    nextIndex = (nextIndex + 1 + Math.floor(Math.random() * (templates.length - 1))) % templates.length;
  }

  try {
    sessionStorage.setItem(LAST_QUOTE_INDEX_KEY, nextIndex.toString());
  } catch {
    // Ignore
  }

  return templates[nextIndex];
}

export function AuthGateScreen() {
  const {
    user,
    session,
    authStatus,
    isAuthenticated,
    unlockWithPin,
    unlockWithPasskey,
    sendMagicLink,
    setupPinWithMagicLink,
    error,
    clearError,
  } = useAuth();

  const { settings, resolvedTheme } = useSettings();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState<ScreenMode>('unlock');
  const [pin, setPin] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [isAwakened, setIsAwakened] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  // Lockout countdown timer
  const [countdownSeconds, setCountdownSeconds] = useState(0);

  // Recovery state
  const [recoveryStep, setRecoveryStep] = useState<RecoveryStep>('request-link');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  // Dynamically resolve owner name and pick welcome quote on mount
  const ownerName = useMemo(() => {
    const rawEmail = session?.user?.email || user?.email || 'renish.bhuva.07@gmail.com';
    const rawName = (session?.user?.user_metadata?.full_name as string) || (user?.user_metadata?.full_name as string);
    return resolveOwnerDisplayName(rawEmail, rawName);
  }, [session, user]);

  const [welcomeQuote] = useState<WelcomeQuoteConfig>(() => pickNonConsecutiveQuote());

  // Destination resolver: navigate back to intended protected page or default to '/'
  const destination = (location.state as { from?: { pathname?: string; search?: string } })?.from?.pathname || '/';

  // Navigate once authenticated if already at /unlock
  const hasNavigatedRef = useRef(false);
  const handleSuccessfulUnlockRedirect = useCallback(() => {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;
    setIsAwakened(true);
    // Safe internal redirect only (strip leading slashes / avoid open redirects)
    const target = destination.startsWith('/') && !destination.startsWith('//') ? destination : '/';
    // If target is '/unlock', go to '/' to prevent loop
    const safeTarget = target === '/unlock' ? '/' : target;
    navigate(safeTarget, { replace: true });
  }, [destination, navigate]);

  // If already authenticated (e.g. user navigated to /unlock directly while logged in)
  useEffect(() => {
    if (isAuthenticated && !isAwakened) {
      handleSuccessfulUnlockRedirect();
    }
  }, [isAuthenticated, isAwakened, handleSuccessfulUnlockRedirect]);

  // 1. Sync active recovery from server state
  useEffect(() => {
    if (authStatus?.recovery_in_progress) {
      setMode('recovery');
    }
  }, [authStatus]);

  // 2. Automatically advance to PIN reset when recovery Magic Link session arrives
  useEffect(() => {
    if (session?.user && (mode === 'recovery' || authStatus?.recovery_in_progress)) {
      if (recoveryStep === 'request-link' || recoveryStep === 'check-email') {
        setRecoveryStep('enter-pin');
        setErrorMessage(null);
      }
    }
  }, [session, mode, authStatus, recoveryStep]);

  // 3. Sync remaining lockout seconds
  useEffect(() => {
    if (authStatus?.is_locked && authStatus.remaining_seconds > 0) {
      setCountdownSeconds(authStatus.remaining_seconds);
    }
  }, [authStatus]);

  // 4. Live tick-down for lockout
  useEffect(() => {
    if (countdownSeconds <= 0) return;
    const interval = setInterval(() => {
      setCountdownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [countdownSeconds]);

  // 5. Live tick-down for resend cooldown
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [countdownSeconds, resendCooldown]);

  const isLockedOut = countdownSeconds > 0;

  const formatCountdown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return m > 0 ? `${m}m ${s < 10 ? '0' : ''}${s}s` : `${s}s`;
  };

  // PIN Unlock Submission
  const handlePinSubmit = useCallback(
    async (submittedPin: string) => {
      if (isSubmittingRef.current || isSubmitting || isLockedOut || isAwakened) return;

      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setErrorMessage(null);
      clearError();

      try {
        const result = await unlockWithPin(submittedPin);

        if (result.success) {
          handleSuccessfulUnlockRedirect();
        } else {
          setErrorMessage(
            result.remaining_attempts !== undefined
              ? `Incorrect PIN. ${result.remaining_attempts} ${
                  result.remaining_attempts === 1 ? 'attempt' : 'attempts'
                } remaining.`
              : result.error || 'Incorrect PIN. Please try again.'
          );
          setShakeKey((k) => k + 1);
          setPin('');
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Verification failed');
        setShakeKey((k) => k + 1);
        setPin('');
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [isSubmitting, isLockedOut, isAwakened, unlockWithPin, clearError, handleSuccessfulUnlockRedirect]
  );

  // Biometric Unlock
  const handlePasskeyUnlock = async () => {
    if (isSubmitting || isLockedOut || isAwakened) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    clearError();

    try {
      const result = await unlockWithPasskey();
      if (result.success) {
        handleSuccessfulUnlockRedirect();
      } else if (result.error) {
        setErrorMessage(result.error);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Biometric unlock failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Send Magic Link for Recovery
  const handleSendRecoveryLink = async () => {
    if (resendCooldown > 0 || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    clearError();

    try {
      const res = await sendMagicLink('recovery');

      if (res.success) {
        setRecoveryStep('check-email');
        setResendCooldown(60);
      } else {
        setErrorMessage(res.error || 'Failed to dispatch recovery email');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to dispatch recovery link');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Finalize New PIN after Recovery Verification
  const handleFinalizePinReset = async () => {
    if (newPin.length !== 6 || confirmPin.length !== 6) return;
    if (newPin !== confirmPin) {
      setErrorMessage('PINs do not match. Please re-enter.');
      setConfirmPin('');
      setShakeKey((k) => k + 1);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await setupPinWithMagicLink(newPin, true);

      if (res.success) {
        const unlockRes = await unlockWithPin(newPin);
        if (unlockRes.success) {
          handleSuccessfulUnlockRedirect();
        }
      } else {
        setErrorMessage(res.error || 'Failed to reset PIN');
        setShakeKey((k) => k + 1);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to reset PIN');
      setShakeKey((k) => k + 1);
    } finally {
      setIsSubmitting(false);
    }
  };

  const compatiblePasskeys = useMemo(() => {
    if (!authStatus) return [];
    if (Array.isArray(authStatus.compatible_passkeys)) {
      return authStatus.compatible_passkeys;
    }
    if (!authStatus.current_rp_id) return [];
    return authStatus.passkeys.filter((p) => p.rp_id === authStatus.current_rp_id);
  }, [authStatus]);

  const isOriginAllowed = authStatus?.origin_allowed !== false;
  const hasPasskeysEnrolled = isOriginAllowed && compatiblePasskeys.length > 0;
  const hasIncompatiblePasskeysOnly =
    Boolean(authStatus?.passkeys && authStatus.passkeys.length > 0) &&
    compatiblePasskeys.length === 0;
  const isPinConfigured = authStatus?.has_pin ?? true;

  const isDark = resolvedTheme === 'dark';
  const isArctic = settings.colorScheme === 'arctic';

  return (
    <div className="relative flex h-screen h-[100dvh] max-h-[100dvh] w-full flex-col items-center justify-between overflow-hidden bg-canvas px-4 py-[3vh] text-ink selection:bg-accent/20">
      {/* 1. Edge-to-Edge Full-Screen Neural Synapse & Starfield Canvas */}
      <NeuralSynapseCanvas
        colorScheme={settings.colorScheme}
        isDark={isDark}
        isAwakened={isAwakened}
      />

      {/* 2. Dynamic Ambient Background Illumination Blooms */}
      <div
        className={`pointer-events-none fixed -top-48 left-1/2 -z-10 h-[650px] w-[750px] -translate-x-1/2 rounded-full blur-[140px] transition-opacity duration-1000 ${
          isDark
            ? isArctic
              ? 'bg-red-950/25'
              : 'bg-purple-950/25'
            : isArctic
            ? 'bg-red-500/8'
            : 'bg-purple-500/8'
        }`}
        aria-hidden="true"
      />
      <div
        className={`pointer-events-none fixed -bottom-48 left-1/2 -z-10 h-[550px] w-[650px] -translate-x-1/2 rounded-full blur-[120px] transition-opacity duration-1000 ${
          isDark
            ? isArctic
              ? 'bg-sky-950/20'
              : 'bg-indigo-950/20'
            : isArctic
            ? 'bg-sky-500/8'
            : 'bg-indigo-500/8'
        }`}
        aria-hidden="true"
      />

      {/* 3. Main Composition Container with Smooth Staggered Motion */}
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 my-auto flex w-full max-w-6xl flex-col items-center px-4 sm:px-8 md:px-12 text-center"
      >
        {/* ================================================================== */}
        {/* HERO BRAIN ELEMENT — Neural Core                                  */}
        {/* ================================================================== */}
        <div className="mb-[1.5vh]">
          <HeroBrainElement
            isAwakened={isAwakened}
            isSubmitting={isSubmitting}
          />
        </div>

        {/* ================================================================== */}
        {/* VIEW 0: Security Notice if PIN not yet initialized via CLI         */}
        {/* ================================================================== */}
        {!isPinConfigured && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-sm rounded-2xl border border-line bg-surface/85 p-6 backdrop-blur-md shadow-soft"
          >
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/10 text-amber-600">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <h1 className="text-lg font-serif font-medium text-ink">
              Owner PIN Setup Required
            </h1>
            <p className="mt-2 text-xs text-muted leading-relaxed">
              For security, the initial workspace PIN must be initialized using the administrative terminal script.
            </p>
            <div className="mt-4 rounded-xl bg-surface-2 p-3 text-left font-mono text-[11px] text-ink">
              npm run init:pin
            </div>
            <p className="mt-3 text-[11px] text-muted">
              Run the command above in your project root to set your 6-digit PIN.
            </p>
          </motion.div>
        )}

        {/* ================================================================== */}
        {/* VIEW 1: Standard Welcome Screen & PIN Input                         */}
        {/* ================================================================== */}
        {isPinConfigured && mode === 'unlock' && (
          <div className="flex w-full flex-col items-center">
            {/* Extraordinary Editorial Headline — Two-Line Layout: Greeting + Quote */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.18, duration: 0.7 }}
              className="w-full px-2"
            >
              {isAwakened ? (
                <div>
                  <h1 className="font-brand text-[clamp(2rem,5vw,4rem)] font-bold tracking-tight text-ink whitespace-nowrap leading-none select-none">
                    Awakening <span className="bg-gradient-to-r from-accent via-accent to-accent-2 bg-clip-text text-transparent">Workspace</span>
                  </h1>
                  <p className="mt-3 text-xs sm:text-sm text-muted font-normal leading-relaxed max-w-sm mx-auto">
                    Neural pathways synchronized. Entering workspace...
                  </p>
                </div>
              ) : (
                <div>
                  {/* Line 1: Hey Renish (Big Fonts) */}
                  <h1 className="font-brand text-[clamp(2.5rem,6.5vw,5rem)] font-bold tracking-tight text-ink whitespace-nowrap leading-none select-none">
                    Hey{' '}
                    <span className="bg-gradient-to-r from-accent via-accent to-accent-2 bg-clip-text text-transparent">
                      {ownerName}
                    </span>
                  </h1>

                  {/* Line 2: The Quote with big quotations and without boldness (wraps dynamically on mobile only) */}
                  <h2 className="mt-[1vh] font-brand text-[clamp(1.2rem,3.4vw,3.25rem)] font-normal tracking-tight text-ink whitespace-normal sm:whitespace-nowrap leading-snug sm:leading-tight select-none">
                    {(() => {
                      const trimmed = welcomeQuote.quote.trim();
                      const firstSpace = trimmed.indexOf(' ');
                      const lastSpace = trimmed.lastIndexOf(' ');
                      const openQuote = (
                        <span className="text-[1.5em] font-serif leading-none select-none mr-1 inline-block align-[-0.08em]">
                          &ldquo;
                        </span>
                      );
                      const closeQuote = (
                        <span className="text-[1.5em] font-serif leading-none select-none ml-1 inline-block align-[-0.08em]">
                          &rdquo;
                        </span>
                      );

                      if (firstSpace === -1) {
                        return (
                          <span className="whitespace-nowrap">
                            {openQuote}
                            {trimmed}
                            {closeQuote}
                          </span>
                        );
                      }

                      const firstWord = trimmed.slice(0, firstSpace);
                      const middle = trimmed.slice(firstSpace, lastSpace + 1);
                      const lastWord = trimmed.slice(lastSpace + 1);

                      return (
                        <>
                          <span className="whitespace-nowrap">
                            {openQuote}
                            {firstWord}
                          </span>
                          {middle}
                          <span className="whitespace-nowrap">
                            {lastWord}
                            {closeQuote}
                          </span>
                        </>
                      );
                    })()}
                  </h2>
                </div>
              )}
            </motion.div>

            {/* Masked 6-Box PIN Input: PRESERVED IN ITS ENTIRETY */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.28, duration: 0.6 }}
              className="mt-[2.5vh]"
            >
              <PinInput
                key={shakeKey}
                value={pin}
                onChange={(val) => {
                  setPin(val);
                  if (errorMessage) setErrorMessage(null);
                }}
                onComplete={handlePinSubmit}
                disabled={isSubmitting || isLockedOut || isAwakened}
                hasError={Boolean(errorMessage)}
                autoFocus
              />
            </motion.div>

            {/* Status / Feedback message */}
            <div className="min-h-[1.5rem] mt-[0.8vh] flex items-center justify-center text-xs">
              {isAwakened ? (
                <div className="flex items-center gap-1.5 text-accent font-medium animate-fade-in">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Access granted. Initializing...</span>
                </div>
              ) : isSubmitting ? (
                <div className="flex items-center gap-1.5 text-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  <span>Synchronizing neural state...</span>
                </div>
              ) : isLockedOut ? (
                <div className="flex items-center gap-1.5 text-danger font-medium">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Too many failed attempts. Try again in {formatCountdown(countdownSeconds)}.</span>
                </div>
              ) : errorMessage || error ? (
                <div className="flex items-center gap-1.5 text-danger font-medium">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{errorMessage || error}</span>
                </div>
              ) : null}
            </div>

            {/* Biometric Touch ID / Face ID / Passkey Trigger — Circular Glassy Button with Tooltip */}
            {hasPasskeysEnrolled && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.36, duration: 0.5 }}
                className="mt-[1.2vh] relative flex items-center justify-center"
              >
                <div className="group relative flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handlePasskeyUnlock}
                    disabled={isSubmitting || isLockedOut || isAwakened}
                    aria-label="Unlock with Face ID / Touch ID"
                    className="relative flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-line/80 bg-surface/60 backdrop-blur-md text-ink shadow-soft transition-all duration-300 hover:scale-105 hover:bg-surface/85 hover:border-accent/40 hover:shadow-lift active:scale-95 disabled:pointer-events-none disabled:opacity-40 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                  >
                    {/* Subtle ambient glass glow ring */}
                    <span className="pointer-events-none absolute -inset-1 rounded-full bg-accent/10 opacity-0 blur-sm transition-opacity duration-300 group-hover:opacity-100" />
                    <BiometricIcon className="relative z-10 h-6 w-6 sm:h-7 sm:w-7 text-accent transition-transform duration-300 group-hover:scale-110" />
                  </button>

                  {/* Elegant Floating Tooltip */}
                  <div
                    role="tooltip"
                    className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-line/80 bg-surface/90 backdrop-blur-md px-2.5 py-1 text-[11px] font-medium text-ink shadow-soft opacity-0 translate-y-1 transition-all duration-200 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0"
                  >
                    Unlock with Face ID / Touch ID
                    <div className="absolute left-1/2 -bottom-1 -translate-x-1/2 h-2 w-2 rotate-45 border-r border-b border-line/80 bg-surface" />
                  </div>
                </div>
              </motion.div>
            )}

            {/* Domain-Specific Passkey Guidance when existing passkeys belong to another domain */}
            {!hasPasskeysEnrolled && hasIncompatiblePasskeysOnly && (
              <p className="mt-[1.2vh] max-w-xs text-[11px] text-muted leading-relaxed">
                {!isOriginAllowed
                  ? 'Passkey unlock is unavailable on this origin. Use your 6-digit PIN or open your production domain.'
                  : `No passkey registered for ${authStatus?.current_rp_id || window.location.hostname} yet. Unlock with your PIN and register one in Settings.`}
              </p>
            )}

            {/* Recovery & Subtitle Footer */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.46, duration: 0.5 }}
              className="mt-[2.2vh] flex flex-col items-center gap-[0.8vh]"
            >
              <button
                type="button"
                onClick={() => {
                  setMode('recovery');
                  setRecoveryStep('request-link');
                  setErrorMessage(null);
                  clearError();
                }}
                disabled={isSubmitting || isAwakened}
                className="text-xs text-muted hover:text-ink transition-colors underline-offset-4 hover:underline cursor-pointer disabled:opacity-40"
              >
                Forgot PIN?
              </button>

              {/* Refined Brand Subtitle: Where your thoughts become timeless. */}
              <div className="flex items-center gap-2 text-xs text-muted/70 tracking-wide font-serif italic select-none">
                <span className="h-px w-6 bg-gradient-to-r from-transparent to-muted/40" />
                <span>Where your thoughts become timeless.</span>
                <span className="h-px w-6 bg-gradient-to-l from-transparent to-muted/40" />
              </div>
            </motion.div>
          </div>
        )}

        {/* ================================================================== */}
        {/* VIEW 2: PIN Recovery via Magic Link                                */}
        {/* ================================================================== */}
        {isPinConfigured && mode === 'recovery' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="w-full max-w-sm"
          >
            {recoveryStep !== 'enter-pin' && recoveryStep !== 'confirm-pin' && (
              <button
                type="button"
                onClick={() => {
                  setMode('unlock');
                  setErrorMessage(null);
                  setPin('');
                }}
                className="mb-4 inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to unlock</span>
              </button>
            )}

            <h1 className="text-xl font-brand font-bold tracking-tight text-ink sm:text-2xl">
              {recoveryStep === 'request-link' && 'Reset Workspace PIN'}
              {recoveryStep === 'check-email' && 'Check your email'}
              {recoveryStep === 'enter-pin' && 'Choose New PIN'}
              {recoveryStep === 'confirm-pin' && 'Confirm New PIN'}
            </h1>

            <p className="mt-2 text-xs text-muted">
              {recoveryStep === 'request-link' &&
                `We will send a secure sign-in link to ${session?.user?.email || user?.email || 'renish.bhuva.07@gmail.com'}.`}
              {recoveryStep === 'check-email' &&
                `We sent a sign-in link to ${session?.user?.email || user?.email || 'renish.bhuva.07@gmail.com'}. Click the link in your email to continue.`}
              {recoveryStep === 'enter-pin' && 'Enter 6 digits for your new PIN.'}
              {recoveryStep === 'confirm-pin' && 'Re-enter your 6-digit PIN to confirm.'}
            </p>

            {/* STEP 1: Send Recovery Link */}
            {recoveryStep === 'request-link' && (
              <div className="mt-6">
                <button
                  type="button"
                  onClick={handleSendRecoveryLink}
                  disabled={isSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-medium text-surface shadow-sm transition-all hover:bg-ink/90 active:scale-98 disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Mail className="h-3.5 w-3.5" />
                  )}
                  <span>Send Verification Link</span>
                </button>
              </div>
            )}

            {/* STEP 2: Check Email Notice */}
            {recoveryStep === 'check-email' && (
              <div className="mt-6 rounded-2xl border border-line bg-surface/80 p-5 text-center shadow-xs backdrop-blur-sm">
                <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-accent/10 text-accent">
                  <Mail className="h-5 w-5" />
                </div>
                <p className="text-xs text-ink font-medium">
                  Verification link sent
                </p>
                <p className="mt-1 text-[11px] text-muted leading-relaxed">
                  Open your email and click the link. This screen will automatically update.
                </p>

                <div className="mt-5 border-t border-line pt-4">
                  <button
                    type="button"
                    onClick={handleSendRecoveryLink}
                    disabled={resendCooldown > 0 || isSubmitting}
                    className="text-xs text-accent hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer"
                  >
                    {resendCooldown > 0
                      ? `Resend link in ${resendCooldown}s`
                      : 'Resend verification link'}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: Enter New 6-Digit PIN */}
            {recoveryStep === 'enter-pin' && (
              <div className="mt-8">
                <PinInput
                  value={newPin}
                  onChange={(val) => {
                    setNewPin(val);
                    if (val.length === 6) {
                      setRecoveryStep('confirm-pin');
                    }
                  }}
                  autoFocus
                />
              </div>
            )}

            {/* STEP 4: Confirm 6-Digit PIN */}
            {recoveryStep === 'confirm-pin' && (
              <div className="mt-8">
                <PinInput
                  key={shakeKey}
                  value={confirmPin}
                  onChange={setConfirmPin}
                  onComplete={handleFinalizePinReset}
                  hasError={Boolean(errorMessage)}
                  autoFocus
                />
              </div>
            )}

            {/* Error Feedback */}
            {(errorMessage || error) && (
              <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-danger">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{errorMessage || error}</span>
              </div>
            )}
          </motion.div>
        )}
      </motion.div>
    </div>
  );
}