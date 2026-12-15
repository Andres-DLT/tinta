/** Luminancia relativa de un color #rrggbb (WCAG 2). */
function luminance(hex: string) {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Texto blanco o casi negro, el que mejor se lea sobre `background`. */
export function readableTextColor(background: string) {
  if (!/^#[0-9a-f]{6}$/i.test(background)) return "#ffffff";
  const dark = "#111827";
  return contrastRatio(background, "#ffffff") >= contrastRatio(background, dark) ? "#ffffff" : dark;
}

function darken(hex: string, amount: number) {
  const parts = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount)));
  return `#${parts.map((p) => p.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Fondo y texto para la etiqueta de un cursor con contraste AA (4.5:1).
 * Si ni el texto blanco ni el oscuro llegan, se oscurece el fondo lo justo.
 */
export function labelColors(color: string): { background: string; text: string } {
  const base = /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : "#2563eb";
  const text = readableTextColor(base);
  if (contrastRatio(base, text) >= 4.5) return { background: base, text };
  let background = base;
  for (let step = 1; step <= 10 && contrastRatio(background, "#ffffff") < 4.5; step++) {
    background = darken(base, step * 0.05);
  }
  return { background, text: "#ffffff" };
}
