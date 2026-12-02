import { memo } from 'react';
import {
  BlueprintCanvas,
  BlueprintNode,
  BlueprintViaMatrix,
} from '../BlueprintPrimitives';
import { BP_INK, BP_MUTED, type DomainBlueprintProps } from '../types';

const STACK_CX = 690;
const LAYER_Y = [212, 392, 572] as const;

function isoRoundedPlane(cx: number, cy: number, rx: number, ry: number): string {
  const k = 0.14;
  const dx = rx * k;
  const dy = ry * k;
  return [
    `M ${cx - dx} ${cy - ry + dy}`,
    `Q ${cx} ${cy - ry - dy * 0.4} ${cx + dx} ${cy - ry + dy}`,
    `L ${cx + rx - dx} ${cy - dy}`,
    `Q ${cx + rx + dx * 0.4} ${cy} ${cx + rx - dx} ${cy + dy}`,
    `L ${cx + dx} ${cy + ry - dy}`,
    `Q ${cx} ${cy + ry + dy * 0.4} ${cx - dx} ${cy + ry - dy}`,
    `L ${cx - rx + dx} ${cy + dy}`,
    `Q ${cx - rx - dx * 0.4} ${cy} ${cx - rx + dx} ${cy - dy}`,
    'Z',
  ].join(' ');
}

const BRIDGE_CONDUITS: ReadonlyArray<{ d: string; w: number; accent?: boolean; dashed?: string }> = [
  { d: 'M 812 246 C 950 302, 956 482, 812 538', w: 2.4, accent: true },
  { d: 'M 824 256 C 966 312, 972 492, 824 548', w: 1.15 },
  { d: 'M 568 538 C 430 482, 424 302, 568 246', w: 2.0 },
  { d: 'M 556 548 C 414 492, 408 312, 556 256', w: 1.1, dashed: '6 5' },
  { d: 'M 918 392 L 1038 392 L 1094 336 L 1220 336', w: 2.2, accent: true },
  { d: 'M 918 402 L 1044 402 L 1100 346 L 1220 346', w: 1.1 },
  { d: 'M 918 572 L 1030 572 L 1098 640 L 1220 640', w: 2.0 },
  { d: 'M 918 212 L 1048 212 L 1114 146 L 1220 146', w: 1.7, accent: true },
  { d: 'M 690 96 L 690 -30', w: 1.6, accent: true },
  { d: 'M 690 688 L 690 830', w: 1.6 },
];

/**
 * Neural Blueprint Sculpture — React Native:
 * An exploded 3-layer isometric mobile device sculpture (Surface Layer,
 * Shadow/Layout Lattice, JSI Silicon Layer) joined by vertical alignment pillars
 * and sweeping bidirectional native bridge conduits.
 */
