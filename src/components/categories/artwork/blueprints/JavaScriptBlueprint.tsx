import { memo } from 'react';
import {
  BlueprintCanvas,
  BlueprintNode,
  BlueprintViaMatrix,
} from '../BlueprintPrimitives';
import { BP_INK, BP_MUTED, type DomainBlueprintProps } from '../types';

const GYRO_CX = 678;
const GYRO_CY = 392;

const ASYNC_RIBBONS: ReadonlyArray<{ d: string; w: number; accent?: boolean; dashed?: string }> = [
  { d: 'M 220 278 C 360 278, 430 330, 502 362', w: 2.2, accent: true },
  { d: 'M 220 290 C 354 290, 424 340, 496 372', w: 1.1 },
  { d: 'M 250 518 C 380 518, 444 452, 514 416', w: 2.0 },
  { d: 'M 250 530 C 386 530, 452 462, 522 426', w: 1.05, dashed: '6 5' },
  { d: 'M 852 356 C 950 320, 1030 228, 1220 228', w: 2.4, accent: true },
  { d: 'M 856 368 C 956 332, 1036 240, 1220 240', w: 1.15 },
  { d: 'M 848 430 C 956 468, 1044 558, 1220 558', w: 2.2, accent: true },
  { d: 'M 842 442 C 950 480, 1038 570, 1220 570', w: 1.1 },
  { d: 'M 678 190 L 678 72 L 732 18 L 732 -30', w: 1.9, accent: true },
  { d: 'M 690 190 L 690 78 L 744 24 L 744 -30', w: 1.05 },
  { d: 'M 678 594 L 678 710 L 620 768 L 620 830', w: 1.9 },
  { d: 'M 690 594 L 690 716 L 632 774 L 632 830', w: 1.1, accent: true },
];

const SYNTAX_BRACES: readonly string[] = [
  'M 426 202 C 394 202, 394 236, 394 276 L 394 344 C 394 374, 372 392, 348 392 C 372 392, 394 410, 394 440 L 394 508 C 394 548, 394 582, 426 582',
  'M 930 202 C 962 202, 962 236, 962 276 L 962 344 C 962 374, 984 392, 1008 392 C 984 392, 962 410, 962 440 L 962 508 C 962 548, 962 582, 930 582',
];

const GYRO_TICKS: ReadonlyArray<{ x1: number; y1: number; x2: number; y2: number; accent?: boolean }> =
  Array.from({ length: 24 }, (_, idx) => {
    const a = (idx / 24) * Math.PI * 2;
    const r1 = idx % 2 === 0 ? 210 : 216;
    const r2 = 228;
    return {
      x1: Number((GYRO_CX + r1 * Math.cos(a)).toFixed(1)),
      y1: Number((GYRO_CY + r1 * Math.sin(a)).toFixed(1)),
      x2: Number((GYRO_CX + r2 * Math.cos(a)).toFixed(1)),
      y2: Number((GYRO_CY + r2 * Math.sin(a)).toFixed(1)),
      accent: idx % 3 === 0,
    };
  });

const GYRO_NODES: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  { x: GYRO_CX, y: GYRO_CY, r: 22, accent: true },
  { x: GYRO_CX, y: GYRO_CY - 148, r: 13, accent: true },
  { x: GYRO_CX + 148, y: GYRO_CY, r: 13 },
  { x: GYRO_CX, y: GYRO_CY + 148, r: 13, accent: true },
  { x: GYRO_CX - 148, y: GYRO_CY, r: 13 },
  { x: 502, y: 362, r: 10, accent: true },
  { x: 514, y: 416, r: 9 },
  { x: 852, y: 356, r: 11, accent: true },
  { x: 848, y: 430, r: 10 },
  { x: 468, y: 244, r: 11, accent: true },
  { x: 930, y: 540, r: 11, accent: true },
  { x: 1030, y: 228, r: 10, accent: true },
  { x: 1044, y: 558, r: 10 },
];

/**
 * Neural Blueprint Sculpture — JavaScript:
 * An execution intelligence gyroscope with segmented orbital phase blades,
 * sweeping asynchronous stream ribbons, lexical closure satellite rings,
 * and syntax-brace sculptural brackets.
 */
