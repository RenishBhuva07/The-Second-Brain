import { memo, useId } from 'react';
import { CardWatermark } from '@/components/ui/CardWatermark';

interface NeuralFlameWatermarkProps {
  className?: string;
}

/**
 * Dual-hemisphere brain silhouette paths (scaled & refined from The Second Brain's
 * NeuralConsciousnessArtwork proportions) paired with upward-flowing neural flames.
 */
const LEFT_HEMISPHERE_PATH =
  'M 202 184 C 202 162, 180 154, 162 161 C 149 166, 142 177, 138 187 C 126 184, 112 188, 102 199 C 93 209, 91 223, 97 234 C 80 241, 68 257, 67 276 C 67 292, 75 304, 82 312 C 72 323, 70 340, 77 355 C 84 370, 100 378, 115 378 C 120 394, 137 406, 158 406 C 182 406, 202 394, 202 372 Z';

const RIGHT_HEMISPHERE_PATH =
  'M 218 184 C 218 162, 240 154, 258 161 C 271 166, 278 177, 282 187 C 294 184, 308 188, 318 199 C 327 209, 329 223, 323 234 C 340 241, 352 257, 353 276 C 353 292, 345 304, 338 312 C 348 323, 350 340, 343 355 C 336 370, 320 378, 305 378 C 300 394, 283 406, 262 406 C 238 406, 218 394, 218 372 Z';

const NEURAL_FOLDS: readonly string[] = [
  // Left hemisphere organic sulci/gyri
  'M 194 192 C 182 176, 165 172, 156 184 C 149 194, 158 206, 170 208 C 182 210, 187 222, 179 234',
  'M 142 198 C 145 212, 136 223, 124 223 C 113 223, 106 214, 98 218',
  'M 88 250 C 102 245, 116 254, 114 268 C 112 282, 96 288, 82 282',
  'M 94 304 C 109 296, 124 302, 132 288 C 140 274, 156 272, 166 284 C 176 296, 190 292, 198 280',
  'M 92 332 C 106 324, 122 330, 126 344 C 130 356, 146 360, 158 348',
  'M 124 374 C 136 362, 152 364, 158 378 C 164 390, 182 390, 194 378',
  // Right hemisphere organic sulci/gyri
  'M 226 192 C 238 176, 255 172, 264 184 C 271 194, 262 206, 250 208 C 238 210, 233 222, 241 234',
  'M 278 198 C 275 212, 284 223, 296 223 C 307 223, 314 214, 322 218',
  'M 332 250 C 318 245, 304 254, 306 268 C 308 282, 324 288, 338 282',
  'M 326 304 C 311 296, 296 302, 288 288 C 280 274, 264 272, 254 284 C 244 296, 230 292, 222 280',
  'M 328 332 C 314 324, 298 330, 294 344 C 290 356, 274 360, 262 348',
  'M 296 374 C 284 362, 268 364, 262 378 C 256 390, 238 390, 226 378',
];

const CORPUS_CALLOSUM_BRIDGES: readonly string[] = [
  'M 186 244 C 198 248, 222 248, 234 244',
  'M 184 276 C 198 282, 222 282, 236 276',
  'M 186 312 C 198 316, 222 316, 234 312',
  'M 188 346 C 200 349, 220 349, 232 346',
];

const SYNAPTIC_NODES: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 164, y: 186, r: 3.2 },
  { x: 256, y: 186, r: 3.2 },
  { x: 124, y: 223, r: 2.8 },
  { x: 296, y: 223, r: 2.8 },
  { x: 114, y: 268, r: 3.0 },
  { x: 306, y: 268, r: 3.0 },
  { x: 166, y: 284, r: 3.4 },
  { x: 254, y: 284, r: 3.4 },
  { x: 126, y: 344, r: 2.8 },
  { x: 294, y: 344, r: 2.8 },
  { x: 210, y: 247, r: 3.2 },
  { x: 210, y: 280, r: 3.6 },
  { x: 210, y: 315, r: 3.2 },
];

const ORBITAL_FILAMENTS: readonly string[] = [
  'M 64 218 A 168 168 0 0 1 132 132',
  'M 288 132 A 168 168 0 0 1 356 218',
  'M 46 274 A 178 178 0 0 0 74 374',
  'M 374 274 A 178 178 0 0 1 346 374',
];

/**
 * Custom Neural Flame ("Brain on Fire") decorative background watermark
 * for the Learning Activity card. Combines a dual-hemisphere brain silhouette
 * with upward-flowing crimson, red, orange, and amber flames.
 */
