export type Dialect = 'postgres' | 'mysql' | 'sqlite';

export type ColumnCategory =
  | 'integer'
  | 'bigint'
  | 'decimal'
  | 'float'
  | 'boolean'
  | 'text'
  | 'uuid'
  | 'date'
  | 'time'
  | 'timestamp'
  | 'json'
  | 'blob'
  | 'enum'
  | 'inet'
  | 'interval'
  | 'bit'
  | 'other';

export interface ColumnTypeInfo {
  category: ColumnCategory;
  base: string;
  args: string[];
  maxLength?: number;
  precision?: number;
  scale?: number;
  enumValues?: string[];
  array: boolean;
  /** serial / identity style column */
  implicitAutoIncrement: boolean;
}

export interface ColumnDef {
  name: string;
  rawType: string;
  type: ColumnTypeInfo;
  nullable: boolean;
  primaryKey: boolean;
  unique: boolean;
  autoIncrement: boolean;
  generated: boolean;
  defaultExpr?: string;
  comment?: string;
  unsigned?: boolean;
}

export interface ForeignKeyDef {
  name?: string;
  columns: string[];
  refTable: string;
  refSchema?: string;
  refColumns: string[];
  onDelete?: string;
  onUpdate?: string;
}

export interface UniqueConstraint {
  name?: string;
  columns: string[];
}

export interface TableDef {
  name: string;
  schema?: string;
  columns: ColumnDef[];
  primaryKey: string[];
  foreignKeys: ForeignKeyDef[];
  uniques: UniqueConstraint[];
  source: string;
}

export type IssueSeverity = 'error' | 'warning';

export interface ParseIssue {
  severity: IssueSeverity;
  message: string;
  line?: number;
  table?: string;
}

export interface ParseResult {
  tables: TableDef[];
  enums: Record<string, string[]>;
  issues: ParseIssue[];
  skippedStatements: number;
}

export interface GeneratorOptions {
  dialect: Dialect;
  counts: Record<string, number>;
  /** First integer primary-key value per table. Defaults to 1. */
  startIds?: Record<string, number>;
  batchSize: number;
  /** 0..1 */
  nullChance: number;
  includeAutoIncrement: boolean;
  transaction: boolean;
  seed: number;
}

export interface GeneratedTable {
  name: string;
  rowCount: number;
  columns: string[];
  rows: Record<string, unknown>[];
}

export interface GenerationStats {
  tables: number;
  rows: number;
  statements: number;
  relationships: number;
  bytes: number;
}

export interface GenerationResult {
  sql: string;
  order: string[];
  tables: GeneratedTable[];
  warnings: string[];
  stats: GenerationStats;
  seed: number;
}