export const JavaScriptBlueprint = memo(function JavaScriptBlueprint({
  uid,
  accent,
  surfaceFill,
  variant,
}: DomainBlueprintProps) {
  const coreClipId = `js-core-${uid}`;
  const dotsId = `nb-dots-${uid}`;

  return (
    <BlueprintCanvas
      uid={uid}
      accent={accent}
      variant={variant}
      className="h-full w-full"
      defs={
        <clipPath id={coreClipId}>
          <circle cx={GYRO_CX} cy={GYRO_CY} r="142" />
        </clipPath>
      }
    >
      {/* LAYER 1: Outer Atmospheric Orbital Halos & Curly-Brace Sculptural Framing */}
      <g strokeLinecap="round">
        <circle
          cx={GYRO_CX}
          cy={GYRO_CY}
          r="338"
          stroke={BP_MUTED}
          strokeWidth="1"
          strokeDasharray="9 10 2 10"
          opacity="0.54"
        />
        <circle
          cx={GYRO_CX}
          cy={GYRO_CY}
          r="446"
          stroke={accent}
          strokeWidth="1.15"
          strokeDasharray="5 12"
          opacity="0.48"
        />
        {SYNTAX_BRACES.map((d, idx) => (
          <path key={idx} d={d} stroke={BP_INK} strokeWidth="2.4" opacity="0.48" />
        ))}
        {/* Companion brace echo */}
        <path
          d="M 442 214 C 414 214, 414 244, 414 282 L 414 344 C 414 370, 396 392, 374 392"
          stroke={accent}
          strokeWidth="1.05"
          opacity="0.6"
        />
        <path
          d="M 914 570 C 942 570, 942 540, 942 502 L 942 440 C 942 414, 960 392, 982 392"
          stroke={accent}
          strokeWidth="1.05"
          opacity="0.6"
        />
      </g>

      {/* LAYER 2: Eccentric Closure Context Rings & Clipped Core Substrate */}
      <g>
        {/* Nested lexical closure rings */}
        <circle cx="468" cy="244" r="68" fill={accent} fillOpacity="0.045" stroke={BP_INK} strokeWidth="1.6" opacity="0.72" />
        <circle cx="468" cy="244" r="42" stroke={accent} strokeWidth="1.1" strokeDasharray="4 5" opacity="0.78" />
        <circle cx="930" cy="540" r="76" fill={accent} fillOpacity="0.045" stroke={BP_INK} strokeWidth="1.6" opacity="0.72" />
        <circle cx="930" cy="540" r="48" stroke={accent} strokeWidth="1.1" strokeDasharray="4 5" opacity="0.78" />

        {/* Central Gyroscope Substrate */}
        <circle cx={GYRO_CX} cy={GYRO_CY} r="148" fill={accent} fillOpacity="0.05" />
        <circle cx={GYRO_CX} cy={GYRO_CY} r="142" fill={`url(#${dotsId})`} clipPath={`url(#${coreClipId})`} />
        <circle cx={GYRO_CX} cy={GYRO_CY} r="84" fill={surfaceFill} fillOpacity="0.65" stroke={BP_INK} strokeWidth="1.6" />
        <circle cx={GYRO_CX} cy={GYRO_CY} r="58" stroke={accent} strokeWidth="1.15" strokeDasharray="6 4" opacity="0.82" />
      </g>

      {/* LAYER 3: Segmented Event-Loop Phase Blades & Radial Calibrations */}
      <g strokeLinecap="round">
        {GYRO_TICKS.map((t, idx) => (
          <line
            key={idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.accent ? accent : BP_MUTED}
            strokeWidth={t.accent ? '1.3' : '0.9'}
            opacity="0.7"
          />
        ))}

        {/* Primary 4-quadrant rotating arc blades */}
        <path d={`M ${GYRO_CX} ${GYRO_CY - 148} A 148 148 0 0 1 ${GYRO_CX + 148} ${GYRO_CY}`} stroke={accent} strokeWidth="3.4" />
        <path d={`M ${GYRO_CX + 148} ${GYRO_CY} A 148 148 0 0 1 ${GYRO_CX} ${GYRO_CY + 148}`} stroke={BP_INK} strokeWidth="2.4" opacity="0.82" />
        <path d={`M ${GYRO_CX} ${GYRO_CY + 148} A 148 148 0 0 1 ${GYRO_CX - 148} ${GYRO_CY}`} stroke={accent} strokeWidth="3.0" strokeDasharray="14 8" />
        <path d={`M ${GYRO_CX - 148} ${GYRO_CY} A 148 148 0 0 1 ${GYRO_CX} ${GYRO_CY - 148}`} stroke={BP_INK} strokeWidth="2.4" opacity="0.82" />

        {/* Outer counter-arc blades */}
        <path d={`M ${GYRO_CX - 135} ${GYRO_CY - 135} A 190 190 0 0 1 ${GYRO_CX + 135} ${GYRO_CY - 135}`} stroke={BP_INK} strokeWidth="1.5" opacity="0.6" />
        <path d={`M ${GYRO_CX + 135} ${GYRO_CY + 135} A 190 190 0 0 1 ${GYRO_CX - 135} ${GYRO_CY + 135}`} stroke={accent} strokeWidth="1.7" opacity="0.72" />

        {/* Clockwise directional chevrons */}
        <path d="M 786 280 L 798 294 L 780 298" stroke={accent} strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M 570 504 L 558 490 L 576 486" stroke={accent} strokeWidth="2.2" strokeLinejoin="round" />
      </g>

      {/* LAYER 4: Asynchronous Stream Ribbons & Via Matrices */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <BlueprintViaMatrix originX={976} originY={292} cols={4} rows={3} fill={accent} opacity={0.48} />
        <BlueprintViaMatrix originX={354} originY={464} cols={3} rows={3} fill={BP_MUTED} opacity={0.44} />

        {ASYNC_RIBBONS.map((r, idx) => (
          <path
            key={idx}
            d={r.d}
            stroke={r.accent ? accent : BP_INK}
            strokeWidth={r.w}
            strokeDasharray={r.dashed}
            opacity={r.accent ? 0.9 : 0.68}
          />
        ))}
      </g>

      {/* LAYER 5: Precision Junction Nodes */}
      <g>
        {GYRO_NODES.map((n, idx) => (
          <BlueprintNode
            key={idx}
            cx={n.x}
            cy={n.y}
            r={n.r}
            stroke={n.accent ? accent : BP_INK}
            surfaceFill={surfaceFill}
            coreFill={n.accent ? accent : BP_INK}
            strokeWidth={n.r > 15 ? 2.6 : 2.0}
          />
        ))}
      </g>
    </BlueprintCanvas>
  );
});
