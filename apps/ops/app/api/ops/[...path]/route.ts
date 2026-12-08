import { NextRequest } from "next/server";

const allowed = new Set(["me", "accounts"]);
async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (!path.length || !allowed.has(path[0]) || (path[0] === "me" && path.length !== 1) || (path[0] === "accounts" && path.length > 3)) return Response.json({ error: { message: "Not found" } }, { status: 404 });
  const origin = process.env.API_BASE_URL?.trim();
  if (!origin) return Response.json({ error: { message: "Reporting API is not configured." } }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  const target = new URL(`/api/ops/${path.map(encodeURIComponent).join("/")}`, origin);
  target.search = request.nextUrl.search;
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return Response.json({ error: { message: "Authentication required." } }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  try {
    const upstream = await fetch(target, { method: request.method, headers: { Authorization: authorization, "Content-Type": request.headers.get("content-type") ?? "application/json", Accept: "application/json" }, body, cache: "no-store" });
    return new Response(upstream.body, { status: upstream.status, headers: { "Content-Type": upstream.headers.get("content-type") ?? "application/json", "Cache-Control": "private, no-store" } });
  } catch { return Response.json({ error: { message: "Reporting API is unavailable." } }, { status: 503, headers: { "Cache-Control": "private, no-store" } }); }
}
export { proxy as GET, proxy as PATCH };
