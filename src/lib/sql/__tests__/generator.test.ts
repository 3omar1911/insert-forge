import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../examples';
import { generateInserts } from '../generator';
import { parseSchema } from '../parser';
import type { GenerationResult } from '../types';

const postgresCounts = {
  users: 5,
  categories: 3,
  products: 8,
  orders: 10,
  order_items: 15,
  reviews: 6,
};

function table(result: GenerationResult, name: string) {
  return result.tables.find((candidate) => candidate.name === name)!;
}

function generateExample(
  dialect: 'postgres' | 'mysql' | 'sqlite',
  overrides: Partial<Parameters<typeof generateInserts>[1]> = {},
) {
  const parsed = parseSchema(EXAMPLES[dialect].ddl, dialect);
  const counts =
    dialect === 'postgres'
      ? postgresCounts
      : { users: 4, categories: 2, products: 5, orders: 6, order_items: 8, reviews: 3 };
  return generateInserts(parsed.tables, {
    dialect,
    counts,
    batchSize: 3,
    nullChance: 0,
    includeAutoIncrement: true,
    transaction: true,
    seed: 42,
    ...overrides,
  });
}

describe('generateInserts', () => {
  it('generates FK-correct PostgreSQL inserts in dependency order', () => {
    const result = generateExample('postgres');
    const users = table(result, 'users');
    const categories = table(result, 'categories');
    const products = table(result, 'products');
    const orders = table(result, 'orders');
    const orderItems = table(result, 'order_items');
    const reviews = table(result, 'reviews');

    expect(result.stats.rows).toBe(47);
    expect(result.stats.tables).toBe(6);
    expect(users.rows).toHaveLength(5);
    expect(orders.rows).toHaveLength(10);

    const userIds = new Set(users.rows.map((row) => row.id));
    const categoryIds = new Set(categories.rows.map((row) => row.id));
    const productIds = new Set(products.rows.map((row) => row.id));
    const orderIds = new Set(orders.rows.map((row) => row.id));

    for (const row of orders.rows) {
      expect(userIds.has(row.user_id)).toBe(true);
      expect(['pending', 'paid', 'shipped', 'delivered', 'cancelled']).toContain(row.status);
    }
    for (const row of products.rows) {
      expect(categoryIds.has(row.category_id)).toBe(true);
      expect(typeof row.metadata).toBe('object');
    }
    for (const row of orderItems.rows) {
      expect(orderIds.has(row.order_id)).toBe(true);
      expect(productIds.has(row.product_id)).toBe(true);
    }
    for (const row of reviews.rows) {
      expect(productIds.has(row.product_id)).toBe(true);
      expect(userIds.has(row.user_id)).toBe(true);
    }

    const pairs = new Set(orderItems.rows.map((row) => `${row.order_id}|${row.product_id}`));
    expect(pairs.size).toBe(orderItems.rows.length);

    expect(new Set(users.rows.map((row) => row.email)).size).toBe(users.rows.length);
    expect(new Set(products.rows.map((row) => row.sku)).size).toBe(products.rows.length);

    expect(result.order.indexOf('users')).toBeLessThan(result.order.indexOf('orders'));
    expect(result.order.indexOf('categories')).toBeLessThan(result.order.indexOf('products'));
    expect(result.order.indexOf('orders')).toBeLessThan(result.order.indexOf('order_items'));
    expect(result.order.indexOf('products')).toBeLessThan(result.order.indexOf('order_items'));

    expect(result.sql).toContain('BEGIN;');
    expect(result.sql).toContain('COMMIT;');
    expect(result.sql).toContain('INSERT INTO "users"');
    expect(result.sql).toContain('INSERT INTO "order_items"');
    expect(result.stats.statements).toBe(17);
  });

  it('uses MySQL quoting and MySQL literal syntax', () => {
    const result = generateExample('mysql');
    const users = table(result, 'users');

    expect(result.sql).toContain('START TRANSACTION;');
    expect(result.sql).toContain('COMMIT;');
    expect(result.sql).toContain('INSERT INTO `users` (`id`');
    expect(result.sql).not.toContain('BEGIN;');
    expect(typeof users.rows[0].is_active).toBe('boolean');
    expect(users.rows.every((row) => typeof row.email === 'string')).toBe(true);

    const orders = table(result, 'orders');
    for (const row of orders.rows) {
      expect(['pending', 'paid', 'shipped', 'delivered', 'cancelled']).toContain(row.status);
    }
  });

  it('uses SQLite quoting and numeric booleans', () => {
    const result = generateExample('sqlite');
    const users = table(result, 'users');
    const products = table(result, 'products');

    expect(result.sql).toContain('BEGIN;');
    expect(result.sql).toContain('INSERT INTO "users" ("id"');
    expect([0, 1]).toContain(users.rows[0].is_active);
    expect(String(users.rows[0].created_at)).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/,
    );
    expect(typeof products.rows[0].metadata).toBe('string');
    expect(() => JSON.parse(String(products.rows[0].metadata))).not.toThrow();
  });

  it('can omit auto-increment IDs while keeping foreign keys consistent', () => {
    const result = generateExample('postgres', { includeAutoIncrement: false });
    const users = table(result, 'users');
    const orders = table(result, 'orders');

    expect(users.columns).not.toContain('id');
    expect(result.sql).not.toContain('INSERT INTO "users" ("id"');
    expect(result.warnings.join(' ')).toContain('Auto-increment columns are omitted');
    for (const row of orders.rows) {
      expect(typeof row.user_id).toBe('number');
      expect(row.user_id).toBeGreaterThanOrEqual(1);
      expect(row.user_id).toBeLessThanOrEqual(users.rows.length);
    }
  });

  it('is reproducible with the same seed and changes unique values with a new seed', () => {
    const first = generateExample('postgres', { seed: 5 });
    const second = generateExample('postgres', { seed: 5 });
    const different = generateExample('postgres', { seed: 6 });

    expect(first.sql).toBe(second.sql);
    expect(first.sql).not.toBe(different.sql);

    const firstEmails = table(first, 'users').rows.map((row) => row.email);
    const differentEmails = table(different, 'users').rows.map((row) => row.email);
    expect(firstEmails).not.toEqual(differentEmails);
  });

  it('handles self-referencing foreign keys', () => {
    const ddl = `
      CREATE TABLE employees (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        manager_id INTEGER REFERENCES employees(id)
      );
    `;
    const parsed = parseSchema(ddl, 'sqlite');
    const result = generateInserts(parsed.tables, {
      dialect: 'sqlite',
      counts: { employees: 6 },
      batchSize: 10,
      nullChance: 0,
      includeAutoIncrement: true,
      transaction: false,
      seed: 7,
    });
    const employees = table(result, 'employees');
    const ids = new Set(employees.rows.map((row) => row.id));
    for (const row of employees.rows) {
      expect(row.manager_id === null || ids.has(row.manager_id)).toBe(true);
    }
    expect(ids.size).toBe(6);
  });

  it('keeps composite primary keys made of foreign keys unique', () => {
    const ddl = `
      CREATE TABLE tenants (id INTEGER PRIMARY KEY);
      CREATE TABLE users (id INTEGER PRIMARY KEY);
      CREATE TABLE memberships (
        tenant_id INTEGER NOT NULL REFERENCES tenants(id),
        user_id INTEGER NOT NULL REFERENCES users(id),
        role TEXT,
        PRIMARY KEY (tenant_id, user_id)
      );
    `;
    const parsed = parseSchema(ddl, 'sqlite');
    const result = generateInserts(parsed.tables, {
      dialect: 'sqlite',
      counts: { tenants: 3, users: 3, memberships: 5 },
      batchSize: 20,
      nullChance: 0,
      includeAutoIncrement: true,
      transaction: false,
      seed: 11,
    });
    const memberships = table(result, 'memberships');
    const pairs = new Set(
      memberships.rows.map((row) => `${row.tenant_id}|${row.user_id}`),
    );
    expect(pairs.size).toBe(5);
    for (const row of memberships.rows) {
      expect([1, 2, 3]).toContain(row.tenant_id);
      expect([1, 2, 3]).toContain(row.user_id);
    }
  });

  it('warns about circular dependencies but still writes consistent values', () => {
    const ddl = `
      CREATE TABLE a (
        id INTEGER PRIMARY KEY,
        b_id INTEGER REFERENCES b(id)
      );
      CREATE TABLE b (
        id INTEGER PRIMARY KEY,
        a_id INTEGER REFERENCES a(id)
      );
    `;
    const parsed = parseSchema(ddl, 'sqlite');
    const result = generateInserts(parsed.tables, {
      dialect: 'sqlite',
      counts: { a: 3, b: 3 },
      batchSize: 10,
      nullChance: 0,
      includeAutoIncrement: true,
      transaction: false,
      seed: 3,
    });
    const a = table(result, 'a');
    const b = table(result, 'b');
    const bIds = new Set(b.rows.map((row) => row.id));
    const aIds = new Set(a.rows.map((row) => row.id));

    expect(result.warnings.join(' ')).toContain('Circular');
    for (const row of a.rows) {
      expect(row.b_id === null || bIds.has(row.b_id)).toBe(true);
    }
    for (const row of b.rows) {
      expect(row.a_id === null || aIds.has(row.a_id)).toBe(true);
    }
  });

  it('emits DEFAULT VALUES when a table has only generated columns', () => {
    const ddl = `
      CREATE TABLE counters (
        value INTEGER GENERATED ALWAYS AS (1) STORED
      );
    `;
    const parsed = parseSchema(ddl, 'sqlite');
    const result = generateInserts(parsed.tables, {
      dialect: 'sqlite',
      counts: { counters: 3 },
      batchSize: 10,
      nullChance: 0,
      includeAutoIncrement: true,
      transaction: false,
      seed: 5,
    });
    expect(result.sql).toContain('INSERT INTO "counters" DEFAULT VALUES;');
  });
});
