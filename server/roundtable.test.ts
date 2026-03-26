import { describe, expect, it, vi, beforeEach } from "vitest";

// ==================== 测试 AI 提供商配置 ====================
describe("PROVIDER_DEFAULTS", () => {
  it("should have all required providers", async () => {
    const { PROVIDER_DEFAULTS } = await import("./aiProviders");
    const expectedProviders = ["doubao", "kimi", "deepseek", "qwen", "ernie", "gpt", "claude", "gemini", "minimax", "zhipu", "custom"];
    for (const provider of expectedProviders) {
      expect(PROVIDER_DEFAULTS).toHaveProperty(provider);
      expect(PROVIDER_DEFAULTS[provider]).toHaveProperty("apiBase");
      expect(PROVIDER_DEFAULTS[provider]).toHaveProperty("defaultModel");
      expect(PROVIDER_DEFAULTS[provider]).toHaveProperty("label");
    }
  });

  it("should have valid API base URLs for main providers", async () => {
    const { PROVIDER_DEFAULTS } = await import("./aiProviders");
    expect(PROVIDER_DEFAULTS.deepseek.apiBase).toBe("https://api.deepseek.com/v1");
    expect(PROVIDER_DEFAULTS.kimi.apiBase).toBe("https://api.moonshot.cn/v1");
    expect(PROVIDER_DEFAULTS.gpt.apiBase).toBe("https://api.openai.com/v1");
    expect(PROVIDER_DEFAULTS.gemini.apiBase).toBe("https://generativelanguage.googleapis.com/v1beta/openai");
    expect(PROVIDER_DEFAULTS.minimax.apiBase).toBe("https://api.minimaxi.com/v1");
    expect(PROVIDER_DEFAULTS.zhipu.apiBase).toBe("https://open.bigmodel.cn/api/paas/v4/");
  });
});

// ==================== 测试辩论 System Prompt 构建 ====================
describe("Debate System Prompt", () => {
  it("should use custom system prompt if provided", () => {
    const customPrompt = "你是一个哲学家";
    const result = buildDebaterSystemPromptTest(customPrompt, "A", "AI会取代人类工作", 0);
    expect(result).toBe(customPrompt);
  });

  it("should generate default prompt for side A", () => {
    const result = buildDebaterSystemPromptTest(null, "A", "AI会取代人类工作", 0);
    expect(result).toContain("正方");
    expect(result).toContain("支持");
    expect(result).toContain("AI会取代人类工作");
  });

  it("should generate default prompt for side B", () => {
    const result = buildDebaterSystemPromptTest(null, "B", "AI会取代人类工作", 2);
    expect(result).toContain("反方");
    expect(result).toContain("反对");
    expect(result).toContain("第3轮");
  });
});

// ==================== 测试消息历史构建 ====================
describe("Message History Builder", () => {
  it("should append user message at the end", () => {
    const history = [
      { role: "user" as const, content: "你好", aiName: undefined },
      { role: "assistant" as const, content: "你好！", aiName: "DeepSeek" },
    ];
    const result = buildMessageHistoryTest(history, "新问题", "DeepSeek");
    expect(result[result.length - 1]).toEqual({ role: "user", content: "新问题" });
  });

  it("should keep current AI's own previous replies as assistant messages", () => {
    const history = [
      { role: "assistant" as const, content: "我的回答", aiName: "Kimi" },
    ];
    const result = buildMessageHistoryTest(history, "继续", "Kimi");
    expect(result[0]).toEqual({ role: "assistant", content: "我的回答" });
  });

  it("should rewrite other AI replies as transcript context instead of assistant role", () => {
    const history = [
      { role: "assistant" as const, content: "我的回答", aiName: "Kimi" },
    ];
    const result = buildMessageHistoryTest(history, "继续", "DeepSeek");
    expect(result[0]).toEqual({
      role: "user",
      content: "以下是圆桌中其他 AI 的发言记录，不是你说的话：\n[Kimi] 我的回答",
    });
  });

  it("should handle empty history", () => {
    const result = buildMessageHistoryTest([], "第一个问题", "DeepSeek");
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({ role: "user", content: "第一个问题" });
  });
});

