import { NextResponse } from "next/server";
import { buildOpenApi } from "@/lib/api/openapi";

/** GET /api/v1/openapi.json — OpenAPI document generated from the route Zod schemas. */
export async function GET() {
  return NextResponse.json(buildOpenApi());
}
