import { connection } from "next/server";

// The deployment now live, so an open tab can tell it's running an older
// version (see VersionWatch). Nothing private: the id is also in the
// address of every code file (?dpl=).
export async function GET() {
  await connection();
  return Response.json(
    { id: process.env.VERCEL_DEPLOYMENT_ID ?? null },
    { headers: { "cache-control": "no-store, max-age=0" } },
  );
}
