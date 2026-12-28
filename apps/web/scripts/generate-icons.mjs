// Generates the PWA / mobile app icons from a single vector source using sharp.
// Run from apps/web:  npm run icons
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'public', 'icons');
await mkdir(outDir, { recursive: true });

function walletGlyph(scale = 1) {
  // Glyph designed in a 512×512 space, centred at (256, 256), then scaled about the centre.
  const c = 256;
  const p = (value) => Number((c + (value - c) * scale).toFixed(2));
  const d = (value) => Number((value * scale).toFixed(2));
  return `
    <rect x="${p(160)}" y="${p(112)}" width="${d(200)}" height="${d(104)}" rx="${d(40)}" fill="#FFFFFF" fill-opacity="0.82"/>
    <rect x="${p(128)}" y="${p(168)}" width="${d(256)}" height="${d(200)}" rx="${d(56)}" fill="#FFFFFF"/>
    <rect x="${p(288)}" y="${p(224)}" width="${d(104)}" height="${d(88)}" rx="${d(36)}" fill="#4A2545"/>
    <circle cx="${p(340)}" cy="${p(268)}" r="${d(15)}" fill="#FFFFFF"/>
  `;
}

/** Rounded app icon (maskable = false adds its own rounded corners for "any" use). */
function logoSvg({ rounded, glyphScale }) {
  const radius = rounded ? 112 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#4A2545"/>
      <stop offset="1" stop-color="#7D4E78"/>
    </linearGradient>
    <radialGradient id="glowA" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(430 70) rotate(125) scale(300 250)">
      <stop offset="0" stop-color="#F4E5DC" stop-opacity="0.42"/>
      <stop offset="1" stop-color="#F4E5DC" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(70 470) rotate(-45) scale(280 220)">
      <stop offset="0" stop-color="#E9D9DF" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#E9D9DF" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="clip"><rect width="512" height="512" rx="${radius}"/></clipPath>
  </defs>
  <g clip-path="url(#clip)">
    <rect width="512" height="512" fill="url(#bg)"/>
    <rect width="512" height="512" fill="url(#glowA)"/>
    <rect width="512" height="512" fill="url(#glowB)"/>
    ${walletGlyph(glyphScale)}
  </g>
</svg>`;
}

async function render(svg, size, file) {
  await sharp(Buffer.from(svg), { density: 384 })
    .resize(size, size, { fit: 'cover' })
    .png({ compressionLevel: 9 })
    .toFile(join(outDir, file));
  console.log(`✓ icons/${file} (${size}px)`);
}

// "any" icons keep transparent corners on a rounded tile.
const roundedAny = logoSvg({ rounded: true, glyphScale: 0.94 });
await render(roundedAny, 192, 'icon-192.png');
await render(roundedAny, 512, 'icon-512.png');

// Maskable icon: full-bleed background, glyph inside the 80% safe zone.
const maskable = logoSvg({ rounded: false, glyphScale: 0.82 });
await render(maskable, 512, 'icon-maskable-512.png');

// iOS applies its own mask, so the source must be opaque and full-bleed.
const apple = logoSvg({ rounded: false, glyphScale: 0.88 });
await render(apple, 180, 'apple-touch-icon.png');
console.log('Selesai membuat ikon.');
