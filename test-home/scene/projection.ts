import { characterDuration, characterOffset, characterOpacity, glyphs } from "./text-motion";
import { brand, description, words } from "../content/story";

// The flat poster: three words and the accent card with its caption, drawn on a 2D canvas.
// The 3D scene projects this canvas onto the sculpture from the front camera.
export type Palette = { dark: boolean; background: string; ink: string; accent: string };
/** Normalized caption bounds inside the accent, in projector coordinates: [left, bottom, right, top]. */
export type Caption = [number, number, number, number];

export const introDuration = Math.max(...[brand, ...words, ...description].map(characterDuration));

function type(ctx: CanvasRenderingContext2D, word: string, x: number, y: number, size: number, ink: string,
  elapsed: number, weight = 680, align: "left" | "right" = "left", tracking = -0.061) {
  ctx.font = `${weight} ${size}px "Inter", sans-serif`;
  ctx.textBaseline = "alphabetic";
  ctx.fontKerning = "normal";
  ctx.letterSpacing = `${size * tracking}px`;
  ctx.fillStyle = ink;
  if (elapsed >= characterDuration(word)) {
    ctx.textAlign = align;
    ctx.fillText(word, x, y);
    return;
  }
  if (align === "right") x -= ctx.measureText(word).width;
  ctx.textAlign = "left";
  let prefix = "";
  for (const [index, char] of glyphs(word).entries()) {
    const opacity = characterOpacity(index, elapsed);
    ctx.globalAlpha = opacity;
    ctx.fillText(char, x + ctx.measureText(prefix).width, y + size * characterOffset(opacity));
    prefix += char;
  }
  ctx.globalAlpha = 1;
}

export function paintProjection(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, w: number, h: number,
  palette: Palette, elapsed: number): Caption {
  const density = Math.min(2, 2560 / Math.max(w, h));
  const pw = Math.round(w * density);
  const ph = Math.round(h * density);
  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;
  ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const portrait = w < 650;
  const scale = Math.min(w / 1472, h / 876);
  const square = portrait ? Math.min(w * 0.78, h * 0.49) : 520 * scale;
  const size = portrait ? Math.min(w * 0.145, h * 0.092) : 152 * scale;
  const x = (w - square) / 2;
  const y = portrait ? h * 0.25 : h * 0.493 - square / 2;
  const placement: [number, number, ("left" | "right")?][] = portrait
    ? [[w * 0.04, h * 0.17], [w * 0.96, y + square + size * 1.15, "right"], [w * 0.04, y + square + size * 2.5]]
    : [[w * 0.065, h * 0.225], [w * 0.99, h * 0.543, "right"], [w * 0.044, h * 0.861]];
  words.forEach((word, i) => {
    const [tx, ty, align] = placement[i];
    type(ctx, word, tx, ty, size, palette.ink, elapsed, 700, align, -0.01);
  });

  ctx.fillStyle = palette.accent;
  ctx.fillRect(x, y, square, square);
  const pad = square * 0.065;
  const title = Math.max(24, square * 0.0923);
  const detail = Math.max(16, square * 0.0615);
  const titleY = y + pad + title * 1.03;
  type(ctx, brand, x + pad, titleY, title, "#000000", elapsed, 700, "left", -0.035);

  // Wrap the real copy at word boundaries while retaining the template's glyph reveal.
  let lineY = titleY + detail * 1.65;
  for (const paragraph of description) {
    ctx.font = `400 ${detail}px "Inter", sans-serif`;
    ctx.letterSpacing = `${-detail * 0.035}px`;
    const lines: string[] = [];
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > square - 2 * pad) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    for (const text of lines) {
      type(ctx, text, x + pad, lineY, detail, "#000000", elapsed, 400, "left", -0.035);
      lineY += detail * 1.2;
    }
    lineY += detail * 0.48;
  }
  return [(x + pad * 0.8) / w, 1 - lineY / h,
    (x + square - pad * 0.5) / w, 1 - (y + pad * 0.55) / h];
}
