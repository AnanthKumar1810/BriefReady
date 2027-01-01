import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";
import { version } from "../../../../package.json";
vi.mock("next/server", () => ({ connection: async () => {} }));
afterEach(() => vi.unstubAllEnvs());
it("reports the runtime provider and revision without credentials", async () => {
  vi.stubEnv("AI_PROVIDER", "gemini");
  vi.stubEnv("GEMINI_API_KEY", "fake-key");
  vi.stubEnv("GEMINI_MODEL", "configured-model");
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "revision");
  const response = await GET();
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    status: "ok",
    mode: "gemini",
    model: "configured-model",
    version,
    revision: "revision",
  });
  vi.stubEnv("GEMINI_API_KEY", "");
  expect(await (await GET()).json()).toMatchObject({ mode: "manual", model: null });
});
