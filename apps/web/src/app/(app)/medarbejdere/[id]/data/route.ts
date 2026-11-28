import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * GDPR: all data about the employee as a JSON file. The database decides who
 * may (the employee themselves, or employees.manage).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAppContext();
  if (!ctx) return new NextResponse(null, { status: 401 });
  const id = z.guid().safeParse((await params).id);
  if (!id.success) return new NextResponse(null, { status: 404 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("employee_data_export", { p_employee_id: id.data });
  if (error || !data)
    return new NextResponse(null, { status: error?.code === "42501" ? 403 : 404 });
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="turnus-data-${id.data}.json"`,
      "cache-control": "no-store",
    },
  });
}