describe("Chat System Prompt Builder", () => {
  it("should include roundtable guardrails and current ai identity", () => {
    const result = buildChatSystemPromptTest(null, "DeepSeek", [
      { role: "assistant" as const, content: "你好", aiName: "智谱清言" },
    ]);
    expect(result).toContain("多 AI 圆桌对话");
    expect(result).toContain("「DeepSeek」");
    expect(result).toContain("智谱清言");
    expect(result).toContain("只能看到当前上下文里传入的聊天文本记录");
  });

  it("should append custom prompt at the end", () => {
    const result = buildChatSystemPromptTest("说话简短一点", "DeepSeek", []);
    expect(result).toContain("附加人设要求");
    expect(result).toContain("说话简短一点");
  });
});

// ==================== 测试 tRPC 路由 ====================
describe("session router", () => {
  it("should create session with correct defaults", async () => {
    const { appRouter } = await import("./routers");
    // Mock DB calls
    const mockCtx = createMockContext();
    const caller = appRouter.createCaller(mockCtx);

    // Just verify the router is accessible and has the expected procedures
    expect(typeof caller.session.list).toBe("function");
    expect(typeof caller.session.create).toBe("function");
    expect(typeof caller.session.delete).toBe("function");
  });
});

describe("workbench router", () => {
  it("should expose shared workspace settings procedures", async () => {
    const { appRouter } = await import("./routers");
    const mockCtx = createMockContext();
    const caller = appRouter.createCaller(mockCtx);

    expect(typeof caller.workbench.get).toBe("function");
    expect(typeof caller.workbench.update).toBe("function");
  });
});

describe("aiConfig router", () => {
  it("should have all required procedures", async () => {
    const { appRouter } = await import("./routers");
    const mockCtx = createMockContext();
    const caller = appRouter.createCaller(mockCtx);

    expect(typeof caller.aiConfig.list).toBe("function");
    expect(typeof caller.aiConfig.create).toBe("function");
    expect(typeof caller.aiConfig.update).toBe("function");
    expect(typeof caller.aiConfig.delete).toBe("function");
  });
});

// ==================== 辅助函数（从 chatStream.ts 提取逻辑用于测试） ====================

function buildDebaterSystemPromptTest(
  customPrompt: string | null | undefined,
  side: "A" | "B",
  topic: string,
  round: number
): string {
  if (customPrompt) return customPrompt;

  const sideLabel = side === "A" ? "正方" : "反方";
  const stance = side === "A" ? "支持" : "反对";

  return `你是一位辩论高手，在本次辩论中担任${sideLabel}，你的立场是${stance}以下观点：「${topic}」。

规则：
1. 你必须坚持自己的立场，不能动摇
2. 针对对方的论点进行有力反驳
3. 提供具体的论据和例子支持自己的观点
4. 语言简洁有力，每次发言控制在200字以内
5. 当前是第${round + 1}轮辩论，请根据辩论进展调整策略`;
}

function buildMessageHistoryTest(
  history: Array<{ role: "user" | "assistant"; content: string; aiName?: string }>,
  currentUserMessage: string,
  currentAiName: string
) {
  const messages: Array<{ role: "user" | "assistant"; content: string }> = [];

  for (const msg of history) {
    if (msg.role === "assistant") {
      const speakerName = msg.aiName?.trim() || "其他 AI";
      if (speakerName === currentAiName) {
        messages.push({ role: "assistant", content: msg.content });
      } else {
        messages.push({
          role: "user",
          content: `以下是圆桌中其他 AI 的发言记录，不是你说的话：\n[${speakerName}] ${msg.content}`,
        });
      }
    } else {
      messages.push({ role: msg.role, content: msg.content });
    }
  }

  messages.push({ role: "user", content: currentUserMessage });
  return messages;
}

