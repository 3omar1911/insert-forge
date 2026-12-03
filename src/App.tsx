import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Icon, type IconName } from './components/Icons';
import { SeoContent } from './components/SeoContent';
import { DIALECT_META, EXAMPLES } from './lib/sql/examples';
import { generateInserts } from './lib/sql/generator';
import { getIntegerIdColumn } from './lib/sql/identifiers';
import { parseSchema } from './lib/sql/parser';
import type {
  ColumnDef,
  Dialect,
  GenerationResult,
  ParseIssue,
  ParseResult,
  TableDef,
} from './lib/sql/types';

type Step = 1 | 2 | 3 | 4;
type CopyState = 'idle' | 'copied' | 'error';

interface OptionsState {
  batchSize: number;
  nullChance: number;
  includeAutoIncrement: boolean;
  transaction: boolean;
  seed: number;
}

const INITIAL_DIALECT: Dialect = 'postgres';
const INITIAL_DDL = EXAMPLES[INITIAL_DIALECT].ddl;
const INITIAL_PARSE = parseSchema(INITIAL_DDL, INITIAL_DIALECT);
const DEFAULT_COUNT = 10;

const STEPS: Array<{ id: Step; label: string }> = [
  { id: 1, label: 'Database' },
  { id: 2, label: 'Schema' },
  { id: 3, label: 'Row counts' },
  { id: 4, label: 'INSERTs' },
];

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function isExampleDdl(text: string): boolean {
  const trimmed = text.trim();
  return Object.values(EXAMPLES).some((example) => example.ddl.trim() === trimmed);
}

function initialCounts(): Record<string, number> {
  return Object.fromEntries(INITIAL_PARSE.tables.map((table) => [table.name, DEFAULT_COUNT]));
}

function initialStartIds(): Record<string, number> {
  return Object.fromEntries(
    INITIAL_PARSE.tables
      .filter((table) => getIntegerIdColumn(table))
      .map((table) => [table.name, 1]),
  );
}

interface CountIssue {
  key: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  fix?: () => void;
}

