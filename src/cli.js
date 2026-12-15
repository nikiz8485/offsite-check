import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildReport, scanDir } from './scan.js';

const HELP = `Usage: offsite-check [dir] [options]
       offsite-check init [dir] [--force]

Lists third-party hosts that a static build loads resources from.
Exits 1 if a host is found that is not allowed by the config file.

Options:
  --config <file>  config file (default .offsite-check.json)
  --self <host>    own host, repeatable (subdomains included)
  --json           machine-readable report
  --strict         also fail on "possible" hosts found in JS strings
  --force          init: overwrite an existing config
  --help, --version
`;

class UsageError extends Error {}

export function parseArgs(argv) {
  const o = { positional: [], self: [], config: '.offsite-check.json', json: false, strict: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length) throw new UsageError(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--config') o.config = val();
    else if (a === '--self') o.self.push(val());
    else if (['--json', '--strict', '--force', '--help', '--version'].includes(a)) o[a.slice(2)] = true;
    else if (a.startsWith('-')) throw new UsageError(`unknown option ${a}`);
    else o.positional.push(a);
  }
  return o;
}

function loadConfig(file) {
  if (!existsSync(file)) return { allow: [], self: [] };
  let c;
  try { c = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new UsageError(`cannot parse ${file}: ${e.message}`); }
  const list = (k) => {
    if (c[k] === undefined) return [];
    if (!Array.isArray(c[k]) || c[k].some((x) => typeof x !== 'string')) throw new UsageError(`${file}: "${k}" must be an array of strings`);
    return c[k].map((x) => x.toLowerCase());
  };
  return { allow: list('allow'), self: list('self') };
}

export function formatText(r, configName) {
  const lines = [`Scanned ${r.dir} (${r.filesScanned} files)`];
  const section = (title, hosts) => {
    if (!hosts.length) return;
    lines.push('', title);
    for (const h of hosts) {
      lines.push(`  ${h.host}${h.allowed ? '  [allowed]' : ''}`);
      if (h.hint) lines.push(`    ${h.hint}`);
      lines.push(`    ${h.count} reference${h.count === 1 ? '' : 's'} in ${h.files.length} file${h.files.length === 1 ? '' : 's'}`);
      for (const e of h.examples) lines.push(`    ${e.file}:${e.line}`);
    }
  };
  section('Third-party hosts:', r.hosts.filter((h) => h.confidence === 'confident'));
  section('Possible hosts (URLs in JS strings, lower confidence):', r.hosts.filter((h) => h.confidence === 'possible'));
  lines.push('');
  const n = r.failing.length;
  lines.push(n ? `${n} new third-party host${n === 1 ? '' : 's'} (not in ${configName}): ${r.failing.join(', ')}` : 'No new third-party hosts.');
  return lines.join('\n') + '\n';
}

export function run(argv, { stdout = process.stdout, stderr = process.stderr, version = '0.0.0' } = {}) {
  try {
    const o = parseArgs(argv);
    if (o.help) { stdout.write(HELP); return 0; }
    if (o.version) { stdout.write(version + '\n'); return 0; }
    const init = o.positional[0] === 'init';
    const rest = init ? o.positional.slice(1) : o.positional;
    if (rest.length > 1) throw new UsageError('too many directories');
    const dir = rest[0] ?? (existsSync('dist') ? 'dist' : '.');
    if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new UsageError(`not a directory: ${dir}`);

    if (init) {
      const file = resolve(o.config);
      if (existsSync(file) && !o.force) throw new UsageError(`${o.config} exists; use --force to overwrite`);
      const self = o.self.map((s) => s.toLowerCase());
      const r = buildReport(scanDir(dir), { dir, self });
      const allow = r.hosts.filter((h) => h.confidence === 'confident').map((h) => h.host);
      writeFileSync(file, JSON.stringify({ allow, self }, null, 2) + '\n');
      stdout.write(`Wrote ${o.config} with ${allow.length} allowed host${allow.length === 1 ? '' : 's'}.\n`);
      return 0;
    }

    const cfg = loadConfig(o.config);
    const r = buildReport(scanDir(dir), { dir, self: [...cfg.self, ...o.self], allow: cfg.allow, strict: o.strict });
    stdout.write(o.json ? JSON.stringify(r, null, 2) + '\n' : formatText(r, o.config));
    return r.failing.length ? 1 : 0;
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    stderr.write(`offsite-check: ${e.message}\nTry --help.\n`);
    return 2;
  }
}
