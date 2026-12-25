import { memo } from 'react';

interface NeuralEloquenceArtworkProps {
  className?: string;
}

const PRIMARY_STROKE = 'var(--nc-organic, rgb(var(--color-ink)))';
const MUTED_STROKE = 'var(--nc-organic-2, rgb(var(--color-muted)))';
const ACCENT_STROKE = 'var(--nc-digital, rgb(var(--color-accent)))';
const ACCENT_SUB_STROKE = 'var(--nc-digital-2, rgb(var(--color-accent-2)))';
const CANVAS_FILL = 'var(--nc-canvas, rgb(var(--color-canvas)))';

const CX = 470;
const CY = 395;

const ORBITAL_RINGS: ReadonlyArray<{
  r: number;
  stroke: string;
  width: number;
  dash?: string;
  opacity: number;
}> = [
  { r: 344, stroke: MUTED_STROKE, width: 0.9, dash: '10 12 2 12', opacity: 0.44 },
  { r: 298, stroke: ACCENT_SUB_STROKE, width: 1, opacity: 0.48 },
  { r: 248, stroke: ACCENT_STROKE, width: 1.4, dash: '7 9', opacity: 0.68 },
  { r: 190, stroke: MUTED_STROKE, width: 0.9, opacity: 0.46 },
  { r: 122, stroke: ACCENT_SUB_STROKE, width: 0.9, dash: '3 7', opacity: 0.48 },
];

const ORBITAL_TICKS = Array.from({ length: 24 }, (_, idx) => {
  const angle = (idx * 15 * Math.PI) / 180;
  const rInner = idx % 2 === 0 ? 292 : 295;
  const rOuter = idx % 2 === 0 ? 304 : 301;
  return {
    x1: Number((CX + Math.cos(angle) * rInner).toFixed(1)),
    y1: Number((CY + Math.sin(angle) * rInner).toFixed(1)),
    x2: Number((CX + Math.cos(angle) * rOuter).toFixed(1)),
    y2: Number((CY + Math.sin(angle) * rOuter).toFixed(1)),
    major: idx % 2 === 0,
  };
});

/**
 * Neural Eloquence — The Art of Articulation
 * Exclusive page-level technical neural illustration for `/neural-interview`.
 * Uses the exact `.nc-artwork-stage` token and opacity system as Dashboard and All Notes
 * (no self-opacity or nested mask that would compound `.nc-artwork-stage`).
 */