function buildChatSystemPromptTest(
  customPrompt: string | null | undefined,
  currentAiName: string,
  history: Array<{ role: "user" | "assistant"; content: string; aiName?: string }>
) {
  const otherAiNames = Array.from(
    new Set(
      history
        .filter(
          (msg) =>
            msg.role === "assistant" &&
            typeof msg.aiName === "string" &&
            msg.aiName.trim() &&
            msg.aiName.trim() !== currentAiName
        )
        .map((msg) => msg.aiName!.trim())
    )
  );

  const basePrompt = [
    `你正在参加一个多 AI 圆桌对话，你当前代表的发言者是「${currentAiName}」。`,
    "你会看到用户消息、你自己先前的回复，以及其他 AI 的发言记录。",
    "被明确标记为其他 AI 的内容，表示系统传入给你的文本记录，不是你的自述。",
    "不要编造系统机制、模型厂商关系、训练来源、是否共用大脑、是否独立开发等元信息。",
    "如果用户问你能否看到其他 AI，请准确回答：你只能看到当前上下文里传入的聊天文本记录，看不到其他模型的内部状态、真实屏幕或后台实现。",
    "如果用户问当前有几位参与者，只根据当前可见记录回答，不要凭空猜测或扩展人数。",
    "如果你在更早的历史里说过与当前可见记录冲突的话，以当前可见记录为准，直接纠正，不要硬拗。",
    "优先直接回应用户问题；如果合适，可以点名回应其他 AI 的具体观点。",
  ];

  if (otherAiNames.length > 0) {
    basePrompt.push(`当前上下文中可见的其他 AI 发言者有：${otherAiNames.join("、")}。`);
  }

  if (customPrompt?.trim()) {
    basePrompt.push(`附加人设要求：\n${customPrompt.trim()}`);
  }

  return basePrompt.join("\n\n");
}

function createMockContext() {
  return {
    user: {
      id: 1,
      openId: "test-user",
      email: "test@example.com",
      name: "Test User",
      loginMethod: "manus",
      role: "user" as const,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as any,
    res: { clearCookie: vi.fn() } as any,
  };
}

type ChatRouteMocks = {
  authenticateRequest: ReturnType<typeof vi.fn>;
  createMessage: ReturnType<typeof vi.fn>;
  deleteMessage: ReturnType<typeof vi.fn>;
  getAiConfigByIdForUser: ReturnType<typeof vi.fn>;
  getMessagesBySessionId: ReturnType<typeof vi.fn>;
  getSessionByIdForUser: ReturnType<typeof vi.fn>;
  getWorkspaceSettingsByUserId: ReturnType<typeof vi.fn>;
  streamAiResponse: ReturnType<typeof vi.fn>;
  updateMessage: ReturnType<typeof vi.fn>;
  updateSession: ReturnType<typeof vi.fn>;
};

function createChatRouteResponse() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    setHeader: vi.fn(),
    flushHeaders: vi.fn(),
    write: vi.fn(),
    end: vi.fn(),
  } as any;
}

