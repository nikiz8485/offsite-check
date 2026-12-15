// Each extractor returns [{ host, line }]; hosts are lowercase.
const HOST_RE = /^(?:https?:)?\/\/(?:[^\/?#@\s]*@)?([^\/?#:\s]+)/i;

export function hostOf(url) {
  const m = HOST_RE.exec(String(url).trim());
  return m ? m[1].toLowerCase() : null;
}

function makeLiner(text) {
  const nl = [];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) nl.push(i);
  return (idx) => {
    let lo = 0, hi = nl.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (nl[mid] < idx) lo = mid + 1; else hi = mid; }
    return lo + 1;
  };
}

// Replace comment bodies with spaces, keeping newlines so line numbers stay valid.
const blank = (s) => s.replace(/[^\n]/g, ' ');

function push(out, url, lineAt, idx) {
  const host = hostOf(url);
  if (host) out.push({ host, line: lineAt(idx) });
}

export function extractCss(text, lineAt = makeLiner(text)) {
  text = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  const out = [];
  for (const m of text.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]*))\s*\)/gi)) {
    push(out, m[1] ?? m[2] ?? m[3], lineAt, m.index);
  }
  for (const m of text.matchAll(/@import\s+(?:"([^"]*)"|'([^']*)')/gi)) {
    push(out, m[1] ?? m[2], lineAt, m.index);
  }
  return out;
}

export function extractJs(text, lineAt = makeLiner(text)) {
  const out = [];
  for (const m of text.matchAll(/["'`](https?:\/\/[^"'`\s\\]+)/gi)) push(out, m[1], lineAt, m.index);
  return out;
}

const LINK_RELS = new Set(['stylesheet', 'preload', 'preconnect', 'dns-prefetch', 'icon', 'modulepreload', 'shortcut', 'apple-touch-icon', 'prefetch']);
const ATTRS = {
  script: ['src'],
  link: ['href', 'imagesrcset'],
  img: ['src', 'srcset', 'data-src', 'data-srcset'],
  source: ['src', 'srcset', 'data-src', 'data-srcset'],
  video: ['src', 'poster', 'data-src'],
  audio: ['src', 'data-src'],
  iframe: ['src', 'data-src'],
  embed: ['src'],
  object: ['data'],
  form: ['action'],
};

function parseAttrs(s) {
  const attrs = {};
  for (const m of s.matchAll(/([^\s=\/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const name = m[1].toLowerCase();
    if (!(name in attrs)) attrs[name] = { value: m[2] ?? m[3] ?? m[4] ?? '', index: m.index };
  }
  return attrs;
}

// Returns { confident: [...], possible: [...] }.
export function extractHtml(text) {
  const lineAt = makeLiner(text);
  const src = text.replace(/<!--[\s\S]*?-->/g, blank);
  const lower = src.toLowerCase();
  const confident = [], possible = [];
  const tagRe = /<([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  for (let m; (m = tagRe.exec(src)); ) {
    const tag = m[1].toLowerCase();
    const attrs = parseAttrs(m[2]);
    const at = (a) => m.index + 1 + m[1].length + attrs[a].index;
    if (tag === 'style' || (tag === 'script' && !attrs.src)) {
      const end = lower.indexOf('</' + tag, tagRe.lastIndex);
      const bodyStart = tagRe.lastIndex;
      const body = src.slice(bodyStart, end === -1 ? undefined : end);
      const sub = (i) => lineAt(bodyStart + i);
      if (tag === 'style') confident.push(...extractCss(body, sub));
      else if (!/\btype\s*=\s*["']?(?:application\/(?:ld\+)?json|importmap|speculationrules)/i.test(m[2])) possible.push(...extractJs(body, sub));
      if (end !== -1) tagRe.lastIndex = end;
      continue;
    }
    if (attrs.style) confident.push(...extractCss(attrs.style.value, () => lineAt(at('style'))));
    if (tag === 'link') {
      const rels = (attrs.rel?.value ?? '').toLowerCase().split(/\s+/);
      if (!rels.some((r) => LINK_RELS.has(r))) continue;
    }
    for (const a of ATTRS[tag] ?? []) {
      if (!attrs[a]) continue;
      const v = attrs[a].value;
      if (/srcset$/.test(a)) {
        for (const cand of v.split(',')) push(confident, cand.trim().split(/\s+/)[0], lineAt, at(a));
      } else push(confident, v, lineAt, at(a));
    }
  }
  return { confident, possible };
}
