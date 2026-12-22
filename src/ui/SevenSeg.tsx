import React from "react";

// Afficheur 7 segments façon cadran de montre : segments allumés lumineux, segments éteints en fantôme.
const SEG: Record<string, string> = {
  "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd",
  "6": "afgecd", "7": "abc", "8": "abcdefg", "9": "abcdfg", "-": "g", " ": "", "—": "g",
};

const W = 60, H = 100, T = 11, G = 2.5; // largeur, hauteur, épaisseur, jeu

function seg(k: string): string {
  const x0 = 4, x1 = W - 4, y0 = 4, ym = H / 2, y1 = H - 4, t = T, h = t / 2;
  switch (k) {
    case "a": return `${x0 + h + G},${y0} ${x1 - h - G},${y0} ${x1 - t - G},${y0 + t} ${x0 + t + G},${y0 + t}`;
    case "d": return `${x0 + t + G},${y1 - t} ${x1 - t - G},${y1 - t} ${x1 - h - G},${y1} ${x0 + h + G},${y1}`;
    case "g": return `${x0 + h + G},${ym} ${x0 + t + G},${ym - h} ${x1 - t - G},${ym - h} ${x1 - h - G},${ym} ${x1 - t - G},${ym + h} ${x0 + t + G},${ym + h}`;
    case "f": return `${x0},${y0 + h + G} ${x0 + t},${y0 + t + G} ${x0 + t},${ym - h - G} ${x0},${ym - G}`;
    case "b": return `${x1},${y0 + h + G} ${x1},${ym - G} ${x1 - t},${ym - h - G} ${x1 - t},${y0 + t + G}`;
    case "e": return `${x0},${ym + G} ${x0 + t},${ym + h + G} ${x0 + t},${y1 - t - G} ${x0},${y1 - h - G}`;
    case "c": return `${x1},${ym + G} ${x1},${y1 - h - G} ${x1 - t},${y1 - t - G} ${x1 - t},${ym + h + G}`;
  }
  return "";
}

export function SevenSeg({ text, color, height = 64, ghost = true, label }: { text: string; color: string; height?: number; ghost?: boolean; label?: string }) {
  const chars = [...text];
  let x = 0;
  const parts: React.ReactNode[] = [];
  const id = React.useId().replace(/:/g, "");
  chars.forEach((c, i) => {
    if (c === "," || c === ".") {
      parts.push(<rect key={i} x={x + 2} y={H - 16} width={12} height={12} rx={2} fill={color} />);
      x += 18;
      return;
    }
    if (c === ":") {
      parts.push(<g key={i} fill={color}><rect x={x + 2} y={28} width={11} height={11} rx={2} /><rect x={x + 2} y={62} width={11} height={11} rx={2} /></g>);
      x += 18;
      return;
    }
    if (c === "\u202f" || c === "\u00a0") { x += 14; return; }
    const on = SEG[c] ?? "";
    parts.push(
      <g key={i} transform={`translate(${x},0) skewX(-6)`}>
        {"abcdefg".split("").map((k) => (
          <polygon key={k} points={seg(k)} fill={on.includes(k) ? color : ghost ? color : "none"} opacity={on.includes(k) ? 1 : 0.07} />
        ))}
      </g>,
    );
    x += W + 6;
  });
  const vw = Math.max(x, 1);
  return (
    <svg className="seven" viewBox={`-4 0 ${vw + 8} ${H}`} height={height} width={(height * (vw + 8)) / H} role="img" aria-label={label ?? text}>
      <defs>
        <filter id={`glow${id}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.2" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <g filter={`url(#glow${id})`}>{parts}</g>
    </svg>
  );
}

/** Arc de jauge façon cadran. value 0..1 */
export function Arc({ value, color, size = 54, stroke = 6 }: { value: number; color: string; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const span = 0.75; // arc de 270°
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="arc" aria-hidden>
      <g transform={`rotate(135 ${size / 2} ${size / 2})`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.14} strokeWidth={stroke} strokeDasharray={`${c * span} ${c}`} strokeLinecap="round" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeDasharray={`${c * span * v} ${c}`} strokeLinecap="round" style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
      </g>
    </svg>
  );
}
