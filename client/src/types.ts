export interface AiConfig {
  id: number;
  userId: number;
  name: string;
  provider: string;
  model: string;
  apiKey: string;
  apiBase?: string | null;
  systemPrompt?: string | null;
  avatar?: string | null;
  color?: string | null;
  enabled: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProviderInfo {
  label: string;
  emoji: string;
  color: string;
  defaultModel: string;
  apiBase: string;
  logoUrl?: string | null;
  brandLogoUrl?: string | null;
  brandWidthRatio?: number;
  logoFallback?: string;
}

export type DebateThirdRole = "gap_finder" | "judge" | "summarizer";

export interface WorkbenchSettings {
  contextRounds: number;
}

export interface DebateThirdSeatConfig {
  aiId: number | null;
  role: DebateThirdRole;
}

export const DEFAULT_CONTEXT_ROUNDS = 5;

export const DEBATE_ROLE_OPTIONS: Array<{
  value: DebateThirdRole;
  label: string;
  description: string;
}> = [
  {
    value: "gap_finder",
    label: "补缺官",
    description: "盯遗漏角度、抓漏洞、补盲点。",
  },
  {
    value: "judge",
    label: "裁判官",
    description: "点评优劣并给阶段性判断。",
  },
  {
    value: "summarizer",
    label: "总结官",
    description: "收束争议点，提炼共识和分歧。",
  },
];

export interface Session {
  id: number;
  userId: number;
  title: string;
  mode: "chat" | "debate";
  participantIds: string | null;
  debaterAId?: number | null;
  debaterBId?: number | null;
  debaterCId?: number | null;
  debaterCRole?: DebateThirdRole | null;
  debateRounds: number | null;
  currentRound: number | null;
  debateStatus: "idle" | "running" | "paused" | "finished" | null;
  debateTopic?: string | null;
  contextRounds?: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Message {
  id: number;
  sessionId: number;
  role: "user" | "assistant";
  content: string;
  aiConfigId?: number | null;
  aiName?: string | null;
  aiAvatar?: string | null;
  aiColor?: string | null;
  debateSide?: "A" | "B" | "C" | null;
  roundNumber?: number | null;
  createdAt: Date;
}

export interface StreamChunk {
  type:
    | "chunk"
    | "done"
    | "error"
    | "round_start"
    | "round_done"
    | "debate_end"
    | "third_role_start"
    | "third_role_chunk"
    | "third_role_done"
    | "third_role_error";
  content?: string;
  msgId?: number;
  aiConfigId?: number;
  side?: "A" | "B" | "C";
  round?: number;
  aiName?: string;
  aiAvatar?: string;
  aiColor?: string;
  roleType?: DebateThirdRole;
  roleLabel?: string;
  error?: string;
  reason?: string;
  totalRounds?: number;
}

export interface StreamingMessage {
  id: number | null;
  aiConfigId: number;
  aiName: string;
  aiAvatar: string;
  aiColor: string;
  content: string;
  isStreaming: boolean;
  debateSide?: "A" | "B" | "C";
  roundNumber?: number;
}

export const PROVIDER_INFO: Record<string, ProviderInfo> = {
  doubao: {
    label: "豆包",
    emoji: "🫘",
    color: "#4F46E5",
    defaultModel: "doubao-pro-32k",
    apiBase: "https://ark.cn-beijing.volces.com/api/v3",
    logoUrl: "/provider-logos/doubao.png",
    logoFallback: "DB",
  },
  kimi: {
    label: "Kimi",
    emoji: "🌙",
    color: "#0891B2",
    defaultModel: "moonshot-v1-8k",
    apiBase: "https://api.moonshot.cn/v1",
    logoUrl: "/provider-logos/kimi.png",
    logoFallback: "KM",
  },
  deepseek: {
    label: "DeepSeek",
    emoji: "🔍",
    color: "#10B981",
    defaultModel: "deepseek-chat",
    apiBase: "https://api.deepseek.com/v1",
    logoUrl: "/provider-logos/deepseek.png",
    brandLogoUrl: "/provider-logos/deepseek.png",
    brandWidthRatio: 3.1,
    logoFallback: "DS",
  },
  qwen: {
    label: "通义千问",
    emoji: "🌊",
    color: "#F59E0B",
    defaultModel: "qwen-turbo",
    apiBase: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    logoUrl: "/provider-logos/qwen.png",
    brandLogoUrl: "/provider-logos/qwen-wordmark.png",
    brandWidthRatio: 2.9,
    logoFallback: "QW",
  },
  ernie: {
    label: "文心一言",
    emoji: "🎋",
    color: "#EF4444",
    defaultModel: "ernie-4.5-8k",
    apiBase: "https://qianfan.baidubce.com/v2",
    logoUrl: "/provider-logos/ernie.png",
    logoFallback: "WY",
  },
  gpt: {
    label: "ChatGPT",
    emoji: "🤖",
    color: "#22C55E",
    defaultModel: "gpt-4o-mini",
    apiBase: "https://api.openai.com/v1",
    logoUrl: "/provider-logos/openai.png",
    brandLogoUrl: "/provider-logos/openai-wordmark.webp",
    brandWidthRatio: 3.1,
    logoFallback: "OA",
  },
  claude: {
    label: "Claude",
    emoji: "🧡",
    color: "#F97316",
    defaultModel: "claude-3-5-haiku-20241022",
    apiBase: "https://api.anthropic.com/v1",
    logoUrl: "/provider-logos/claude.png",
    logoFallback: "CL",
  },
  gemini: {
    label: "Gemini",
    emoji: "💎",
    color: "#8B5CF6",
    defaultModel: "gemini-2.0-flash",
    apiBase: "https://generativelanguage.googleapis.com/v1beta/openai",
    logoUrl: "/provider-logos/gemini.png",
    logoFallback: "GM",
  },
  minimax: {
    label: "MiniMax",
    emoji: "⚡",
    color: "#FF6B3D",
    defaultModel: "MiniMax-M2.5",
    apiBase: "https://api.minimaxi.com/v1",
    logoUrl: "/provider-logos/minimax.ico",
    brandLogoUrl: "/provider-logos/minimax.webp",
    brandWidthRatio: 3.1,
    logoFallback: "MM",
  },
  zhipu: {
    label: "智谱清言",
    emoji: "🧠",
    color: "#2563EB",
    defaultModel: "glm-5",
    apiBase: "https://open.bigmodel.cn/api/paas/v4/",
    logoUrl: "/provider-logos/zhipu.png",
    brandLogoUrl: "/provider-logos/zhipu-wordmark.png",
    brandWidthRatio: 3.1,
    logoFallback: "ZP",
  },
  custom: {
    label: "自定义",
    emoji: "⚙️",
    color: "#6B7280",
    defaultModel: "",
    apiBase: "",
    logoFallback: "CG",
  },
};
