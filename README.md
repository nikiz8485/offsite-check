# offsite-check

Scans a static build folder (`dist/`, `public/`, `_site/`, ...) and lists every third-party host the site loads resources from: web fonts, CDNs, analytics, embeds. It is meant for CI: it fails only when a host appears that is not in your baseline.

No dependencies. Node 20 or newer.

## Why

Third-party requests (for example Google Fonts or a YouTube embed) send the visitor's IP address to another party. Such hosts tend to creep in unnoticed through a theme update or a pasted snippet. This tool makes them visible and lets CI flag new ones.

## Install and usage

```
npx offsite-check [dir]
```

`dir` defaults to `dist` if it exists, otherwise the current directory.

```
offsite-check init [dir] [--force]   write .offsite-check.json from the current hosts
offsite-check [dir] [options]

--config <file>   config file (default .offsite-check.json, missing = empty allowlist)
--self <host>     your own host, repeatable; subdomains are included
--json            machine-readable report
--strict          also fail on "possible" hosts found in JS strings
--help, --version
```

Exit codes: `0` no new hosts, `1` at least one host not allowed, `2` usage error (missing directory, bad config, unknown option).

### Example

Output for a small test site (`test/fixtures/example` in this repository):

```
$ offsite-check test/fixtures/example --self mysite.example
Scanned test/fixtures/example (2 files)

Third-party hosts:
  cdn.jsdelivr.net
    jsDelivr CDN; transfers visitor IP to the CDN. Consider self-hosting the files.
    1 reference in 1 file
    index.html:6
  fonts.googleapis.com
    Google Fonts stylesheet; the browser contacts Google and transfers the visitor IP. Consider self-hosting the fonts.
    1 reference in 1 file
    index.html:4
  www.youtube.com
    YouTube embed; transfers visitor IP to YouTube. youtube-nocookie.com sets fewer cookies; consent handling is still up to the site.
    1 reference in 1 file
    index.html:10

Possible hosts (URLs in JS strings, lower confidence):
  stats.example.net
    1 reference in 1 file
    main.js:1

3 new third-party hosts (not in .offsite-check.json): cdn.jsdelivr.net, fonts.googleapis.com, www.youtube.com
```

The `<a href="https://github.com/...">` link in that page is not listed, because links are navigation and not loads. Exit code here is 1.

## Config

`offsite-check init` writes a baseline of the current hosts. Review it, commit it.

```json
{
  "allow": ["fonts.googleapis.com", "*.example-cdn.com"],
  "self": ["mysite.example"]
}
```

- `allow`: a plain entry matches that host exactly. `*.x` matches subdomains of `x`, not `x` itself.
- `self`: your own hosts; they and their subdomains are ignored. `--self` adds to this list.
- `init` only writes hosts found with confidence "confident". It refuses to overwrite an existing file without `--force`.

## JSON output

`--json` prints one object:

```
{
  "version": 1,            // report format version
  "dir": "dist",
  "filesScanned": 12,
  "strict": false,
  "hosts": [
    {
      "host": "fonts.googleapis.com",
      "confidence": "confident",   // or "possible" (URL in a JS string)
      "allowed": false,
      "hint": "..." ,              // string or null
      "count": 3,                  // total references
      "files": ["index.html"],     // files containing the host
      "examples": [{ "file": "index.html", "line": 4 }]   // up to 3
    }
  ],
  "failing": ["fonts.googleapis.com"]   // hosts that cause exit code 1
}
```

## CI example

See `examples/github-actions.yml`:

```yaml
- run: npx offsite-check dist
```

## How it works

Files with the extensions `.html`, `.htm`, `.css`, `.js` and `.mjs` are read recursively (`node_modules` and `.git` are skipped).

- HTML: `src`, `href`, `srcset`, `poster`, `data` and `action` attributes of `script`, `link` (rel stylesheet, preload, preconnect, dns-prefetch, icon, modulepreload), `img`, `source`, `video`, `audio`, `iframe`, `embed`, `object` and `form`. Inline `<style>` blocks and `style=""` attributes are scanned as CSS. `<a href>` and `<link rel="canonical|alternate">` are ignored.
- CSS: `url(...)` and `@import`.
- JS (also inline `<script>`): absolute `http(s)://` URLs inside string literals, reported as "possible".
- Protocol-relative URLs (`//host/path`) count. Relative paths, `data:`, `blob:` and `mailto:` are ignored.

Parsing uses regular expressions and a small tag tokenizer, not a full HTML parser. Hosts are matched against a built-in list (`src/known-hosts.js`) by host suffix to attach a hint.

## Limits

- Static scan only. Requests made at runtime are not seen, for example scripts that a tag manager loads, or modules imported dynamically from JS.
- JS detection is a heuristic. It finds URLs written as plain string literals; it will also report URLs that are never requested (a short built-in list drops common ones such as www.w3.org namespaces and react.dev error links) and miss URLs that are assembled in code. Protocol-relative URLs in JS are not detected.
- Only the files in the folder are read. Remote CSS is not fetched, so fonts that a Google Fonts stylesheet pulls in are not followed.
- The hints are short factual notes, not legal advice.
- It does not check whether a consent banner exists or works.

## License

MIT