async function loadChatRoutes() {
  vi.resetModules();

  const mocks: ChatRouteMocks = {
    authenticateRequest: vi.fn(),
    createMessage: vi.fn(),
    deleteMessage: vi.fn(),
    getAiConfigByIdForUser: vi.fn(),
    getMessagesBySessionId: vi.fn(),
    getSessionByIdForUser: vi.fn(),
    getWorkspaceSettingsByUserId: vi.fn(),
    streamAiResponse: vi.fn(),
    updateMessage: vi.fn(),
    updateSession: vi.fn(),
  };

  mocks.getWorkspaceSettingsByUserId.mockResolvedValue({
    userId: 1,
    contextRounds: 5,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  vi.doMock("./_core/sdk", () => ({
    sdk: {
      authenticateRequest: mocks.authenticateRequest,
    },
  }));

  vi.doMock("./db", () => ({
    createMessage: mocks.createMessage,
    deleteMessage: mocks.deleteMessage,
    getAiConfigByIdForUser: mocks.getAiConfigByIdForUser,
    getMessagesBySessionId: mocks.getMessagesBySessionId,
    getSessionByIdForUser: mocks.getSessionByIdForUser,
    getWorkspaceSettingsByUserId: mocks.getWorkspaceSettingsByUserId,
    updateMessage: mocks.updateMessage,
    updateSession: mocks.updateSession,
  }));

  vi.doMock("./aiProviders", async () => {
    const actual = await vi.importActual<typeof import("./aiProviders")>("./aiProviders");
    return {
      ...actual,
      streamAiResponse: mocks.streamAiResponse,
    };
  });

  const { registerChatRoutes } = await import("./chatStream");
  const app = { post: vi.fn() } as any;
  registerChatRoutes(app);

  return { app, mocks };
}

function getRegisteredRoute(app: { post: ReturnType<typeof vi.fn> }, path: string) {
  const call = app.post.mock.calls.find(([registeredPath]) => registeredPath === path);
  if (!call) {
    throw new Error(`Route not registered: ${path}`);
  }
  return call[1] as (req: any, res: any) => Promise<void>;
}

describe("chat stream routes", () => {
  it("rejects access to a session owned by another user before touching AI config", async () => {
    const { app, mocks } = await loadChatRoutes();
    const handler = getRegisteredRoute(app, "/api/chat/stream");

    mocks.authenticateRequest.mockResolvedValue({
      id: 1,
      openId: "user-1",
      email: "user1@example.com",
      name: "User 1",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    });
    mocks.getSessionByIdForUser.mockResolvedValue(null);

    const res = createChatRouteResponse();
    await handler(
      {
        body: { sessionId: 42, aiConfigId: 7, userMessage: "hello" },
      },
      res
    );

    expect(res.status).toHaveBeenCalledWith(404);
    expect(mocks.getAiConfigByIdForUser).not.toHaveBeenCalled();
    expect(mocks.createMessage).not.toHaveBeenCalled();
  });

  it("accepts save-only compatibility calls without starting a stream", async () => {
    const { app, mocks } = await loadChatRoutes();
    const handler = getRegisteredRoute(app, "/api/chat/stream");

    mocks.authenticateRequest.mockResolvedValue({
      id: 1,
      openId: "user-1",
      email: "user1@example.com",
      name: "User 1",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    });
    mocks.getSessionByIdForUser.mockResolvedValue({
      id: 42,
      userId: 1,
      title: "新对话",
    });

    const res = createChatRouteResponse();
    await handler(
      {
        body: {
          sessionId: 42,
          aiConfigId: -1,
          userMessage: "saved elsewhere",
          saveUserOnly: true,
        },
      },
      res
    );

    expect(res.status).toHaveBeenCalledWith(204);
    expect(res.end).toHaveBeenCalled();
    expect(mocks.getAiConfigByIdForUser).not.toHaveBeenCalled();
    expect(mocks.createMessage).not.toHaveBeenCalled();
  });

  it("streams a normal chat response and persists the final message", async () => {
    const { app, mocks } = await loadChatRoutes();
    const handler = getRegisteredRoute(app, "/api/chat/stream");

    mocks.authenticateRequest.mockResolvedValue({
      id: 1,
      openId: "user-1",
      email: "user1@example.com",
      name: "User 1",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    });
    mocks.getSessionByIdForUser.mockResolvedValue({
      id: 42,
      userId: 1,
      title: "新对话",
    });
    mocks.getAiConfigByIdForUser.mockResolvedValue({
      id: 7,
      userId: 1,
      name: "DeepSeek",
      provider: "deepseek",
      model: "deepseek-chat",
      apiKey: "test-key",
      apiBase: "https://api.deepseek.com/v1",
      systemPrompt: null,
      avatar: null,
      color: null,
    });
    mocks.createMessage.mockResolvedValue(99);
    mocks.streamAiResponse.mockImplementation(async function* () {
      yield "hello";
      yield " world";
    });

    const res = createChatRouteResponse();
    await handler(
      {
        body: {
          sessionId: 42,
          aiConfigId: 7,
          userMessage: "hello world",
          messageHistory: [],
        },
      },
      res
    );

    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "text/event-stream");
    expect(res.write).toHaveBeenCalledWith(expect.stringContaining('"type":"chunk"'));
    expect(res.write).toHaveBeenCalledWith(expect.stringContaining('"type":"done"'));
    expect(mocks.createMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 42,
        role: "assistant",
        aiConfigId: 7,
        aiName: "DeepSeek",
      })
    );
    expect(mocks.updateMessage).toHaveBeenCalledWith(99, { content: "hello world" });
  });

  it("passes roundtable-aware system prompt and transcript-style history to the model", async () => {
    const { app, mocks } = await loadChatRoutes();
    const handler = getRegisteredRoute(app, "/api/chat/stream");

    mocks.authenticateRequest.mockResolvedValue({
      id: 1,
      openId: "user-1",
      email: "user1@example.com",
      name: "User 1",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    });
    mocks.getSessionByIdForUser.mockResolvedValue({
      id: 42,
      userId: 1,
      title: "新对话",
    });
    mocks.getAiConfigByIdForUser.mockResolvedValue({
      id: 7,
      userId: 1,
      name: "DeepSeek",
      provider: "deepseek",
      model: "deepseek-chat",
      apiKey: "test-key",
      apiBase: "https://api.deepseek.com/v1",
      systemPrompt: "回答时务实一点",
      avatar: null,
      color: null,
    });
    mocks.createMessage.mockResolvedValue(99);
    mocks.streamAiResponse.mockImplementation(async function* () {
      yield "ok";
    });

    const res = createChatRouteResponse();
    await handler(
      {
        body: {
          sessionId: 42,
          aiConfigId: 7,
          userMessage: "你们能看到彼此吗？",
          messageHistory: [
            { role: "user", content: "大家好" },
            { role: "assistant", content: "你好，我是智谱。", aiName: "智谱清言" },
            { role: "assistant", content: "你好，我是 DeepSeek。", aiName: "DeepSeek" },
          ],
          historyIncludesCurrentTurn: false,
        },
      },
      res
    );

    expect(mocks.streamAiResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        systemPrompt: expect.stringContaining("多 AI 圆桌对话"),
      }),
      [
        { role: "user", content: "大家好" },
        {
          role: "user",
          content: "以下是圆桌中其他 AI 的发言记录，不是你说的话：\n[智谱清言] 你好，我是智谱。",
        },
        { role: "assistant", content: "你好，我是 DeepSeek。" },
        { role: "user", content: "你们能看到彼此吗？" },
      ]
    );

    const providerConfig = mocks.streamAiResponse.mock.calls[0]?.[0];
    expect(providerConfig.systemPrompt).toContain("当前上下文中可见的其他 AI 发言者有：智谱清言。");
    expect(providerConfig.systemPrompt).toContain("回答时务实一点");
  });

  it("trims chat context by recent user rounds from workspace settings", async () => {
    const { app, mocks } = await loadChatRoutes();
    const handler = getRegisteredRoute(app, "/api/chat/stream");

    mocks.authenticateRequest.mockResolvedValue({
      id: 1,
      openId: "user-1",
      email: "user1@example.com",
      name: "User 1",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    });
    mocks.getSessionByIdForUser.mockResolvedValue({
      id: 42,
      userId: 1,
      title: "新对话",
    });
    mocks.getAiConfigByIdForUser.mockResolvedValue({
      id: 7,
      userId: 1,
      name: "DeepSeek",
      provider: "deepseek",
      model: "deepseek-chat",
      apiKey: "test-key",
      apiBase: "https://api.deepseek.com/v1",
      systemPrompt: null,
      avatar: null,
      color: null,
    });
    mocks.getWorkspaceSettingsByUserId.mockResolvedValue({
      userId: 1,
      contextRounds: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mocks.createMessage.mockResolvedValue(99);
    mocks.streamAiResponse.mockImplementation(async function* () {
      yield "ok";
    });

    await handler(
      {
        body: {
          sessionId: 42,
          aiConfigId: 7,
          userMessage: "第3轮问题",
          messageHistory: [
            { role: "user", content: "第1轮问题" },
            { role: "assistant", content: "第1轮回答", aiName: "DeepSeek" },
            { role: "user", content: "第2轮问题" },
            { role: "assistant", content: "第2轮回答", aiName: "DeepSeek" },
          ],
        },
      },
      createChatRouteResponse()
    );

    expect(mocks.streamAiResponse).toHaveBeenCalledWith(
      expect.anything(),
      [
        { role: "user", content: "第2轮问题" },
        { role: "assistant", content: "第2轮回答" },
        { role: "user", content: "第3轮问题" },
      ],
      expect.anything()
    );
  });

  it("uses provider label instead of decorative display name for model identity", async () => {
    const { app, mocks } = await loadChatRoutes();
    const handler = getRegisteredRoute(app, "/api/chat/stream");

    mocks.authenticateRequest.mockResolvedValue({
      id: 1,
      openId: "user-1",
      email: "user1@example.com",
      name: "User 1",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    });
    mocks.getSessionByIdForUser.mockResolvedValue({
      id: 42,
      userId: 1,
      title: "新对话",
    });
    mocks.getAiConfigByIdForUser.mockResolvedValue({
      id: 7,
      userId: 1,
      name: "DeepSeek 策略手",
      provider: "deepseek",
      model: "deepseek-chat",
      apiKey: "test-key",
      apiBase: "https://api.deepseek.com/v1",
      systemPrompt: null,
      avatar: null,
      color: null,
    });
    mocks.createMessage.mockResolvedValue(99);
    mocks.streamAiResponse.mockImplementation(async function* () {
      yield "ok";
    });

    const res = createChatRouteResponse();
    await handler(
      {
        body: {
          sessionId: 42,
          aiConfigId: 7,
          userMessage: "你好",
          messageHistory: [],
        },
      },
      res
    );

    const providerConfig = mocks.streamAiResponse.mock.calls[0]?.[0];
    expect(providerConfig.systemPrompt).toContain("「DeepSeek」");
    expect(providerConfig.systemPrompt).not.toContain("「DeepSeek 策略手」");
  });

  it("rejects debate setup with AI configs owned by another user", async () => {
    const { app, mocks } = await loadChatRoutes();
    const handler = getRegisteredRoute(app, "/api/debate/configure");

    mocks.authenticateRequest.mockResolvedValue({
      id: 1,
      openId: "user-1",
      email: "user1@example.com",
      name: "User 1",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    });
    mocks.getSessionByIdForUser.mockResolvedValue({
      id: 42,
      userId: 1,
      title: "新对话",
    });
    mocks.getAiConfigByIdForUser.mockResolvedValueOnce(null);

    const res = createChatRouteResponse();
    await handler(
      {
        body: {
          sessionId: 42,
          debaterAId: 7,
          debaterBId: 8,
          topic: "AI 会取代人类工作",
          rounds: 10,
        },
      },
      res
    );

    expect(res.status).toHaveBeenCalledWith(404);
    expect(mocks.updateSession).not.toHaveBeenCalled();
  });

  it("persists optional third debate role on configure", async () => {
    const { app, mocks } = await loadChatRoutes();
    const handler = getRegisteredRoute(app, "/api/debate/configure");

    mocks.authenticateRequest.mockResolvedValue({
      id: 1,
      openId: "user-1",
      email: "user1@example.com",
      name: "User 1",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    });
    mocks.getSessionByIdForUser.mockResolvedValue({
      id: 42,
      userId: 1,
      title: "新对话",
    });
    mocks.getAiConfigByIdForUser
      .mockResolvedValueOnce({ id: 7, userId: 1 })
      .mockResolvedValueOnce({ id: 8, userId: 1 })
      .mockResolvedValueOnce({ id: 9, userId: 1 });

    const res = createChatRouteResponse();
    await handler(
      {
        body: {
          sessionId: 42,
          debaterAId: 7,
          debaterBId: 8,
          debaterCId: 9,
          debaterCRole: "gap_finder",
          topic: "AI 会取代人类工作",
          rounds: 10,
        },
      },
      res
    );

    expect(mocks.updateSession).toHaveBeenCalledWith(
      42,
      expect.objectContaining({
        debaterAId: 7,
        debaterBId: 8,
        debaterCId: 9,
        debaterCRole: "gap_finder",
      })
    );
  });

  it("prepares debate teams before the real stream starts", async () => {
    const { app, mocks } = await loadChatRoutes();
    const handler = getRegisteredRoute(app, "/api/debate/prepare");

    mocks.authenticateRequest.mockResolvedValue({
      id: 1,
      openId: "user-1",
      email: "user1@example.com",
      name: "User 1",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    });
    mocks.getSessionByIdForUser.mockResolvedValue({
      id: 42,
      userId: 1,
      mode: "debate",
      title: "擂台：AI 会取代人类工作",
      participantIds: JSON.stringify([7, 8]),
      debaterAId: null,
      debaterBId: null,
      debateTopic: "AI 会取代人类工作",
      debateRounds: 6,
      currentRound: 0,
      debateStatus: "idle",
    });
    mocks.getAiConfigByIdForUser
      .mockResolvedValueOnce({
        id: 7,
        userId: 1,
        name: "DeepSeek",
        provider: "deepseek",
        model: "deepseek-chat",
        apiKey: "test-key",
        apiBase: "https://api.deepseek.com/v1",
        systemPrompt: null,
        avatar: null,
        color: "#10B981",
      })
      .mockResolvedValueOnce({
        id: 8,
        userId: 1,
        name: "智谱清言",
        provider: "zhipu",
        model: "glm-5",
        apiKey: "test-key",
        apiBase: "https://open.bigmodel.cn/api/paas/v4/",
        systemPrompt: null,
        avatar: null,
        color: "#3B82F6",
      });
    mocks.getMessagesBySessionId.mockResolvedValue([]);
    mocks.streamAiResponse
      .mockImplementationOnce(async function* () {
        yield "SIDE: A\nREASON: 我更愿意支持这个命题。";
      })
      .mockImplementationOnce(async function* () {
        yield "SIDE: B\nREASON: 我更愿意反驳这个命题。";
      });

    const res = createChatRouteResponse();
    await handler({ body: { sessionId: 42 } }, res);

    expect(mocks.createMessage).toHaveBeenCalledTimes(2);
    expect(mocks.updateSession).toHaveBeenCalledWith(
      42,
      expect.objectContaining({
        debaterAId: 7,
        debaterBId: 8,
      })
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        ready: true,
        assignmentSource: "generated",
        teams: {
          A: [expect.objectContaining({ id: 7, name: "DeepSeek" })],
          B: [expect.objectContaining({ id: 8, name: "智谱清言" })],
        },
      })
    );
  });

  it("reuses prepared teams without asking AIs to choose again", async () => {
    const { app, mocks } = await loadChatRoutes();
    const handler = getRegisteredRoute(app, "/api/debate/prepare");

    mocks.authenticateRequest.mockResolvedValue({
      id: 1,
      openId: "user-1",
      email: "user1@example.com",
      name: "User 1",
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    });
    mocks.getSessionByIdForUser.mockResolvedValue({
      id: 42,
      userId: 1,
      mode: "debate",
      title: "擂台：AI 会取代人类工作",
      participantIds: JSON.stringify([7, 8]),
      debaterAId: 7,
      debaterBId: 8,
      debateTopic: "AI 会取代人类工作",
      debateRounds: 6,
      currentRound: 0,
      debateStatus: "idle",
    });
    mocks.getAiConfigByIdForUser
      .mockResolvedValueOnce({
        id: 7,
        userId: 1,
        name: "DeepSeek",
        provider: "deepseek",
        model: "deepseek-chat",
        apiKey: "test-key",
        apiBase: "https://api.deepseek.com/v1",
        systemPrompt: null,
        avatar: null,
        color: "#10B981",
      })
      .mockResolvedValueOnce({
        id: 8,
        userId: 1,
        name: "智谱清言",
        provider: "zhipu",
        model: "glm-5",
        apiKey: "test-key",
        apiBase: "https://open.bigmodel.cn/api/paas/v4/",
        systemPrompt: null,
        avatar: null,
        color: "#3B82F6",
      });
    mocks.getMessagesBySessionId.mockResolvedValue([
      {
        id: 100,
        sessionId: 42,
        role: "assistant",
        content: "我选择站在正方。因为我更愿意支持这个命题。",
        aiConfigId: 7,
        aiName: "DeepSeek",
        aiAvatar: null,
        aiColor: "#10B981",
        debateSide: "A",
        roundNumber: 0,
        createdAt: new Date(),
      },
      {
        id: 101,
        sessionId: 42,
        role: "assistant",
        content: "我选择站在反方。因为我更愿意反驳这个命题。",
        aiConfigId: 8,
        aiName: "智谱清言",
        aiAvatar: null,
        aiColor: "#3B82F6",
        debateSide: "B",
        roundNumber: 0,
        createdAt: new Date(),
      },
    ]);

    const res = createChatRouteResponse();
    await handler({ body: { sessionId: 42 } }, res);

    expect(mocks.streamAiResponse).not.toHaveBeenCalled();
    expect(mocks.createMessage).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        assignmentSource: "restored",
      })
    );
  });
});
