import { splitStatements, tokenize, tokensToSql, type Token } from './lexer';
import { analyzeType } from './typeInfo';
import type {
  ColumnDef,
  Dialect,
  ForeignKeyDef,
  ParseIssue,
  ParseResult,
  TableDef,
  UniqueConstraint,
} from './types';

const CONSTRAINT_STARTERS = new Set([
  'NOT',
  'NULL',
  'DEFAULT',
  'PRIMARY',
  'UNIQUE',
  'REFERENCES',
  'CHECK',
  'COLLATE',
  'GENERATED',
  'AUTO_INCREMENT',
  'AUTOINCREMENT',
  'IDENTITY',
  'COMMENT',
  'CONSTRAINT',
  'UNSIGNED',
  'ZEROFILL',
  'CHARSET',
  'ON',
  'AS',
  'KEY',
]);

const ACTION_WORDS = new Set(['CASCADE', 'RESTRICT', 'NO', 'ACTION', 'SET', 'NULL', 'DEFAULT']);

function isWord(token: Token | undefined, word: string): boolean {
  return !!token && token.kind === 'word' && token.upper === word;
}

function isIdentifier(token: Token | undefined): boolean {
  return !!token && (token.kind === 'word' || token.kind === 'quoted');
}

interface QualifiedName {
  name: string;
  schema?: string;
  next: number;
}

function readQualifiedName(tokens: Token[], start: number): QualifiedName | null {
  const parts: string[] = [];
  let i = start;
  while (i < tokens.length) {
    const token = tokens[i];
    if (!isIdentifier(token)) break;
    parts.push(token.value);
    i++;
    if (tokens[i]?.value === '.') {
      i++;
      continue;
    }
    break;
  }
  if (parts.length === 0) return null;
  if (parts.length === 1) return { name: parts[0], next: i };
  return { schema: parts[parts.length - 2], name: parts[parts.length - 1], next: i };
}

function splitTopLevel(tokens: Token[], delimiter = ','): Token[][] {
  const parts: Token[][] = [];
  let current: Token[] = [];
  let depth = 0;
  for (const token of tokens) {
    if (token.kind === 'punct') {
      if (token.value === '(') depth++;
      else if (token.value === ')') depth = Math.max(0, depth - 1);
      else if (token.value === delimiter && depth === 0) {
        parts.push(current);
        current = [];
        continue;
      }
    }
    current.push(token);
  }
  if (current.length > 0) parts.push(current);
  return parts;
}

interface ParenGroup {
  inner: Token[];
  next: number;
}

function readParenGroup(tokens: Token[], start: number): ParenGroup | null {
  if (tokens[start]?.value !== '(') return null;
  const inner: Token[] = [];
  let depth = 0;
  for (let i = start; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.value === '(') {
      depth++;
      if (depth === 1) continue;
    } else if (token.value === ')') {
      depth--;
      if (depth === 0) return { inner, next: i + 1 };
    }
    inner.push(token);
  }
  return null;
}

function readIdentList(tokens: Token[]): string[] {
  return splitTopLevel(tokens)
    .map((part) => part.find((token) => isIdentifier(token))?.value)
    .filter((value): value is string => !!value);
}

function collectExpression(tokens: Token[], start: number): { expr: string; next: number } {
  let depth = 0;
  let i = start;
  while (i < tokens.length) {
    const token = tokens[i];
    if (
      depth === 0 &&
      i > start &&
      token.kind === 'word' &&
      CONSTRAINT_STARTERS.has(token.upper)
    ) {
      break;
    }
    if (token.value === '(') depth++;
    else if (token.value === ')') depth = Math.max(0, depth - 1);
    i++;
  }
  return { expr: tokensToSql(tokens.slice(start, i)), next: i };
}

interface ParsedReference {
  refTable: string;
  refSchema?: string;
  refColumns: string[];
  onDelete?: string;
  onUpdate?: string;
}

