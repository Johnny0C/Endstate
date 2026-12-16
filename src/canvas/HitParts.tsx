// The invisible copy of a line or area that the pointer picks (plan 5, stage 5.3): its lines, at least
// a few screen pixels wide, and its texts. The inside of an area is not picked, so that what lies in it
// stays within reach, as with an unfilled rectangle.
import type { SvgPart } from '../symbols/svgParts';

export function HitParts({ parts, width }: { parts: readonly SvgPart[]; width: number }) {
  return parts.map((p, i) => {
    switch (p.tag) {
      case 'g':
        return (
          <g key={i} transform={p.attrs.transform}>
            <HitParts parts={p.children} width={width} />
          </g>
        );
      case 'text':
        return (
          <text key={i} {...p.attrs} pointerEvents="all">
            {p.text}
          </text>
        );
      case 'circle':
        return (
          <circle
            key={i}
            cx={p.attrs.cx}
            cy={p.attrs.cy}
            r={p.attrs.r}
            fill="transparent"
            stroke="transparent"
            strokeWidth={width}
            pointerEvents="stroke"
          />
        );
      default:
        return (
          <path
            key={i}
            d={p.attrs.d ?? ''}
            fill="transparent"
            stroke="transparent"
            strokeWidth={width}
            pointerEvents="stroke"
          />
        );
    }
  });
}
