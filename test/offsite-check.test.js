import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractCss, extractHtml, extractJs } from '../src/extract.js';
import { buildReport, isAllowed } from '../src/scan.js';

const BIN = fileURLToPath(new URL('../bin/offsite-check.js', import.meta.url));
const SITE = fileURLToPath(new URL('./fixtures/site', import.meta.url));
const hosts = (list) => list.map((f) => f.host).sort();
const html = (s) => hosts(extractHtml(s).confident);

function cli(args, cwd = mkdtempSync(join(tmpdir(), 'osc-'))) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr, cwd };
}

test('html: element/attribute extraction', () => {
  assert.deepEqual(html('<script src="https://a.example/x.js"></script>'), ['a.example']);
  assert.deepEqual(html('<link rel="stylesheet" href="https://b.example/s.css">'), ['b.example']);
  assert.deepEqual(html('<link rel="preconnect" href="https://c.example">'), ['c.example']);
  assert.deepEqual(html('<link rel="dns-prefetch" href="//d.example">'), ['d.example']);
  assert.deepEqual(html('<link rel="shortcut icon" href="https://e.example/f.ico">'), ['e.example']);
  assert.deepEqual(html('<link rel="modulepreload" href="https://f.example/m.js">'), ['f.example']);
  assert.deepEqual(html('<img src="https://g.example/i.png">'), ['g.example']);
  assert.deepEqual(html('<video poster="https://h.example/p.jpg" src="https://i.example/v.mp4"></video>'), ['h.example', 'i.example']);
  assert.deepEqual(html('<audio src="https://j.example/a.mp3"></audio>'), ['j.example']);
  assert.deepEqual(html('<iframe src="https://k.example/"></iframe><embed src="https://l.example/e">'), ['k.example', 'l.example']);
  assert.deepEqual(html('<object data="https://m.example/o"></object>'), ['m.example']);
  assert.deepEqual(html('<form action="https://n.example/post"></form>'), ['n.example']);
});

test('html: quotes, case, unquoted', () => {
  assert.deepEqual(html("<IMG SRC='https://a.example/x.png'>"), ['a.example']);
  assert.deepEqual(html('<img src=https://b.example/x.png>'), ['b.example']);
  assert.deepEqual(html('<img alt="a > b" src="https://c.example/x.png">'), ['c.example']);
});

test('html: <a href> and canonical/alternate are ignored', () => {
  assert.deepEqual(html('<a href="https://nav.example/">x</a>'), []);
  assert.deepEqual(html('<link rel="canonical" href="https://nav.example/">'), []);
  assert.deepEqual(html('<link rel="alternate" href="https://nav.example/feed">'), []);
  assert.deepEqual(html('<!-- <img src="https://commented.example/x"> -->'), []);
});

test('html: srcset with multiple candidates', () => {
  const s = '<img srcset="https://a.example/1.png 1x, https://b.example/2.png 2x, /local.png 3x">';
  assert.deepEqual(html(s), ['a.example', 'b.example']);
  assert.deepEqual(html('<source srcset="https://c.example/w.webp 480w, https://c.example/x.webp 800w">'), ['c.example', 'c.example']);
});

test('html: protocol-relative counts, relative/data/blob/mailto ignored', () => {
  assert.deepEqual(html('<script src="//p.example/x.js"></script>'), ['p.example']);
  assert.deepEqual(html('<img src="/a.png"><img src="a.png"><img src="data:image/gif;base64,AA"><img src="blob:https://x.example/1"><form action="mailto:a@b.example">'), []);
});

test('html: inline style, style attribute, inline script', () => {
  const r = extractHtml('<style>\n@import "https://s1.example/a.css";\nb{background:url(https://s2.example/i.png)}</style>\n<div style="background: url(\'https://s3.example/i.png\')"></div>\n<script>var u = "https://js.example/api";</script>');
  assert.deepEqual(hosts(r.confident), ['s1.example', 's2.example', 's3.example']);
  assert.deepEqual(hosts(r.possible), ['js.example']);
  assert.deepEqual(r.confident.map((f) => f.line).sort(), [2, 3, 4]);
});

test('css: url() and @import', () => {
  const css = '@import "https://a.example/a.css";\n@import url(https://b.example/b.css);\nx{background:url( "https://c.example/i.png" )}\ny{background:url(../rel.png)}\n/* url(https://d.example/x) */';
  assert.deepEqual(hosts(extractCss(css)), ['a.example', 'b.example', 'c.example']);
});

test('js: absolute URLs in strings only', () => {
  const js = 'const a = "https://a.example/x"; const b = \'http://b.example\'; // see https://c.example\n';
  assert.deepEqual(hosts(extractJs(js)), ['a.example', 'b.example']);
});

test('allowlist: wildcard matches subdomains, not the apex; plain is exact', () => {
  assert.ok(isAllowed('cdn.x.com', ['*.x.com']));
  assert.ok(isAllowed('a.b.x.com', ['*.x.com']));
  assert.ok(!isAllowed('x.com', ['*.x.com']));
  assert.ok(!isAllowed('evilx.com', ['*.x.com']));
  assert.ok(isAllowed('x.com', ['x.com']));
  assert.ok(!isAllowed('cdn.x.com', ['x.com']));
});

test('self hosts filtered including subdomains', () => {
  const scan = { files: 1, findings: ['www.me.de', 'me.de', 'other.com', 'notme.de'].map((host) => ({ host, file: 'a.html', line: 1, confidence: 'confident' })) };
  const r = buildReport(scan, { dir: '.', self: ['me.de'] });
  assert.deepEqual(r.hosts.map((h) => h.host), ['notme.de', 'other.com']);
});