function StepHeader({
  step,
  icon,
  title,
  subtitle,
}: {
  step: Step;
  icon: IconName;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="step-header">
      <span className="step-icon">
        <Icon name={icon} size={21} />
      </span>
      <div>
        <span className="step-kicker">Step {step} of 4</span>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

function IssueList({ issues }: { issues: ParseIssue[] }) {
  if (issues.length === 0) return null;
  const renderIssue = (issue: ParseIssue, index: number) => (
    <div className={`issue ${issue.severity}`} key={`${issue.message}-${index}`}>
      <Icon name={issue.severity === 'error' ? 'alert' : 'info'} size={16} />
      <div>
        <span>{issue.message}</span>
        {issue.line !== undefined && <span className="issue-line">line {issue.line}</span>}
      </div>
    </div>
  );
  const visible = issues.length > 6 ? issues.slice(0, 6) : issues;
  return (
    <div className="issue-list" role="status">
      {visible.map(renderIssue)}
      {issues.length > 6 && (
        <details className="issue-more">
          <summary>{issues.length - 6} more issue{issues.length - 6 === 1 ? '' : 's'}</summary>
          {issues.slice(6).map(renderIssue)}
        </details>
      )}
    </div>
  );
}

function SchemaCard({ table }: { table: TableDef }) {
  return (
    <article className="schema-card">
      <div className="schema-head">
        <div className="schema-title">
          <Icon name="table" size={15} />
          <strong>{table.schema ? `${table.schema}.${table.name}` : table.name}</strong>
        </div>
        <span className="pill tiny">{table.columns.length} cols</span>
      </div>
      <div className="column-list">
        {table.columns.map((column) => {
          const fk = table.foreignKeys.find((foreignKey) =>
            foreignKey.columns.some(
              (name) => name.toLowerCase() === column.name.toLowerCase(),
            ),
          );
          const unique =
            column.unique ||
            table.uniques.some(
              (constraint) =>
                constraint.columns.length === 1 &&
                constraint.columns[0].toLowerCase() === column.name.toLowerCase(),
            );
          return (
            <div className="column-row" key={column.name}>
              <span className="column-name">{column.name}</span>
              <span className="column-type" title={column.rawType}>
                {column.rawType.toLowerCase()}
              </span>
              <span className="column-flags">
                {column.primaryKey && <span className="flag pk">PK</span>}
                {fk && <span className="flag fk">FK</span>}
                {unique && <span className="flag uq">UQ</span>}
                {!column.nullable && !column.primaryKey && <span className="flag nn">NN</span>}
              </span>
            </div>
          );
        })}
      </div>
      {table.foreignKeys.length > 0 && (
        <div className="relation-list">
          {table.foreignKeys.map((foreignKey, index) => (
            <div
              className="relation"
              key={`${foreignKey.columns.join(',')}-${foreignKey.refTable}-${index}`}
            >
              <span className="relation-from">{foreignKey.columns.join(', ')}</span>
              <Icon name="link" size={13} />
              <span className="relation-to">
                {foreignKey.refTable}.{foreignKey.refColumns.join(', ') || '?'}
              </span>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="toggle-row">
      <div className="toggle-copy">
        <span className="toggle-label">{label}</span>
        <span className="toggle-description">{description}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`switch ${checked ? 'on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb" />
      </button>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: IconName;
  label: string;
  value: string;
}) {
  return (
    <div className="stat-card">
      <span className="stat-icon">
        <Icon name={icon} size={17} />
      </span>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

export default function App() {
  const [step, setStep] = useState<Step>(1);
  const [dialect, setDialect] = useState<Dialect>(INITIAL_DIALECT);
  const [ddl, setDdl] = useState(INITIAL_DDL);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ParseResult>(INITIAL_PARSE);
  const [parsePending, setParsePending] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>(initialCounts);
  const [startIds, setStartIds] = useState<Record<string, number>>(initialStartIds);
  const [options, setOptions] = useState<OptionsState>({
    batchSize: 50,
    nullChance: 10,
    includeAutoIncrement: true,
    transaction: true,
    seed: 42,
  });
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const didMount = useRef(false);

  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    let cancelled = false;
    setParsePending(true);
    const timer = window.setTimeout(() => {
      try {
        const parsed = parseSchema(ddl, dialect);
        if (cancelled) return;
        setParseResult(parsed);
        setCounts((previous) => {
          const next: Record<string, number> = {};
          for (const table of parsed.tables) {
            next[table.name] = previous[table.name] ?? DEFAULT_COUNT;
          }
          return next;
        });
        setStartIds((previous) => {
          const next: Record<string, number> = {};
          for (const table of parsed.tables) {
            if (getIntegerIdColumn(table)) {
              next[table.name] = previous[table.name] ?? 1;
            }
          }
          return next;
        });
      } catch (error) {
        if (cancelled) return;
        setParseResult({
          tables: [],
          enums: {},
          issues: [
            {
              severity: 'error',
              message:
                error instanceof Error
                  ? error.message
                  : 'The schema could not be parsed.',
            },
          ],
          skippedStatements: 0,
        });
      } finally {
        if (!cancelled) setParsePending(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ddl, dialect]);

  const tables = parseResult.tables;
  const relationshipCount = useMemo(
    () => tables.reduce((sum, table) => sum + table.foreignKeys.length, 0),
    [tables],
  );
  const columnCount = useMemo(
    () => tables.reduce((sum, table) => sum + table.columns.length, 0),
    [tables],
  );
  const totalRows = useMemo(
    () => tables.reduce((sum, table) => sum + (counts[table.name] ?? 0), 0),
    [tables, counts],
  );
  const errorCount = parseResult.issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = parseResult.issues.filter((issue) => issue.severity === 'warning').length;

  const countIssues = useMemo<CountIssue[]>(() => {
    const issues: CountIssue[] = [];
    const seen = new Set<string>();
    for (const table of tables) {
      const childCount = counts[table.name] ?? 0;
      if (childCount === 0) continue;
      for (const foreignKey of table.foreignKeys) {
        const parent = tables.find(
          (candidate) => candidate.name.toLowerCase() === foreignKey.refTable.toLowerCase(),
        );
        if (!parent) continue;
        const parentCount = counts[parent.name] ?? 0;
        if (parentCount > 0) continue;
        const key = `${table.name}:${parent.name}:${foreignKey.columns.join(',')}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const childColumns = foreignKey.columns
          .map((name) =>
            table.columns.find((column) => column.name.toLowerCase() === name.toLowerCase()),
          )
          .filter((column): column is ColumnDef => !!column);
        const nullable = childColumns.length > 0 && childColumns.every((column) => column.nullable);
        issues.push({
          key,
          severity: nullable ? 'warning' : 'error',
          message: nullable
            ? `"${table.name}" has ${formatNumber(childCount)} rows but "${parent.name}" has 0. ${foreignKey.columns.join(', ')} will be NULL.`
            : `"${table.name}" has ${formatNumber(childCount)} rows but "${parent.name}" has 0. The NOT NULL foreign key ${foreignKey.columns.join(', ')} cannot be satisfied.`,
          fix: () => {
            setCounts((previous) => ({
              ...previous,
              [parent.name]: Math.max(1, previous[parent.name] ?? 0),
            }));
            setResult(null);
          },
        });
      }
    }
    return issues;
  }, [tables, counts]);

  function chooseDialect(next: Dialect) {
    if (next === dialect) return;
    if (!ddl.trim() || isExampleDdl(ddl)) {
      setDdl(EXAMPLES[next].ddl);
    }
    setDialect(next);
    setResult(null);
    setGenerationError(null);
  }

  function handleDdlChange(value: string) {
    setDdl(value);
    setFileName(null);
    setResult(null);
    setGenerationError(null);
  }

  function loadExample() {
    if (ddl.trim() && !isExampleDdl(ddl)) {
      const confirmed = window.confirm(
        'Replace the current SQL schema with the example schema?',
      );
      if (!confirmed) return;
    }
    setDdl(EXAMPLES[dialect].ddl);
    setFileName(null);
    setResult(null);
    setGenerationError(null);
  }

  function clearDdl() {
    if (ddl.trim() && !window.confirm('Clear the current SQL schema?')) return;
    setDdl('');
    setFileName(null);
    setResult(null);
    setGenerationError(null);
  }

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setDdl(text);
      setFileName(file.name);
      setResult(null);
      setGenerationError(null);
    } catch {
      setGenerationError('Could not read that file.');
    }
  }

  function updateCount(tableName: string, value: number) {
    const safe = Number.isFinite(value) ? Math.floor(value) : 0;
    const clamped = Math.max(0, Math.min(100000, safe));
    setCounts((previous) => ({ ...previous, [tableName]: clamped }));
    setResult(null);
  }

  function updateStartId(tableName: string, value: number) {
    const safe = Number.isFinite(value) ? Math.floor(value) : 1;
    const clamped = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, safe));
    setStartIds((previous) => ({ ...previous, [tableName]: clamped }));
    setResult(null);
  }

  function setAllCounts(value: number) {
    const clamped = Math.max(0, Math.min(100000, Math.floor(value)));
    setCounts(Object.fromEntries(tables.map((table) => [table.name, clamped])));
    setResult(null);
  }

  function updateOption<K extends keyof OptionsState>(key: K, value: OptionsState[K]) {
    setOptions((previous) => ({ ...previous, [key]: value }));
    setResult(null);
  }

  function fixAllCounts() {
    setCounts((previous) => {
      const active = new Set<string>();
      for (const table of tables) {
        if ((previous[table.name] ?? 0) > 0) active.add(table.name);
      }
      let changed = true;
      while (changed) {
        changed = false;
        for (const table of tables) {
          if (!active.has(table.name)) continue;
          for (const foreignKey of table.foreignKeys) {
            const parent = tables.find(
              (candidate) =>
                candidate.name.toLowerCase() === foreignKey.refTable.toLowerCase(),
            );
            if (parent && !active.has(parent.name)) {
              active.add(parent.name);
              changed = true;
            }
          }
        }
      }
      const next = { ...previous };
      for (const name of active) {
        if ((next[name] ?? 0) === 0) next[name] = 1;
      }
      return next;
    });
    setResult(null);
  }

  function generate(nextSeed?: number) {
    if (tables.length === 0) {
      setGenerationError('Add at least one CREATE TABLE statement before generating.');
      return;
    }
    const seed = nextSeed ?? options.seed;
    try {
      const generated = generateInserts(tables, {
        dialect,
        counts: Object.fromEntries(tables.map((table) => [table.name, counts[table.name] ?? 0])),
        startIds: Object.fromEntries(
          tables
            .filter((table) => getIntegerIdColumn(table))
            .map((table) => [table.name, startIds[table.name] ?? 1]),
        ),
        batchSize: options.batchSize,
        nullChance: options.nullChance / 100,
        includeAutoIncrement: options.includeAutoIncrement,
        transaction: options.transaction,
        seed,
      });
      setResult(generated);
      setOptions((previous) => ({ ...previous, seed }));
      setGenerationError(null);
      setStep(4);
      window.setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 30);
    } catch (error) {
      setGenerationError(
        error instanceof Error ? error.message : 'Something went wrong while generating SQL.',
      );
    }
  }

  function regenerate() {
    generate(Math.floor(Math.random() * 1_000_000) + 1);
  }

  async function copySql() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.sql);
      setCopyState('copied');
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = result.sql;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopyState(copied ? 'copied' : 'error');
    }
    window.setTimeout(() => setCopyState('idle'), 2200);
  }

  function downloadSql() {
    if (!result) return;
    const blob = new Blob([result.sql], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `inserts-${dialect}-${result.seed}.sql`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }

  function startOver() {
    setStep(1);
    setResult(null);
    setGenerationError(null);
    setCounts(Object.fromEntries(tables.map((table) => [table.name, DEFAULT_COUNT])));
    setStartIds(
      Object.fromEntries(
        tables
          .filter((table) => getIntegerIdColumn(table))
          .map((table) => [table.name, 1]),
      ),
    );
  }

  function canVisit(target: Step): boolean {
    if (target === 1 || target === 2) return true;
    if (target === 3) return tables.length > 0;
    return !!result;
  }

  const lineCount = result ? result.sql.replace(/\n$/, '').split('\n').length : 0;

  return (
    <div className="app">
      <div className="backdrop" aria-hidden="true">
        <div className="backdrop-grid" />
        <div className="backdrop-glow glow-one" />
        <div className="backdrop-glow glow-two" />
      </div>

      <header className="site-header">
        <button
          type="button"
          className="brand"
          onClick={() => {
            setStep(1);
            setGenerationError(null);
          }}
        >
          <span className="brand-mark">
            <Icon name="database" size={21} />
          </span>
          <span className="brand-copy">
            <strong>InsertForge</strong>
            <span>SQL dummy data</span>
          </span>
        </button>
        <span className="header-badge">
          <Icon name="shield" size={14} />
          100% in-browser
        </span>
      </header>

      <main className="shell">
        <section className={`hero ${step > 1 ? 'hero-compact' : ''}`}>
          <span className="eyebrow">
            <span className="eyebrow-dot" />
            CREATE TABLE → INSERT INTO
          </span>
          <h1>
            SQL dummy data for testing,
            <br />
            <span className="gradient-text">without the busywork.</span>
          </h1>
          <p>
            InsertForge is a free SQL dummy data generator. Paste your CREATE TABLE
            schema, choose PostgreSQL, MySQL, or SQLite, and get copy-ready INSERT
            statements with realistic values and correct primary and foreign keys.
          </p>
          <div className="hero-chips">
            <span>
              <Icon name="link" size={14} /> FK-aware
            </span>
            <span>
              <Icon name="database" size={14} /> 3 dialects
            </span>
            <span>
              <Icon name="sparkles" size={14} /> Realistic values
            </span>
            <span>
              <Icon name="shield" size={14} /> Nothing uploaded
            </span>
          </div>
        </section>

        <ol className="stepper" aria-label="Progress">
          {STEPS.map((item, index) => {
            const active = step === item.id;
            const complete = step > item.id;
            return (
              <li className="step-item" key={item.id}>
                <button
                  type="button"
                  className={`step-button ${active ? 'active' : ''} ${complete ? 'complete' : ''}`}
                  onClick={() => canVisit(item.id) && setStep(item.id)}
                  disabled={!canVisit(item.id)}
                  aria-current={active ? 'step' : undefined}
                >
                  <span className="step-number">
                    {complete ? <Icon name="check" size={13} /> : item.id}
                  </span>
                  <span className="step-label">{item.label}</span>
                </button>
                {index < STEPS.length - 1 && (
                  <span className={`step-connector ${step > item.id ? 'filled' : ''}`} />
                )}
              </li>
            );
          })}
        </ol>

        {step === 1 && (
          <section className="panel">
            <StepHeader
              step={1}
              icon="database"
              title="Choose your database"
              subtitle="The dialect changes identifier quoting, booleans, auto-increment handling, and data types."
            />
            <div className="dialect-grid">
              {DIALECT_META.map((meta) => (
                <button
                  type="button"
                  key={meta.id}
                  className={`dialect-card ${dialect === meta.id ? 'selected' : ''}`}
                  onClick={() => chooseDialect(meta.id)}
                  aria-pressed={dialect === meta.id}
                >
                  <div className="dialect-top">
                    <span className="dialect-icon">
                      <Icon name="database" size={22} />
                    </span>
                    {dialect === meta.id && (
                      <span className="selected-check">
                        <Icon name="check" size={13} />
                      </span>
                    )}
                  </div>
                  <h3>{meta.label}</h3>
                  <span className="dialect-tagline">{meta.tagline}</span>
                  <ul>
                    {meta.details.map((detail) => (
                      <li key={detail}>
                        <Icon name="check" size={12} />
                        {detail}
                      </li>
                    ))}
                  </ul>
                </button>
              ))}
            </div>
            <div className="panel-actions">
              <span className="action-hint">
                Everything is generated locally. No schema or data leaves this page.
              </span>
              <button type="button" className="btn primary" onClick={() => setStep(2)}>
                Continue to schema
                <Icon name="arrowRight" size={16} />
              </button>
            </div>
          </section>
        )}

        {step === 1 && <SeoContent />}

        {step === 2 && (
          <section className="panel">
            <StepHeader
              step={2}
              icon="code"
              title="Paste your CREATE TABLE statements"
              subtitle="Include the tables you want data for. Foreign keys can reference tables in any order."
            />
            <div className="schema-layout">
              <div className="editor-column">
                <div className="editor-card">
                  <div className="card-header">
                    <div className="card-title">
                      <Icon name="code" size={16} />
                      <span>SQL schema</span>
                      {fileName && (
                        <span className="file-chip">
                          <Icon name="file" size={12} />
                          {fileName}
                        </span>
                      )}
                    </div>
                    <div className="editor-actions">
                      <button type="button" className="btn tiny ghost" onClick={loadExample}>
                        <Icon name="sparkles" size={14} />
                        Example
                      </button>
                      <button
                        type="button"
                        className="btn tiny ghost"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Icon name="upload" size={14} />
                        Upload
                      </button>
                      <button type="button" className="btn tiny ghost" onClick={clearDdl}>
                        <Icon name="trash" size={14} />
                        Clear
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".sql,.txt,text/plain"
                        onChange={handleFileUpload}
                        hidden
                      />
                    </div>
                  </div>
                  <textarea
                    className="sql-editor"
                    value={ddl}
                    onChange={(event) => handleDdlChange(event.target.value)}
                    spellCheck={false}
                    placeholder={'CREATE TABLE users (\n  id SERIAL PRIMARY KEY,\n  email VARCHAR(255) NOT NULL UNIQUE\n);'}
                    aria-label="CREATE TABLE statements"
                  />
                  <div className="editor-status">
                    {parsePending ? (
                      <span className="status parsing">
                        <span className="spinner" />
                        Parsing schema…
                      </span>
                    ) : tables.length > 0 ? (
                      <span className="status ok">
                        <Icon name="check" size={14} />
                        {tables.length} tables · {columnCount} columns · {relationshipCount}{' '}
                        relationships
                      </span>
                    ) : (
                      <span className="status muted">No tables detected yet.</span>
                    )}
                    {parseResult.skippedStatements > 0 && (
                      <span className="status muted">
                        {parseResult.skippedStatements} other statement
                        {parseResult.skippedStatements === 1 ? '' : 's'} ignored
                      </span>
                    )}
                  </div>
                </div>
                <IssueList issues={parseResult.issues} />
                {generationError && (
                  <div className="alert error" role="alert">
                    <Icon name="alert" size={16} />
                    {generationError}
                  </div>
                )}
              </div>

              <div className="preview-column">
                <div className="preview-header">
                  <div>
                    <h3>Detected schema</h3>
                    <p>
                      {tables.length} table{tables.length === 1 ? '' : 's'} ·{' '}
                      {relationshipCount} relationship{relationshipCount === 1 ? '' : 's'}
                      {errorCount > 0 && ` · ${errorCount} error${errorCount === 1 ? '' : 's'}`}
                      {warningCount > 0 && ` · ${warningCount} warning${warningCount === 1 ? '' : 's'}`}
                    </p>
                  </div>
                  <Icon name="layers" size={18} />
                </div>
                <div className="schema-scroll">
                  {tables.length === 0 ? (
                    <div className="empty-preview">
                      <span className="empty-icon">
                        <Icon name="table" size={26} />
                      </span>
                      <strong>No tables yet</strong>
                      <p>Paste CREATE TABLE statements, upload a .sql file, or load the example schema.</p>
                    </div>
                  ) : (
                    tables.map((table) => <SchemaCard key={table.name} table={table} />)
                  )}
                </div>
              </div>
            </div>
            <div className="panel-actions">
              <button type="button" className="btn ghost" onClick={() => setStep(1)}>
                <Icon name="arrowLeft" size={16} />
                Back
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => setStep(3)}
                disabled={tables.length === 0 || parsePending}
              >
                Set row counts
                <Icon name="arrowRight" size={16} />
              </button>
            </div>
          </section>
        )}

        {step === 3 && (
          <section className="panel">
            <StepHeader
              step={3}
              icon="table"
              title="Rows and starting IDs"
              subtitle="Set row counts and choose where single-column integer primary keys begin. Parent tables need enough rows to supply foreign keys."
            />
            <div className="counts-layout">
              <div className="counts-card">
                <div className="counts-head">
                  <div>
                    <h3>Tables</h3>
                    <p>
                      {formatNumber(totalRows)} total row{totalRows === 1 ? '' : 's'} across{' '}
                      {tables.length} table{tables.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="quick-set">
                    <span>Set all</span>
                    {[10, 50, 100, 500, 0].map((value) => (
                      <button
                        type="button"
                        key={value}
                        className="chip"
                        onClick={() => setAllCounts(value)}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="count-list">
                  {tables.map((table) => {
                    const count = counts[table.name] ?? DEFAULT_COUNT;
                    const idColumn = getIntegerIdColumn(table);
                    const startId = startIds[table.name] ?? 1;
                    return (
                      <div className="count-row" key={table.name}>
                        <div className="count-table">
                          <span className="count-icon">
                            <Icon name="table" size={15} />
                          </span>
                          <div>
                            <strong>{table.name}</strong>
                            <span>
                              {table.columns.length} columns ·{' '}
                              {table.foreignKeys.length === 0
                                ? 'no foreign keys'
                                : table.foreignKeys
                                    .map(
                                      (foreignKey) =>
                                        `${foreignKey.columns.join(', ')} → ${foreignKey.refTable}`,
                                    )
                                    .join(' · ')}
                            </span>
                          </div>
                        </div>
                        <div className="count-settings">
                          {idColumn && (
                            <label className="start-field">
                              <span>Start ID</span>
                              <input
                                type="number"
                                min={0}
                                max={Number.MAX_SAFE_INTEGER}
                                step={1}
                                value={startId}
                                onChange={(event) =>
                                  updateStartId(table.name, Number(event.target.value))
                                }
                                aria-label={`Starting ID for ${table.name}`}
                                title={`First value for ${table.name}.${idColumn.name}`}
                              />
                            </label>
                          )}
                          <div className="count-field">
                            <span>Rows</span>
                            <div className="count-control">
                              <button
                                type="button"
                                className="icon-btn"
                                onClick={() => updateCount(table.name, count - 1)}
                                disabled={count <= 0}
                                aria-label={`Decrease rows for ${table.name}`}
                              >
                                −
                              </button>
                              <input
                                type="number"
                                min={0}
                                max={100000}
                                value={count}
                                onChange={(event) =>
                                  updateCount(table.name, Number(event.target.value))
                                }
                                aria-label={`Rows for ${table.name}`}
                              />
                              <button
                                type="button"
                                className="icon-btn"
                                onClick={() => updateCount(table.name, count + 1)}
                                aria-label={`Increase rows for ${table.name}`}
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {countIssues.length > 0 && (
                  <div className="count-issues">
                    <div className="count-issues-head">
                      <Icon name="alert" size={16} />
                      <strong>Relationship check</strong>
                      <button type="button" className="btn tiny" onClick={fixAllCounts}>
                        Fix all
                      </button>
                    </div>
                    {countIssues.map((issue) => (
                      <div className={`count-issue ${issue.severity}`} key={issue.key}>
                        <Icon
                          name={issue.severity === 'error' ? 'alert' : 'info'}
                          size={15}
                        />
                        <span>{issue.message}</span>
                        {issue.fix && (
                          <button type="button" className="btn tiny" onClick={issue.fix}>
                            Set parent to 1
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {totalRows === 0 && (
                  <div className="count-issue info">
                    <Icon name="info" size={15} />
                    <span>All tables are set to 0 rows. Generation will produce only the header.</span>
                  </div>
                )}
              </div>

              <aside className="options-card">
                <div className="options-head">
                  <Icon name="sparkles" size={17} />
                  <h3>Generator options</h3>
                </div>
                <label className="field">
                  <span>
                    Rows per INSERT <small>1–1000</small>
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={options.batchSize}
                    onChange={(event) =>
                      updateOption(
                        'batchSize',
                        Math.max(1, Math.min(1000, Math.floor(Number(event.target.value)) || 1)),
                      )
                    }
                  />
                </label>
                <label className="field">
                  <span>
                    NULL chance <small>{options.nullChance}%</small>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={5}
                    value={options.nullChance}
                    onChange={(event) => updateOption('nullChance', Number(event.target.value))}
                  />
                </label>
                <Toggle
                  label="Explicit auto-increment IDs"
                  description="Keeps foreign key references exact. Turn off to let the database assign IDs on empty tables."
                  checked={options.includeAutoIncrement}
                  onChange={(checked) => updateOption('includeAutoIncrement', checked)}
                />
                <Toggle
                  label="Wrap in a transaction"
                  description="Adds BEGIN / COMMIT around the generated statements."
                  checked={options.transaction}
                  onChange={(checked) => updateOption('transaction', checked)}
                />
                <div className="field seed-field">
                  <span>Random seed</span>
                  <div className="seed-row">
                    <input
                      type="number"
                      value={options.seed}
                      onChange={(event) =>
                        updateOption('seed', Math.max(1, Math.floor(Number(event.target.value)) || 1))
                      }
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() =>
                        updateOption('seed', Math.floor(Math.random() * 1_000_000) + 1)
                      }
                      aria-label="Randomize seed"
                      title="Randomize seed"
                    >
                      <Icon name="dice" size={16} />
                    </button>
                  </div>
                </div>
                <p className="options-note">
                  The seed makes output reproducible. Change it to get a different mix of names,
                  dates, and values.
                </p>
              </aside>
            </div>

            {generationError && (
              <div className="alert error" role="alert">
                <Icon name="alert" size={16} />
                {generationError}
              </div>
            )}

            <div className="panel-actions">
              <button type="button" className="btn ghost" onClick={() => setStep(2)}>
                <Icon name="arrowLeft" size={16} />
                Back
              </button>
              <button
                type="button"
                className="btn primary lg"
                onClick={() => generate()}
                disabled={tables.length === 0}
              >
                <Icon name="sparkles" size={17} />
                Generate {formatNumber(totalRows)} row{totalRows === 1 ? '' : 's'}
              </button>
            </div>
          </section>
        )}

        {step === 4 && result && (
          <section className="panel output-panel">
            <StepHeader
              step={4}
              icon="sparkles"
              title="Your INSERT statements are ready"
              subtitle={`${formatNumber(result.stats.rows)} rows across ${result.stats.tables} tables, generated in dependency order so foreign keys resolve.`}
            />

            <div className="stats-grid">
              <Stat icon="table" label="Tables" value={formatNumber(result.stats.tables)} />
              <Stat icon="layers" label="Rows" value={formatNumber(result.stats.rows)} />
              <Stat icon="code" label="Statements" value={formatNumber(result.stats.statements)} />
              <Stat icon="link" label="Relationships" value={formatNumber(result.stats.relationships)} />
              <Stat icon="file" label="Size" value={formatBytes(result.stats.bytes)} />
            </div>

            {result.warnings.length > 0 && (
              <div className="warning-box">
                <div className="warning-head">
                  <Icon name="alert" size={16} />
                  <strong>Things to know</strong>
                </div>
                <ul>
                  {result.warnings.map((warning, index) => (
                    <li key={`${warning}-${index}`}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="output-card">
              <div className="output-toolbar">
                <div className="output-title">
                  <Icon name="code" size={16} />
                  <span>INSERT statements</span>
                  <span className="pill tiny">{formatNumber(lineCount)} lines</span>
                </div>
                <div className="output-actions">
                  <button type="button" className="btn tiny ghost" onClick={copySql}>
                    <Icon name={copyState === 'copied' ? 'check' : 'copy'} size={14} />
                    <span aria-live="polite">
                      {copyState === 'copied'
                        ? 'Copied'
                        : copyState === 'error'
                          ? 'Copy failed'
                          : 'Copy'}
                    </span>
                  </button>
                  <button type="button" className="btn tiny ghost" onClick={downloadSql}>
                    <Icon name="download" size={14} />
                    Download .sql
                  </button>
                  <button type="button" className="btn tiny ghost" onClick={regenerate}>
                    <Icon name="refresh" size={14} />
                    Regenerate
                  </button>
                </div>
              </div>
              <div className="code-shell">
                <div className="code-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <pre className="code-block">
                  <code>{result.sql}</code>
                </pre>
              </div>
            </div>

            <div className="panel-actions">
              <button type="button" className="btn ghost" onClick={() => setStep(3)}>
                <Icon name="arrowLeft" size={16} />
                Back to counts
              </button>
              <button type="button" className="btn ghost" onClick={startOver}>
                <Icon name="refresh" size={16} />
                Start over
              </button>
            </div>
          </section>
        )}
      </main>

      <footer className="site-footer">
        <span>InsertForge · SQL dummy data generator for testing</span>
        <span>PostgreSQL · MySQL · SQLite · No data leaves your browser.</span>
      </footer>
    </div>
  );
}