function parseReferences(tokens: Token[], start: number): ParsedReference | null {
  const qn = readQualifiedName(tokens, start);
  if (!qn) return null;
  let i = qn.next;
  let refColumns: string[] = [];

  if (tokens[i]?.value === '(') {
    const group = readParenGroup(tokens, i);
    if (group) {
      refColumns = readIdentList(group.inner);
      i = group.next;
    }
  }

  let onDelete: string | undefined;
  let onUpdate: string | undefined;

  while (i < tokens.length) {
    if (
      isWord(tokens[i], 'ON') &&
      (isWord(tokens[i + 1], 'DELETE') || isWord(tokens[i + 1], 'UPDATE'))
    ) {
      const isDelete = isWord(tokens[i + 1], 'DELETE');
      i += 2;
      const action: string[] = [];
      while (i < tokens.length) {
        const token = tokens[i];
        if (isWord(token, 'ON')) break;
        if (token.kind === 'word' && ACTION_WORDS.has(token.upper)) {
          action.push(token.upper);
          i++;
          continue;
        }
        break;
      }
      if (isDelete) onDelete = action.join(' ');
      else onUpdate = action.join(' ');
      continue;
    }
    i++;
  }

  return { refTable: qn.name, refSchema: qn.schema, refColumns, onDelete, onUpdate };
}

interface ParsedConstraint {
  kind: 'primary' | 'foreign' | 'unique' | 'other';
  name?: string;
  columns?: string[];
  reference?: ParsedReference;
}

function parseTableConstraint(tokens: Token[]): ParsedConstraint | null {
  let i = 0;
  let name: string | undefined;
  if (isWord(tokens[i], 'CONSTRAINT')) {
    name = tokens[i + 1]?.value;
    i += 2;
  }

  if (isWord(tokens[i], 'PRIMARY')) {
    let j = i + 1;
    if (isWord(tokens[j], 'KEY')) j++;
    const group = readParenGroup(tokens, j);
    if (!group) return { kind: 'primary', name, columns: [] };
    return { kind: 'primary', name, columns: readIdentList(group.inner) };
  }

  if (isWord(tokens[i], 'FOREIGN')) {
    let j = i + 1;
    if (isWord(tokens[j], 'KEY')) j++;
    const group = readParenGroup(tokens, j);
    if (!group) return { kind: 'foreign', name, columns: [] };
    const columns = readIdentList(group.inner);
    let k = group.next;
    while (k < tokens.length && !isWord(tokens[k], 'REFERENCES')) k++;
    if (k >= tokens.length) return { kind: 'foreign', name, columns };
    const reference = parseReferences(tokens, k + 1);
    return { kind: 'foreign', name, columns, reference: reference ?? undefined };
  }

  if (isWord(tokens[i], 'UNIQUE')) {
    let j = i + 1;
    if (isWord(tokens[j], 'KEY') || isWord(tokens[j], 'INDEX')) j++;
    if (isIdentifier(tokens[j])) {
      name = tokens[j].value;
      j++;
    }
    const group = readParenGroup(tokens, j);
    if (!group) return { kind: 'unique', name, columns: [] };
    return { kind: 'unique', name, columns: readIdentList(group.inner) };
  }

  if (
    isWord(tokens[i], 'CHECK') ||
    isWord(tokens[i], 'EXCLUDE') ||
    isWord(tokens[i], 'KEY') ||
    isWord(tokens[i], 'INDEX') ||
    isWord(tokens[i], 'FULLTEXT') ||
    isWord(tokens[i], 'SPATIAL') ||
    isWord(tokens[i], 'LIKE')
  ) {
    return { kind: 'other', name };
  }

  return null;
}

interface ParsedColumn {
  column: ColumnDef;
  inlineReference?: ParsedReference;
}

