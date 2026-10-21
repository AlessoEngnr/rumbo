import { db } from '@/lib/supabase';
export const dynamic = 'force-dynamic';

export async function GET() {
  const { data, error } = await db.from('familia_carrera').select('id, nombre');
  if (error) return Response.json({ ok: false, error }, { status: 500 });
  return Response.json({ ok: true, familias: data.length, data });
}