test('cli: exit 1 on new host, 0 once allowed, hints shown', () => {
  const r = cli([SITE, '--self', 'example-self.de']);
  assert.equal(r.code, 1);
  assert.match(r.out, /fonts\.googleapis\.com/);
  assert.match(r.out, /Consider self-hosting/);
  assert.match(r.out, /\d+ new third-party hosts \(not in \.offsite-check\.json\): /);
  assert.ok(!r.out.includes('www.example-self.de'));
  assert.ok(!r.out.includes('link-only.example'));

  const init = cli(['init', SITE, '--self', 'example-self.de'], r.cwd);
  assert.equal(init.code, 0);
  const again = cli([SITE], r.cwd);
  assert.equal(again.code, 0);
  assert.match(again.out, /No new third-party hosts/);
});

test('cli: init writes sorted allow + self, refuses overwrite without --force', () => {
  const r = cli(['init', SITE]);
  assert.equal(r.code, 0);
  const cfg = JSON.parse(readFileSync(join(r.cwd, '.offsite-check.json'), 'utf8'));
  assert.deepEqual(cfg.self, []);
  assert.deepEqual(cfg.allow, [...cfg.allow].sort());
  assert.ok(cfg.allow.includes('fonts.googleapis.com'));
  assert.ok(!cfg.allow.includes('api.js-only.example'), 'possible hosts are not baselined');

  writeFileSync(join(r.cwd, '.offsite-check.json'), '{"allow":["keep.me"],"self":[]}');
  const second = cli(['init', SITE], r.cwd);
  assert.equal(second.code, 2);
  assert.match(JSON.parse(readFileSync(join(r.cwd, '.offsite-check.json'), 'utf8')).allow[0], /keep\.me/);
  assert.equal(cli(['init', SITE, '--force'], r.cwd).code, 0);
  assert.ok(JSON.parse(readFileSync(join(r.cwd, '.offsite-check.json'), 'utf8')).allow.length > 1);
});

test('cli: usage errors exit 2', () => {
  assert.equal(cli(['/no/such/dir']).code, 2);
  assert.equal(cli(['--bogus']).code, 2);
  assert.equal(cli([SITE, '--config']).code, 2);
  const r = cli([SITE]);
  writeFileSync(join(r.cwd, 'bad.json'), '{nope');
  assert.equal(cli([SITE, '--config', 'bad.json'], r.cwd).code, 2);
});

test('cli: --version, --help, default dir', () => {
  assert.equal(cli(['--version']).out.trim(), JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  assert.equal(cli(['--help']).code, 0);
  const r = cli([]); // empty cwd, no dist: scans "."
  assert.equal(r.code, 0);
});

test('cli: --json shape', () => {
  const r = cli([SITE, '--json', '--self', 'example-self.de']);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.out);
  assert.deepEqual(Object.keys(j), ['version', 'dir', 'filesScanned', 'strict', 'hosts', 'failing']);
  assert.equal(j.version, 1);
  const h = j.hosts.find((x) => x.host === 'fonts.googleapis.com');
  assert.deepEqual(Object.keys(h), ['host', 'confidence', 'allowed', 'hint', 'count', 'files', 'examples']);
  assert.equal(h.confidence, 'confident');
  assert.equal(h.allowed, false);
  assert.deepEqual(h.examples[0], { file: 'index.html', line: 5 });
  assert.ok(j.failing.includes('fonts.googleapis.com'));
  assert.ok(!j.failing.includes('api.js-only.example'));
});

test('cli: JS hosts are "possible" and only fail with --strict', () => {
  const r = cli(['init', SITE]);
  const ok = cli([SITE, '--json'], r.cwd);
  assert.equal(ok.code, 0);
  const j = JSON.parse(ok.out);
  assert.equal(j.hosts.find((h) => h.host === 'api.js-only.example').confidence, 'possible');
  const strict = cli([SITE, '--strict'], r.cwd);
  assert.equal(strict.code, 1);
  assert.match(strict.out, /api\.js-only\.example/);
});

test('cli: config wildcard allow and config self', () => {
  const r = cli([SITE]);
  const allow = ['*.example', 'fonts.googleapis.com', '*.gstatic.com', 'cdn.jsdelivr.net', 'www.youtube.com', 'www.googletagmanager.com'];
  writeFileSync(join(r.cwd, 'c.json'), JSON.stringify({ allow, self: ['example-self.de'] }));
  assert.equal(cli([SITE, '--config', 'c.json'], r.cwd).code, 0);
  writeFileSync(join(r.cwd, 'c.json'), JSON.stringify({ allow: allow.filter((a) => a !== 'www.youtube.com'), self: ['example-self.de'] }));
  const bad = cli([SITE, '--config', 'c.json'], r.cwd);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /1 new third-party host \(not in c\.json\): www\.youtube\.com/);
});

test('report: known JS noise hosts dropped, duplicate examples merged', () => {
  const f = (host, line, confidence = 'possible') => ({ host, line, file: 'a.js', confidence });
  const r = buildReport({ files: 1, findings: [f('www.w3.org', 1), f('react.dev', 2), f('cdn.x.example', 3), f('cdn.x.example', 3), f('www.w3.org', 4, 'confident')] }, { dir: '.' });
  assert.deepEqual(r.hosts.map((h) => h.host), ['cdn.x.example', 'www.w3.org']);
  assert.equal(r.hosts[0].count, 2);
  assert.equal(r.hosts[0].examples.length, 1);
});
