import { afterEach, describe, expect, it, vi } from "vitest";
import { streamAiResponse } from "./aiProviders";

function createSseStream(lines: string[]) {
  const encoder = new TextEncoder();
  const payload = lines.map(line => `${line}\n`).join("");

  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
}

describe("streamAiResponse MiniMax compatibility", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("enables reasoning_split and only yields newly appended content", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      body: createSseStream([
        'data: {"choices":[{"delta":{"reasoning_details":"先思考","content":"你好"}}]}',
        'data: {"choices":[{"delta":{"reasoning_details":"先思考\\n再补充","content":"你好，世界"}}]}',
        "data: [DONE]",
      ]),
    });

    vi.stubGlobal("fetch", fetchMock);

    const chunks: string[] = [];
    for await (const chunk of streamAiResponse(
      {
        provider: "minimax",
        model: "MiniMax-M2.5",
        apiKey: "test-key",
        apiBase: "https://api.minimaxi.com/v1",
      },
      [{ role: "user", content: "你好" }]
    )) {
      chunks.push(chunk);
    }

    expect(chunks).toEqual(["你好", "，世界"]);

    const request = fetchMock.mock.calls[0]?.[1];
    expect(request).toBeDefined();

    const body = JSON.parse(String(request.body)) as Record<string, unknown>;
    expect(body.reasoning_split).toBe(true);
    expect(body.stream).toBe(true);
  });
});
