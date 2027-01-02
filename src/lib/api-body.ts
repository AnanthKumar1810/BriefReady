const limit = 32 * 1024;
export function exceedsRequestLimit(body: string) {
  return new TextEncoder().encode(body).byteLength > limit;
}

export function response(body: object, status = 200, headers?: Record<string, string>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function fallback(status: number, code: string, error: string, headers?: Record<string, string>) {
  return response({ fallbackToManual: true, code, error }, status, headers);
}

export async function readPayload(request: Request) {
  let payload: unknown;
  try {
    const tooLarge = () =>
      response({ code: "BODY_TOO_LARGE", error: "Shorten your message to fit within 32 KB and try again." }, 413);
    if (Number(request.headers.get("content-length")) > limit) return tooLarge();
    const reader = request.body?.getReader();
    if (!reader) return response({ error: "Send a JSON message." }, 400);
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    let text = "";
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > limit) {
        void reader.cancel().catch(() => {});
        return tooLarge();
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    payload = JSON.parse(text + decoder.decode());
  } catch {
    return response({ code: "INVALID_JSON", error: "Send a valid JSON message." }, 400);
  }

  return { payload };
}