function parseColumnDef(item: Token[], enums: Map<string, string[]>): ParsedColumn | null {
  if (item.length === 0) return null;
  const nameToken = item[0];
  if (!isIdentifier(nameToken)) return null;
  if (nameToken.kind === 'word' && CONSTRAINT_STARTERS.has(nameToken.upper)) return null;

  let i = 1;
  let depth = 0;
  const typeTokens: Token[] = [];

  while (i < item.length) {
    const token = item[i];
    if (depth === 0 && token.kind === 'word') {
      if (CONSTRAINT_STARTERS.has(token.upper)) break;
      if (token.upper === 'CHARACTER' && isWord(item[i + 1], 'SET')) break;
    }
    if (token.value === '(') depth++;
    else if (token.value === ')') depth = Math.max(0, depth - 1);
    typeTokens.push(token);
    i++;
  }

  const type = analyzeType(typeTokens, enums);
  const rawType = tokensToSql(typeTokens) || 'text';
  let nullable = true;
  let primaryKey = false;
  let unique = false;
  let autoIncrement = type.implicitAutoIncrement;
  let generated = false;
  let defaultExpr: string | undefined;
  let comment: string | undefined;
  let unsigned = false;
  let inlineReference: ParsedReference | undefined;

  while (i < item.length) {
    const token = item[i];
    if (token.kind === 'string' && !comment) {
      i++;
      continue;
    }
    if (token.kind === 'word') {
      const upper = token.upper;
      if (upper === 'CONSTRAINT') {
        i += 2;
        continue;
      }
      if (upper === 'NOT' && isWord(item[i + 1], 'NULL')) {
        nullable = false;
        i += 2;
        continue;
      }
      if (upper === 'NULL') {
        nullable = true;
        i++;
        continue;
      }
      if (upper === 'DEFAULT') {
        const expr = collectExpression(item, i + 1);
        defaultExpr = expr.expr;
        i = expr.next;
        continue;
      }
      if (upper === 'PRIMARY' && isWord(item[i + 1], 'KEY')) {
        primaryKey = true;
        nullable = false;
        i += 2;
        continue;
      }
      if (upper === 'KEY') {
        primaryKey = true;
        nullable = false;
        i++;
        continue;
      }
      if (upper === 'UNIQUE') {
        unique = true;
        i++;
        if (isWord(item[i], 'KEY') || isWord(item[i], 'INDEX')) i++;
        continue;
      }
      if (upper === 'REFERENCES') {
        const reference = parseReferences(item, i + 1);
        if (reference) inlineReference = reference;
        i++;
        continue;
      }
      if (upper === 'CHECK') {
        let j = i + 1;
        while (j < item.length && item[j].value !== '(') j++;
        const group = readParenGroup(item, j);
        i = group ? group.next : i + 1;
        continue;
      }
      if (upper === 'AUTO_INCREMENT' || upper === 'AUTOINCREMENT' || upper === 'IDENTITY') {
        autoIncrement = true;
        i++;
        continue;
      }
      if (upper === 'GENERATED') {
        // GENERATED {ALWAYS | BY DEFAULT} AS IDENTITY  OR  GENERATED ALWAYS AS (expr)
        let j = i + 1;
        while (j < item.length && !isWord(item[j], 'AS')) j++;
        if (j < item.length && isWord(item[j], 'AS')) {
          if (isWord(item[j + 1], 'IDENTITY')) autoIncrement = true;
          else if (item[j + 1]?.value === '(') generated = true;
        }
        i++;
        continue;
      }
      if (upper === 'AS') {
        if (isWord(item[i + 1], 'IDENTITY')) {
          autoIncrement = true;
          i += 2;
          continue;
        }
        if (item[i + 1]?.value === '(') {
          generated = true;
          const group = readParenGroup(item, i + 1);
          i = group ? group.next : i + 2;
          continue;
        }
        i++;
        continue;
      }
      if (upper === 'STORED' || upper === 'VIRTUAL') {
        i++;
        continue;
      }
      if (upper === 'COLLATE') {
        i += 2;
        continue;
      }
      if (upper === 'COMMENT') {
        if (item[i + 1]?.kind === 'string') {
          comment = item[i + 1].value;
          i += 2;
        } else {
          i++;
        }
        continue;
      }
      if (upper === 'CHARACTER' && isWord(item[i + 1], 'SET')) {
        i += 3;
        continue;
      }
      if (upper === 'CHARSET') {
        i += 2;
        continue;
      }
      if (upper === 'UNSIGNED') {
        unsigned = true;
        i++;
        continue;
      }
      if (upper === 'ZEROFILL') {
        i++;
        continue;
      }
      if (upper === 'ON') {
        if (isWord(item[i + 1], 'DELETE') || isWord(item[i + 1], 'UPDATE')) {
          i += 2;
          while (i < item.length && item[i].kind === 'word' && ACTION_WORDS.has(item[i].upper)) {
            i++;
          }
        } else {
          i++;
        }
        continue;
      }
    }
    i++;
  }

  const column: ColumnDef = {
    name: nameToken.value,
    rawType,
    type,
    nullable,
    primaryKey,
    unique,
    autoIncrement,
    generated,
    defaultExpr,
    comment,
    unsigned,
  };

  return { column, inlineReference };
}

