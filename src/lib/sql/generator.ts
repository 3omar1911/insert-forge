import { getIntegerIdColumn } from './identifiers';
import type {
  ColumnDef,
  Dialect,
  ForeignKeyDef,
  GeneratedTable,
  GenerationResult,
  GeneratorOptions,
  TableDef,
} from './types';
import {
  generateUniqueValue,
  generateValue,
  quoteIdentifier,
  quoteTableName,
  randomInt,
  rngFor,
  serializeValue,
  uuidFor,
} from './values';

interface KeyGroup {
  columns: string[];
  label: string;
  key: string;
}

interface TableRuntime {
  table: TableDef;
  count: number;
  startId: number;
  idColumn?: ColumnDef;
  rows: Record<string, unknown>[];
  columnMap: Map<string, ColumnDef>;
  keyGroups: KeyGroup[];
  used: Map<string, Set<string>>;
  fkColumnSet: Set<string>;
  generated: boolean;
}

const DIALECT_LABELS: Record<Dialect, string> = {
  postgres: 'PostgreSQL',
  mysql: 'MySQL',
  sqlite: 'SQLite',
};

function hasOwn(object: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function findColumn(table: TableDef, name: string): ColumnDef | undefined {
  const lower = name.toLowerCase();
  return table.columns.find((column) => column.name.toLowerCase() === lower);
}

function actualName(table: TableDef, name: string): string | undefined {
  return findColumn(table, name)?.name;
}

function resolveStartId(table: TableDef, options: GeneratorOptions): number {
  const raw = options.startIds?.[table.name];
  const value = Number.isFinite(raw) ? Math.floor(raw as number) : 1;
  return Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, value));
}

function groupKey(columns: string[]): string {
  return columns
    .map((column) => column.toLowerCase())
    .sort()
    .join('|');
}

function buildKeyGroups(table: TableDef, tables: TableDef[]): KeyGroup[] {
  const groups: KeyGroup[] = [];
  const seen = new Set<string>();

  const add = (columns: string[], label: string) => {
    const resolved: string[] = [];
    for (const name of columns) {
      const actual = actualName(table, name);
      if (actual && !resolved.some((c) => c.toLowerCase() === actual.toLowerCase())) {
        resolved.push(actual);
      }
    }
    if (resolved.length === 0) return;
    const key = groupKey(resolved);
    if (seen.has(key)) return;
    seen.add(key);
    groups.push({ columns: resolved, label, key });
  };

  if (table.primaryKey.length > 0) add(table.primaryKey, 'primary key');
  for (const unique of table.uniques) add(unique.columns, 'unique key');
  for (const column of table.columns) {
    if (column.unique) add([column.name], 'unique key');
  }
  for (const other of tables) {
    for (const fk of other.foreignKeys) {
      if (fk.refTable.toLowerCase() === table.name.toLowerCase()) {
        add(fk.refColumns, `referenced by ${other.name}`);
      }
    }
  }

  return groups;
}

function orderTables(tables: TableDef[]): { order: TableDef[]; cyclic: string[] } {
  const byName = new Map(tables.map((table) => [table.name.toLowerCase(), table]));
  const dependencies = new Map<string, Set<string>>();

  for (const table of tables) {
    dependencies.set(table.name, new Set());
  }
  for (const table of tables) {
    for (const fk of table.foreignKeys) {
      const parent = byName.get(fk.refTable.toLowerCase());
      if (parent && parent.name !== table.name) {
        dependencies.get(table.name)!.add(parent.name);
      }
    }
  }

  const remaining = new Set(tables.map((table) => table.name));
  const order: TableDef[] = [];

  while (remaining.size > 0) {
    const ready = tables.filter((table) => {
      if (!remaining.has(table.name)) return false;
      return [...dependencies.get(table.name)!].every((parent) => !remaining.has(parent));
    });
    if (ready.length === 0) break;
    for (const table of ready) {
      order.push(table);
      remaining.delete(table.name);
    }
  }

  const cyclic = tables.filter((table) => remaining.has(table.name)).map((table) => table.name);
  for (const table of tables) {
    if (remaining.has(table.name)) order.push(table);
  }

  return { order, cyclic };
}

