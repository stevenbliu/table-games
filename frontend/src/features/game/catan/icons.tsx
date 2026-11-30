// Original icons, drawn as SVG so they work in the page and on 3D textures.
import type { Resource } from './types';

const ART: Record<Resource, string> = {
  wood: `
    <g transform="rotate(-24 32 32)">
      <rect x="10" y="34" width="42" height="16" rx="8" fill="#7a4a24"/>
      <rect x="10" y="34" width="42" height="6" rx="3" fill="#96602f"/>
      <ellipse cx="51" cy="42" rx="6" ry="8" fill="#e2b778"/>
      <ellipse cx="51" cy="42" rx="3.4" ry="4.8" fill="none" stroke="#a9763c" stroke-width="1.6"/>
      <rect x="14" y="17" width="42" height="16" rx="8" fill="#8a5529"/>
      <rect x="14" y="17" width="42" height="6" rx="3" fill="#a86d38"/>
      <ellipse cx="55" cy="25" rx="6" ry="8" fill="#eac48a"/>
      <ellipse cx="55" cy="25" rx="3.4" ry="4.8" fill="none" stroke="#a9763c" stroke-width="1.6"/>
    </g>`,
  brick: `
    <g stroke="#7d2f17" stroke-width="1.6" stroke-linejoin="round">
      <rect x="6" y="40" width="24" height="13" rx="2" fill="#c2552f"/>
      <rect x="33" y="40" width="24" height="13" rx="2" fill="#d0633b"/>
      <rect x="19" y="25" width="24" height="13" rx="2" fill="#dd7550"/>
      <rect x="19" y="10" width="24" height="13" rx="2" fill="#c85c35" transform="rotate(-9 31 16)"/>
    </g>
    <path d="M9 43h18M36 43h18M22 28h18" stroke="#f0a482" stroke-width="2" stroke-linecap="round"/>`,
  wool: `
    <g fill="#3b332e"><rect x="20" y="44" width="5" height="12" rx="2"/><rect x="38" y="44" width="5" height="12" rx="2"/></g>
    <g fill="#fffaf0" stroke="#d8cdb8" stroke-width="1.6">
      <circle cx="20" cy="34" r="10"/><circle cx="30" cy="26" r="11"/><circle cx="42" cy="29" r="10"/>
      <circle cx="45" cy="38" r="9"/><circle cx="33" cy="40" r="12"/><circle cx="22" cy="41" r="8"/>
    </g>
    <circle cx="31" cy="34" r="11" fill="#fffaf0"/>
    <ellipse cx="50" cy="25" rx="8" ry="9" fill="#3b332e"/>
    <ellipse cx="43" cy="21" rx="5" ry="2.6" fill="#3b332e" transform="rotate(28 43 21)"/>
    <circle cx="52" cy="23" r="1.7" fill="#fff"/>`,
  grain: `
    <g stroke="#b98420" stroke-width="3" stroke-linecap="round" fill="none">
      <path d="M32 58C31 44 31 30 32 14"/><path d="M30 58C26 46 20 36 15 24"/><path d="M34 58C38 46 44 36 49 24"/>
    </g>
    <g fill="#f2c94c" stroke="#b98420" stroke-width="1.2">
      <ellipse cx="32" cy="10" rx="4" ry="7"/><ellipse cx="26" cy="19" rx="3.6" ry="6.4" transform="rotate(-24 26 19)"/>
      <ellipse cx="38" cy="19" rx="3.6" ry="6.4" transform="rotate(24 38 19)"/><ellipse cx="26" cy="30" rx="3.6" ry="6.4" transform="rotate(-24 26 30)"/>
      <ellipse cx="38" cy="30" rx="3.6" ry="6.4" transform="rotate(24 38 30)"/>
      <ellipse cx="13" cy="20" rx="3.8" ry="6.6" transform="rotate(-24 13 20)"/><ellipse cx="11" cy="31" rx="3.4" ry="6" transform="rotate(-52 11 31)"/>
      <ellipse cx="22" cy="30" rx="3" ry="5" transform="rotate(8 22 30)" opacity="0"/>
      <ellipse cx="51" cy="20" rx="3.8" ry="6.6" transform="rotate(24 51 20)"/><ellipse cx="53" cy="31" rx="3.4" ry="6" transform="rotate(52 53 31)"/>
    </g>
    <path d="M22 47h20" stroke="#8a5f17" stroke-width="5" stroke-linecap="round"/>`,
  ore: `
    <path d="M6 52 16 30l10-6 8 8 6 20z" fill="#7b838f"/>
    <path d="M16 30l10-6 2 28H12z" fill="#969eaa"/>
    <path d="M26 52 34 20l12-9 13 18 1 23z" fill="#646c78"/>
    <path d="M34 20l12-9 3 41H30z" fill="#8b939f"/>
    <path d="M46 11l13 18-9 2z" fill="#a9b1bd"/>
    <g fill="#7fd6f2"><path d="M20 38l4 4-4 5-4-5z"/><path d="M40 30l5 5-5 6-5-6z"/><path d="M52 40l3 4-3 4-3-4z"/></g>`,
};

const svg = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128">${inner}</svg>`;

export const iconUrl = (resource: Resource) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(svg(ART[resource]))}`;

/** Decorative by default; pass a label when it stands alone. */
export function ResourceIcon({
  resource,
  size = 22,
  label,
}: {
  resource: Resource;
  size?: number;
  label?: string;
}) {
  return (
    <img
      src={iconUrl(resource)}
      width={size}
      height={size}
      alt={label ?? ''}
      draggable={false}
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
    />
  );
}

export type PieceKind = 'road' | 'settlement' | 'city' | 'card' | 'trade';

export function PieceIcon({ kind, color = '#f3e6c8', size = 30 }: { kind: PieceKind; color?: string; size?: number }) {
  const common = { fill: color, stroke: '#1a120a', strokeWidth: 2.5, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      {kind === 'road' && <path d="M7 36 34 7l7 6-27 29z" {...common} />}
      {kind === 'settlement' && <path d="M9 41V22L24 9l15 13v19H28V30h-8v11z" {...common} />}
      {kind === 'city' && (
        <path d="M5 42V25h5v-8l7-9 7 9v8h5V14h4v4h4v-4h4v28H28v-9h-7v9z" {...common} />
      )}
      {kind === 'card' && (
        <>
          <rect x="9" y="9" width="24" height="32" rx="4" {...common} transform="rotate(-8 21 25)" />
          <rect x="16" y="7" width="24" height="33" rx="4" {...common} />
          <path d="m28 14 2.6 6 6.4.6-4.9 4.2 1.5 6.3-5.6-3.4-5.6 3.4 1.5-6.3-4.9-4.2 6.4-.6z" fill="#a85f00" />
        </>
      )}
      {kind === 'trade' && (
        <path d="M6 17h24V9l13 12-13 12v-8H6zm36 23H20v5L9 37l11-8v5h22z" {...common} transform="scale(.92) translate(2 1)" />
      )}
    </svg>
  );
}
