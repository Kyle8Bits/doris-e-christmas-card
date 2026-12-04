#!/usr/bin/env node
// Generates the printed QR code, and tells you whether it will actually scan.
//
// This is the only part of the project that leaves the screen, and it is the
// one with no error recovery: everything else can be fixed with a deploy, but a
// card that has been printed and handed out cannot. So the script is as much a
// check as a generator — it works out the physical module size at the intended
// print width and refuses sizes that scanners struggle with.
//
// Error correction is level Q (25% recoverable) rather than the usual M. These
// are being handed to strangers and will live in coat pockets; a crease or a
// thumbprint across a few modules should not matter. Q costs density, which is
// why the script reports the module size rather than assuming it is fine.
//
// Usage:
//   node scripts/make-qr.mjs <url> [printWidthMm]
//
// Writes dist-qr/qr.svg (for print — vector, no resampling) and
// dist-qr/qr.png (for a screen check).

import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import QRCode from 'qrcode';

const url = process.argv[2];
const printWidthMm = Number(process.argv[3] ?? 30);

if (!url) {
  console.error('Usage: node scripts/make-qr.mjs <url> [printWidthMm]');
  console.error('');
  console.error('Point it at the production URL, not a preview deployment:');
  console.error('a preview URL changes on the next push and the print goes dead.');
  process.exit(2);
}

if (!/^https:\/\//.test(url)) {
  // Not pedantry: an http:// QR on a card gets a browser warning on arrival,
  // and WebGL and audio both behave better on a secure origin.
  console.error(`Refusing "${url}": the printed code must point at https.`);
  process.exit(2);
}

const OUT = 'dist-qr';
const QUIET_MODULES = 4; // the spec minimum; less and scanners lose the finder pattern
const options = {
  errorCorrectionLevel: 'Q',
  margin: QUIET_MODULES,
  color: {
    // Pure black on pure white. The palette is tempting here and wrong: every
    // point of contrast lost is a scan that fails in a dim room.
    dark: '#000000',
    light: '#FFFFFF',
  },
};

mkdirSync(OUT, { recursive: true });

const svg = await QRCode.toString(url, { ...options, type: 'svg' });
writeFileSync(`${OUT}/qr.svg`, svg);
await QRCode.toFile(`${OUT}/qr.png`, url, { ...options, width: 1200 });

/* Work out the geometry from the SVG's own viewBox, which is in modules
 * including the quiet zone, rather than recomputing the version by hand. */
const viewBox = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
const totalModules = viewBox ? Number(viewBox[1]) : 0;
const dataModules = totalModules - QUIET_MODULES * 2;
const version = (dataModules - 17) / 4;
const moduleMm = printWidthMm / totalModules;

console.log(`url            ${url}  (${url.length} characters)`);
console.log(`version        ${version} — ${dataModules}x${dataModules} modules of data`);
console.log(`with margin    ${totalModules}x${totalModules} modules`);
console.log(`print width    ${printWidthMm} mm`);
console.log(`module size    ${moduleMm.toFixed(3)} mm`);
console.log('');
console.log(`  wrote ${OUT}/qr.svg  (${(statSync(`${OUT}/qr.svg`).size / 1024).toFixed(1)} KB, use this for print)`);
console.log(`  wrote ${OUT}/qr.png  (${(statSync(`${OUT}/qr.png`).size / 1024).toFixed(1)} KB, screen check only)`);
console.log('');

/* Phone cameras resolve a module reliably at around 0.5 mm and start failing
 * below roughly 0.4 mm, especially in the indifferent lighting these will
 * actually be scanned in. */
if (moduleMm < 0.4) {
  console.error(`  FAIL  ${moduleMm.toFixed(3)} mm per module is below what a phone camera resolves.`);
  console.error(`        Print larger than ${printWidthMm} mm, or shorten the URL —`);
  console.error('        a custom domain can drop a QR version, which is a real difference here.');
  process.exit(1);
}
if (moduleMm < 0.5) {
  console.log(`  warn  ${moduleMm.toFixed(3)} mm per module is tight. It will scan in good light.`);
  console.log(`        ${(0.5 * totalModules).toFixed(0)} mm would be comfortable.`);
} else {
  console.log(`  ok    ${moduleMm.toFixed(3)} mm per module, comfortable for a phone camera.`);
}

console.log('');
console.log('Before printing a run: print one, scan it with the actual phone, in');
console.log('the actual light, at the actual size. Nothing above substitutes for that.');
