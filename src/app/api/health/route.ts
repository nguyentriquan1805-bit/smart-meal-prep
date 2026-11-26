import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
export const dynamic='force-dynamic';
export async function GET(){
 try{
  const result=await pool.query("SELECT (SELECT count(*) FROM migrations)::integer migrations,(SELECT revision FROM inventory_state WHERE id=1) revision");
  if(result.rows[0].migrations<18)throw new Error('migration');
  return NextResponse.json({service:'smart-meal-prep',ready:true,migrations:result.rows[0].migrations});
 }catch{return NextResponse.json({service:'smart-meal-prep',ready:false,error:'Database hoặc migration chưa sẵn sàng. Chạy CHAY-LOCAL để kiểm tra.'},{status:503});}
}
