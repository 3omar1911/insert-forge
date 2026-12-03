# InsertForge

Generate realistic dummy `INSERT` statements from your `CREATE TABLE` schema.

InsertForge parses a SQL schema, understands primary keys, unique constraints, and foreign keys, and writes copy-ready `INSERT` statements in dependency order. Everything runs locally in the browser — no schema or data is uploaded.

## Features

- **3 SQL dialects** — PostgreSQL, MySQL, SQLite
- **FK-aware generation** — parent rows are created first and child foreign keys point at real IDs
- **Composite keys** — composite primary keys and unique constraints are respected
- **Realistic values** — names, emails, addresses, prices, statuses, timestamps, UUIDs, JSON, enums, and more
- **Per-table row counts and start IDs** — set counts manually or with quick presets, and choose where integer primary keys begin
- **Reproducible output** — seeded random generator, with a one-click reroll
- **Copy / download** — copy the SQL or save it as a `.sql` file
- **Relationship warnings** — detects missing parent rows, cycles, and impossible unique combinations
- **No backend** — all parsing and generation happens in the browser

## Quick start

```bash
npm install
npm run dev
```

Open the URL printed by Vite (usually `http://localhost:5173`).

```bash
npm test       # run parser + generator tests
npm run build  # type-check and create a production build
npm run preview
```

## SEO and sharing

The page includes search-optimized metadata:
- Title, description, keywords, canonical, robots, and theme-color tags
- Open Graph and Twitter Card tags for link previews
- JSON-LD structured data for `WebApplication`, `HowTo`, and `FAQPage`
- A visible landing section and FAQ targeting “dummy data generator for testing”
- A 1200×630 social preview image at `public/og-image.png`

Set your production URL before building so canonical, social, robots, and sitemap URLs are absolute:

```bash
VITE_SITE_URL=https://your-domain.com npm run build
```

In Vercel, Netlify, or another host, add `VITE_SITE_URL` as an environment variable. The build still works without it (using relative URLs), but `sitemap.xml` is only generated when a site URL is configured. See `.env.example`.

## Deploy to GitHub Pages

This repository includes a GitHub Actions workflow at `.github/workflows/deploy.yml`. It runs the tests, builds the app, and deploys `dist/` whenever `main` is pushed.

1. On GitHub, open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main`, or run **Actions → Deploy to GitHub Pages → Run workflow**.
4. The site will be published at `https://<owner>.github.io/<repository>/`.

The workflow uses `actions/configure-pages` to pass the published URL and base path to Vite, so asset paths, canonical/Open Graph tags, `robots.txt`, and `sitemap.xml` work correctly under the repository subpath. For a repository named `<owner>.github.io`, the base path is `/` automatically.

For a manual project-site build:

```bash
VITE_BASE_PATH=/insert-forge/ \
VITE_SITE_URL=https://3omar1911.github.io/insert-forge \
npm run build
```

GitHub Pages for private repositories requires a plan that supports it; otherwise the repository must be public.

## How it works

1. **Database** — choose PostgreSQL, MySQL, or SQLite.
2. **Schema** — paste `CREATE TABLE` statements, upload a `.sql` file, or load the example schema.
3. **Row counts** — choose how many rows each table should receive, set starting integer IDs, and adjust generator options.
4. **INSERTs** — copy or download the generated statements.

## Supported schema syntax

- `CREATE TABLE` with inline and table-level constraints
- `CREATE TYPE ... AS ENUM` (PostgreSQL) and inline `ENUM(...)` (MySQL)
- `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY`
- `ALTER TABLE ... ADD COLUMN` (including inline `REFERENCES`)
- Primary keys, unique constraints, `NOT NULL`, defaults, checks, comments
- Auto-increment / identity columns (`SERIAL`, `AUTO_INCREMENT`, `AUTOINCREMENT`, `GENERATED ... AS IDENTITY`)
- Generated / computed columns (skipped in the output)
- Quoted identifiers (`"users"`, `` `users` ``, `[users]`) and schema-qualified names
- Arrays, `JSON`/`JSONB`, `UUID`, `TIMESTAMPTZ`, `NUMERIC(p,s)`, `BYTEA`, and other common types

Unrelated statements such as `CREATE INDEX`, `INSERT`, `DROP TABLE`, or MySQL `SET` statements are ignored.

## Foreign key behavior

Tables are emitted in topological order. Foreign key values are copied from rows that were already generated, so generated SQL is internally consistent.

- **Composite foreign keys** copy all referenced columns as a tuple.
- **One-to-one relationships** (unique foreign keys) avoid duplicate parent rows where possible.
- **Self-references** can point at the current row or any previously generated row.
- **Cycles** are detected and reported. Values are predicted from the parent's deterministic keys, but inserting cyclic rows may still require deferrable constraints.
- **Missing parent tables** or **0-row parents** produce warnings and placeholder / `NULL` values depending on nullability.
- **Auto-increment IDs** are included by default so foreign keys are exact. Turn this off to let the database assign IDs; the output then assumes IDs follow the configured start IDs and the target tables are empty. Starting IDs can be set per table whenever the primary key is a single integer column.

## Project structure

```
src/
  App.tsx                 wizard UI
  components/Icons.tsx    inline SVG icons
  components/SeoContent.tsx  landing copy and FAQ
  styles.css              dark responsive styling
  lib/sql/
    lexer.ts              SQL tokenizer
    parser.ts             CREATE TABLE / ALTER TABLE parser
    typeInfo.ts           type normalization and enum resolution
    values.ts             seeded value generation and SQL serialization
    identifiers.ts        integer primary-key detection for starting IDs
    generator.ts          dependency ordering, FK resolution, INSERT output
    examples.ts           example schemas per dialect
    types.ts              shared TypeScript types
    __tests__/            parser and generator tests
public/
  favicon.svg             site icon
  og-image.png            1200×630 social preview
design/
  og-image.svg            editable source for the social preview
vite.config.ts            Vite + SEO / sitemap plugin
```

## Tech stack

- React 18 + TypeScript
- Vite
- Vitest
- No runtime UI or database dependencies