interface PendingAlter {
  tableName: string;
  tableSchema?: string;
  line: number;
  column?: ColumnDef;
  primaryKey?: string[];
  unique?: UniqueConstraint;
  foreignKey?: ForeignKeyDef;
}

function parseCreateTable(
  tokens: Token[],
  line: number,
  dialect: Dialect,
  enums: Map<string, string[]>,
  issues: ParseIssue[],
): TableDef | null {
  let tableIndex = -1;
  for (let i = 0; i < Math.min(tokens.length, 5); i++) {
    if (isWord(tokens[i], 'TABLE')) {
      tableIndex = i;
      break;
    }
  }
  if (tableIndex === -1) return null;

  let i = tableIndex + 1;
  if (isWord(tokens[i], 'IF') && isWord(tokens[i + 1], 'NOT') && isWord(tokens[i + 2], 'EXISTS')) {
    i += 3;
  }
  const qn = readQualifiedName(tokens, i);
  if (!qn) {
    issues.push({ severity: 'error', message: 'Could not read table name.', line });
    return null;
  }
  i = qn.next;

  if (isWord(tokens[i], 'AS') || isWord(tokens[i], 'SELECT') || isWord(tokens[i], 'LIKE')) {
    issues.push({
      severity: 'warning',
      message: `Table "${qn.name}" uses CREATE TABLE AS/LIKE, which is not supported.`,
      line,
      table: qn.name,
    });
    return null;
  }

  while (i < tokens.length && tokens[i].value !== '(') i++;
  if (i >= tokens.length) {
    issues.push({
      severity: 'error',
      message: `Missing column list for table "${qn.name}".`,
      line,
      table: qn.name,
    });
    return null;
  }

  const group = readParenGroup(tokens, i);
  if (!group) {
    issues.push({
      severity: 'error',
      message: `Unbalanced parentheses in table "${qn.name}".`,
      line,
      table: qn.name,
    });
    return null;
  }

  const columns: ColumnDef[] = [];
  const foreignKeys: ForeignKeyDef[] = [];
  const uniques: UniqueConstraint[] = [];
  let primaryKey: string[] = [];
  const inlinePrimaryKeys: string[] = [];

  for (const item of splitTopLevel(group.inner)) {
    if (item.length === 0) continue;
    const first = item[0];
    const looksLikeConstraint =
      first.kind === 'word' &&
      ['CONSTRAINT', 'PRIMARY', 'FOREIGN', 'UNIQUE', 'CHECK', 'KEY', 'INDEX', 'FULLTEXT', 'SPATIAL', 'EXCLUDE', 'LIKE'].includes(
        first.upper,
      );

    if (looksLikeConstraint) {
      const constraint = parseTableConstraint(item);
      if (!constraint) continue;
      if (constraint.kind === 'primary' && constraint.columns?.length) {
        primaryKey = constraint.columns;
      } else if (constraint.kind === 'unique' && constraint.columns?.length) {
        uniques.push({ name: constraint.name, columns: constraint.columns });
      } else if (constraint.kind === 'foreign' && constraint.columns?.length) {
        if (!constraint.reference) {
          issues.push({
            severity: 'warning',
            message: `Foreign key on "${qn.name}" has no REFERENCES target.`,
            line,
            table: qn.name,
          });
        } else {
          foreignKeys.push({
            name: constraint.name,
            columns: constraint.columns,
            refTable: constraint.reference.refTable,
            refSchema: constraint.reference.refSchema,
            refColumns: constraint.reference.refColumns,
            onDelete: constraint.reference.onDelete,
            onUpdate: constraint.reference.onUpdate,
          });
        }
      }
      continue;
    }

    const parsed = parseColumnDef(item, enums);
    if (!parsed) continue;
    const { column, inlineReference } = parsed;
    if (columns.some((existing) => existing.name.toLowerCase() === column.name.toLowerCase())) {
      issues.push({
        severity: 'warning',
        message: `Duplicate column "${column.name}" in table "${qn.name}".`,
        line,
        table: qn.name,
      });
      continue;
    }
    columns.push(column);
    if (column.primaryKey) inlinePrimaryKeys.push(column.name);
    if (column.unique) uniques.push({ columns: [column.name] });
    if (inlineReference) {
      foreignKeys.push({
        columns: [column.name],
        refTable: inlineReference.refTable,
        refSchema: inlineReference.refSchema,
        refColumns: inlineReference.refColumns,
        onDelete: inlineReference.onDelete,
        onUpdate: inlineReference.onUpdate,
      });
    }
  }

  if (columns.length === 0) {
    issues.push({
      severity: 'error',
      message: `Table "${qn.name}" has no readable columns.`,
      line,
      table: qn.name,
    });
    return null;
  }

  if (primaryKey.length === 0) primaryKey = inlinePrimaryKeys;
  else {
    for (const name of inlinePrimaryKeys) {
      if (!primaryKey.some((column) => column.toLowerCase() === name.toLowerCase())) {
        primaryKey.push(name);
      }
    }
  }

  for (const pk of primaryKey) {
    const column = columns.find((c) => c.name.toLowerCase() === pk.toLowerCase());
    if (column) {
      column.primaryKey = true;
      column.nullable = false;
    } else {
      issues.push({
        severity: 'warning',
        message: `Primary key column "${pk}" does not exist in table "${qn.name}".`,
        line,
        table: qn.name,
      });
    }
  }

  if (dialect === 'sqlite' && primaryKey.length === 1) {
    const pkColumn = columns.find((c) => c.name.toLowerCase() === primaryKey[0].toLowerCase());
    if (pkColumn && pkColumn.type.base === 'integer' && !pkColumn.generated) {
      // SQLite's INTEGER PRIMARY KEY is an alias for the rowid.
      pkColumn.autoIncrement = true;
    }
  }

  const normalizedPrimaryKey = primaryKey.filter((pk) =>
    columns.some((column) => column.name.toLowerCase() === pk.toLowerCase()),
  );

  return {
    name: qn.name,
    schema: qn.schema,
    columns,
    primaryKey: normalizedPrimaryKey,
    foreignKeys,
    uniques,
    source: `${tokensToSql(tokens)};`,
  };
}

