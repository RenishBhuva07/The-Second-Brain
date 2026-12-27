import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  ShieldCheck,
  Fingerprint,
  Lock,
  LogOut,
  KeyRound,
  Trash2,
  Plus,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Laptop,
  Smartphone,
  Globe,
} from 'lucide-react';
import { PinInput } from '@/components/auth/PinInput';
import { BiometricIcon } from '@/components/auth/BiometricIcon';
import { SettingCard } from '@/components/settings/SettingCard';
import { NeuralDevicesSection } from '@/components/settings/NeuralDevicesSection';

export function SecuritySettingsSection() {
  const {
    authStatus,
    rememberDevice,
    setRememberDevice,
    registerDevicePasskey,
    removeDevicePasskey,
    changePin,
    lockWorkspace,
    signOut,
    signOutAllDevices,
    isTerminating,
  } = useAuth();

  // Change PIN state
  const [showChangePin, setShowChangePin] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinChangeError, setPinChangeError] = useState<string | null>(null);
  const [pinChangeSuccess, setPinChangeSuccess] = useState<string | null>(null);
  const [isChangingPin, setIsChangingPin] = useState(false);

  // Passkey enrollment state
  const [showAddPasskey, setShowAddPasskey] = useState(false);
  const [passkeyLabel, setPasskeyLabel] = useState(() => {
    if (typeof navigator !== 'undefined') {
      if (navigator.userAgent.includes('iPhone')) return 'iPhone Face ID';
      if (navigator.userAgent.includes('iPad')) return 'iPad Passkey';
      if (navigator.userAgent.includes('Macintosh')) return 'MacBook Touch ID';
      if (navigator.userAgent.includes('Android')) return 'Android Device';
    }
    return 'Primary Device';
  });
  const [isEnrollingPasskey, setIsEnrollingPasskey] = useState(false);
  const [passkeyNotice, setPasskeyNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [removingPasskeyId, setRemovingPasskeyId] = useState<string | null>(null);

  // Sign out confirmation state
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);

  // Handle PIN update
  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinChangeError(null);
    setPinChangeSuccess(null);

    if (currentPin.length !== 6) {
      setPinChangeError('Current PIN must be 6 digits');
      return;
    }
    if (newPin.length !== 6) {
      setPinChangeError('New PIN must be 6 digits');
      return;
    }
    if (newPin !== confirmPin) {
      setPinChangeError('New PINs do not match');
      return;
    }

    setIsChangingPin(true);
    try {
      const res = await changePin(currentPin, newPin);
      if (res.success) {
        setPinChangeSuccess('PIN updated successfully!');
        setCurrentPin('');
        setNewPin('');
        setConfirmPin('');
        setTimeout(() => {
          setShowChangePin(false);
          setPinChangeSuccess(null);
        }, 2000);
      } else {
        setPinChangeError(res.error || 'Failed to update PIN');
      }
    } finally {
      setIsChangingPin(false);
    }
  };

  // Handle Passkey registration
  const handleEnrollPasskey = async () => {
    if (isEnrollingPasskey || !passkeyLabel.trim()) return;

    setIsEnrollingPasskey(true);
    setPasskeyNotice(null);

    try {
      const res = await registerDevicePasskey(passkeyLabel.trim());
      if (res.success) {
        setPasskeyNotice({ type: 'success', message: `Enrolled "${passkeyLabel}" successfully!` });
        setShowAddPasskey(false);
        setTimeout(() => setPasskeyNotice(null), 3500);
      } else {
        setPasskeyNotice({ type: 'error', message: res.error || 'Passkey enrollment was canceled or failed' });
      }
    } finally {
      setIsEnrollingPasskey(false);
    }
  };

  // Handle Passkey removal
  const handleRemovePasskey = async (credentialId: string, label: string) => {
    setRemovingPasskeyId(credentialId);
    setPasskeyNotice(null);

    try {
      const res = await removeDevicePasskey(credentialId);
      if (res.success) {
        setPasskeyNotice({ type: 'success', message: `Removed "${label}".` });
        setTimeout(() => setPasskeyNotice(null), 3500);
      } else {
        setPasskeyNotice({ type: 'error', message: res.error || 'Failed to remove passkey' });
      }
    } finally {
      setRemovingPasskeyId(null);
    }
  };

  const passkeys = authStatus?.passkeys || [];
  const currentRpId =
    authStatus?.current_rp_id || (typeof window !== 'undefined' ? window.location.hostname : '');
  const isOriginAllowed = authStatus?.origin_allowed !== false;
  const compatiblePasskeys =
    authStatus?.compatible_passkeys ?? passkeys.filter((p) => p.rp_id === currentRpId);
  const needsDomainPasskey =
    isOriginAllowed && passkeys.length > 0 && compatiblePasskeys.length === 0;

  const getDeviceIcon = (label: string) => {
    const l = label.toLowerCase();
    if (l.includes('mac') || l.includes('laptop') || l.includes('desktop')) return Laptop;
    if (l.includes('phone') || l.includes('mobile') || l.includes('ipad')) return Smartphone;
    return Fingerprint;
  };

  return (
    <div className="space-y-4">
      {/* 1. Owner Identity */}
      <SettingCard
        title="Owner Identity"
        description="The Second Brain is dedicated exclusively to your personal account."
        badge={
          <span className="inline-flex items-center gap-1 rounded-md bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent">
            <ShieldCheck className="h-3 w-3" />
            Verified
          </span>
        }
      >
        <div className="font-mono text-xs font-medium text-ink bg-surface-2/60 px-3 py-1.5 rounded-xl border border-line">
          renish.bhuva.07@gmail.com
        </div>
      </SettingCard>

      {/* 2. Remember This Device Toggle */}
      <SettingCard
        title="Remember This Device"
        description="Stay authenticated across browser reloads and restarts. When disabled, closing the window locks your session."
      >
        <button
          type="button"
          role="switch"
          aria-checked={rememberDevice}
          onClick={() => setRememberDevice(!rememberDevice)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
            rememberDevice ? 'bg-accent' : 'bg-line'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
              rememberDevice ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </SettingCard>

      {/* 3. Biometric Passkeys (Touch ID / Face ID) */}
      <SettingCard
        layout="stacked"
        title="Biometric Passkeys"
        description="Use MacBook Touch ID or mobile Face ID to unlock instantly without typing your PIN."
        headerAction={
          <button
            type="button"
            onClick={() => setShowAddPasskey((prev) => !prev)}
            className="inline-flex items-center gap-1.5 shrink-0 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-soft transition hover:border-accent/40 hover:text-accent cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-accent" />
            <span>Add Passkey</span>
          </button>
        }
      >
        <div className="space-y-4">
          {/* Enrollment Card Form */}
          {showAddPasskey && (
            <div className="rounded-xl border border-accent/20 bg-accent/5 p-4 space-y-3">
              <h3 className="text-xs font-semibold text-ink">Register this device</h3>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={passkeyLabel}
                  onChange={(e) => setPasskeyLabel(e.target.value)}
                  placeholder="e.g. MacBook Pro Touch ID"
                  className="flex-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-muted/60 focus:border-accent focus:outline-hidden"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleEnrollPasskey}
                    disabled={isEnrollingPasskey || !passkeyLabel.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3 py-1.5 text-xs font-semibold text-surface shadow-xs hover:bg-ink/90 disabled:opacity-50 cursor-pointer"
                  >
                    {isEnrollingPasskey ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <BiometricIcon className="h-3.5 w-3.5" />
                    )}
                    <span>Enroll Device</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddPasskey(false)}
                    className="rounded-xl border border-line px-3 py-1.5 text-xs text-muted hover:text-ink cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Feedback notice */}
          {passkeyNotice && (
            <div
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium ${
                passkeyNotice.type === 'success'
                  ? 'bg-accent/10 text-accent'
                  : 'bg-red-500/10 text-red-600 dark:text-red-400'
              }`}
            >
              {passkeyNotice.type === 'success' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{passkeyNotice.message}</span>
            </div>
          )}

          {/* Domain compatibility guidance */}
          {!isOriginAllowed && (
            <div className="flex items-center gap-2 rounded-xl bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-700 dark:text-amber-300">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>
                {authStatus?.origin_error ||
                  'This origin is not in the server WebAuthn allowlist. Passkey registration is only enabled on configured domains.'}
              </span>
            </div>
          )}

          {needsDomainPasskey && (
            <div className="flex items-center gap-2 rounded-xl bg-accent/10 px-4 py-2.5 text-xs font-medium text-accent">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>
                No passkey is registered for <strong>{currentRpId}</strong> yet. Click &quot;Add Passkey&quot; to enable Face ID / Touch ID on this domain (existing passkeys for other domains are preserved).
              </span>
            </div>
          )}

          {/* Enrolled Passkeys List */}
          {passkeys.length > 0 ? (
            <div className="divide-y divide-line/60 rounded-xl border border-line bg-surface-2/30">
              {passkeys.map((p) => {
                const DeviceIcon = getDeviceIcon(p.device_label);
                const isCurrentDomain = Boolean(currentRpId && p.rp_id === currentRpId);
                const enrolledDate = new Date(p.created_at).toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                });
                const lastUsed = p.last_used_at
                  ? new Date(p.last_used_at).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })
                  : 'Never';

                return (
                  <div key={p.id} className="flex items-center justify-between p-3.5 gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-accent">
                        <DeviceIcon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-semibold text-ink truncate">{p.device_label}</p>
                          <span
                            className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-mono ${
                              isCurrentDomain
                                ? 'bg-accent/10 text-accent'
                                : 'bg-surface-2 text-muted border border-line/70'
                            }`}
                          >
                            {p.rp_id}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted">
                          Added {enrolledDate} · Last active {lastUsed}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemovePasskey(p.credential_id, p.device_label)}
                      disabled={removingPasskeyId === p.credential_id}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-muted hover:bg-red-500/10 hover:text-red-500 transition disabled:opacity-50 cursor-pointer"
                      title="Remove passkey"
                    >
                      {removingPasskeyId === p.credential_id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span className="hidden sm:inline">Remove</span>
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted py-1">
              No passkeys registered yet. Click &quot;Add Passkey&quot; to enable Touch ID on this device.
            </p>
          )}
        </div>
      </SettingCard>

      {/* 4. Neural Devices */}
      <NeuralDevicesSection />

      {/* 5. PIN Management */}
      <SettingCard
        layout="stacked"
        title="Six-Digit PIN"
        description="Your primary security code for unlocking your workspace across devices."
        headerAction={
          <button
            type="button"
            onClick={() => {
              setShowChangePin((prev) => !prev);
              setPinChangeError(null);
              setPinChangeSuccess(null);
            }}
            className="inline-flex items-center gap-1.5 shrink-0 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-soft transition hover:border-accent/40 hover:text-accent cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5 text-accent" />
            <span>{showChangePin ? 'Close' : 'Change PIN'}</span>
          </button>
        }
      >
        {showChangePin ? (
          <form onSubmit={handleUpdatePin} className="rounded-xl border border-line bg-surface-2/40 p-4 space-y-4">
            <div className="space-y-3 max-w-md">
              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">Current PIN</label>
                <PinInput
                  value={currentPin}
                  onChange={setCurrentPin}
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">New 6-Digit PIN</label>
                <PinInput
                  value={newPin}
                  onChange={setNewPin}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">Confirm New PIN</label>
                <PinInput
                  value={confirmPin}
                  onChange={setConfirmPin}
                />
              </div>
            </div>

            {pinChangeError && (
              <div className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{pinChangeError}</span>
              </div>
            )}

            {pinChangeSuccess && (
              <div className="flex items-center gap-1.5 text-xs text-accent">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{pinChangeSuccess}</span>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={isChangingPin || currentPin.length !== 6 || newPin.length !== 6 || confirmPin.length !== 6}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-surface shadow-xs hover:bg-ink/90 disabled:opacity-50 cursor-pointer"
              >
                {isChangingPin && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save New PIN</span>
              </button>
              <button
                type="button"
                onClick={() => setShowChangePin(false)}
                className="rounded-xl border border-line px-3 py-2 text-xs text-muted hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}
      </SettingCard>

      {/* 5. Session Actions (Lock & Sign Out) */}
      <SettingCard
        layout="stacked"
        title="Session Actions"
        description="Lock this device immediately, or sign out locally or globally across all devices."
      >
        <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-muted">
            {rememberDevice
              ? 'Persistent session enabled on this browser.'
              : 'Session locks automatically when this window closes.'}
          </span>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={lockWorkspace}
              disabled={isTerminating}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-soft transition hover:border-accent/40 hover:text-accent disabled:opacity-50 cursor-pointer"
              title="Lock workspace on this device"
            >
              <Lock className="h-3.5 w-3.5 text-accent" />
              <span>Lock Workspace</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!confirmSignOutAll) {
                  setConfirmSignOutAll(true);
                  return;
                }
                signOutAllDevices();
              }}
              disabled={isTerminating}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-soft transition disabled:opacity-50 cursor-pointer ${
                confirmSignOutAll
                  ? 'border-danger bg-danger text-white hover:bg-danger/90'
                  : 'border-danger/35 bg-danger/10 text-danger hover:border-danger/60 hover:bg-danger/15'
              }`}
              title="Revoke sessions on all devices"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{confirmSignOutAll ? 'Confirm Sign Out All?' : 'Sign Out All Devices'}</span>
            </button>

            <button
              type="button"
              onClick={signOut}
              disabled={isTerminating}
              className="inline-flex items-center gap-1.5 rounded-xl border border-danger/35 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger shadow-soft transition hover:border-danger/60 hover:bg-danger/15 disabled:opacity-50 cursor-pointer"
              title="Sign out on this device"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </SettingCard>
    </div>
  );
}
