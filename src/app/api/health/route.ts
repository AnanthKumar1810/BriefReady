import { connection } from "next/server";
import { getDraftConfig } from "@/lib/draft-extraction";
import { version } from "../../../../package.json";

export async function GET() {
  await connection();
  const config = getDraftConfig();
  return Response.json(
    {
      status: "ok",
      mode: config?.provider ?? "manual",
      model: config?.model ?? null,
      version,
      revision: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA ?? null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