function parseAlterTable(
  tokens: Token[],
  line: number,
  enums: Map<string, string[]>,
  issues: ParseIssue[],
): PendingAlter[] {
  let tableIndex = -1;
  for (let i = 0; i < Math.min(tokens.length, 5); i++) {
    if (isWord(tokens[i], 'TABLE')) {
      tableIndex = i;
      break;
    }
  }
  if (tableIndex === -1) return [];

  let i = tableIndex + 1;
  if (isWord(tokens[i], 'IF') && isWord(tokens[i + 1], 'EXISTS')) i += 2;
  if (isWord(tokens[i], 'ONLY')) i++;
  const qn = readQualifiedName(tokens, i);
  if (!qn) return [];

  const rest = tokens.slice(qn.next);
  const clauses = splitTopLevel(rest);
  const pending: PendingAlter[] = [];

  for (const clause of clauses) {
    if (!isWord(clause[0], 'ADD')) continue;
    let j = 1;
    if (isWord(clause[j], 'COLUMN')) j++;
    if (isWord(clause[j], 'IF') && isWord(clause[j + 1], 'NOT') && isWord(clause[j + 2], 'EXISTS')) {
      j += 3;
    }
    if (j >= clause.length) continue;

    let constraintName: string | undefined;
    if (isWord(clause[j], 'CONSTRAINT')) {
      constraintName = clause[j + 1]?.value;
      j += 2;
    }
    const first = clause[j];
    const isConstraint =
      first?.kind === 'word' &&
      ['PRIMARY', 'FOREIGN', 'UNIQUE', 'CHECK', 'KEY', 'INDEX', 'EXCLUDE'].includes(first.upper);

    if (isConstraint) {
      const constraint = parseTableConstraint(clause.slice(j));
      if (!constraint) continue;
      if (constraint.kind === 'primary' && constraint.columns?.length) {
        pending.push({ tableName: qn.name, tableSchema: qn.schema, line, primaryKey: constraint.columns });
      } else if (constraint.kind === 'unique' && constraint.columns?.length) {
        pending.push({
          tableName: qn.name,
          tableSchema: qn.schema,
          line,
          unique: { name: constraintName ?? constraint.name, columns: constraint.columns },
        });
      } else if (constraint.kind === 'foreign' && constraint.columns?.length) {
        if (!constraint.reference) {
          issues.push({
            severity: 'warning',
            message: `ALTER TABLE foreign key on "${qn.name}" has no REFERENCES target.`,
            line,
            table: qn.name,
          });
        } else {
          pending.push({
            tableName: qn.name,
            tableSchema: qn.schema,
            line,
            foreignKey: {
              name: constraintName ?? constraint.name,
              columns: constraint.columns,
              refTable: constraint.reference.refTable,
              refSchema: constraint.reference.refSchema,
              refColumns: constraint.reference.refColumns,
              onDelete: constraint.reference.onDelete,
              onUpdate: constraint.reference.onUpdate,
            },
          });
        }
      }
      continue;
    }

    const parsed = parseColumnDef(clause.slice(j), enums);
    if (parsed) {
      pending.push({
        tableName: qn.name,
        tableSchema: qn.schema,
        line,
        column: parsed.column,
      });
      if (parsed.inlineReference) {
        pending.push({
          tableName: qn.name,
          tableSchema: qn.schema,
          line,
          foreignKey: {
            columns: [parsed.column.name],
            refTable: parsed.inlineReference.refTable,
            refSchema: parsed.inlineReference.refSchema,
            refColumns: parsed.inlineReference.refColumns,
            onDelete: parsed.inlineReference.onDelete,
            onUpdate: parsed.inlineReference.onUpdate,
          },
        });
      }
    }
  }

  return pending;
}

