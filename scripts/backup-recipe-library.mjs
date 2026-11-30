import nextEnv from '@next/env';import {Pool} from 'pg';import{mkdir,writeFile}from'node:fs/promises';
nextEnv.loadEnvConfig(process.cwd());
const url=process.env.DATABASE_URL||'postgresql://mealprep:mealprep_local@127.0.0.1:54329/mealprep';
const db=new Pool({connectionString:url,max:1});
const recipes=(await db.query('SELECT * FROM recipes ORDER BY id')).rows;
const snapshot={createdAt:new Date().toISOString(),recipes,kits:(await db.query('SELECT * FROM meal_kits')).rows,cycles:(await db.query('SELECT * FROM kitchen_menu_cycles')).rows};
await mkdir('.local/backups',{recursive:true});const file='.local/backups/library-before-reset-'+Date.now()+'.json';await writeFile(file,JSON.stringify(snapshot,null,2));
console.log(JSON.stringify({databaseHost:new URL(url).hostname,recipeCount:recipes.length,backup:file}));await db.end();
