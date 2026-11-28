export type TokenKind = 'word' | 'quoted' | 'string' | 'number' | 'punct' | 'op';

export interface Token {
  kind: TokenKind;
  value: string;
  raw: string;
  line: number;
  quote?: '"' | '`' | '[';
  upper: string;
}

const OPERATOR_CHARS = new Set('+-*/%<>=!~|&^:#@?'.split(''));
const PUNCT_CHARS = new Set('(),.;[]'.split(''));

function isWordStart(ch: string): boolean {
  return /[A-Za-z_\u0080-\uFFFF]/.test(ch);
}

function isWordPart(ch: string): boolean {
  return /[A-Za-z0-9_$\u0080-\uFFFF]/.test(ch);
}

/**
 * Tokenizes SQL. Comments are dropped, strings and quoted identifiers are
 * decoded. Dollar-quoted strings are supported for Postgres function bodies.
 */
export function tokenize(sql: string, startLine = 1): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = startLine;

  const push = (kind: TokenKind, value: string, raw: string, quote?: Token['quote']) => {
    tokens.push({ kind, value, raw, line, quote, upper: value.toUpperCase() });
  };

  while (i < sql.length) {
    const ch = sql[i];

    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // -- line comment
    if (ch === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      continue;
    }
    // # line comment (MySQL)
    if (ch === '#') {
      while (i < sql.length && sql[i] !== '\n') i++;
      continue;
    }
    // block comment
    if (ch === '/' && sql[i + 1] === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) {
        if (sql[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }

    // single quoted string
    if (ch === "'") {
      const start = i;
      i++;
      let value = '';
      while (i < sql.length) {
        if (sql[i] === '\\' && i + 1 < sql.length) {
          const next = sql[i + 1];
          const map: Record<string, string> = {
            n: '\n',
            r: '\r',
            t: '\t',
            '0': '\0',
            '\\': '\\',
            "'": "'",
          };
          value += map[next] ?? next;
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            value += "'";
            i += 2;
            continue;
          }
          i++;
          break;
        }
        if (sql[i] === '\n') line++;
        value += sql[i];
        i++;
      }
      push('string', value, sql.slice(start, i));
      continue;
    }

    // double quoted identifier
    if (ch === '"') {
      const start = i;
      i++;
      let value = '';
      while (i < sql.length) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') {
            value += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        if (sql[i] === '\n') line++;
        value += sql[i];
        i++;
      }
      push('quoted', value, sql.slice(start, i), '"');
      continue;
    }

    // backtick identifier
    if (ch === '`') {
      const start = i;
      i++;
      let value = '';
      while (i < sql.length) {
        if (sql[i] === '`') {
          if (sql[i + 1] === '`') {
            value += '`';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        if (sql[i] === '\n') line++;
        value += sql[i];
        i++;
      }
      push('quoted', value, sql.slice(start, i), '`');
      continue;
    }

    // bracket identifier (SQL Server style), but [] means an array suffix
    if (ch === '[') {
      if (sql[i + 1] === ']') {
        push('punct', '[', '[');
        push('punct', ']', ']');
        i += 2;
        continue;
      }
      const start = i;
      i++;
      let value = '';
      while (i < sql.length) {
        if (sql[i] === ']') {
          if (sql[i + 1] === ']') {
            value += ']';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        if (sql[i] === '\n') line++;
        value += sql[i];
        i++;
      }
      push('quoted', value, sql.slice(start, i), '[');
      continue;
    }

    // dollar quoted string
    if (ch === '$') {
      const match = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (match) {
        const tag = match[0];
        const start = i;
        i += tag.length;
        const end = sql.indexOf(tag, i);
        const stop = end === -1 ? sql.length : end;
        const value = sql.slice(i, stop);
        for (const c of value) if (c === '\n') line++;
        i = end === -1 ? sql.length : end + tag.length;
        push('string', value, sql.slice(start, i));
        continue;
      }
    }

    // number
    if (/[0-9]/.test(ch)) {
      const start = i;
      if (ch === '0' && /[xXbB]/.test(sql[i + 1] ?? '')) {
        i += 2;
        while (/[0-9a-fA-F]/.test(sql[i] ?? '')) i++;
      } else {
        while (/[0-9]/.test(sql[i] ?? '')) i++;
        if (sql[i] === '.' && /[0-9]/.test(sql[i + 1] ?? '')) {
          i++;
          while (/[0-9]/.test(sql[i] ?? '')) i++;
        }
        if (/[eE]/.test(sql[i] ?? '')) {
          const save = i;
          i++;
          if (/[+-]/.test(sql[i] ?? '')) i++;
          if (/[0-9]/.test(sql[i] ?? '')) {
            while (/[0-9]/.test(sql[i] ?? '')) i++;
          } else {
            i = save;
          }
        }
      }
      push('number', sql.slice(start, i), sql.slice(start, i));
      continue;
    }

    // word
    if (isWordStart(ch)) {
      const start = i;
      while (i < sql.length && isWordPart(sql[i])) i++;
      push('word', sql.slice(start, i), sql.slice(start, i));
      continue;
    }

    // punctuation
    if (PUNCT_CHARS.has(ch)) {
      push('punct', ch, ch);
      i++;
      continue;
    }

    // operators
    if (OPERATOR_CHARS.has(ch)) {
      const start = i;
      i++;
      while (i < sql.length && OPERATOR_CHARS.has(sql[i])) i++;
      push('op', sql.slice(start, i), sql.slice(start, i));
      continue;
    }

    // anything else
    push('word', ch, ch);
    i++;
  }

  return tokens;
}

export interface StatementTokens {
  tokens: Token[];
  line: number;
}

/** Splits a token stream into statements on top-level semicolons. */
export function splitStatements(tokens: Token[]): StatementTokens[] {
  const statements: StatementTokens[] = [];
  let current: Token[] = [];
  let depth = 0;

  for (const token of tokens) {
    if (token.kind === 'punct') {
      if (token.value === '(') depth++;
      else if (token.value === ')') depth = Math.max(0, depth - 1);
      else if (token.value === ';' && depth === 0) {
        if (current.length > 0) {
          statements.push({ tokens: current, line: current[0].line });
        }
        current = [];
        continue;
      }
    }
    current.push(token);
  }

  if (current.length > 0) {
    statements.push({ tokens: current, line: current[0].line });
  }
  return statements;
}

/** Reconstructs readable SQL from tokens (for type names and default exprs). */
export function tokensToSql(tokens: Token[]): string {
  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const prev = tokens[i - 1];
    const value = token.raw || token.value;
    if (i === 0) {
      out = value;
      continue;
    }
    const noSpaceBefore =
      value === ')' ||
      value === ']' ||
      value === ',' ||
      value === '.' ||
      value === '(' ||
      value === '::';
    const noSpaceAfterPrev =
      prev.value === '(' ||
      prev.value === '[' ||
      prev.value === '.' ||
      prev.value === '::';
    if (noSpaceBefore || noSpaceAfterPrev) {
      out += value;
    } else {
      out += ` ${value}`;
    }
  }
  return out;
}