function findTable(tables: TableDef[], name: string, schema?: string): TableDef | undefined {
  const lowerName = name.toLowerCase();
  if (schema) {
    const exact = tables.find(
      (table) =>
        table.name.toLowerCase() === lowerName &&
        (table.schema ?? '').toLowerCase() === schema.toLowerCase(),
    );
    if (exact) return exact;
  }
  return tables.find((table) => table.name.toLowerCase() === lowerName);
}

function resolveForeignKeys(tables: TableDef[], issues: ParseIssue[]): void {
  for (const table of tables) {
    for (const fk of table.foreignKeys) {
      const target = findTable(tables, fk.refTable, fk.refSchema);
      if (!target) {
        issues.push({
          severity: 'warning',
          message: `Table "${table.name}" references "${fk.refTable}", which is not defined in this schema.`,
          table: table.name,
        });
        continue;
      }
      fk.refTable = target.name;
      fk.refSchema = target.schema;
      if (fk.refColumns.length === 0) {
        fk.refColumns = [...target.primaryKey];
        if (fk.refColumns.length === 0) {
          issues.push({
            severity: 'warning',
            message: `Foreign key on "${table.name}" references "${target.name}" without columns, but that table has no primary key.`,
            table: table.name,
          });
        }
      }
      if (fk.refColumns.length !== fk.columns.length) {
        issues.push({
          severity: 'warning',
          message: `Foreign key on "${table.name}" has ${fk.columns.length} column(s) but references ${fk.refColumns.length}.`,
          table: table.name,
        });
      }
      for (const refColumn of fk.refColumns) {
        if (!target.columns.some((column) => column.name.toLowerCase() === refColumn.toLowerCase())) {
          issues.push({
            severity: 'warning',
            message: `Foreign key on "${table.name}" references missing column "${target.name}.${refColumn}".`,
            table: table.name,
          });
        }
      }
    }
  }
}

/**
 * Parses CREATE TABLE / CREATE TYPE / ALTER TABLE statements into a schema
 * model. Unrelated statements (INSERT, indexes, etc.) are counted and skipped.
 */
