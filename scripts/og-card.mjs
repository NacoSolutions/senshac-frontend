// Shared helpers for the social card: current homepage copy fingerprint and PNG validation.
import { createHash } from 'node:crypto';
import homeCopy from '../src/data/home-copy.json' with { type: 'json' };

export const WIDTH = 1200;
export const HEIGHT = 630;
export const MAX_PNG_BYTES = 5 * 1024 * 1024;
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

export const sha256Hex = sha256;
export const currentCopy = () => ({ eyebrow: homeCopy.en.eyebrow, headline: homeCopy.en.headline });
export const copyHash = (copy) => sha256(JSON.stringify([copy.eyebrow, copy.headline]));

// Returns a list of problems; empty when the PNG is a 1200x630 PNG of sane size.
export function pngProblems(png) {
  const problems = [];
  if (!png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) problems.push('not a PNG');
  else if (png.readUInt32BE(16) !== WIDTH || png.readUInt32BE(20) !== HEIGHT) problems.push(`size is ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}, expected ${WIDTH}x${HEIGHT}`);
  if (png.length > MAX_PNG_BYTES) problems.push(`larger than ${MAX_PNG_BYTES} bytes`);
  return problems;
}
