#!/usr/bin/env node
// The Chrome extension's privacy policy on this site, generated from the extension's own PRIVACY.md (BL-67, 2026-11-28).
//
// The Chrome Web Store's «Privacy policy» link points at https://page2ai.net/privacy/chrome-extension/ since BL-67:
// the github.com page of PRIVACY.md, the link before, answered the store's reachability check 429/503 now and then, and
// the store refused the 1.7.4 and 1.7.5 submissions with «Privacy policy link is not reachable». The page must say word
// for word what PRIVACY.md says, so it is never edited by hand: change PRIVACY.md in igorsaevets/page2ai-extension and
// run this script.
//
//   node scripts/sync-extension-privacy.mjs            write src/content/docs/privacy/chrome-extension.md from the source
//   node scripts/sync-extension-privacy.mjs --check    VERDICT OK when the committed page is what the source makes
//   node scripts/sync-extension-privacy.mjs --live     VERDICT OK when the deployed page is the committed one
//   --source <path|url>  default: PRIVACY.md on the extension's main branch
//   --url <page url>     default: https://page2ai.net/privacy/chrome-extension/ (for --live)
//
// The page is the source with three mechanical changes and nothing else:
//   1. the source's first line, its H1, becomes the frontmatter title (Starlight prints that as the page's H1);
//   2. a link to a file of the extension repository (a relative target) becomes that file's github.com URL on main;
//   3. frontmatter around it: a description, the SHA-256 of the source as <meta name="page2ai-policy-sha256">, «Edit
//      page» pointing at PRIVACY.md, and no Starlight «Last updated» line (the policy carries its own dates).
// The hash is taken over the source with a BOM removed and CRLF turned into LF, the way git stores it; the extension's
// publish workflow compares it with its own PRIVACY.md (page2ai-extension scripts/check-privacy-page.mjs) before
// anything goes to the store. Node 22+, no dependencies.

import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = join(ROOT, 'src', 'content', 'docs', 'privacy', 'chrome-extension.md');
const DEFAULT_SOURCE = 'https://raw.githubusercontent.com/igorsaevets/page2ai-extension/main/PRIVACY.md';
const DEFAULT_URL = 'https://page2ai.net/privacy/chrome-extension/';
const REPO_FILE_BASE = 'https://github.com/igorsaevets/page2ai-extension/blob/main/';
const EDIT_URL = 'https://github.com/igorsaevets/page2ai-extension/edit/main/PRIVACY.md';
const DESCRIPTION =
  'Privacy policy of the Page2AI Chrome extension: what it reads, stores and sends. The same text as PRIVACY.md in the extension repository.';
const META_NAME = 'page2ai-policy-sha256';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const mode = args.includes('--check') ? 'check' : args.includes('--live') ? 'live' : 'write';

const fail = (msg, code = 1) => {
  console.log(`VERDICT: FAIL - ${msg}`);
  process.exit(code);
};

async function fetchText(url, { attempts = 3 } = {}) {
  let last = '';
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'page2ai-docs sync-extension-privacy' }, redirect: 'follow' });
      if (res.ok) return { status: res.status, text: await res.text() };
      last = `HTTP ${res.status}`;
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) {
      last = String(e?.cause?.code || e?.message || e);
    }
    if (i < attempts) await new Promise((r) => setTimeout(r, 1000 + Math.random() * 4000));
  }
  fail(`could not read ${url}: ${last}`, 2);
}

const BOM = String.fromCharCode(0xfeff);
const canonical = (text) => (text.startsWith(BOM) ? text.slice(1) : text).replace(/\r\n?/g, '\n');
const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

