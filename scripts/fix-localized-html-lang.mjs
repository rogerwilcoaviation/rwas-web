#!/usr/bin/env node

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const outputRoot = path.resolve(
  process.argv[2] || '.vercel/output/static',
);

const LOCALE_TARGETS = [
  { prefix: 'es', lang: 'es' },
  { prefix: 'pt-br', lang: 'pt-BR' },
];

function collectHtmlFiles(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    const info = statSync(fullPath);
    if (info.isDirectory()) {
      collectHtmlFiles(fullPath, files);
    } else if (info.isFile() && fullPath.endsWith('.html')) {
      files.push(fullPath);
    }
  }
  return files;
}

let updatedCount = 0;

for (const { prefix, lang } of LOCALE_TARGETS) {
  const candidates = [];
  const rootHtml = path.join(outputRoot, `${prefix}.html`);
  try {
    if (statSync(rootHtml).isFile()) candidates.push(rootHtml);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const subDir = path.join(outputRoot, prefix);
  try {
    if (statSync(subDir).isDirectory()) collectHtmlFiles(subDir, candidates);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  for (const filePath of candidates) {
    const html = readFileSync(filePath, 'utf8');
    const updated = html.replace(
      /(<html\b[^>]*\blang=)(["'])[^"']*\2/i,
      `$1$2${lang}$2`,
    );
    if (updated !== html) {
      writeFileSync(filePath, updated, 'utf8');
      updatedCount++;
    }
  }
}

console.log(`Updated <html lang> in ${updatedCount} localized static HTML files.`);
