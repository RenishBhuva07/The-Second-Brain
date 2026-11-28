import { useSettings } from '@/context/SettingsContext';

interface BrandLogoProps {
  className?: string;
  transparent?: boolean;
  alt?: string;
  scheme?: 'classic' | 'arctic';
}

/**
 * Dynamic brand logo component that automatically switches between
 * Classic (Purple) and Arctic Rebel (Racing Red) based on active theme scheme.
 */
export function BrandLogo({
  className = 'h-9 w-9 rounded-xl object-cover shadow-soft',
  transparent = false,
  alt = 'The Second Brain logo',
  scheme,
}: BrandLogoProps) {
  const { settings } = useSettings();
  const currentScheme = scheme ?? settings.colorScheme;

  const src = transparent
    ? `/logo-${currentScheme}-transparent.png`
    : `/logo-${currentScheme}.png`;

  return <img src={src} alt={alt} className={className} />;
}

export default BrandLogo;