export const ReactNativeBlueprint = memo(function ReactNativeBlueprint({
  uid,
  accent,
  surfaceFill,
  variant,
}: DomainBlueprintProps) {
  const topClipId = `rn-top-${uid}`;
  const botClipId = `rn-bot-${uid}`;
  const dotsId = `nb-dots-${uid}`;

  return (
    <BlueprintCanvas
      uid={uid}
      accent={accent}
      variant={variant}
      className="h-full w-full"
      defs={
        <>
          <clipPath id={topClipId}>
            <path d={isoRoundedPlane(STACK_CX, LAYER_Y[0], 196, 98)} />
          </clipPath>
          <clipPath id={botClipId}>
            <path d={isoRoundedPlane(STACK_CX, LAYER_Y[2], 196, 98)} />
          </clipPath>
        </>
      }
    >
      {/* LAYER 1: Outer Cross-Platform Telemetry Arcs */}
      <g strokeLinecap="round">
        <path
          d="M 404 116 A 372 372 0 0 0 404 668"
          stroke={BP_MUTED}
          strokeWidth="1.05"
          strokeDasharray="9 10 2 10"
          opacity="0.56"
        />
        <path
          d="M 442 152 A 326 326 0 0 0 442 632"
          stroke={accent}
          strokeWidth="1.2"
          strokeDasharray="5 12"
          opacity="0.52"
        />
        <path
          d="M 976 116 A 372 372 0 0 1 976 668"
          stroke={BP_INK}
          strokeWidth="1"
          strokeDasharray="6 10"
          opacity="0.45"
        />
      </g>

      {/* LAYER 2: Vertical Explosion Plumb Lines & Bridge Conduits */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <g stroke={BP_MUTED} strokeWidth="1.15" strokeDasharray="4 6" opacity="0.65">
          <line x1={STACK_CX} y1={LAYER_Y[0] - 114} x2={STACK_CX} y2={LAYER_Y[2] + 114} stroke={accent} />
          <line x1={STACK_CX - 228} y1={LAYER_Y[0]} x2={STACK_CX - 228} y2={LAYER_Y[2]} />
          <line x1={STACK_CX + 228} y1={LAYER_Y[0]} x2={STACK_CX + 228} y2={LAYER_Y[2]} />
        </g>

        <BlueprintViaMatrix originX={1012} originY={436} cols={4} rows={3} fill={accent} opacity={0.46} />
        <BlueprintViaMatrix originX={348} originY={362} cols={3} rows={3} fill={BP_MUTED} opacity={0.42} />

        {BRIDGE_CONDUITS.map((c, idx) => (
          <path
            key={idx}
            d={c.d}
            stroke={c.accent ? accent : BP_INK}
            strokeWidth={c.w}
            strokeDasharray={c.dashed}
            opacity={c.accent ? 0.9 : 0.7}
          />
        ))}
      </g>

      {/* LAYER 3: Exploded Isometric Device Planes (Bottom -> Middle -> Top) */}
      {/* Bottom Plane: Silicon / Native Host Architecture */}
      <g>
        <path
          d={isoRoundedPlane(STACK_CX, LAYER_Y[2], 228, 114)}
          fill={surfaceFill}
          fillOpacity="0.88"
          stroke={BP_INK}
          strokeWidth="2.6"
        />
        <path
          d={isoRoundedPlane(STACK_CX, LAYER_Y[2], 196, 98)}
          fill={`url(#${dotsId})`}
          clipPath={`url(#${botClipId})`}
          stroke={accent}
          strokeWidth="1.4"
        />
        {/* Internal silicon die & traces */}
        <path d={isoRoundedPlane(STACK_CX, LAYER_Y[2], 74, 37)} fill={accent} fillOpacity="0.14" stroke={accent} strokeWidth="1.8" />
        <line x1={STACK_CX - 130} y1={LAYER_Y[2]} x2={STACK_CX - 74} y2={LAYER_Y[2]} stroke={accent} strokeWidth="1.5" />
        <line x1={STACK_CX + 74} y1={LAYER_Y[2]} x2={STACK_CX + 130} y2={LAYER_Y[2]} stroke={accent} strokeWidth="1.5" />
      </g>

      {/* Middle Plane: Shadow / Yoga Layout Engine */}
      <g>
        <path
          d={isoRoundedPlane(STACK_CX, LAYER_Y[1], 228, 114)}
          fill={surfaceFill}
          fillOpacity="0.84"
          stroke={accent}
          strokeWidth="2.4"
        />
        <path
          d={isoRoundedPlane(STACK_CX, LAYER_Y[1], 196, 98)}
          fill={accent}
          fillOpacity="0.05"
          stroke={BP_INK}
          strokeWidth="1.2"
          strokeDasharray="6 4"
        />
        {/* Golden-ratio layout lattice subdivisions */}
        <line x1={STACK_CX - 110} y1={LAYER_Y[1] - 54} x2={STACK_CX + 110} y2={LAYER_Y[1] + 54} stroke={BP_INK} strokeWidth="1.25" opacity="0.72" />
        <line x1={STACK_CX - 110} y1={LAYER_Y[1] + 54} x2={STACK_CX + 110} y2={LAYER_Y[1] - 54} stroke={accent} strokeWidth="1.5" opacity="0.82" />
      </g>

      {/* Top Plane: Native UI Surface & Glass Viewport */}
      <g>
        <path
          d={isoRoundedPlane(STACK_CX, LAYER_Y[0], 228, 114)}
          fill={surfaceFill}
          fillOpacity="0.9"
          stroke={BP_INK}
          strokeWidth="2.8"
        />
        <path
          d={isoRoundedPlane(STACK_CX, LAYER_Y[0], 196, 98)}
          fill={`url(#${dotsId})`}
          clipPath={`url(#${topClipId})`}
          stroke={accent}
          strokeWidth="1.5"
        />
        {/* Wireframe viewport facet accents */}
        <line x1={STACK_CX - 92} y1={LAYER_Y[0] - 26} x2={STACK_CX + 62} y2={LAYER_Y[0] + 50} stroke={accent} strokeWidth="1.6" />
        <line x1={STACK_CX - 38} y1={LAYER_Y[0] - 54} x2={STACK_CX + 116} y2={LAYER_Y[0] + 22} stroke={BP_INK} strokeWidth="1.2" opacity="0.7" />
      </g>

      {/* LAYER 4: Precision Bridge Junction Nodes */}
      <g>
        <BlueprintNode cx={STACK_CX} cy={LAYER_Y[0]} r={12} stroke={accent} surfaceFill={surfaceFill} coreFill={accent} />
        <BlueprintNode cx={STACK_CX} cy={LAYER_Y[1]} r={14} stroke={accent} surfaceFill={surfaceFill} coreFill={accent} strokeWidth={2.4} />
        <BlueprintNode cx={STACK_CX} cy={LAYER_Y[2]} r={12} stroke={BP_INK} surfaceFill={surfaceFill} coreFill={accent} />
        <BlueprintNode cx={STACK_CX + 228} cy={LAYER_Y[1]} r={10} stroke={accent} surfaceFill={surfaceFill} coreFill={accent} />
        <BlueprintNode cx={STACK_CX - 228} cy={LAYER_Y[1]} r={10} stroke={BP_INK} surfaceFill={surfaceFill} />
        <BlueprintNode cx={918} cy={392} r={11} stroke={accent} surfaceFill={surfaceFill} coreFill={accent} />
        <BlueprintNode cx={462} cy={392} r={10} stroke={BP_INK} surfaceFill={surfaceFill} coreFill={BP_INK} />
        <BlueprintNode cx={1038} cy={392} r={9} stroke={accent} surfaceFill={surfaceFill} coreFill={accent} />
      </g>
    </BlueprintCanvas>
  );
});
