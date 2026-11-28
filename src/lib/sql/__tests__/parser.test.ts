import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../examples';
import { parseSchema } from '../parser';

describe('parseSchema', () => {
  it('parses the PostgreSQL example', () => {
    const result = parseSchema(EXAMPLES.postgres.ddl, 'postgres');
    expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(result.tables.map((table) => table.name)).toEqual([
      'users',
      'categories',
      'products',
      'orders',
      'order_items',
      'reviews',
    ]);

    const users = result.tables.find((table) => table.name === 'users')!;
    expect(users.primaryKey).toEqual(['id']);
    expect(users.columns.find((column) => column.name === 'id')?.autoIncrement).toBe(true);
    expect(users.columns.find((column) => column.name === 'email')?.unique).toBe(true);

    const products = result.tables.find((table) => table.name === 'products')!;
    const categoryFk = products.foreignKeys.find((fk) => fk.columns.includes('category_id'));
    expect(categoryFk?.refTable).toBe('categories');
    expect(categoryFk?.refColumns).toEqual(['id']);

    const orders = result.tables.find((table) => table.name === 'orders')!;
    const status = orders.columns.find((column) => column.name === 'status')!;
    expect(status.type.category).toBe('enum');
    expect(status.type.enumValues).toContain('delivered');

    const orderItems = result.tables.find((table) => table.name === 'order_items')!;
    expect(
      orderItems.uniques.some(
        (unique) => unique.columns.join(',') === 'order_id,product_id',
      ),
    ).toBe(true);
  });

  it('parses the MySQL example', () => {
    const result = parseSchema(EXAMPLES.mysql.ddl, 'mysql');
    expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(result.tables).toHaveLength(6);

    const users = result.tables.find((table) => table.name === 'users')!;
    expect(users.columns.find((column) => column.name === 'id')?.autoIncrement).toBe(true);
    expect(users.columns.find((column) => column.name === 'is_active')?.type.category).toBe(
      'boolean',
    );
    expect(users.uniques.some((unique) => unique.columns.join(',') === 'email')).toBe(true);

    const orders = result.tables.find((table) => table.name === 'orders')!;
    expect(orders.columns.find((column) => column.name === 'status')?.type.enumValues).toEqual([
      'pending',
      'paid',
      'shipped',
      'delivered',
      'cancelled',
    ]);
    expect(orders.foreignKeys[0].refTable).toBe('users');

    const products = result.tables.find((table) => table.name === 'products')!;
    expect(products.foreignKeys[0].refTable).toBe('categories');
  });

  it('parses the SQLite example', () => {
    const result = parseSchema(EXAMPLES.sqlite.ddl, 'sqlite');
    expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(result.tables).toHaveLength(6);

    const users = result.tables.find((table) => table.name === 'users')!;
    expect(users.primaryKey).toEqual(['id']);
    expect(users.columns.find((column) => column.name === 'id')?.autoIncrement).toBe(true);

    const products = result.tables.find((table) => table.name === 'products')!;
    expect(products.foreignKeys[0].refTable).toBe('categories');
    expect(products.foreignKeys[0].refColumns).toEqual(['id']);
  });

  it('applies foreign keys added with ALTER TABLE', () => {
    const ddl = `
      CREATE TABLE users (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL
      );
      CREATE TABLE posts (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        title TEXT
      );
      ALTER TABLE posts
        ADD CONSTRAINT fk_posts_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
    `;
    const result = parseSchema(ddl, 'sqlite');
    const posts = result.tables.find((table) => table.name === 'posts')!;
    expect(posts.foreignKeys).toHaveLength(1);
    expect(posts.foreignKeys[0].refTable).toBe('users');
    expect(posts.foreignKeys[0].refColumns).toEqual(['id']);
    expect(posts.foreignKeys[0].onDelete).toBe('CASCADE');
  });

  it('captures inline references on ALTER TABLE ADD COLUMN', () => {
    const ddl = `
      CREATE TABLE users (id INTEGER PRIMARY KEY);
      CREATE TABLE posts (id INTEGER PRIMARY KEY);
      ALTER TABLE posts ADD COLUMN user_id INTEGER REFERENCES users(id);
    `;
    const result = parseSchema(ddl, 'sqlite');
    const posts = result.tables.find((table) => table.name === 'posts')!;
    expect(posts.columns.some((column) => column.name === 'user_id')).toBe(true);
    const foreignKey = posts.foreignKeys.find((fk) => fk.columns.includes('user_id'));
    expect(foreignKey?.refTable).toBe('users');
    expect(foreignKey?.refColumns).toEqual(['id']);
  });

  it('supports schema-qualified and quoted identifiers', () => {
    const ddl = `
      CREATE TABLE "app"."User" (
        "id" uuid PRIMARY KEY,
        "email" text UNIQUE
      );
      CREATE TABLE "Post" (
        "id" int PRIMARY KEY,
        "user_id" uuid REFERENCES "app"."User"("id")
      );
    `;
    const result = parseSchema(ddl, 'postgres');
    const user = result.tables.find((table) => table.name === 'User')!;
    const post = result.tables.find((table) => table.name === 'Post')!;
    expect(user.schema).toBe('app');
    expect(post.foreignKeys[0].refTable).toBe('User');
    expect(post.foreignKeys[0].refSchema).toBe('app');
  });

  it('ignores unrelated statements and reports skipped ones', () => {
    const ddl = `
      CREATE TABLE things (id INTEGER PRIMARY KEY, label TEXT);
      CREATE INDEX idx_things_label ON things(label);
      INSERT INTO things VALUES (1, 'existing');
    `;
    const result = parseSchema(ddl, 'sqlite');
    expect(result.tables).toHaveLength(1);
    expect(result.skippedStatements).toBe(2);
  });
});
