import { memo } from 'react';

/**
 * Neural Infinity — Charcoal Edition.
 *
 * Decorative background artwork layer spanning the branding card area
 * excluding the left-side logo. Uses the supplied transparent PNG asset
 * (1774x887, 2:1 aspect ratio) centered and sized to fill the available
 * height while keeping both minds and the infinity crossover uncropped.
 */
export const NeuralInfinityArtwork = memo(function NeuralInfinityArtwork() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-[48px] right-0.5 flex items-center justify-center select-none"
    >
      <img
        src="/neural-infinity.png"
        alt=""
        width={1774}
        height={887}
        draggable={false}
        decoding="async"
        className="ncd-infinity-img pointer-events-none h-[108%] w-full select-none object-contain object-center"
      />
    </div>
  );
});
