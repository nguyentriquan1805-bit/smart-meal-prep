import { Pool } from 'pg';
import { createHash } from 'node:crypto';
const db=new Pool({connectionString:'postgresql://mealprep:mealprep_local@127.0.0.1:54329/mealprep',max:1});
try{
 const result=await db.query("SELECT (SELECT jsonb_agg(s ORDER BY s.day,s.ingredient_id) FROM inventory_stock s) stock,(SELECT count(*) FROM orders) orders,(SELECT jsonb_agg(w ORDER BY w.user_id) FROM personalization_wallets w) wallets");
 console.log(createHash('sha256').update(JSON.stringify(result.rows[0])).digest('hex'));
}finally{await db.end();}