export const NeuralFlameWatermark = memo(function NeuralFlameWatermark({
  className = '',
}: NeuralFlameWatermarkProps) {
  const uid = useId().replace(/:/g, '');
  const outerFlameGradId = `nf-outer-flame-${uid}`;
  const innerFlameGradId = `nf-inner-flame-${uid}`;
  const brainGradId = `nf-brain-grad-${uid}`;
  const auraGradId = `nf-aura-grad-${uid}`;

  return (
    <CardWatermark
      positionClassName="inset-y-0 right-0 flex items-end justify-end w-[58%] sm:w-[44%] md:w-[40%] lg:w-[38%] max-w-[460px]"
      className={`[mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.65)_24%,black_60%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.65)_24%,black_60%)] ${className}`.trim()}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="20 12 380 412"
        preserveAspectRatio="xMaxYMax meet"
        fill="none"
        focusable="false"
        aria-hidden="true"
        className="h-auto w-full translate-y-3 opacity-[0.11] sm:opacity-[0.14] dark:opacity-[0.14] dark:sm:opacity-[0.18]"
      >
        <defs>
          {/* Ambient radial aura behind crown */}
          <radialGradient id={auraGradId} cx="50%" cy="38%" r="48%">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.55" />
            <stop offset="45%" stopColor="#F43F5E" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#E4002B" stopOpacity="0" />
          </radialGradient>

          {/* Outer Neural Flame gradient: crimson -> soft red -> warm orange -> amber */}
          <linearGradient id={outerFlameGradId} x1="210" y1="210" x2="210" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#BE123C" />
            <stop offset="35%" stopColor="#E4002B" />
            <stop offset="70%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#FBBF24" stopOpacity="0.85" />
          </linearGradient>

          {/* Inner core flame gradient */}
          <linearGradient id={innerFlameGradId} x1="210" y1="196" x2="210" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F43F5E" />
            <stop offset="50%" stopColor="#FB923C" />
            <stop offset="100%" stopColor="#FCD34D" stopOpacity="0.9" />
          </linearGradient>

          {/* Brain silhouette & neural curves gradient */}
          <linearGradient id={brainGradId} x1="210" y1="406" x2="210" y2="152" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#BE123C" />
            <stop offset="55%" stopColor="#E4002B" />
            <stop offset="100%" stopColor="#F97316" />
          </linearGradient>
        </defs>

        {/* Soft ambient crown aura */}
        <circle cx="210" cy="168" r="138" fill={`url(#${auraGradId})`} />

        {/* Subtle orbital neural arcs */}
        <g stroke={`url(#${brainGradId})`} strokeLinecap="round" opacity="0.65">
          {ORBITAL_FILAMENTS.map((d, idx) => (
            <path
              key={idx}
              d={d}
              strokeWidth="1.35"
              strokeDasharray={idx < 2 ? '6 8 2 8' : '3 9'}
            />
          ))}
        </g>

        {/* Upward-flowing Neural Flames emerging from the brain crown */}
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* Primary central flame tongue */}
          <path
            d="M 164 172 C 154 134, 174 96, 198 68 C 206 58, 212 40, 210 22 C 224 44, 232 68, 224 94 C 236 82, 246 70, 248 54 C 264 82, 266 124, 250 166"
            fill={`url(#${outerFlameGradId})`}
            fillOpacity="0.28"
            stroke={`url(#${outerFlameGradId})`}
            strokeWidth="2.2"
          />

          {/* Secondary left neural flame */}
          <path
            d="M 122 192 C 110 156, 118 118, 142 90 C 138 114, 146 132, 160 148"
            fill={`url(#${outerFlameGradId})`}
            fillOpacity="0.2"
            stroke={`url(#${outerFlameGradId})`}
            strokeWidth="1.8"
          />

          {/* Secondary right neural flame */}
          <path
            d="M 298 192 C 310 156, 302 118, 278 90 C 282 114, 274 132, 260 148"
            fill={`url(#${outerFlameGradId})`}
            fillOpacity="0.2"
            stroke={`url(#${outerFlameGradId})`}
            strokeWidth="1.8"
          />

          {/* Inner luminous flame core */}
          <path
            d="M 184 166 C 178 138, 192 108, 208 86 C 212 78, 214 66, 212 52 C 224 72, 230 96, 224 120 C 232 110, 238 98, 238 86 C 248 110, 246 140, 236 166"
            fill={`url(#${innerFlameGradId})`}
            fillOpacity="0.34"
            stroke={`url(#${innerFlameGradId})`}
            strokeWidth="1.75"
          />

          {/* Delicate rising neural-ember filaments */}
          <path
            d="M 178 152 C 174 122, 184 96, 196 78"
            stroke={`url(#${innerFlameGradId})`}
            strokeWidth="1.25"
            opacity="0.85"
          />
          <path
            d="M 242 152 C 246 122, 236 96, 224 78"
            stroke={`url(#${innerFlameGradId})`}
            strokeWidth="1.25"
            opacity="0.85"
          />
        </g>

        {/* Dual-Hemisphere Brain Silhouette */}
        <g stroke={`url(#${brainGradId})`} strokeLinecap="round" strokeLinejoin="round">
          <path
            d={LEFT_HEMISPHERE_PATH}
            fill={`url(#${brainGradId})`}
            fillOpacity="0.16"
            strokeWidth="2.5"
          />
          <path
            d={RIGHT_HEMISPHERE_PATH}
            fill={`url(#${brainGradId})`}
            fillOpacity="0.16"
            strokeWidth="2.5"
          />

          {/* Organic Neural Folds */}
          <g strokeWidth="1.55" opacity="0.9">
            {NEURAL_FOLDS.map((d, idx) => (
              <path key={idx} d={d} />
            ))}
          </g>

          {/* Central Longitudinal Fissure & Corpus Callosum Bridges */}
          <line
            x1="210"
            y1="176"
            x2="210"
            y2="386"
            strokeWidth="1.4"
            strokeDasharray="4 6"
            opacity="0.7"
          />
          <g strokeWidth="1.6" opacity="0.88">
            {CORPUS_CALLOSUM_BRIDGES.map((d, idx) => (
              <path key={idx} d={d} />
            ))}
          </g>

          {/* Synaptic Nodes */}
          {SYNAPTIC_NODES.map((node, idx) => (
            <circle
              key={idx}
              cx={node.x}
              cy={node.y}
              r={node.r}
              fill={`url(#${innerFlameGradId})`}
              fillOpacity="0.75"
              stroke={`url(#${brainGradId})`}
              strokeWidth="1.25"
            />
          ))}
        </g>
      </svg>
    </CardWatermark>
  );
});
