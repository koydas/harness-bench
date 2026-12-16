import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { compare } from '../src/compare.mjs';

const args = process.argv.slice(2);
if (args.length !== 2) throw new Error('Usage: node bin/compare.mjs <run A> <run B>');
const series = await Promise.all(args.map(async file =>
  JSON.parse(await readFile(file.endsWith('.json') ? file : path.join(file, 'summary.json'), 'utf8'))));
console.log(compare(...series));
