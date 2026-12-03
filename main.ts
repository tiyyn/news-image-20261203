// News-image entry runner (Node 22, standard library only).
//
// The front page shipped next to this file is copied byte for byte into the
// output folder. Nothing is fetched and nothing is drawn while it runs: the
// picture was composed when the entry was built, so a run with no network
// always produces the same file.
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//   node main.ts --output out
//
// Without --output and without MAKEFUN_OUTPUT_DIR the file lands in /output,
// which is where the grader looks for it.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 1_048_576;
const MAX_SIDE = 1024;

const here = dirname(fileURLToPath(import.meta.url));
const shipped = join(here, 'entry.png');

function outputFolder(): string {
  const flag = process.argv.indexOf('--output');
  if (flag >= 0 && process.argv[flag + 1]) return resolve(process.argv[flag + 1]);
  return resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
}

function hexDigest(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function bigEndian16(buf: Buffer, at: number): number {
  return (buf[at]! << 8) | buf[at + 1]!;
}

function bigEndian32(buf: Buffer, at: number): number {
  return ((buf[at]! << 24) | (buf[at + 1]! << 16) | (buf[at + 2]! << 8) | buf[at + 3]!) >>> 0;
}

// Kind and pixel size of a picture from its opening bytes: a PNG carries its
// size in the IHDR chunk, a JPEG in its first frame header. Anything else
// comes back as unknown, and the runner refuses to hand it on.
function pictureInfo(buf: Buffer): { kind: string; width: number; height: number } | null {
  const pngMark = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length >= 24 && pngMark.every((v, i) => buf[i] === v)) {
    return { kind: 'PNG', width: bigEndian32(buf, 16), height: bigEndian32(buf, 20) };
  }
  if (buf.length < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
  let pos = 2;
  while (pos + 9 <= buf.length && buf[pos] === 0xff) {
    const marker = buf[pos + 1]!;
    if (marker === 0xff) {
      pos += 1;
    } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      pos += 2;
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { kind: 'JPEG', width: bigEndian16(buf, pos + 7), height: bigEndian16(buf, pos + 5) };
    } else if (marker === 0xda) {
      return null;
    } else {
      pos += 2 + bigEndian16(buf, pos + 2);
    }
  }
  return null;
}

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

const source = readFileSync(shipped);
if (source.length === 0) fail('entry.png is empty.');
const info = pictureInfo(source);
if (info === null) fail('entry.png is neither a PNG nor a JPEG the gate can read.');
if (source.length > MAX_BYTES) {
  fail(`entry.png is ${source.length} bytes, past the ${MAX_BYTES} byte cap.`);
}
if (info.width > MAX_SIDE || info.height > MAX_SIDE) {
  fail(`entry.png is ${info.width}x${info.height}, past the ${MAX_SIDE}x${MAX_SIDE} cap.`);
}

const folder = outputFolder();
mkdirSync(folder, { recursive: true });
const target = join(folder, 'entry.png');
writeFileSync(target, source);

const written = readFileSync(target);
if (!written.equals(source)) fail('the copy in the output folder differs from entry.png.');
const writtenInfo = pictureInfo(written);
if (writtenInfo === null || writtenInfo.width !== info.width || writtenInfo.height !== info.height) {
  fail('the copy in the output folder no longer reads as the same picture.');
}
if (!existsSync(target)) fail('entry.png was not written to the output folder.');

console.log(`wrote ${target}`);
console.log(`picture: ${info.kind} ${info.width}x${info.height}, ${source.length} bytes`);
console.log(`sha256: ${hexDigest(source)}`);
console.log('deterministic: the output is a byte-for-byte copy of entry.png');
