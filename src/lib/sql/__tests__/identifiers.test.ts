import { describe, expect, it } from 'vitest';
import { getIntegerIdColumn } from '../identifiers';
import { parseSchema } from '../parser';
import type { TableDef } from '../types';

function table(tables: TableDef[], name: string): TableDef {
  return tables.find((candidate) => candidate.name === name)!;
}

describe('getIntegerIdColumn', () => {
  const parsed = parseSchema(
    `
      CREATE TABLE users (id SERIAL PRIMARY KEY);
      CREATE TABLE events (id BIGINT PRIMARY KEY);
      CREATE TABLE accounts (id UUID PRIMARY KEY);
      CREATE TABLE pairs (left_id INTEGER, right_id INTEGER, PRIMARY KEY (left_id, right_id));
      CREATE TABLE profiles (user_id INTEGER PRIMARY KEY REFERENCES users(id));
    `,
    'postgres',
  );

  it('finds single-column integer primary keys', () => {
    expect(getIntegerIdColumn(table(parsed.tables, 'users'))?.name).toBe('id');
    expect(getIntegerIdColumn(table(parsed.tables, 'events'))?.name).toBe('id');
  });

  it('ignores UUID, composite, and foreign-key primary keys', () => {
    expect(getIntegerIdColumn(table(parsed.tables, 'accounts'))).toBeUndefined();
    expect(getIntegerIdColumn(table(parsed.tables, 'pairs'))).toBeUndefined();
    expect(getIntegerIdColumn(table(parsed.tables, 'profiles'))).toBeUndefined();
  });
});