function tupleKey(row: Record<string, unknown>, group: KeyGroup): string {
  return JSON.stringify(group.columns.map((column) => (hasOwn(row, column) ? row[column] : null)));
}

function groupIsFull(row: Record<string, unknown>, group: KeyGroup): boolean {
  return group.columns.every((column) => hasOwn(row, column));
}

function groupHasNull(row: Record<string, unknown>, group: KeyGroup): boolean {
  return group.columns.some((column) => row[column] === null || row[column] === undefined);
}

function violatesGroups(row: Record<string, unknown>, runtime: TableRuntime): boolean {
  for (const group of runtime.keyGroups) {
    if (!groupIsFull(row, group) || groupHasNull(row, group)) continue;
    const tuple = tupleKey(row, group);
    if (runtime.used.get(group.key)?.has(tuple)) return true;
  }
  return false;
}

function fallbackValue(column: ColumnDef, seed: number): unknown {
  const type = column.type;
  if (type.array) return [];
  if (type.category === 'integer' || type.category === 'bigint') return 1;
  if (type.category === 'decimal' || type.category === 'float') return 1;
  if (type.category === 'boolean') return true;
  if (type.category === 'uuid') return uuidFor(seed, 'external', column.name, 0);
  if (type.category === 'date') return '2024-01-01';
  if (type.category === 'timestamp') return '2024-01-01 00:00:00';
  if (type.category === 'time') return '00:00:00';
  if (type.category === 'json') return {};
  if (type.category === 'blob') return '00';
  if (type.category === 'bit') return '0';
  if (type.category === 'inet') return '127.0.0.1';
  if (type.category === 'interval') return '1 day';
  if (type.category === 'enum') return type.enumValues?.[0] ?? 'unknown';
  return `external_${column.name}`;
}

function predictedParentValue(
  parent: TableRuntime,
  columnName: string,
  index: number,
  seed: number,
): unknown {
  const column = findColumn(parent.table, columnName);
  if (!column) return undefined;
  if (column.generated) return undefined;
  // If the referenced column itself comes from a foreign key, its values are
  // chosen later and cannot be predicted.
  if (parent.fkColumnSet.has(column.name.toLowerCase())) return undefined;
  return generateUniqueValue(parent.table, column, index, seed, parent.startId);
}

function insertColumnsFor(table: TableDef, includeAutoIncrement: boolean): ColumnDef[] {
  return table.columns.filter(
    (column) => !column.generated && !(column.autoIncrement && !includeAutoIncrement),
  );
}

