#!/usr/bin/env node
// Fails when a CSS class selector in index.html is not referenced in
// the HTML markup or JS strings. This catches leftover styles from a
// previous layout that were appended instead of replaced.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const htmlPath = path.resolve(process.argv[2] || 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

const styleChunks = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(
  (m) => m[1],
);
if (!styleChunks.length) {
  console.error(`check-unused-css: no <style> block in ${htmlPath}`);
  process.exit(2);
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function matchingBrace(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function collectSelectors(css, selectors = []) {
  css = stripComments(css);
  let i = 0;
  while (i < css.length) {
    while (i < css.length && /\s/.test(css[i])) i++;
    if (i >= css.length) break;
    if (css[i] === '}') {
      i++;
      continue;
    }
    const brace = css.indexOf('{', i);
    if (brace < 0) break;
    const prelude = css.slice(i, brace).trim();
    const close = matchingBrace(css, brace);
    if (close < 0) break;
    const body = css.slice(brace + 1, close);
    if (prelude.startsWith('@media') || prelude.startsWith('@supports') || prelude.startsWith('@layer')) {
      collectSelectors(body, selectors);
    } else if (prelude.startsWith('@')) {
      // @keyframes, @font-face, etc. — skip
    } else if (prelude) {
      selectors.push(prelude);
    }
    i = close + 1;
  }
  return selectors;
}

const classRe = /\.(-?[_a-zA-Z]+[_a-zA-Z0-9-]*)/g;
const classes = new Set();
for (const sel of collectSelectors(styleChunks.join('\n'))) {
  let m;
  classRe.lastIndex = 0;
  while ((m = classRe.exec(sel))) classes.add(m[1]);
}

const withoutStyle = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
const referenced = new Set();
for (const attr of withoutStyle.matchAll(/\bclass(?:Name)?\s*=\s*(["'])(.*?)\1/gi)) {
  for (const name of attr[2].split(/\s+/)) {
    if (name) referenced.add(name);
  }
}
// JS strings that name a class, e.g. tile.className='tile'
for (const str of withoutStyle.matchAll(/(["'])((?:\\.|[^\\])*?)\1/g)) {
  const value = str[2];
  if (classes.has(value)) referenced.add(value);
  for (const name of value.split(/\s+/)) {
    if (classes.has(name)) referenced.add(name);
  }
}

const unused = [...classes].filter((c) => !referenced.has(c)).sort();
if (unused.length) {
  console.error(
    `check-unused-css: unused CSS class selector${unused.length > 1 ? 's' : ''} in ${htmlPath}: ${unused.map((c) => '.' + c).join(', ')}`,
  );
  console.error(
    "delete the old style instead of appending a new layout",
  );
  process.exit(1);
}

console.log(
  `check-unused-css: ok (${classes.size} class selector${classes.size === 1 ? '' : 's'} referenced) in ${htmlPath}`,
);
