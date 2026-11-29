import { characterDuration, characterOffset, characterOpacity, glyphs } from "../test-home/scene/text-motion";
import { brand, words } from "../test-home/content/story";
import { copyRevealDuration, paintRollingHeading, paintShimmerCopy } from "./canvas-text-reveal";

const description = ["Hands-on product design leadership,", "bringing clarity and craft to AI experiences."];
const certifications = [
  { src: "/assets/img/certifications/tallinn.svg", label: "MSc Interaction Design", width: .365 },
  { src: "/assets/img/certifications/nngroup.svg", label: "UX Certified", width: .135 },
].map((certification) => ({ ...certification, image: new Image() }));

export function loadCertificationLogos() {
  return Promise.allSettled(certifications.map(({ image, src }) => {
    image.src = src;
    return image.decode();
  }));
}

// Separate canvases let the words drift independently of the mint paper.
export type Palette = { dark: boolean; background: string; ink: string; accent: string };

export const introDuration = Math.max(...words.map(characterDuration), 450 + copyRevealDuration(description.join(" "), .87, .0375));
export const displayFont = 'Editorial, "Times New Roman", serif';
export const bodyFont = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';

function type(ctx: CanvasRenderingContext2D, word: string, x: number, y: number, size: number, ink: string,
  elapsed: number, weight = 200, align: "left" | "right" = "left", tracking = 0.01, family = displayFont) {
  ctx.font = `${weight} ${size}px ${family}`;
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

export function paintPoster(canvas: HTMLCanvasElement, card: HTMLCanvasElement, ctx: CanvasRenderingContext2D, fullWidth: number, fullHeight: number,
  palette: Palette, elapsed: number, frame: { x: number; y: number; width: number; height: number },
  floatTime = 0, repaintCard = true) {
  const density = Math.min(2, 2560 / Math.max(fullWidth, fullHeight));
  const pw = Math.round(fullWidth * density);
  const ph = Math.round(fullHeight * density);
  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;
  ctx.setTransform(pw / fullWidth, 0, 0, ph / fullHeight, 0, 0);
  ctx.clearRect(0, 0, fullWidth, fullHeight);
  // Keep the grid on the words' canvas so both leave in the same fade.
  ctx.strokeStyle = palette.dark ? "rgba(255, 255, 255, 0.18)" : "rgba(0, 0, 0, 0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const fraction of [0.276, 0.518, 0.649, 0.719]) {
    ctx.moveTo(fullWidth * fraction, 0);
    ctx.lineTo(fullWidth * fraction, fullHeight);
  }
  for (const fraction of [0.31, 0.437, 0.693]) {
    ctx.moveTo(0, fullHeight * fraction);
    ctx.lineTo(fullWidth, fullHeight * fraction);
  }
  ctx.stroke();
  ctx.translate(frame.x, frame.y);
  const { width: w, height: h } = frame;

  const portrait = w < 650;
  const scale = Math.min(w / 1472, h / 876);
  const square = portrait ? Math.min(w * 0.78, h * 0.49) : 520 * scale;
  // Editorial is narrower than the original sans: match the words' visual
  // width, and anchor their baselines to the paper so the overlap survives resizing.
  const size = portrait ? Math.min(w * 0.19, h * 0.12) : 200 * scale;
  const x = (w - square) / 2;
  const y = portrait ? h * 0.25 : h * 0.493 - square / 2;
  ctx.font = `200 ${size}px ${displayFont}`;
  ctx.letterSpacing = `${size * 0.01}px`;
  const designX = x + square - ctx.measureText("d").width * 0.3;
  const placement: [number, number, ("left" | "right")?][] = portrait
    ? [[w * 0.04, y + size * 0.15], [w * 0.96, y + square + size * 0.68, "right"], [w * 0.04, y + square + size * 1.75]]
    : [[w * 0.065, y + size * 0.16], [designX, y + square * 0.585], [w * 0.044, y + square + size * 0.4]];
  words.forEach((word, i) => {
    const [tx, ty, align] = placement[i];
    const amplitude = Math.min(18, size * 0.1125) * Math.min(1, floatTime / 2);
    const phase = floatTime * Math.PI * 2 / (8 + i * 1.2) + i * 2.1;
    const dx = Math.sin(phase * 0.8) * amplitude * 0.5;
    const dy = Math.sin(phase) * amplitude;
    type(ctx, word, tx + dx, ty + dy, size, palette.ink, elapsed, 200, align);
  });

  if (!repaintCard) return { x: x + frame.x, y: y + frame.y, size: square };
  const cardPixels = Math.round(square * density);
  if (card.width !== cardPixels) card.width = cardPixels;
  if (card.height !== cardPixels) card.height = cardPixels;
  ctx = card.getContext("2d")!;
  ctx.setTransform(cardPixels / square, 0, 0, cardPixels / square, -x * cardPixels / square, -y * cardPixels / square);
  ctx.clearRect(x, y, square, square);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(x, y, square, square);
  const pad = square * 0.065;
  const detail = Math.max(12, square * 0.0375);
  const title = Math.max(27.6, square * .092);
  const titleY = y + pad + title * 1.03;
  ctx.font = `200 ${title}px ${displayFont}`;
  ctx.letterSpacing = `${title * .01}px`;
  paintRollingHeading(ctx, brand, x + pad, titleY, title, elapsed);

  // Match the case study's color sweep across every line of the paragraph.
  let lineY = portrait ? titleY + detail * 1.95 : y + square * .275;
  const copyWidth = square - 2 * pad;
  const copyDuration = copyRevealDuration(description.join(" "), copyWidth, detail);
  for (const paragraph of description) {
    ctx.font = `300 ${detail}px ${bodyFont}`;
    ctx.letterSpacing = `${detail * 0.01}px`;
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
      paintShimmerCopy(ctx, text, x + pad, lineY, copyWidth, detail, elapsed, palette.accent, copyDuration);
      lineY += detail * 1.52;
    }
  }
  const column = square * .45;
  const logoHeight = square * (portrait ? .09 : .078);
  const labelSize = Math.max(11, square * 0.03);
  const mutedInk = "#507762";
  ctx.save();
  ctx.font = `300 ${labelSize}px ${bodyFont}`;
  ctx.letterSpacing = "0px";
  paintShimmerCopy(ctx, "Certification:", x + pad, y + square * (portrait ? .5 : .547), column, labelSize, elapsed, palette.accent, undefined, mutedInk);
  certifications.forEach(({ image, label, width }, index) => {
    const left = x + pad + (portrait ? 0 : index * square * .55);
    const logoY = y + square * (portrait ? 0.56 + index * 0.22 : 0.61);
    const logoWidth = square * width * (portrait ? 1.45 : 1);
    if (image.complete && image.naturalWidth) {
      const height = logoWidth * image.naturalHeight / image.naturalWidth;
      ctx.drawImage(image, left, logoY + (logoHeight - height) / 2, logoWidth, height);
    }
    ctx.font = `300 ${labelSize}px ${bodyFont}`;
    ctx.letterSpacing = "0px";
    const labelY = portrait ? logoY + logoHeight + labelSize * 1.5 : y + square * .725;
    paintShimmerCopy(ctx, label, left, labelY, column, labelSize, elapsed, palette.accent, undefined, mutedInk);
  });
  ctx.restore();
  return { x: x + frame.x, y: y + frame.y, size: square };
}
