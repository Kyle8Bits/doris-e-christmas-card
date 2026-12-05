#!/usr/bin/env node
// Builds the printable sheet: QR codes at an exact physical size, to be cut out
// and glued onto a real card.
//
// The whole point of this file is the word *exact*. A QR that is 58 mm when it
// was meant to be 60 mm still scans, but it no longer fits the hole it was cut
// for, and the card is already made by then. So:
//
//   - The codes are drawn as vector rectangles, not as a rasterised image. A
//     PNG placed in a PDF is resampled by the printer driver and its edges land
//     wherever the device grid happens to fall; filled rectangles are rendered
//     by the RIP at device resolution, so every module edge is exactly where it
//     was asked to be, at any DPI.
//   - Everything is laid out in PDF points (1/72 inch) converted from
//     millimetres once, at the top. No DPI is involved anywhere.
//   - The sheet carries a 60 mm calibration bar. If that bar does not measure
//     60 mm under a ruler, the print was scaled and every code on the page is
//     the wrong size - which is otherwise invisible until the glue is dry.
//
// Printing must be at 100%. "Fit to page" and "Shrink oversized pages" both
// silently rescale, and are on by default in most PDF viewers.
//
// The 60 mm square INCLUDES the quiet zone. A QR needs four clear modules on
// every side or scanners lose the finder pattern, and if 60 mm were the dark
// pattern alone, the square actually cut out would be larger than the card
// expects. So the cut line is the outer edge of the quiet zone, and that is
// what measures 60 mm.
//
// Usage:  node scripts/make-qr-pdf.mjs <url> [sizeMm] [cols] [rows]
// Writes  dist-qr/qr-sheet.pdf

import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import QRCode from 'qrcode';

const url = process.argv[2];
const sizeMm = Number(process.argv[3] ?? 60);
const cols = Number(process.argv[4] ?? 3);
const rows = Number(process.argv[5] ?? 3);

if (!url) {
  console.error('Usage: node scripts/make-qr-pdf.mjs <url> [sizeMm] [cols] [rows]');
  console.error('');
  console.error('Point it at the production URL, not a preview deployment:');
  console.error('a preview URL changes on the next push and the print goes dead.');
  process.exit(2);
}
if (!/^https:\/\//.test(url)) {
  console.error(`Refusing "${url}": the printed code must point at https.`);
  process.exit(2);
}

const MM = 72 / 25.4;
const PAGE_W = 210 * MM;
const PAGE_H = 297 * MM;
const SIZE = sizeMm * MM;
/** The spec minimum. Fewer and scanners lose the finder pattern. */
const QUIET = 4;
/** How far the cut marks sit outside the square, and how long they are. */
const MARK_GAP = 1.5 * MM;
const MARK_LEN = 4 * MM;

const qr = QRCode.create(url, { errorCorrectionLevel: 'Q' });
const n = qr.modules.size;
const data = qr.modules.data;
const total = n + QUIET * 2;
const module = SIZE / total;

const gapX = (PAGE_W - cols * SIZE) / (cols + 1);
const gapY = 9 * MM;
const gridH = rows * SIZE + (rows - 1) * gapY;
if (gapX < 6 * MM || gridH > PAGE_H - 42 * MM) {
  console.error(`${cols}x${rows} of ${sizeMm} mm does not fit on A4 with usable margins.`);
  process.exit(2);
}
const topY = PAGE_H - 22 * MM;

const out = [];
const num = (v) => (Math.round(v * 1000) / 1000).toString();
const rect = (x, y, w, h) => out.push(`${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`);
const line = (x1, y1, x2, y2) => out.push(`${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`);
/** Only ASCII reaches here: the built-in fonts cannot render Vietnamese, and
 *  embedding one to print four words of instruction is not worth the bytes. */
const text = (x, y, size, s) =>
  out.push(`BT /F1 ${size} Tf ${num(x)} ${num(y)} Td (${s.replace(/([()\\])/g, '\\$1')}) Tj ET`);

out.push('0 g');
out.push(`${num(0.4)} w`);

for (let r = 0; r < rows; r++) {
  for (let c = 0; c < cols; c++) {
    const x0 = gapX + c * (SIZE + gapX);
    const y0 = topY - SIZE - r * (SIZE + gapY);

    // White ground, so the quiet zone survives a coloured sheet.
    out.push('1 g');
    rect(x0, y0, SIZE, SIZE);
    out.push('0 g');

    for (let my = 0; my < n; my++) {
      for (let mx = 0; mx < n; mx++) {
        if (!data[my * n + mx]) continue;
        // PDF's origin is bottom-left; the matrix runs top-down.
        rect(
          x0 + (mx + QUIET) * module,
          y0 + SIZE - (my + QUIET + 1) * module,
          // A hair of overlap, so neighbouring modules cannot show a seam if the
          // RIP rounds their shared edge in opposite directions.
          module * 1.02,
          module * 1.02,
        );
      }
    }

    // Cut marks at the corners of the square, clear of the quiet zone.
    for (const [cx, sx] of [
      [x0, -1],
      [x0 + SIZE, 1],
    ]) {
      for (const [cy, sy] of [
        [y0, -1],
        [y0 + SIZE, 1],
      ]) {
        line(cx + sx * MARK_GAP, cy, cx + sx * (MARK_GAP + MARK_LEN), cy);
        line(cx, cy + sy * MARK_GAP, cx, cy + sy * (MARK_GAP + MARK_LEN));
      }
    }
  }
}

// Calibration bar: the only way to catch a scaled print before cutting.
const barY = 12 * MM;
const barX = gapX;
line(barX, barY, barX + SIZE, barY);
line(barX, barY - 2 * MM, barX, barY + 2 * MM);
line(barX + SIZE, barY - 2 * MM, barX + SIZE, barY + 2 * MM);
text(barX + SIZE + 4 * MM, barY - 1.2 * MM, 8, `this bar must measure ${sizeMm} mm - print at 100%, no fit-to-page`);
text(barX, PAGE_H - 14 * MM, 8, url);

const content = out.join('\n');
const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] ` +
    '/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
  `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
];

let pdf = '%PDF-1.4\n';
const offsets = [];
objects.forEach((body, i) => {
  offsets.push(Buffer.byteLength(pdf, 'latin1'));
  pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
});
const xref = Buffer.byteLength(pdf, 'latin1');
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
for (const o of offsets) pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

mkdirSync('dist-qr', { recursive: true });
const file = 'dist-qr/qr-sheet.pdf';
writeFileSync(file, Buffer.from(pdf, 'latin1'));

const perModule = sizeMm / total;
console.log(`url          ${url}`);
console.log(`symbol       version ${qr.version}, ${n}x${n} modules + ${QUIET} quiet each side`);
console.log(`square       ${sizeMm} x ${sizeMm} mm, cut on the marks`);
console.log(`module       ${perModule.toFixed(3)} mm`);
console.log(`sheet        A4, ${cols} x ${rows} = ${cols * rows} codes`);
console.log('');
console.log(`  wrote ${file}  (${(statSync(file).size / 1024).toFixed(1)} KB)`);
console.log('');
if (perModule < 0.4) {
  console.error('  FAIL  modules below 0.4 mm scan unreliably off paper.');
  process.exit(1);
}
console.log('  ok    Print at 100%. Measure the bar at the foot of the page before');
console.log('        cutting: if it is not the stated width the whole sheet is scaled.');
