import type { ColumnDef, TableDef } from './types';

/** True when a column can hold a generated integer identity value. */
export function isIntegerColumn(column: ColumnDef): boolean {
  return column.type.category === 'integer' || column.type.category === 'bigint';
}

/**
 * Returns the single integer primary-key column for a table when its values can
 * be generated independently. Primary keys that are also foreign keys are
 * driven by their parent table and are intentionally excluded.
 */
export function getIntegerIdColumn(table: TableDef): ColumnDef | undefined {
  if (table.primaryKey.length !== 1) return undefined;

  const primaryKey = table.primaryKey[0].toLowerCase();
  const column = table.columns.find(
    (candidate) => candidate.name.toLowerCase() === primaryKey,
  );
  if (!column || column.generated || !isIntegerColumn(column)) return undefined;

  const isForeignKey = table.foreignKeys.some((foreignKey) =>
    foreignKey.columns.some((name) => name.toLowerCase() === primaryKey),
  );
  if (isForeignKey) return undefined;

  return column;
}