export function parseSchema(sql: string, dialect: Dialect): ParseResult {
  const issues: ParseIssue[] = [];
  const tokens = tokenize(sql);
  const statements = splitStatements(tokens);
  const enums = new Map<string, string[]>();
  const tables: TableDef[] = [];
  const pendingAlters: PendingAlter[] = [];
  let skippedStatements = 0;

  // First pass: collect CREATE TYPE ... AS ENUM so column types can resolve.
  for (const statement of statements) {
    const stmt = statement.tokens;
    if (!isWord(stmt[0], 'CREATE')) continue;
    let i = 1;
    if (isWord(stmt[i], 'OR') && isWord(stmt[i + 1], 'REPLACE')) i += 2;
    if (!isWord(stmt[i], 'TYPE')) continue;
    i++;
    if (isWord(stmt[i], 'IF') && isWord(stmt[i + 1], 'NOT') && isWord(stmt[i + 2], 'EXISTS')) {
      i += 3;
    }
    const qn = readQualifiedName(stmt, i);
    if (!qn) continue;
    i = qn.next;
    if (!isWord(stmt[i], 'AS') || !isWord(stmt[i + 1], 'ENUM')) continue;
    i += 2;
    const group = readParenGroup(stmt, i);
    if (!group) continue;
    const values = splitTopLevel(group.inner)
      .map((part) => part.find((token) => token.kind === 'string')?.value)
      .filter((value): value is string => !!value);
    if (values.length > 0) {
      enums.set(qn.name.toLowerCase(), values);
      if (qn.schema) enums.set(`${qn.schema}.${qn.name}`.toLowerCase(), values);
    }
  }

  // Second pass: tables and alterations.
  for (const statement of statements) {
    const stmt = statement.tokens;
    if (!isWord(stmt[0], 'CREATE')) {
      if (isWord(stmt[0], 'ALTER') && isWord(stmt[1], 'TABLE')) {
        pendingAlters.push(...parseAlterTable(stmt, statement.line, enums, issues));
      } else if (isWord(stmt[0], 'CREATE')) {
        // handled above
      } else {
        skippedStatements++;
      }
      continue;
    }

    let tableIndex = -1;
    for (let i = 0; i < Math.min(stmt.length, 5); i++) {
      if (isWord(stmt[i], 'TABLE')) {
        tableIndex = i;
        break;
      }
    }

    if (tableIndex === -1) {
      if (isWord(stmt[1], 'TYPE')) continue;
      skippedStatements++;
      continue;
    }

    const table = parseCreateTable(stmt, statement.line, dialect, enums, issues);
    if (!table) continue;

    const duplicate = findTable(tables, table.name, table.schema);
    if (duplicate) {
      issues.push({
        severity: 'warning',
        message: `Duplicate table "${table.name}" was ignored.`,
        line: statement.line,
        table: table.name,
      });
      continue;
    }
    tables.push(table);
  }

  // Apply ALTER TABLE changes.
  for (const alter of pendingAlters) {
    const table = findTable(tables, alter.tableName, alter.tableSchema);
    if (!table) {
      issues.push({
        severity: 'warning',
        message: `ALTER TABLE targets unknown table "${alter.tableName}".`,
        line: alter.line,
        table: alter.tableName,
      });
      continue;
    }
    if (alter.column) {
      if (table.columns.some((column) => column.name.toLowerCase() === alter.column!.name.toLowerCase())) {
        issues.push({
          severity: 'warning',
          message: `Column "${alter.column.name}" already exists on "${table.name}".`,
          line: alter.line,
          table: table.name,
        });
      } else {
        table.columns.push(alter.column);
        if (alter.column.primaryKey) {
          table.primaryKey.push(alter.column.name);
          alter.column.nullable = false;
        }
        if (alter.column.unique) table.uniques.push({ columns: [alter.column.name] });
      }
    }
    if (alter.primaryKey) {
      for (const name of alter.primaryKey) {
        if (!table.primaryKey.some((pk) => pk.toLowerCase() === name.toLowerCase())) {
          table.primaryKey.push(name);
        }
        const column = table.columns.find((c) => c.name.toLowerCase() === name.toLowerCase());
        if (column) {
          column.primaryKey = true;
          column.nullable = false;
        }
      }
    }
    if (alter.unique) {
      if (!table.uniques.some((u) => u.columns.join(',').toLowerCase() === alter.unique!.columns.join(',').toLowerCase())) {
        table.uniques.push(alter.unique);
      }
    }
    if (alter.foreignKey) {
      table.foreignKeys.push(alter.foreignKey);
    }
  }

  resolveForeignKeys(tables, issues);

  return {
    tables,
    enums: Object.fromEntries(enums),
    issues,
    skippedStatements,
  };
}