function buildInsertStatements(
  runtime: TableRuntime,
  options: GeneratorOptions,
  warn: (message: string) => void,
): { sql: string; statements: number } {
  const { table, rows } = runtime;
  const insertColumns = insertColumnsFor(table, options.includeAutoIncrement);
  const tableName = quoteTableName(table, options.dialect);
  const parts: string[] = [];

  parts.push('');
  parts.push('-- ' + '-'.repeat(68));
  parts.push(`-- Table: ${table.name} (${rows.length} row${rows.length === 1 ? '' : 's'})`);
  parts.push('-- ' + '-'.repeat(68));

  if (rows.length === 0) {
    parts.push(`-- No rows requested for ${table.name}.`);
    return { sql: parts.join('\n'), statements: 0 };
  }

  let statements = 0;

  if (insertColumns.length === 0) {
    if (options.dialect === 'mysql') {
      for (let i = 0; i < rows.length; i++) {
        parts.push(`INSERT INTO ${tableName} () VALUES ();`);
        statements++;
      }
    } else {
      for (let i = 0; i < rows.length; i++) {
        parts.push(`INSERT INTO ${tableName} DEFAULT VALUES;`);
        statements++;
      }
    }
    return { sql: parts.join('\n'), statements };
  }

  const columnList = insertColumns.map((column) => quoteIdentifier(column.name, options.dialect)).join(', ');
  const batchSize = Math.max(1, Math.min(1000, Math.floor(options.batchSize) || 1));

  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const valueRows = batch.map((row) => {
      const values = insertColumns.map((column) => {
        if (!hasOwn(row, column.name)) {
          warn(`Column "${table.name}.${column.name}" had no generated value and was inserted as NULL.`);
          return 'NULL';
        }
        return serializeValue(row[column.name], column, options.dialect);
      });
      return `  (${values.join(', ')})`;
    });

    if (valueRows.length === 1) {
      parts.push(`INSERT INTO ${tableName} (${columnList}) VALUES ${valueRows[0].trim()};`);
    } else {
      parts.push(`INSERT INTO ${tableName} (${columnList}) VALUES`);
      parts.push(valueRows.join(',\n') + ';');
    }
    statements++;
  }

  return { sql: parts.join('\n'), statements };
}

