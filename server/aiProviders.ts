/**
 * 多模型 AI 接入层
 * 统一使用 OpenAI 兼容接口（大多数国内厂商都支持）
 * 对于不兼容的厂商，提供特殊处理
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiProviderConfig {
  provider: string;
  model: string;
  apiKey: string;
  apiBase?: string | null;
  systemPrompt?: string | null;
}

interface StreamAiResponseOptions {
  signal?: AbortSignal;
}

function shouldUseMockProvider(config: AiProviderConfig) {
  return process.env.NODE_ENV !== "production" && !config.apiKey.trim();
}

async function* streamMockResponse(
  config: AiProviderConfig,
  messages: ChatMessage[]
): AsyncGenerator<string> {
  const lastUserMessage =
    [...messages].reverse().find(message => message.role === "user")?.content ??
    "你好";
  const speaker = config.model || config.provider || "AI";
  const mockResponse = [
    `这是 ${speaker} 的本地开发模拟回复。`,
    `我已经收到你的内容：${lastUserMessage}`,
    "当前环境没有接入真实模型，所以这里返回的是可预览交互用的假数据。",
  ].join("\n\n");

  for (let index = 0; index < mockResponse.length; index += 18) {
    yield mockResponse.slice(index, index + 18);
  }
}

// 各厂商的默认 API Base URL 和模型
export const PROVIDER_DEFAULTS: Record<
  string,
  {
    apiBase: string;
    defaultModel: string;
    label: string;
    emoji: string;
    color: string;
    logoUrl?: string;
  }
> = {
  doubao: {
    apiBase: "https://ark.cn-beijing.volces.com/api/v3",
    defaultModel: "doubao-pro-32k",
    label: "豆包",
    emoji: "🫘",
    color: "#4F46E5",
    logoUrl: "/provider-logos/doubao.png",
  },
  kimi: {
    apiBase: "https://api.moonshot.cn/v1",
    defaultModel: "moonshot-v1-8k",
    label: "Kimi",
    emoji: "🌙",
    color: "#0EA5E9",
    logoUrl: "/provider-logos/kimi.png",
  },
  deepseek: {
    apiBase: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    label: "DeepSeek",
    emoji: "🔍",
    color: "#10B981",
    logoUrl: "/provider-logos/deepseek.png",
  },
  qwen: {
    apiBase: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-turbo",
    label: "通义千问",
    emoji: "🌊",
    color: "#F59E0B",
    logoUrl: "/provider-logos/qwen.png",
  },
  ernie: {
    apiBase: "https://qianfan.baidubce.com/v2",
    defaultModel: "ernie-4.5-8k",
    label: "文心一言",
    emoji: "🎋",
    color: "#EF4444",
    logoUrl: "/provider-logos/ernie.png",
  },
  gpt: {
    apiBase: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    label: "ChatGPT",
    emoji: "🤖",
    color: "#6366F1",
    logoUrl: "/provider-logos/openai.png",
  },
  claude: {
    apiBase: "https://api.anthropic.com/v1",
    defaultModel: "claude-3-5-haiku-20241022",
    label: "Claude",
    emoji: "🧡",
    color: "#F97316",
    logoUrl: "/provider-logos/claude.png",
  },
  gemini: {
    apiBase: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.0-flash",
    label: "Gemini",
    emoji: "💎",
    color: "#8B5CF6",
    logoUrl: "/provider-logos/gemini.png",
  },
  minimax: {
    apiBase: "https://api.minimaxi.com/v1",
    defaultModel: "MiniMax-M2.5",
    label: "MiniMax",
    emoji: "⚡",
    color: "#FF6B3D",
    logoUrl: "/provider-logos/minimax.ico",
  },
  zhipu: {
    apiBase: "https://open.bigmodel.cn/api/paas/v4/",
    defaultModel: "glm-5",
    label: "智谱清言",
    emoji: "🧠",
    color: "#2563EB",
    logoUrl: "/provider-logos/zhipu.png",
  },
  custom: {
    apiBase: "",
    defaultModel: "",
    label: "自定义",
    emoji: "⚙️",
    color: "#6B7280",
  },
};

/**
 * 流式调用 AI，返回 AsyncGenerator
 */