// A relative link target names a file of the extension repository; anchors, absolute URLs and site paths stay.
const isRepoRelative = (target) => !/^(?:[a-z][a-z0-9+.-]*:|#|\/)/i.test(target);

function rewriteLinks(body, rewritten) {
  const out = [];
  let fence = null;
  for (const line of body.split('\n')) {
    const f = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      out.push(line);
      continue;
    }
    if (f) {
      fence = f[1];
      out.push(line);
      continue;
    }
    const def = line.match(/^( {0,3}\[[^\]]+\]:[ \t]*)(\S+)(.*)$/);
    if (def && isRepoRelative(def[2])) {
      rewritten.push(def[2]);
      out.push(def[1] + REPO_FILE_BASE + def[2] + def[3]);
      continue;
    }
    // Rewrite link destinations outside inline code spans only. Only the «](target)» part is matched: a link's text may
    // itself hold a code span (`[`scripts/x.mjs`](scripts/x.mjs)`), which splits the line between «[» and «](».
    const parts = line.split(/(`+[^`]*`+)/);
    out.push(
      parts
        .map((part, i) => {
          if (i % 2 === 1) return part;
          if (/\]\(\s*</.test(part)) fail(`unsupported link form «](<…>)» in: ${line.trim()}`, 2);
          return part.replace(/\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g, (m, target, title) => {
            if (!isRepoRelative(target)) return m;
            if (/\.(?:png|jpe?g|gif|svg|webp|avif|ico)(?:[?#]|$)/i.test(target))
              fail(`a relative image (${target}) would need a raw URL, not handled`, 2);
            rewritten.push(target);
            return `](${REPO_FILE_BASE}${target}${title})`;
          });
        })
        .join(''),
    );
  }
  return out.join('\n');
}

function build(sourceText) {
  const src = canonical(sourceText);
  const lines = src.split('\n');
  const h1 = lines[0].match(/^# +(.+?)\s*#*\s*$/);
  if (!h1) fail('the source does not start with an H1 line («# Title»)', 2);
  let i = 1;
  while (i < lines.length && lines[i].trim() === '') i++;
  const rewritten = [];
  const body = rewriteLinks(lines.slice(i).join('\n'), rewritten);
  const hash = sha256(src);
  const page =
    [
      '---',
      '# GENERATED by scripts/sync-extension-privacy.mjs from PRIVACY.md of igorsaevets/page2ai-extension. Do not edit:',
      '# change PRIVACY.md there, then run the script here. The Chrome Web Store links to this page (BL-67).',
      `title: ${JSON.stringify(h1[1])}`,
      `description: ${JSON.stringify(DESCRIPTION)}`,
      `editUrl: ${JSON.stringify(EDIT_URL)}`,
      'lastUpdated: false',
      'head:',
      '  - tag: meta',
      '    attrs:',
      `      name: ${META_NAME}`,
      `      content: ${hash}`,
      '---',
      '',
    ].join('\n') + body;
  return { page, hash, title: h1[1], rewritten, anchors: [...new Set([...src.matchAll(/\]\(#([^)\s]+)\)/g)].map((m) => m[1]))] };
}

async function readSource() {
  const source = opt('--source', DEFAULT_SOURCE);
  if (/^https?:\/\//.test(source)) return { source, text: (await fetchText(source)).text };
  return { source, text: await readFile(source, 'utf8') };
}

if (mode === 'write' || mode === 'check') {
  const { source, text } = await readSource();
  const { page, hash, rewritten } = build(text);
  if (mode === 'write') {
    await mkdir(dirname(PAGE), { recursive: true });
    await writeFile(PAGE, page, 'utf8');
    console.log(`wrote ${PAGE} from ${source} (sha256 ${hash}; repo links rewritten: ${rewritten.join(', ') || 'none'})`);
  } else {
    let committed = '';
    try {
      committed = canonical(await readFile(PAGE, 'utf8'));
    } catch {
      fail(`${PAGE} does not exist; run the script without --check`);
    }
    if (committed !== page) {
      const a = committed.split('\n');
      const b = page.split('\n');
      let n = 0;
      while (n < a.length && n < b.length && a[n] === b[n]) n++;
      fail(
        `the committed page is not what ${source} makes (first difference at line ${n + 1}: ` +
          `committed ${JSON.stringify((a[n] ?? '<end>').slice(0, 80))}, source ${JSON.stringify((b[n] ?? '<end>').slice(0, 80))}). ` +
          'Run: node scripts/sync-extension-privacy.mjs, commit, push.',
      );
    }
    console.log(`VERDICT: OK - the committed page is PRIVACY.md word for word (source sha256 ${hash}, ${source})`);
  }
} else {
  const committed = canonical(await readFile(PAGE, 'utf8'));
  const want = committed.match(new RegExp(`name: ${META_NAME}\\n\\s+content: ([0-9a-f]{64})`));
  if (!want) fail(`no ${META_NAME} in ${PAGE}`, 2);
  const title = JSON.parse(committed.match(/^title: (".*")$/m)[1]);
  const anchors = [...new Set([...committed.matchAll(/\]\(#([^)\s]+)\)/g)].map((m) => m[1]))];
  const url = opt('--url', DEFAULT_URL);
  // A fresh query string: GitHub Pages ignores it, its CDN keys on it, so no cached copy answers.
  const { status, text: html } = await fetchText(`${url}?sync-check=${Date.now()}`);
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const meta = metas.find((m) => new RegExp(`name=["']?${META_NAME}["'\\s>]`).test(m));
  const got = meta?.match(/content=["']?([0-9a-f]{64})/)?.[1];
  if (!got) fail(`${url} answered ${status} without a ${META_NAME} meta`);
  if (got !== want[1]) fail(`${url} serves the policy with source sha256 ${got}, the committed page has ${want[1]}: the deploy is behind`);
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, '').trim();
  if (h1 !== title) fail(`${url}: H1 is ${JSON.stringify(h1)}, expected ${JSON.stringify(title)}`);
  const missing = anchors.filter((a) => !new RegExp(`\\bid=["']?${reEscape(a)}["'\\s>]`).test(html));
  if (missing.length) fail(`${url}: the policy links to #${missing.join(', #')}, the page has no such id`);
  console.log(`VERDICT: OK - ${url} serves the committed policy (source sha256 ${got}, H1 «${h1}», anchors ${anchors.map((a) => '#' + a).join(' ')})`);
}
