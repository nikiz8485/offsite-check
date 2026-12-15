import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { extractCss, extractHtml, extractJs } from './extract.js';
import { hintFor } from './known-hosts.js';

const SKIP = new Set(['node_modules', '.git']);

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.isFile()) yield p;
  }
}

export function scanDir(dir) {
  const findings = [];
  let files = 0;
  for (const p of walk(dir)) {
    const ext = p.slice(p.lastIndexOf('.')).toLowerCase();
    if (!['.html', '.htm', '.css', '.js', '.mjs'].includes(ext)) continue;
    files++;
    const text = readFileSync(p, 'utf8');
    const file = relative(dir, p).split(sep).join('/');
    const add = (list, confidence) => list.forEach((f) => findings.push({ ...f, file, confidence }));
    if (ext === '.css') add(extractCss(text), 'confident');
    else if (ext === '.js' || ext === '.mjs') add(extractJs(text), 'possible');
    else {
      const r = extractHtml(text);
      add(r.confident, 'confident');
      add(r.possible, 'possible');
    }
  }
  return { findings, files };
}

export const isSelf = (host, selfs) => selfs.some((s) => host === s || host.endsWith('.' + s));

// "*.x" matches subdomains of x only; other entries match exactly.
export const isAllowed = (host, allow) =>
  allow.some((a) => (a.startsWith('*.') ? host.endsWith(a.slice(1)) : host === a));

// Hosts that appear in bundled JS as namespaces, docs or error links, not as resources.
const JS_NOISE = new Set(['www.w3.org', 'w3.org', 'react.dev', 'reactjs.org', 'fb.me', 'schema.org', 'example.com', 'example.org', 'www.example.com', 'github.com', 'developer.mozilla.org', 'www.eclipse.org', 'json-schema.org', 'localhost']);

export function buildReport(scan, { dir, self = [], allow = [], strict = false }) {
  const selfs = self.map((s) => s.toLowerCase());
  const byHost = new Map();
  for (const f of scan.findings) {
    if (isSelf(f.host, selfs)) continue;
    if (f.confidence === 'possible' && JS_NOISE.has(f.host)) continue;
    let h = byHost.get(f.host);
    if (!h) byHost.set(f.host, (h = { host: f.host, confidence: 'possible', allowed: isAllowed(f.host, allow), hint: hintFor(f.host), count: 0, files: [], examples: [] }));
    if (f.confidence === 'confident') h.confidence = 'confident';
    h.count++;
    if (!h.files.includes(f.file)) h.files.push(f.file);
    if (h.examples.length < 3 && !h.examples.some((e) => e.file === f.file && e.line === f.line)) h.examples.push({ file: f.file, line: f.line });
  }
  const hosts = [...byHost.values()].sort((a, b) => (a.host < b.host ? -1 : 1));
  const failing = hosts.filter((h) => !h.allowed && (h.confidence === 'confident' || strict)).map((h) => h.host);
  return { version: 1, dir, filesScanned: scan.files, strict, hosts, failing };
}