export const NeuralEloquenceArtwork = memo(function NeuralEloquenceArtwork({
  className = '',
}: NeuralEloquenceArtworkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 860 770"
      preserveAspectRatio="xMaxYMid meet"
      fill="none"
      focusable="false"
      aria-hidden="true"
      data-testid="neural-eloquence-artwork"
      className={className}
    >
      {/* Technical construction axes */}
      <g stroke={MUTED_STROKE} strokeWidth="0.9" strokeDasharray="3 8" opacity="0.38">
        <line x1={CX} y1="44" x2={CX} y2="746" />
        <line x1="72" y1={CY} x2="828" y2={CY} />
        <line x1="196" y1="121" x2="744" y2="669" />
        <line x1="196" y1="669" x2="744" y2="121" />
      </g>

      {/* Concentric orbital rings */}
      {ORBITAL_RINGS.map((ring, idx) => (
        <circle
          key={idx}
          cx={CX}
          cy={CY}
          r={ring.r}
          stroke={ring.stroke}
          strokeWidth={ring.width}
          strokeDasharray={ring.dash}
          opacity={ring.opacity}
        />
      ))}

      {/* Precision compass ticks along r=298 ring */}
      <g stroke={ACCENT_SUB_STROKE} opacity="0.52">
        {ORBITAL_TICKS.map((t, idx) => (
          <line
            key={idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            strokeWidth={t.major ? 1.25 : 0.8}
          />
        ))}
      </g>

      {/* Elliptical orbital trajectories */}
      <ellipse
        cx={CX}
        cy={CY}
        rx="282"
        ry="134"
        transform={`rotate(-22 ${CX} ${CY})`}
        stroke={ACCENT_STROKE}
        strokeWidth="1.2"
        opacity="0.46"
      />
      <ellipse
        cx={CX}
        cy={CY}
        rx="264"
        ry="118"
        transform={`rotate(24 ${CX} ${CY})`}
        stroke={ACCENT_SUB_STROKE}
        strokeWidth="1"
        strokeDasharray="4 6"
        opacity="0.4"
      />

      {/* Circuit pathways & digital bus traces */}
      <g stroke={ACCENT_SUB_STROKE} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.62">
        <path d="M 96 248 H 214 L 256 290 H 316" />
        <path d="M 118 262 H 208 L 246 300" strokeWidth="1" opacity="0.65" />
        <path d="M 134 522 H 242 L 284 480 H 346" />
        <path d="M 786 226 H 684 L 642 268" />
        <path d="M 792 544 H 668 L 620 496" />
        <path d="M 470 76 V 164" />
        <path d="M 470 596 V 692" />
      </g>

      {/* Primary Neural Speech Bubble */}
      <path
        d="M 278 272 C 278 236.65 306.65 208 342 208 H 516 C 551.35 208 580 236.65 580 272 V 378 C 580 413.35 551.35 442 516 442 H 400 L 332 498 V 442 C 301.2 436.6 278 409.9 278 378 Z"
        fill={CANVAS_FILL}
        fillOpacity="0.62"
        stroke={PRIMARY_STROKE}
        strokeWidth="2.5"
        strokeLinejoin="round"
        opacity="0.92"
      />
      <path
        d="M 300 280 C 300 250.18 324.18 226 354 226 H 504 C 533.82 226 558 250.18 558 280 V 370 C 558 399.82 533.82 424 504 424 H 394 L 348 462 V 424 C 321.2 419.4 300 396.8 300 370 Z"
        stroke={MUTED_STROKE}
        strokeWidth="1.2"
        strokeLinejoin="round"
        opacity="0.58"
      />

      {/* Interconnected Secondary Neural Speech Bubble */}
      <path
        d="M 442 358 H 630 C 662.03 358 688 383.97 688 416 V 500 C 688 532.03 662.03 558 630 558 H 594 V 604 L 534 558 H 442 C 409.97 558 384 532.03 384 500 V 416 C 384 383.97 409.97 358 442 358 Z"
        fill={CANVAS_FILL}
        fillOpacity="0.68"
        stroke={ACCENT_STROKE}
        strokeWidth="2.35"
        strokeLinejoin="round"
        opacity="0.9"
      />
      <path
        d="M 450 376 H 622 C 648.51 376 670 397.49 670 424 V 492 C 670 518.51 648.51 540 622 540 H 578 V 572 L 536 540 H 450 C 423.49 540 402 518.51 402 492 V 424 C 402 397.49 423.49 376 450 376 Z"
        stroke={ACCENT_SUB_STROKE}
        strokeWidth="1.15"
        strokeLinejoin="round"
        opacity="0.6"
      />

      {/* Brain-inspired neural network pathways & directional connections */}
      <g stroke={ACCENT_STROKE} strokeWidth="1.65" strokeLinecap="round" opacity="0.82">
        <path d="M 340 288 L 414 320 L 486 272 L 542 326" />
        <path d="M 340 288 L 378 372 L 460 392 L 526 346" />
        <path d="M 414 320 L 460 392 L 526 454 L 620 426" />
        <path d="M 460 392 L 440 482 L 526 508 L 620 484" />
        <path d="M 526 346 L 612 400 L 620 484" />
        <path d="M 378 372 L 440 482" />
      </g>

      {/* Peripheral & junction nodes */}
      <g fill={ACCENT_SUB_STROKE} opacity="0.8">
        <circle cx="96" cy="248" r="5" />
        <circle cx="134" cy="522" r="5" />
        <circle cx="786" cy="226" r="5" />
        <circle cx="792" cy="544" r="5" />
        <circle cx="470" cy="76" r="4.5" />
        <circle cx="470" cy="692" r="4.5" />
      </g>

      {/* Neural network soma nodes */}
      <g fill={PRIMARY_STROKE} opacity="0.92">
        <circle cx="340" cy="288" r="6" />
        <circle cx="414" cy="320" r="5.5" />
        <circle cx="486" cy="272" r="6" />
        <circle cx="542" cy="326" r="5" />
        <circle cx="378" cy="372" r="5.5" />
        <circle cx="440" cy="482" r="5.5" />
      </g>

      <g fill={ACCENT_STROKE} opacity="0.95">
        <circle cx="526" cy="346" r="5.5" />
        <circle cx="612" cy="400" r="5.5" />
        <circle cx="620" cy="426" r="5" />
        <circle cx="620" cy="484" r="5.5" />
        <circle cx="526" cy="454" r="6" />
        <circle cx="526" cy="508" r="5" />
      </g>

      {/* Central articulation node */}
      <circle cx="460" cy="392" r="24" stroke={ACCENT_STROKE} strokeWidth="1.5" opacity="0.65" />
      <circle cx="460" cy="392" r="13" fill={CANVAS_FILL} stroke={ACCENT_STROKE} strokeWidth="2" opacity="0.95" />
      <circle cx="460" cy="392" r="6.5" fill={ACCENT_STROKE} />
    </svg>
  );
});
