#!/usr/bin/env node
// Inline the local-model site into a single-file offline HTML page under dist/.
// Styles are inlined in <head>; classic scripts are kept in order and appended
// just before </body>, so the DOM they query is already parsed when they run.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(root, 'site');
const dist = path.join(root, 'dist');

const targets = [
  { entry: 'index.html', output: 'ow-solar.html' },
];

async function inlinePage(entry) {
  const entryPath = path.join(site, entry);
  const base = path.dirname(entryPath);
  const html = await readFile(entryPath, 'utf8');
  const asset = /^[ \t]*<link rel="stylesheet" href="([^"]+)">\r?\n|^[ \t]*<script defer src="([^"]+)"><\/script>\r?\n/gm;
  let head = '';
  const scripts = [];
  let cursor = 0;
  for (const match of html.matchAll(asset)) {
    head += html.slice(cursor, match.index);
    cursor = match.index + match[0].length;
    const reference = match[1] || match[2];
    const file = path.resolve(base, reference);
    if (!file.startsWith(site + path.sep)) throw new Error(`asset outside site/: ${reference}`);
    const source = await readFile(file, 'utf8');
    if (/<\/script|<\/style/i.test(source)) throw new Error(`asset cannot be inlined safely: ${reference}`);
    if (match[1]) head += `<style>\n${source}</style>\n`;
    else scripts.push(`<script>\n${source}</script>`);
  }
  head += html.slice(cursor);
  if (/<script defer src=/.test(head) || /rel="stylesheet"/.test(head)) {
    throw new Error(`unresolved asset reference in ${entry}`);
  }
  if (!scripts.length) throw new Error(`no scripts found in ${entry}`);
  if (!head.includes('</body>')) throw new Error(`missing </body> in ${entry}`);
  const result = head.replace('</body>', () => scripts.join('\n') + '\n</body>');
  const bodyAt = result.indexOf('<body');
  const firstScript = result.indexOf('<script>');
  const bodyEnd = result.lastIndexOf('</body>');
  if (bodyAt < 0 || firstScript < bodyAt || firstScript > bodyEnd) {
    throw new Error(`inlined scripts must stay inside <body> in ${entry}`);
  }
  // Keep the MIT notice in every distributed single-file copy.
  const banner = '<!-- Outer Wilds Solar System Map - Copyright (c) 2026 DAAZB - MIT License (see LICENSE); game-derived model data: see README.md -->';
  if (!/^<!doctype html>\r?\n/i.test(result)) throw new Error(`missing doctype in ${entry}`);
  return result.replace(/^<!doctype html>\r?\n/i, match => match + banner + '\n');
}

await mkdir(dist, { recursive: true });
for (const { entry, output } of targets) {
  const html = await inlinePage(entry);
  const target = path.join(dist, output);
  await writeFile(target, html);
  const kib = (Buffer.byteLength(html) / 1024).toFixed(1);
  console.log(`${output}: ${kib} KiB`);
}