export async function* streamAiResponse(
  config: AiProviderConfig,
  messages: ChatMessage[],
  options: StreamAiResponseOptions = {}
): AsyncGenerator<string> {
  if (shouldUseMockProvider(config)) {
    yield* streamMockResponse(config, messages);
    return;
  }

  const defaults = PROVIDER_DEFAULTS[config.provider] || PROVIDER_DEFAULTS.custom;
  const apiBase = config.apiBase || defaults.apiBase;
  const apiKey = config.apiKey?.trim();
  const model = config.model?.trim();
  const isMiniMax = config.provider === "minimax";

  if (!apiBase) {
    throw new Error(`Provider ${config.provider} requires an API Base URL`);
  }
  if (!apiKey) {
    throw new Error(`Provider ${config.provider} requires an API key`);
  }
  if (!model) {
    throw new Error(`Provider ${config.provider} requires a model`);
  }

  // 构建消息列表，如果有 system prompt 则插入到最前面
  const fullMessages: ChatMessage[] = [];
  if (config.systemPrompt) {
    fullMessages.push({ role: "system", content: config.systemPrompt });
  }
  fullMessages.push(...messages);

  // Claude 使用 Anthropic 原生 API
  if (config.provider === "claude") {
    yield* streamClaudeResponse(config, fullMessages, apiBase, options);
    return;
  }

  // 其他厂商使用 OpenAI 兼容接口
  const response = await fetch(`${apiBase}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal: options.signal,
    body: JSON.stringify({
      model,
      messages: fullMessages,
      stream: true,
      max_tokens: 2048,
      ...(isMiniMax ? { reasoning_split: true } : {}),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`API Error ${response.status}: ${errorText}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";
  let minimaxContentBuffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed === "data: [DONE]") continue;
      if (!trimmed.startsWith("data: ")) continue;

      try {
        const json = JSON.parse(trimmed.slice(6));
        const delta = json.choices?.[0]?.delta?.content;
        if (!delta) continue;

        if (isMiniMax) {
          if (
            typeof minimaxContentBuffer === "string" &&
            delta.startsWith(minimaxContentBuffer)
          ) {
            const nextChunk = delta.slice(minimaxContentBuffer.length);
            minimaxContentBuffer = delta;
            if (nextChunk) {
              yield nextChunk;
            }
            continue;
          }

          minimaxContentBuffer += delta;
        }

        yield delta;
      } catch {
        // 忽略解析错误
      }
    }
  }
}

/**
 * Claude 原生 API 流式调用
 */
async function* streamClaudeResponse(
  config: AiProviderConfig,
  messages: ChatMessage[],
  apiBase: string,
  options: StreamAiResponseOptions = {}
): AsyncGenerator<string> {
  const apiKey = config.apiKey.trim();
  const model = config.model.trim();
  const systemMsg = messages.find((m) => m.role === "system");
  const chatMessages = messages.filter((m) => m.role !== "system");

  const body: Record<string, unknown> = {
    model,
    max_tokens: 2048,
    messages: chatMessages,
    stream: true,
  };
  if (systemMsg) {
    body.system = systemMsg.content;
  }

  const response = await fetch(`${apiBase}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    signal: options.signal,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Claude API Error ${response.status}: ${errorText}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data: ")) continue;

      try {
        const json = JSON.parse(trimmed.slice(6));
        if (json.type === "content_block_delta" && json.delta?.type === "text_delta") {
          yield json.delta.text;
        }
      } catch {
        // 忽略解析错误
      }
    }
  }
}

/**
 * 非流式调用（用于辩论模式的内部接力）
 */
export async function callAi(
  config: AiProviderConfig,
  messages: ChatMessage[]
): Promise<string> {
  let result = "";
  for await (const chunk of streamAiResponse(config, messages)) {
    result += chunk;
  }
  return result;
}