export function generateInserts(
  tables: TableDef[],
  options: GeneratorOptions,
): GenerationResult {
  const seed = Math.abs(Math.floor(options.seed)) || 1;
  const warnings: string[] = [];
  const warningSet = new Set<string>();
  const warn = (message: string) => {
    if (warningSet.has(message)) return;
    warningSet.add(message);
    warnings.push(message);
  };

  const byName = new Map<string, TableRuntime>();
  for (const table of tables) {
    const columnMap = new Map(table.columns.map((column) => [column.name.toLowerCase(), column]));
    const fkColumnSet = new Set<string>();
    for (const fk of table.foreignKeys) {
      for (const column of fk.columns) {
        const actual = actualName(table, column);
        if (actual) fkColumnSet.add(actual.toLowerCase());
      }
    }
    const count = Math.max(0, Math.floor(options.counts[table.name] ?? 0));
    const idColumn = getIntegerIdColumn(table);
    byName.set(table.name.toLowerCase(), {
      table,
      count,
      startId: idColumn ? resolveStartId(table, options) : 1,
      idColumn,
      rows: [],
      columnMap,
      keyGroups: buildKeyGroups(table, tables),
      used: new Map(),
      fkColumnSet,
      generated: false,
    });
  }

  for (const runtime of byName.values()) {
    for (const group of runtime.keyGroups) {
      runtime.used.set(group.key, new Set());
    }
  }

  const { order, cyclic } = orderTables(tables);
  if (cyclic.length > 0) {
    warn(
      `Circular foreign key dependency detected between ${cyclic
        .map((name) => `"${name}"`)
        .join(', ')}. Inserts may fail unless those constraints are deferrable.`,
    );
  }

  if (!options.includeAutoIncrement) {
    const customStarts = tables
      .map((table) => ({
        table,
        startId: resolveStartId(table, options),
        idColumn: getIntegerIdColumn(table),
      }))
      .filter((entry) => entry.idColumn && entry.startId !== 1)
      .map((entry) => `"${entry.table.name}" at ${entry.startId}`);

    warn(
      customStarts.length > 0
        ? `Auto-increment columns are omitted from INSERTs. Foreign keys assume the database assigns IDs in insertion order starting at the configured values (${customStarts.join(', ')}); run this against empty tables and set each auto-increment counter accordingly.`
        : 'Auto-increment columns are omitted from INSERTs. Foreign keys assume the database assigns IDs starting at 1; run this against empty tables.',
    );
  }

  const relationships = tables.reduce((sum, table) => {
    return (
      sum +
      table.foreignKeys.filter((fk) => byName.has(fk.refTable.toLowerCase())).length
    );
  }, 0);

  // Warn about foreign keys that target generated columns.
  for (const table of tables) {
    for (const fk of table.foreignKeys) {
      const parent = byName.get(fk.refTable.toLowerCase());
      if (!parent) continue;
      for (const refColumn of fk.refColumns) {
        const column = findColumn(parent.table, refColumn);
        if (column?.generated) {
          warn(
            `Foreign key on "${table.name}" references generated column "${parent.table.name}.${column.name}", which cannot be inserted explicitly.`,
          );
        }
      }
    }
  }

  for (const table of order) {
    const runtime = byName.get(table.name.toLowerCase())!;

    for (let rowIndex = 0; rowIndex < runtime.count; rowIndex++) {
      const row: Record<string, unknown> = {};
      const rowRng = rngFor(seed, table.name, rowIndex);

      // 1. Independent key values (PKs / unique columns that are not FKs).
      for (const group of runtime.keyGroups) {
        for (const columnName of group.columns) {
          if (hasOwn(row, columnName)) continue;
          const column = runtime.columnMap.get(columnName.toLowerCase());
          if (!column) continue;
          if (runtime.fkColumnSet.has(columnName.toLowerCase())) continue;
          if (column.generated) continue;
          row[columnName] = generateUniqueValue(
            table,
            column,
            rowIndex,
            seed,
            runtime.startId,
          );
        }
      }

      // 2. Foreign keys.
      const handledFks = new Set<ForeignKeyDef>();
      for (const fk of table.foreignKeys) {
        if (handledFks.has(fk)) continue;
        handledFks.add(fk);

        const childNames = fk.columns
          .map((column) => actualName(table, column))
          .filter((name): name is string => !!name);
        if (childNames.length === 0) continue;

        if (childNames.every((name) => hasOwn(row, name))) {
          // Already supplied by another overlapping foreign key.
          continue;
        }
        if (childNames.some((name) => hasOwn(row, name))) {
          warn(
            `Overlapping foreign keys on "${table.name}" could not be fully satisfied; some values were kept.`,
          );
          continue;
        }

        const parent = byName.get(fk.refTable.toLowerCase());
        const childColumns = childNames
          .map((name) => runtime.columnMap.get(name.toLowerCase()))
          .filter((column): column is ColumnDef => !!column);
        const allNullable = childColumns.length > 0 && childColumns.every((column) => column.nullable);

        if (!parent) {
          warn(
            `Table "${table.name}" references "${fk.refTable}", which is not part of this schema. Placeholder foreign key values were generated.`,
          );
          for (const column of childColumns) {
            row[column.name] = column.nullable ? null : fallbackValue(column, seed);
          }
          continue;
        }

        const parentNames = fk.refColumns
          .map((column) => actualName(parent.table, column))
          .filter((name): name is string => !!name);
        if (parentNames.length === 0 || parentNames.length !== childNames.length) {
          warn(
            `Foreign key on "${table.name}" references ${parent.table.name} with an incomplete column list. Placeholder values were generated.`,
          );
          for (const column of childColumns) {
            row[column.name] = column.nullable ? null : fallbackValue(column, seed);
          }
          continue;
        }

        const nullableNull = allNullable && rowRng() < options.nullChance;
        if (nullableNull) {
          for (const column of childColumns) row[column.name] = null;
          continue;
        }

        const parentIsSelf = parent === runtime;
        const parentReady = parentIsSelf || parent.generated;
        let maxIndex = -1;
        if (parentIsSelf) maxIndex = rowIndex;
        else if (parent.generated) maxIndex = parent.rows.length - 1;

        if (!parentReady) {
          // Circular dependency: predict the parent's deterministic key values.
          if (parent.count === 0) {
            if (allNullable) {
              for (const column of childColumns) row[column.name] = null;
              warn(
                `Foreign key on "${table.name}" references "${parent.table.name}", which has 0 rows, so NULL was inserted.`,
              );
            } else {
              for (const column of childColumns) {
                row[column.name] = fallbackValue(column, seed);
              }
              warn(
                `Foreign key on "${table.name}" references "${parent.table.name}", which has 0 rows; placeholder values were generated.`,
              );
            }
            continue;
          }
          const index = randomInt(rowRng, 0, parent.count - 1);
          let predicted = true;
          for (let i = 0; i < childNames.length; i++) {
            const value = predictedParentValue(parent, parentNames[i], index, seed);
            if (value === undefined) {
              predicted = false;
              break;
            }
            row[childNames[i]] = value;
          }
          if (!predicted) {
            for (const column of childColumns) {
              row[column.name] = column.nullable ? null : fallbackValue(column, seed);
            }
          }
          warn(
            `Circular dependency: "${table.name}" references "${parent.table.name}" before it is inserted. Values point at future rows; use deferrable constraints or change the schema if the insert fails.`,
          );
          continue;
        }

        if (maxIndex < 0) {
          if (allNullable) {
            for (const column of childColumns) row[column.name] = null;
            warn(
              `Foreign key on "${table.name}" references "${parent.table.name}", which has 0 rows, so NULL was inserted.`,
            );
          } else {
            for (const column of childColumns) {
              row[column.name] = fallbackValue(column, seed);
            }
            warn(
              `Foreign key on "${table.name}" references "${parent.table.name}", which has 0 rows; placeholder values were generated.`,
            );
          }
          continue;
        }

        const totalCandidates = maxIndex + 1;
        const scanLimit = Math.min(totalCandidates, 5000);
        const startIndex = randomInt(rowRng, 0, maxIndex);
        let accepted = false;
        let lastValues: unknown[] | null = null;

        for (let step = 0; step < scanLimit; step++) {
          const index = (startIndex + step) % totalCandidates;
          const sourceRow =
            parentIsSelf && index === rowIndex ? row : parent.rows[index];
          if (!sourceRow) continue;

          const values: unknown[] = [];
          let valid = true;
          for (const parentName of parentNames) {
            if (!hasOwn(sourceRow, parentName)) {
              valid = false;
              break;
            }
            values.push(sourceRow[parentName]);
          }
          if (!valid) continue;

          for (let i = 0; i < childNames.length; i++) {
            row[childNames[i]] = values[i];
          }
          lastValues = values;

          if (!violatesGroups(row, runtime)) {
            accepted = true;
            break;
          }
        }

        if (!accepted && lastValues) {
          for (let i = 0; i < childNames.length; i++) row[childNames[i]] = lastValues[i];
          warn(
            `Unique key on "${table.name}" may contain duplicates: not enough distinct rows in "${parent.table.name}" to satisfy every relationship.`,
          );
        } else if (!accepted) {
          for (const column of childColumns) {
            row[column.name] = column.nullable ? null : fallbackValue(column, seed);
          }
          warn(
            `Could not resolve foreign key values for "${table.name}" from "${parent.table.name}"; placeholder values were generated.`,
          );
        }
      }

      // 3. Fill any remaining key columns (composite keys that involve FKs).
      for (const group of runtime.keyGroups) {
        for (const columnName of group.columns) {
          if (hasOwn(row, columnName)) continue;
          const column = runtime.columnMap.get(columnName.toLowerCase());
          if (!column || column.generated) continue;
          row[columnName] = generateUniqueValue(
            table,
            column,
            rowIndex,
            seed,
            runtime.startId,
          );
        }
      }

      // 4. Remaining regular columns.
      for (const column of table.columns) {
        if (hasOwn(row, column.name)) continue;
        if (column.generated) continue;

        const columnRng = rngFor(seed, table.name, column.name, rowIndex);
        if (column.autoIncrement) {
          if (column.type.category === 'integer' || column.type.category === 'bigint') {
            const isIdColumn =
              runtime.idColumn?.name.toLowerCase() === column.name.toLowerCase();
            row[column.name] = isIdColumn ? runtime.startId + rowIndex : rowIndex + 1;
          } else {
            row[column.name] = generateUniqueValue(
              table,
              column,
              rowIndex,
              seed,
              runtime.startId,
            );
          }
          continue;
        }

        if (column.nullable && columnRng() < options.nullChance) {
          row[column.name] = null;
          continue;
        }

        row[column.name] = generateValue({
          table,
          column,
          rng: columnRng,
          seed,
          index: rowIndex,
        });
      }

      // 5. Enforce uniqueness as best we can, then register the row.
      for (const group of runtime.keyGroups) {
        if (!groupIsFull(row, group)) {
          const missing = group.columns.filter((column) => !hasOwn(row, column));
          if (missing.length > 0) {
            warn(
              `Key (${group.columns.join(', ')}) on "${table.name}" is incomplete; missing ${missing.join(', ')}.`,
            );
          }
          continue;
        }
        if (groupHasNull(row, group)) continue;

        const used = runtime.used.get(group.key)!;
        let tuple = tupleKey(row, group);
        if (used.has(tuple)) {
          const repairColumns = group.columns.filter((columnName) => {
            const column = runtime.columnMap.get(columnName.toLowerCase());
            return column && !column.generated && !runtime.fkColumnSet.has(columnName.toLowerCase()) && !column.primaryKey;
          });
          if (repairColumns.length > 0) {
            for (let attempt = 1; attempt <= 25; attempt++) {
              for (const columnName of repairColumns) {
                const column = runtime.columnMap.get(columnName.toLowerCase())!;
                row[columnName] = generateUniqueValue(table, column, rowIndex + attempt * 1000003, seed);
              }
              const candidate = tupleKey(row, group);
              if (!used.has(candidate)) {
                tuple = candidate;
                break;
              }
            }
          }
          if (used.has(tuple)) {
            warn(
              `Unique key (${group.columns.join(', ')}) on "${table.name}" contains duplicate values. Increase the number of parent rows or add more distinct values.`,
            );
          }
        }
        used.add(tuple);
      }

      runtime.rows.push(row);
    }

    runtime.generated = true;
  }

  const header: string[] = [
    '-- Generated with InsertForge',
    `-- Dialect: ${DIALECT_LABELS[options.dialect]}`,
    `-- Seed: ${seed}`,
    `-- Tables: ${tables.length} | Rows: ${order.reduce(
      (sum, table) => sum + (byName.get(table.name.toLowerCase())?.count ?? 0),
      0,
    )} | Relationships: ${relationships}`,
    '',
  ];

  let statements = 0;
  const generatedTables: GeneratedTable[] = [];
  const body: string[] = [];

  for (const table of order) {
    const runtime = byName.get(table.name.toLowerCase())!;
    const built = buildInsertStatements(runtime, options, warn);
    statements += built.statements;
    body.push(built.sql);
    generatedTables.push({
      name: table.name,
      rowCount: runtime.rows.length,
      columns: insertColumnsFor(table, options.includeAutoIncrement).map((column) => column.name),
      rows: runtime.rows,
    });
  }

  const bodySql = body.join('\n');
  let sql = header.join('\n');
  if (options.transaction) {
    sql += options.dialect === 'mysql' ? 'START TRANSACTION;\n' : 'BEGIN;\n';
  }
  sql += bodySql;
  if (options.transaction) {
    sql += '\n\nCOMMIT;\n';
  } else if (!sql.endsWith('\n')) {
    sql += '\n';
  }

  const totalRows = order.reduce(
    (sum, table) => sum + (byName.get(table.name.toLowerCase())?.count ?? 0),
    0,
  );

  return {
    sql,
    order: order.map((table) => table.name),
    tables: generatedTables,
    warnings,
    stats: {
      tables: tables.length,
      rows: totalRows,
      statements,
      relationships,
      bytes: new TextEncoder().encode(sql).length,
    },
    seed,
  };
}
