import { Token, tokensToSql } from './lexer';
import type { ColumnCategory, ColumnTypeInfo } from './types';

const INTEGER_BASES = new Set([
  'int',
  'integer',
  'int2',
  'int4',
  'int8',
  'smallint',
  'bigint',
  'tinyint',
  'mediumint',
  'serial',
  'serial2',
  'serial4',
  'serial8',
  'smallserial',
  'bigserial',
  'oid',
  'xid',
  'year',
]);

const DECIMAL_BASES = new Set([
  'decimal',
  'numeric',
  'dec',
  'fixed',
  'money',
  'smallmoney',
  'number',
]);

const FLOAT_BASES = new Set([
  'real',
  'float',
  'float4',
  'float8',
  'double',
  'double precision',
  'binary_float',
  'binary_double',
]);

const TEXT_BASES = new Set([
  'char',
  'character',
  'varchar',
  'character varying',
  'nvarchar',
  'nchar',
  'national char',
  'national character',
  'national character varying',
  'varchar2',
  'nvarchar2',
  'text',
  'tinytext',
  'mediumtext',
  'longtext',
  'long varchar',
  'citext',
  'clob',
  'bpchar',
  'string',
  'name',
  'xml',
  'tsvector',
  'geometry',
  'geography',
  'point',
  'line',
  'polygon',
  'vector',
  'sql_variant',
]);

const TIMESTAMP_BASES = new Set([
  'timestamp',
  'timestamptz',
  'timestamp without time zone',
  'timestamp with time zone',
  'datetime',
  'datetime2',
  'datetimeoffset',
  'smalldatetime',
]);

const TIME_BASES = new Set([
  'time',
  'timetz',
  'time without time zone',
  'time with time zone',
]);

const BOOLEAN_BASES = new Set(['bool', 'boolean']);

const UUID_BASES = new Set(['uuid', 'uniqueidentifier']);

const JSON_BASES = new Set(['json', 'jsonb', 'hstore']);

const BLOB_BASES = new Set([
  'bytea',
  'blob',
  'tinyblob',
  'mediumblob',
  'longblob',
  'binary',
  'varbinary',
  'image',
  'raw',
]);

const INET_BASES = new Set(['inet', 'cidr', 'macaddr', 'macaddr8']);

const BIT_BASES = new Set(['bit', 'varbit', 'bit varying']);

const SERIAL_BASES = new Set([
  'serial',
  'serial2',
  'serial4',
  'serial8',
  'smallserial',
  'bigserial',
]);

function splitTopLevelTokens(tokens: Token[], delimiter = ','): Token[][] {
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
  if (current.length) parts.push(current);
  return parts;
}

function normalizeBase(tokens: Token[]): string {
  return tokensToSql(tokens)
    .replace(/["`[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function categoryForBase(base: string, args: string[]): ColumnCategory {
  if (INTEGER_BASES.has(base)) {
    if (base === 'bigint' || base === 'int8' || base === 'bigserial' || base === 'serial8') {
      return 'bigint';
    }
    if (base === 'tinyint' && args[0] === '1') return 'boolean';
    return 'integer';
  }
  if (DECIMAL_BASES.has(base)) return 'decimal';
  if (FLOAT_BASES.has(base)) return 'float';
  if (BOOLEAN_BASES.has(base)) return 'boolean';
  if (TEXT_BASES.has(base)) return 'text';
  if (UUID_BASES.has(base)) return 'uuid';
  if (base === 'date') return 'date';
  if (TIME_BASES.has(base)) return 'time';
  if (TIMESTAMP_BASES.has(base)) return 'timestamp';
  if (JSON_BASES.has(base)) return 'json';
  if (BLOB_BASES.has(base)) return 'blob';
  if (base === 'enum' || base === 'set') return 'enum';
  if (INET_BASES.has(base)) return 'inet';
  if (base === 'interval') return 'interval';
  if (BIT_BASES.has(base)) {
    if (base === 'bit' && args[0] === '1') return 'boolean';
    return 'bit';
  }
  return 'other';
}

/**
 * Turns a type token sequence such as `numeric(10,2)` or `timestamp with time
 * zone` into a normalized type descriptor used by the data generator.
 */
export function analyzeType(tokens: Token[], enums: Map<string, string[]>): ColumnTypeInfo {
  let array = false;
  const cleaned: Token[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.value === '[' && tokens[i + 1]?.value === ']') {
      array = true;
      i++;
      continue;
    }
    cleaned.push(token);
  }

  if (cleaned.length > 0 && cleaned[cleaned.length - 1].upper === 'ARRAY') {
    array = true;
    cleaned.pop();
  }

  const baseTokens: Token[] = [];
  let args: string[] = [];
  let i = 0;

  while (i < cleaned.length && cleaned[i].value !== '(') {
    baseTokens.push(cleaned[i]);
    i++;
  }

  if (i < cleaned.length && cleaned[i].value === '(') {
    const inner: Token[] = [];
    let depth = 0;
    let j = i;
    for (; j < cleaned.length; j++) {
      const token = cleaned[j];
      if (token.value === '(') {
        depth++;
        if (depth === 1) continue;
      } else if (token.value === ')') {
        depth--;
        if (depth === 0) break;
      }
      inner.push(token);
    }
    args = splitTopLevelTokens(inner).map((part) => {
      if (part.length === 1 && part[0].kind === 'string') return part[0].value;
      return tokensToSql(part).replace(/^['"]|['"]$/g, '');
    });
    // e.g. timestamp(6) with time zone
    for (let k = j + 1; k < cleaned.length; k++) baseTokens.push(cleaned[k]);
  }

  const base = normalizeBase(baseTokens) || 'text';
  const category = categoryForBase(base, args);
  const info: ColumnTypeInfo = {
    category,
    base,
    args,
    array,
    implicitAutoIncrement: SERIAL_BASES.has(base),
  };

  if (category === 'text') {
    const length = Number(args[0]);
    if (Number.isFinite(length) && length > 0) info.maxLength = length;
  }

  if (category === 'decimal') {
    const precision = Number(args[0]);
    const scale = args[1] === undefined ? 0 : Number(args[1]);
    if (Number.isFinite(precision) && precision > 0) info.precision = precision;
    if (Number.isFinite(scale) && scale >= 0) info.scale = scale;
  }

  if (category === 'enum') {
    let values = args.filter((arg) => arg.length > 0);
    if (values.length === 0) {
      const key = base.replace(/["`[\]]/g, '').toLowerCase();
      values = enums.get(key) ?? enums.get(key.split('.').pop() ?? '') ?? [];
    }
    info.enumValues = values;
  }

  // A named enum type: the base is not `enum`, but CREATE TYPE registered it.
  if (category === 'other') {
    const key = base.replace(/["`[\]]/g, '').toLowerCase();
    const values = enums.get(key) ?? enums.get(key.split('.').pop() ?? '');
    if (values && values.length > 0) {
      info.category = 'enum';
      info.enumValues = values;
    }
  }

  return info;
}

export function isNumericCategory(category: ColumnCategory): boolean {
  return (
    category === 'integer' ||
    category === 'bigint' ||
    category === 'decimal' ||
    category === 'float'
  );
}
