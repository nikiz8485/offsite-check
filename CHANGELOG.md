# Changelog

## 0.1.1 - 2026-12-15

- Ignore hosts in JS strings that are not loaded resources (www.w3.org namespaces, react.dev error links, schema.org, example domains and similar).
- Merge duplicate examples from the same file and line.

## 0.1.0 - 2026-12-15

- Scan HTML, CSS and JS files of a static build for third-party hosts.
- Built-in hints for common font, CDN, analytics and embed hosts.
- `init` command writes an allowlist baseline; exit code 1 on new hosts.
- `--json`, `--strict`, `--self`, `--config` options.
