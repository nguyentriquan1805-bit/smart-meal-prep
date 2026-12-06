// Read-only catalog export for the local audit. No customers, orders or credentials.
import nextEnv from '@next/env';
import { Client } from 'pg';
import { mkdir, writeFile } from 'node:fs/promises';
nextEnv.loadEnvConfig(process.cwd());
const destination = process.argv[2] || '.local/planner-audit-20261205';
await mkdir(destination, { recursive: true });
const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000, statement_timeout: 15000 });
try {
  await client.connect();
  await client.query('BEGIN READ ONLY');
  const snapshot = { capturedAt: new Date().toISOString() };
  for (const [key, sql] of Object.entries({
    recipes: 'SELECT * FROM recipes WHERE archived_at IS NULL',
    ingredients: 'SELECT * FROM ingredients WHERE archived_at IS NULL',
    packages: 'SELECT * FROM kitchen_weekly_packages',
    weeks: 'SELECT * FROM kitchen_weekly_selections',
    ingredientPrices: 'SELECT ingredient_id,cost_per_unit FROM ingredient_prices',
    costing: 'SELECT * FROM planner_recipe_costing',
  })) snapshot[key] = (await client.query(sql)).rows;
  await client.query('ROLLBACK');
  await writeFile(destination + '/catalog.json', JSON.stringify(snapshot, null, 2));
  console.log(JSON.stringify({ capturedAt: snapshot.capturedAt, recipes: snapshot.recipes.length, ingredients: snapshot.ingredients.length, packages: snapshot.packages.length }));
} catch (error) {
  console.error('Catalog unavailable:', error.code || error.message);
  process.exitCode = 1;
} finally { await client.end(); }
