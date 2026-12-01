import { useMemo } from 'react';
import { Fingerprint } from 'lucide-react';
import { isIPhoneDevice } from '@/lib/device';

/**
 * Native-style Apple Face ID scan icon matching Lucide icon sizing and stroke geometry.
 */
export function FaceIdIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Four rounded scan frame corners */}
      <path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8" />
      <path d="M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8" />
      <path d="M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16" />
      <path d="M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16" />
      {/* Eyes */}
      <path d="M8.5 8.5v2" />
      <path d="M15.5 8.5v2" />
      {/* Nose bridge */}
      <path d="M12 8.5v3.75a1 1 0 0 1-1 1h-.25" />
      {/* Smile */}
      <path d="M8.75 15.5q3.25 2.5 6.5 0" />
    </svg>
  );
}

/**
 * Presentation-only biometric icon: renders native-style Face ID on iPhone,
 * and preserves the Lucide Fingerprint icon on MacBook, Android, and other devices.
 */
export function BiometricIcon({ className }: { className?: string }) {
  const isIPhone = useMemo(() => isIPhoneDevice(), []);

  if (isIPhone) {
    return <FaceIdIcon className={className} />;
  }

  return <Fingerprint className={className} aria-hidden="true" />;
}
