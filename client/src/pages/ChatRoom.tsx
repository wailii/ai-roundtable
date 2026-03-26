import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { toast } from "sonner";
import {
  Settings,
  Plus,
  Send,
  Bot,
  Trash2,
  Swords,
  MessageSquare,
  ChevronRight,
  Loader2,
  Paperclip,
  Square,
  StopCircle,
  Upload,
  X,
} from "lucide-react";
import { Streamdown } from "streamdown";
import type {
  AiConfig,
  DebateThirdRole,
  DebateThirdSeatConfig,
  Message,
  StreamChunk,
  StreamingMessage,
} from "@/types";
import { PROVIDER_INFO } from "@/types";
import { cn } from "@/lib/utils";
import AiSelector from "@/components/AiSelector";
import DebateSetup, { type DebateStartConfig } from "@/components/DebateSetup";
import DebateView from "@/components/DebateView";
import BrandMark from "@/components/BrandMark";
import DarkWorkspace from "@/components/dark/DarkWorkspace";
import ProviderLogo from "@/components/ProviderLogo";
import RoundtableWorkspace from "@/components/workspace/RoundtableWorkspace";
import { useWorkbenchSettings } from "@/components/useWorkbenchSettings";
import { useAutosizeTextarea } from "@/hooks/useAutosizeTextarea";

type ReplyMode = "all" | "first";
type WorkspaceMode = "chat" | "debate";

type DebateRoleProfile = {
  name: string;
  avatar?: string | null;
  color?: string | null;
  provider?: string;
  role?: DebateThirdRole | null;
};

type SavedUserMessageResult = {
  msgId: number;
  aiName?: string | null;
  debateSide?: "A" | "B" | null;
  roundNumber?: number | null;
  consumedTurn?: boolean;
};

type PreparedDebateResult = {
  ok: true;
  ready: true;
  sessionId: number;
  topic: string;
  rounds: number;
  assignmentSource: "restored" | "generated";
  debateStatus: "idle";
  currentRound: number;
  teams: {
    A: Array<{ id: number }>;
    B: Array<{ id: number }>;
  };
};

type AttachedContext = {
  name: string;
  mime: string;
  size: number;
  text: string;
};

const ATTACHED_FILE_PATTERN =
  /\n\n<attached_file name="([^"]+)" mime="([^"]+)" size="(\d+)">\n([\s\S]*?)\n<\/attached_file>$/;
const MAX_ATTACHMENT_BYTES = 300 * 1024;
const MAX_ATTACHMENT_CHARS = 12000;
const DEBATE_THIRD_SEAT_STORAGE_KEY = "ai-roundtable:debate-third-seat";
const TEXT_FILE_EXTENSIONS = new Set([
  "c",
  "cpp",
  "css",
  "csv",
  "go",
  "html",
  "java",
  "js",
  "json",
  "jsx",
  "log",
  "md",
  "py",
  "rb",
  "rs",
  "sh",
  "sql",
  "svg",
  "ts",
  "tsx",
  "txt",
  "xml",
  "yaml",
  "yml",
]);

function getFileExtension(fileName: string) {
  return fileName.split(".").pop()?.toLowerCase() ?? "";
}

function isSupportedTextFile(file: File) {
  if (file.type.startsWith("text/")) return true;
  return TEXT_FILE_EXTENSIONS.has(getFileExtension(file.name));
}

function buildAugmentedUserMessage(
  userText: string,
  attachment: AttachedContext | null
) {
  const normalizedUserText = userText.trim();
  const baseText =
    normalizedUserText ||
    (attachment ? "请基于我上传的文件进行讨论，并指出关键发现。" : "");

  if (!attachment) {
    return baseText;
  }

  return `${baseText}\n\n<attached_file name="${encodeURIComponent(
    attachment.name
  )}" mime="${encodeURIComponent(attachment.mime)}" size="${
    attachment.size
  }">\n${attachment.text}\n</attached_file>`;
}

function normalizeParticipantSelection(
  selectedIds: number[],
  replyOrder: number[],
  enabledAis: AiConfig[]
) {
  const enabledIdSet = new Set(enabledAis.map(ai => ai.id));
  const normalized: number[] = [];

  const pushId = (id: number) => {
    if (!enabledIdSet.has(id) || normalized.includes(id)) {
      return;
    }
    normalized.push(id);
  };

  replyOrder.forEach(pushId);
  selectedIds.forEach(pushId);

  if (normalized.length > 0) {
    return normalized;
  }

  enabledAis.forEach(ai => pushId(ai.id));
  return normalized;
}

function parseAttachedContext(content: string) {
  const match = content.match(ATTACHED_FILE_PATTERN);
  if (!match) {
    return { visibleContent: content, attachment: null as AttachedContext | null };
  }

  const [, rawName, rawMime, rawSize, text] = match;
  const visibleContent = content.replace(ATTACHED_FILE_PATTERN, "").trim();

  return {
    visibleContent,
    attachment: {
      name: decodeURIComponent(rawName),
      mime: decodeURIComponent(rawMime),
      size: Number(rawSize),
      text,
    } satisfies AttachedContext,
  };
}

function readDebateThirdSeatStorage() {
  if (typeof window === "undefined") {
    return {} as Record<number, DebateThirdSeatConfig | null>;
  }

  try {
    const raw = window.localStorage.getItem(DEBATE_THIRD_SEAT_STORAGE_KEY);
    if (!raw) {
      return {} as Record<number, DebateThirdSeatConfig | null>;
    }
    const parsed = JSON.parse(raw) as Record<string, DebateThirdSeatConfig | null>;
    return Object.entries(parsed).reduce<Record<number, DebateThirdSeatConfig | null>>(
      (acc, [sessionId, config]) => {
        const numericId = Number.parseInt(sessionId, 10);
        if (!Number.isFinite(numericId)) return acc;
        acc[numericId] = config;
        return acc;
      },
      {}
    );
  } catch {
    return {} as Record<number, DebateThirdSeatConfig | null>;
  }
}

function readWorkspaceMode(location?: string): WorkspaceMode {
  const rawSearch =
    typeof window !== "undefined"
      ? window.location.search
      : location?.includes("?")
        ? location.slice(location.indexOf("?"))
        : "";
  const search = rawSearch.startsWith("?") ? rawSearch.slice(1) : rawSearch;
  return new URLSearchParams(search).get("mode") === "debate"
    ? "debate"
    : "chat";
}

function buildChatPath(
  mode: WorkspaceMode,
  sessionId?: number | null,
  dark = false
) {
  const basePath = sessionId
    ? `${dark ? "/dark/chat" : "/chat"}/${sessionId}`
    : dark
      ? "/dark/chat"
      : "/chat";
  return `${basePath}?mode=${mode}`;
}

function buildSettingsPath(mode: WorkspaceMode, dark = false) {
  const basePath = dark ? "/dark/settings" : "/settings";
  return `${basePath}?mode=${mode}`;
}

function parseSessionParticipantIds(session?: { participantIds?: string | null } | null) {
  if (!session?.participantIds) {
    return [];
  }

  try {
    const parsed = JSON.parse(session.participantIds) as number[];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is number => Number.isInteger(id))
      : [];
  } catch {
    return [];
  }
}

export default function ChatRoom() {
  const params = useParams<{ sessionId?: string }>();
  const [location, navigate] = useLocation();
  const isDarkRoute = location.startsWith("/dark");
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { settings } = useWorkbenchSettings({ enabled: isAuthenticated });

  const [currentSessionId, setCurrentSessionId] = useState<number | null>(
    params.sessionId ? parseInt(params.sessionId) : null
  );
  const [mode, setMode] = useState<WorkspaceMode>(() => readWorkspaceMode());
  const [input, setInput] = useState("");
  const [replyMode, setReplyMode] = useState<ReplyMode>("all");
  const [isSending, setIsSending] = useState(false);
  const [streamingMessages, setStreamingMessages] = useState<
    StreamingMessage[]
  >([]);
  const [attachedContext, setAttachedContext] = useState<AttachedContext | null>(
    null
  );
  const [isReadingAttachment, setIsReadingAttachment] = useState(false);
  const [pendingUserMessage, setPendingUserMessage] = useState<Message | null>(
    null
  );
  const [pendingUserMessageServerId, setPendingUserMessageServerId] = useState<
    number | null
  >(null);
  const [isDebating, setIsDebating] = useState(false);
  const [debateAbortController, setDebateAbortController] =
    useState<AbortController | null>(null);
  const [selectedAiIds, setSelectedAiIds] = useState<number[]>([]);
  const [replyOrder, setReplyOrder] = useState<number[]>([]);
  const [showAiSelector, setShowAiSelector] = useState(false);
  const [showDebateSetup, setShowDebateSetup] = useState(false);
  const [debateDraftThirdSeat, setDebateDraftThirdSeat] =
    useState<DebateThirdSeatConfig | null>(null);
  const [debateThirdSeatBySession, setDebateThirdSeatBySession] = useState<
    Record<number, DebateThirdSeatConfig | null>
  >(() => readDebateThirdSeatStorage());
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isAtBottom, setIsAtBottom] = useState(true);

  const chatMessagesRef = useRef<HTMLDivElement>(null);
  const chatTextareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllersRef = useRef<AbortController[]>([]);
  const stopChatReplyBatchRef = useRef(false);
  const debateRunIdRef = useRef(0);

  const utils = trpc.useUtils();

  const { data: sessions = [] } = trpc.session.list.useQuery(undefined, {
    enabled: isAuthenticated,
  });

  const { data: currentSession, refetch: refetchCurrentSession } =
    trpc.session.getById.useQuery(
      { id: currentSessionId! },
      { enabled: !!currentSessionId && isAuthenticated }
    );
  const activeSession =
    currentSessionId !== null && currentSession?.id === currentSessionId
      ? currentSession
      : null;

  const { data: dbMessages = [], refetch: refetchMessages } =
    trpc.session.getMessages.useQuery(
      { sessionId: currentSessionId! },
      { enabled: !!currentSessionId && isAuthenticated }
    );
  const activeDbMessages = activeSession ? dbMessages : [];
  const filteredSessions = sessions.filter(session => session.mode === mode);

  const { data: allAiConfigs = [] } = trpc.aiConfig.list.useQuery(undefined, {
    enabled: isAuthenticated,
  });

  const enabledAis = allAiConfigs.filter(a => a.enabled);
  const currentSessionThirdSeat =
    (activeSession?.debaterCId && activeSession?.debaterCRole
      ? {
          aiId: activeSession.debaterCId,
          role: activeSession.debaterCRole,
        }
      : null) ??
    (currentSessionId !== null
      ? debateThirdSeatBySession[currentSessionId] ?? null
      : null);
  const currentSessionContextRounds =
    typeof (activeSession as { contextRounds?: number | null } | null)
      ?.contextRounds === "number"
      ? (activeSession as { contextRounds?: number | null }).contextRounds!
      : settings.contextRounds;

  const createSessionMutation = trpc.session.create.useMutation({
    onSuccess: (data, variables) => {
      utils.session.list.invalidate();
      navigate(buildChatPath(variables.mode ?? "chat", data.id, isDarkRoute));
      setCurrentSessionId(data.id);
    },
  });

  const deleteSessionMutation = trpc.session.delete.useMutation({
    onSuccess: (_data, variables) => {
      utils.session.list.invalidate();
      if (currentSessionId === variables.id) {
        navigate(buildChatPath(mode, null, isDarkRoute));
        setCurrentSessionId(null);
        setPendingUserMessage(null);
        setPendingUserMessageServerId(null);
        setStreamingMessages([]);
        setIsSending(false);
      }
    },
  });

  const updateSessionMutation = trpc.session.update.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.session.list.invalidate(),
        currentSessionId
          ? utils.session.getById.invalidate({ id: currentSessionId })
          : Promise.resolve(),
      ]);
    },
    onError: err => toast.error(err.message),
  });

  useEffect(() => {
    const nextSessionId = params.sessionId
      ? Number.parseInt(params.sessionId, 10)
      : Number.NaN;
    setCurrentSessionId(Number.isFinite(nextSessionId) ? nextSessionId : null);
  }, [params.sessionId]);

  useEffect(() => {
    if (currentSessionId !== null) return;
    setMode(readWorkspaceMode(location));
  }, [currentSessionId, location]);

  useAutosizeTextarea(chatTextareaRef, input, {
    enabled: true,
    minHeight: mode === "debate" ? 92 : 72,
    maxHeight: mode === "debate" ? 220 : 180,
  });

  const scrollChatToBottom = (behavior: ScrollBehavior = "smooth") => {
    const container = chatMessagesRef.current;
    if (!container) return;

    container.scrollTo({
      top: container.scrollHeight,
      behavior,
    });
  };

  const handleChatScroll = () => {
    const container = chatMessagesRef.current;
    if (!container) return;

    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    setIsAtBottom(distanceFromBottom < 96);
  };

  useEffect(() => {
    if (mode !== "chat" || !currentSessionId || !isAtBottom) return;
    scrollChatToBottom(
      activeDbMessages.length === 0 && streamingMessages.length === 0
        ? "auto"
        : "smooth"
    );
  }, [
    currentSessionId,
    activeDbMessages,
    isAtBottom,
    mode,
    pendingUserMessage,
    streamingMessages,
  ]);

  useEffect(() => {
    setIsAtBottom(true);
  }, [currentSessionId]);

  // Sync selected AIs from session
  useEffect(() => {
    if (!currentSessionId || !activeSession) return;

    setMode(activeSession.mode);
    try {
      const ids = JSON.parse(activeSession.participantIds ?? "[]") as number[];
      setSelectedAiIds(ids);
      setReplyOrder(ids);
    } catch {
      setSelectedAiIds([]);
      setReplyOrder([]);
    }
  }, [activeSession, currentSessionId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      DEBATE_THIRD_SEAT_STORAGE_KEY,
      JSON.stringify(debateThirdSeatBySession)
    );
  }, [debateThirdSeatBySession]);

  useEffect(() => {
    if (!currentSessionId || !activeSession) return;
    const debaterCId = activeSession.debaterCId;
    const debaterCRole = activeSession.debaterCRole;

    if (debaterCId && debaterCRole && !debateThirdSeatBySession[currentSessionId]) {
      setDebateThirdSeatBySession(prev => ({
        ...prev,
        [currentSessionId]: {
          aiId: debaterCId,
          role: debaterCRole,
        },
      }));
    }
  }, [activeSession, currentSessionId, debateThirdSeatBySession]);

  useEffect(() => {
    if (!pendingUserMessageServerId) return;
    if (activeDbMessages.some(message => message.id === pendingUserMessageServerId)) {
      setPendingUserMessage(null);
      setPendingUserMessageServerId(null);
    }
  }, [activeDbMessages, pendingUserMessageServerId]);

  const resolveParticipantIds = () => {
    return normalizeParticipantSelection(selectedAiIds, replyOrder, enabledAis);
  };

  const resetComposer = () => {
    setInput("");
    setAttachedContext(null);
    setIsReadingAttachment(false);
  };

  const openDraftSession = (nextMode: "chat" | "debate" = "chat") => {
    stopChatReplyBatchRef.current = true;
    abortControllersRef.current.forEach(controller => controller.abort());
    debateAbortController?.abort();
    setCurrentSessionId(null);
    setMode(nextMode);
    setPendingUserMessage(null);
    setPendingUserMessageServerId(null);
    setStreamingMessages([]);
    setIsSending(false);
    setIsDebating(false);
    setShowDebateSetup(false);
    setDebateDraftThirdSeat(null);
    setIsAtBottom(true);
    resetComposer();
    navigate(buildChatPath(nextMode, null, isDarkRoute));
  };

  const switchWorkspaceMode = (nextMode: "chat" | "debate") => {
    if (nextMode === mode) {
      if (!activeSession || activeSession.mode === nextMode) {
        return;
      }
    }

    if (activeSession && activeSession.mode === nextMode) {
      setMode(nextMode);
      navigate(buildChatPath(nextMode, activeSession.id, isDarkRoute));
      return;
    }

    openDraftSession(nextMode);
  };

  const createPersistedSession = async (
    newMode: "chat" | "debate" = mode,
    title = "新对话"
  ): Promise<number | null> => {
    const participantIds = resolveParticipantIds();
    if (participantIds.length === 0) {
      toast.error("请先在 AI 配置中启用至少一个 AI");
      return null;
    }

    setMode(newMode);
    const result = await createSessionMutation.mutateAsync({
      title,
      mode: newMode,
      participantIds,
    });
    return result.id;
  };

  const stopReplyBatch = (options?: { silent?: boolean }) => {
    stopChatReplyBatchRef.current = true;
    abortControllersRef.current.forEach(controller => controller.abort());
    abortControllersRef.current = [];
    setStreamingMessages(prev =>
      prev.map(message => ({ ...message, isStreaming: false }))
    );

    if (!options?.silent) {
      toast.message("已停止本轮回复");
    }
  };

  const clearAttachedContext = () => {
    setAttachedContext(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handlePickAttachment = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!isSupportedTextFile(file)) {
      clearAttachedContext();
      toast.error("当前先只支持文本类文件，例如 txt、md、json、csv、代码文件");
      return;
    }

    if (file.size > MAX_ATTACHMENT_BYTES) {
      clearAttachedContext();
      toast.error("文件太大了，当前单文件上限 300KB");
      return;
    }

    setIsReadingAttachment(true);

    try {
      const text = await file.text();
      const normalized = text.trim();

      if (!normalized) {
        clearAttachedContext();
        toast.error("文件内容为空，无法作为讨论上下文");
        return;
      }

      const clippedText =
        normalized.length > MAX_ATTACHMENT_CHARS
          ? `${normalized.slice(0, MAX_ATTACHMENT_CHARS)}\n\n[文件内容已截断]`
          : normalized;

      setAttachedContext({
        name: file.name,
        mime: file.type || "text/plain",
        size: file.size,
        text: clippedText,
      });
      toast.success(`已附加 ${file.name}`);
    } catch {
      clearAttachedContext();
      toast.error("读取文件失败");
    } finally {
      setIsReadingAttachment(false);
    }
  };

  const handleSend = async () => {
    if (isSending) return;

    const participantIds = resolveParticipantIds();
    if (participantIds.length === 0) {
      toast.error("请先在 AI 配置中启用至少一个 AI");
      return;
    }

    const userText = input.trim();
    if (!userText && !attachedContext) return;

    const composedUserMessage = buildAugmentedUserMessage(userText, attachedContext);

    let sessionId = currentSessionId;
    if (!sessionId) {
      sessionId = await createPersistedSession("chat");
      if (!sessionId) return;
    }

    const aisToCall = participantIds
      .map(id => enabledAis.find(a => a.id === id))
      .filter(Boolean) as AiConfig[];
    const activeAisToCall =
      replyMode === "first" ? aisToCall.slice(0, 1) : aisToCall;

    if (activeAisToCall.length === 0) {
      toast.error("请先在 AI 配置中启用至少一个 AI");
      return;
    }

    const previousInput = input;
    const previousAttachment = attachedContext;
    stopChatReplyBatchRef.current = false;
    setIsSending(true);
    resetComposer();
    setIsAtBottom(true);

    try {
      const savedUserMessage = await saveUserMessage(sessionId, composedUserMessage);
      if (savedUserMessage.msgId) {
        setPendingUserMessage({
          id: savedUserMessage.msgId,
          sessionId,
          role: "user",
          content: composedUserMessage,
          aiName: savedUserMessage.aiName ?? null,
          debateSide: savedUserMessage.debateSide ?? null,
          roundNumber: savedUserMessage.roundNumber ?? null,
          createdAt: new Date(),
        });
        setPendingUserMessageServerId(savedUserMessage.msgId);
      }

      const turnHistory: Array<{
        role: "user" | "assistant";
        content: string;
        aiName?: string;
      }> =
        sessionId === currentSessionId
          ? activeDbMessages.map(m => ({
              role: m.role as "user" | "assistant",
              content: m.content,
              aiName: m.aiName ?? undefined,
            }))
          : [];

      turnHistory.push({
        role: "user",
        content: composedUserMessage,
      });

      const newStreamingMsgs: StreamingMessage[] = activeAisToCall.map(ai => ({
        id: null,
        aiConfigId: ai.id,
        aiName: ai.name,
        aiAvatar:
          PROVIDER_INFO[ai.provider]?.logoUrl ??
          ai.avatar ??
          PROVIDER_INFO[ai.provider]?.emoji ??
          "",
        aiColor: ai.color ?? PROVIDER_INFO[ai.provider]?.color ?? "#6B7280",
        content: "",
        isStreaming: true,
      }));

      setStreamingMessages(newStreamingMsgs);
      scrollChatToBottom("auto");

      abortControllersRef.current = [];

      for (let i = 0; i < activeAisToCall.length; i++) {
        const ai = activeAisToCall[i];
        const controller = new AbortController();
        abortControllersRef.current.push(controller);
        let assistantContent = "";

        const response = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            aiConfigId: ai.id,
            userMessage: composedUserMessage,
            messageHistory: turnHistory,
            historyIncludesCurrentTurn: true,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(await response.text());
        }

        const msgId = parseInt(response.headers.get("X-Message-Id") ?? "0");
        setStreamingMessages(prev =>
          prev.map((m, idx) => (idx === i ? { ...m, id: msgId } : m))
        );

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error("No response body");
        }

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            try {
              const chunk = JSON.parse(line.slice(6)) as StreamChunk;
              if (chunk.type === "chunk" && chunk.content) {
                assistantContent += chunk.content;
                setStreamingMessages(prev =>
                  prev.map((m, idx) =>
                    idx === i ? { ...m, content: m.content + chunk.content } : m
                  )
                );
              } else if (chunk.type === "done") {
                assistantContent = chunk.content ?? assistantContent;
                setStreamingMessages(prev =>
                  prev.map((m, idx) =>
                    idx === i ? { ...m, isStreaming: false } : m
                  )
                );
              }
            } catch {
              // ignore
            }
          }
        }

        if (assistantContent.trim()) {
          turnHistory.push({
            role: "assistant",
            content: assistantContent,
            aiName: ai.name,
          });
        }

        if (replyMode === "first" && assistantContent.trim()) {
          break;
        }

        if (stopChatReplyBatchRef.current) {
          break;
        }
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        if (stopChatReplyBatchRef.current) {
          setInput(current => current || previousInput);
          setAttachedContext(current => current ?? previousAttachment);
        }
      } else {
        toast.error(err instanceof Error ? err.message : "发送失败");
      }
    } finally {
      stopChatReplyBatchRef.current = false;
      abortControllersRef.current = [];
      await refetchMessages();
      setIsSending(false);
      setStreamingMessages([]);
    }
  };

  const handleDebateComposerSend = async () => {
    if (isSending) return;

    const userText = input.trim();
    if (!userText && !attachedContext) return;
    const debateParticipantIds = parseSessionParticipantIds(activeSession);

    if (
      !currentSessionId ||
      activeSession?.mode !== "debate" ||
      !activeSession?.debateTopic?.trim() ||
      debateParticipantIds.length < 2
    ) {
      toast.message("先确认参辩 AI 和辩题，再开始实时裁决。");
      setShowDebateSetup(true);
      return;
    }

    const composedUserMessage = buildAugmentedUserMessage(userText, attachedContext);
    const previousInput = input;
    const previousAttachment = attachedContext;
    const shouldContinueDebate =
      activeSession.mode === "debate" &&
      Boolean(activeSession.debateTopic?.trim()) &&
      debateParticipantIds.length >= 2;

    setIsSending(true);
    setIsAtBottom(true);
    resetComposer();

    try {
      if (isDebating) {
        debateAbortController?.abort();
      }

      const savedUserMessage = await saveUserMessage(
        currentSessionId,
        composedUserMessage
      );
      setPendingUserMessage({
        id: savedUserMessage.msgId,
        sessionId: currentSessionId,
        role: "user",
        content: composedUserMessage,
        aiName: savedUserMessage.aiName ?? null,
        debateSide: savedUserMessage.debateSide ?? null,
        roundNumber: savedUserMessage.roundNumber ?? null,
        createdAt: new Date(),
      });
      setPendingUserMessageServerId(savedUserMessage.msgId);
      await refetchMessages();
      scrollChatToBottom();

      if (shouldContinueDebate) {
        if (savedUserMessage.consumedTurn && savedUserMessage.debateSide) {
          toast.success(
            `已作为${
              savedUserMessage.debateSide === "A" ? "正方" : "反方"
            }补位，本轮将按你的发言继续推进。`
          );
        } else {
          toast.success(
            isDebating
              ? "已插入介入意见，正在基于你的输入继续推演。"
              : "已记录介入意见，正在继续推演。"
          );
        }
        void runDebateStream({ sessionId: currentSessionId });
      } else {
        toast.success("已记录介入意见。");
      }
    } catch (error) {
      setInput(current => current || previousInput);
      setAttachedContext(current => current ?? previousAttachment);
      toast.error(
        error instanceof Error ? error.message : "记录介入意见失败"
      );
    } finally {
      setIsSending(false);
    }
  };

  const saveUserMessage = async (
    sessionId: number,
    content: string
  ): Promise<SavedUserMessageResult> => {
    try {
      const response = await fetch("/api/chat/save-user-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, content }),
      });
      if (!response.ok) {
        throw new Error(await response.text());
      }
      const payload = (await response.json()) as SavedUserMessageResult;
      if (typeof payload.msgId !== "number") {
        throw new Error("保存用户消息失败");
      }
      return payload;
    } catch {
      throw new Error("保存用户消息失败");
    }
  };

  const runDebateStream = async ({ sessionId }: { sessionId: number }) => {
    const controller = new AbortController();
    const runId = debateRunIdRef.current + 1;
    debateRunIdRef.current = runId;
    setDebateAbortController(controller);
    setIsDebating(true);
    setStreamingMessages([]);

    try {
      const response = await fetch("/api/debate/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("No response body");
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let currentMsg: StreamingMessage | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const chunk = JSON.parse(line.slice(6)) as StreamChunk & {
              rolePreset?: DebateThirdSeatConfig["role"];
            };

            if (chunk.type === "round_start") {
              const side = chunk.side ?? "A";
              currentMsg = {
                id: null,
                aiConfigId: chunk.aiConfigId ?? 0,
                aiName: chunk.aiName ?? "AI",
                aiAvatar: chunk.aiAvatar ?? "🤖",
                aiColor: chunk.aiColor ?? "#6B7280",
                content: "",
                isStreaming: true,
                debateSide: side,
                roundNumber: chunk.round,
              };
              setStreamingMessages([currentMsg]);
            } else if (chunk.type === "chunk" && chunk.content && currentMsg) {
              const updated: StreamingMessage = {
                ...currentMsg,
                content: currentMsg.content + chunk.content,
              };
              currentMsg = updated;
              setStreamingMessages([updated]);
            } else if (chunk.type === "round_done") {
              setStreamingMessages([]);
              currentMsg = null;
              void refetchMessages();
              void refetchCurrentSession();
            } else if (chunk.type === "debate_end") {
              setIsDebating(false);
              setStreamingMessages([]);
              void refetchMessages();
              void refetchCurrentSession();
              if (chunk.reason === "waiting_for_user") {
                toast.message(
                  `暂无 AI 选择${
                    chunk.side === "A" ? "正方" : "反方"
                  }，轮到你从这一侧补位发言。`
                );
                chatTextareaRef.current?.focus();
              } else {
                toast.success(`擂台结束，共进行了 ${chunk.totalRounds} 个攻防回合`);
              }
            } else if (chunk.type === "error") {
              toast.error(chunk.error ?? "擂台出错了");
            }
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        toast.error(err instanceof Error ? err.message : "辩论出错了");
      }
    } finally {
      if (debateRunIdRef.current === runId) {
        setDebateAbortController(null);
        setIsDebating(false);
        setStreamingMessages([]);
      }
    }
  };

  const startDebate = async ({
    participantIds,
    topic,
    rounds,
  }: DebateStartConfig) => {
    let sessionId = currentSessionId;
    if (!sessionId || activeSession?.mode !== "debate") {
      sessionId = await createPersistedSession(
        "debate",
        `擂台：${topic.trim().slice(0, 20)}`
      );
      if (!sessionId) return;
    }

    setDebateDraftThirdSeat(null);
    setDebateThirdSeatBySession(prev => ({
      ...prev,
      [sessionId]: null,
    }));
    resetComposer();
    setIsDebating(true);
    setShowDebateSetup(false);
    toast.message("正在邀请 AI 站队…");

    try {
      const configureResponse = await fetch("/api/debate/configure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          participantIds,
          topic,
          rounds,
        }),
      });
      if (!configureResponse.ok) {
        throw new Error(await configureResponse.text());
      }

      const prepareResponse = await fetch("/api/debate/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      if (!prepareResponse.ok) {
        throw new Error(await prepareResponse.text());
      }
      const prepared = (await prepareResponse.json()) as PreparedDebateResult;

      await Promise.all([
        utils.session.list.invalidate(),
        utils.session.getById.invalidate({ id: sessionId }),
      ]);
      await Promise.all([refetchCurrentSession(), refetchMessages()]);
      setIsDebating(false);

      const teamSummary = `正方 ${prepared.teams.A.length} · 反方 ${prepared.teams.B.length}`;
      if (prepared.teams.A.length === 0 || prepared.teams.B.length === 0) {
        const emptySide = prepared.teams.A.length === 0 ? "正方" : "反方";
        toast.message(
          `站队完成：${teamSummary}。当前暂无 AI 选择${emptySide}，开打后轮到这一侧时由你补位。`
        );
      } else {
        toast.success(`站队完成：${teamSummary}。确认后点击“开始攻防”。`);
      }
    } catch (err) {
      setIsDebating(false);
      toast.error(err instanceof Error ? err.message : "辩论出错了");
    }
  };

  const beginPreparedDebate = () => {
    if (!currentSessionId) {
      toast.error("请先创建擂台");
      return;
    }
    toast.message("开始首轮攻防…");
    void runDebateStream({ sessionId: currentSessionId });
  };

  const stopDebate = () => {
    debateAbortController?.abort();
    setDebateAbortController(null);
    setIsDebating(false);
    setStreamingMessages([]);
  };

  const persistParticipantIds = async (participantIds: number[]) => {
    if (!currentSessionId) return;

    try {
      await updateSessionMutation.mutateAsync({
        id: currentSessionId,
        participantIds,
      });
    } catch {
      // mutation already handles toast feedback
    }
  };

  const handleAiSelectionConfirm = async (ids: number[], order: number[]) => {
    const normalizedIds = ids.filter(id => enabledAis.some(ai => ai.id === id));
    const normalizedOrder = normalizeParticipantSelection(
      normalizedIds,
      order,
      enabledAis
    );

    setSelectedAiIds(normalizedIds);
    setReplyOrder(normalizedOrder);
    setShowAiSelector(false);

    await persistParticipantIds(normalizedOrder);
  };

  // All messages to display
  const allMessages: (Message | StreamingMessage)[] = [
    ...activeDbMessages,
    ...streamingMessages,
  ];
  const roundtableMessages = pendingUserMessage
    ? [...activeDbMessages, pendingUserMessage]
    : activeDbMessages;

  const handleOpenSession = (sessionId: number) => {
    const targetSession = sessions.find(session => session.id === sessionId);
    if (!targetSession) return;

    stopReplyBatch({ silent: true });
    debateAbortController?.abort();
    setDebateAbortController(null);
    setIsDebating(false);
    setIsSending(false);
    setPendingUserMessage(null);
    setPendingUserMessageServerId(null);
    setStreamingMessages([]);
    setShowDebateSetup(false);
    setDebateDraftThirdSeat(null);
    setIsAtBottom(true);
    navigate(buildChatPath(targetSession.mode, sessionId, isDarkRoute));
  };

  const handleDeleteSession = (sessionId: number, title: string) => {
    if (!confirm(`确定删除“${title}”吗？`)) return;
    deleteSessionMutation.mutate({ id: sessionId });
  };

  const handleCopySummary = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("已复制研讨摘要");
    } catch {
      toast.error("复制失败");
    }
  };

  const handleQuickStance = (kind: "support" | "question" | "neutral") => {
    const prefix =
      kind === "support"
        ? "请追问对方论证中的漏洞："
        : kind === "question"
          ? "请双方补充具体案例或数据："
          : "请裁判官给出阶段性快评：";
    setInput(current => {
      const trimmed = current.trim();
      if (!trimmed) return `${prefix} `;
      if (trimmed.startsWith(prefix)) return current;
      return `${prefix} ${trimmed}`;
    });
    chatTextareaRef.current?.focus();
  };

  const handleClaimOpenDebateSide = (side: "A" | "B") => {
    const sideLabel = side === "A" ? "正方" : "反方";
    const prefix =
      side === "A"
        ? "我来担任正方。我的首轮立场是："
        : "我来担任反方。我的首轮立场是：";

    setInput(current => {
      const trimmed = current.trim();
      if (!trimmed) return `${prefix} `;
      if (trimmed.startsWith(prefix)) return current;
      return `${prefix} ${trimmed}`;
    });
    chatTextareaRef.current?.focus();
    toast.message(
      `当前暂无 AI 选择${sideLabel}。直接在底部输入并发送，你的发言会作为${sideLabel}首轮立场进入擂台。`
    );
  };

  if (authLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#ECEAE4] bg-mesh">
        <div className="brutal-card flex h-20 w-20 items-center justify-center bg-white">
          <Loader2 className="h-7 w-7 animate-spin text-foreground" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#ECEAE4] bg-mesh px-6">
        <div className="brutal-card flex w-full max-w-md flex-col items-center gap-6 bg-white px-8 py-10 text-center">
          <BrandMark className="justify-center" size={78} />
          <div>
            <h1 className="text-4xl font-bold tracking-widest">AI 圆桌</h1>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              与多个顶尖 AI 同时对话，或让它们互相辩论。
            </p>
          </div>
          <button
            className="brutal-chip bg-black px-6 py-3 font-bold text-[#ECEAE4] transition-transform hover:-translate-y-0.5"
            onClick={() => {
              const loginUrl = getLoginUrl();
              if (!loginUrl) {
                toast.error("登录环境未配置，当前无法发起登录。");
                return;
              }
              window.location.href = loginUrl;
            }}
          >
            登录开始使用
          </button>
        </div>
      </div>
    );
  }

  if (isDarkRoute) {
    return (
      <>
        <DarkWorkspace
          mode={mode}
          sessions={filteredSessions}
          currentSessionId={currentSessionId}
          currentSession={activeSession}
          dbMessages={activeDbMessages}
          pendingUserMessage={pendingUserMessage}
          streamingMessages={streamingMessages}
          enabledAis={enabledAis}
          participantIds={resolveParticipantIds()}
          input={input}
          replyMode={replyMode}
          attachedContext={attachedContext}
          isReadingAttachment={isReadingAttachment}
          isSending={isSending}
          isDebating={isDebating}
          contextRounds={currentSessionContextRounds}
          currentRound={activeSession?.currentRound ?? 0}
          totalRounds={activeSession?.debateRounds ?? 50}
          currentSessionThirdSeat={currentSessionThirdSeat}
          debaterA={
            activeSession?.debaterAId
              ? (() => {
                  const ai = enabledAis.find(a => a.id === activeSession.debaterAId);
                  return ai
                    ? {
                        name: ai.name,
                        avatar: ai.avatar,
                        color: ai.color,
                        provider: ai.provider,
                      }
                    : undefined;
                })()
              : undefined
          }
          debaterB={
            activeSession?.debaterBId
              ? (() => {
                  const ai = enabledAis.find(a => a.id === activeSession.debaterBId);
                  return ai
                    ? {
                        name: ai.name,
                        avatar: ai.avatar,
                        color: ai.color,
                        provider: ai.provider,
                      }
                    : undefined;
                })()
              : undefined
          }
          debaterC={
            {
              name: "你",
            }
          }
          chatMessagesRef={chatMessagesRef}
          chatTextareaRef={chatTextareaRef}
          fileInputRef={fileInputRef}
          onScroll={handleChatScroll}
          onBackHome={() => navigate("/dark")}
          onOpenSettings={() => navigate(buildSettingsPath(mode, true))}
          onOpenAiSelector={() => setShowAiSelector(true)}
          onNewChat={() => openDraftSession("chat")}
          onNewDebate={() => openDraftSession("debate")}
          onOpenSession={handleOpenSession}
          onDeleteSession={handleDeleteSession}
          onInputChange={setInput}
          onSend={mode === "debate" ? handleDebateComposerSend : handleSend}
          onPickAttachment={handlePickAttachment}
          onClearAttachment={clearAttachedContext}
          onSwitchMode={switchWorkspaceMode}
          onOpenDebateSetup={() => setShowDebateSetup(true)}
          onStartDebate={beginPreparedDebate}
          onClaimDebateSide={handleClaimOpenDebateSide}
          onStopReplyBatch={() => stopReplyBatch()}
          onStopDebate={stopDebate}
          onQuickStance={handleQuickStance}
          onCopySummary={handleCopySummary}
        />

        {showAiSelector && (
          <AiSelector
            allAis={enabledAis}
            selectedIds={selectedAiIds}
            replyOrder={replyOrder}
            onConfirm={handleAiSelectionConfirm}
            onClose={() => setShowAiSelector(false)}
          />
        )}

        {showDebateSetup && (
          <DebateSetup
            allAis={enabledAis}
            participantIds={resolveParticipantIds()}
            contextRounds={currentSessionContextRounds}
            initialTopic={input.trim() || activeSession?.debateTopic?.trim() || ""}
            onStart={startDebate}
            onClose={() => {
              setShowDebateSetup(false);
              setDebateDraftThirdSeat(null);
            }}
          />
        )}
      </>
    );
  }

  return (
    <>
      {mode === "chat" ? (
        <RoundtableWorkspace
          sessions={filteredSessions}
          currentSessionId={currentSessionId}
          currentSession={activeSession}
          messages={roundtableMessages}
          streamingMessages={streamingMessages}
          enabledAis={enabledAis}
          participantIds={resolveParticipantIds()}
          input={input}
          attachedContext={attachedContext}
          isReadingAttachment={isReadingAttachment}
          isSending={isSending}
          contextRounds={currentSessionContextRounds}
          chatMessagesRef={chatMessagesRef}
          chatTextareaRef={chatTextareaRef}
          fileInputRef={fileInputRef}
          onScroll={handleChatScroll}
          onBackHome={() => navigate("/")}
          onOpenSettings={() => navigate(buildSettingsPath(mode))}
          onOpenAiSelector={() => setShowAiSelector(true)}
          onSwitchToDebate={() => switchWorkspaceMode("debate")}
          onNewChat={() => openDraftSession("chat")}
          onOpenSession={handleOpenSession}
          onDeleteSession={handleDeleteSession}
          onInputChange={setInput}
          onSend={handleSend}
          onStop={() => stopReplyBatch()}
          onCopySummary={handleCopySummary}
          onPickAttachment={handlePickAttachment}
          onClearAttachment={clearAttachedContext}
        />
      ) : (
        <DebateView
          sessions={filteredSessions}
          currentSessionId={currentSessionId}
          currentSession={activeSession}
          messages={allMessages}
          input={input}
          attachedContext={attachedContext}
          isReadingAttachment={isReadingAttachment}
          isSending={isSending}
          chatTextareaRef={chatTextareaRef}
          fileInputRef={fileInputRef}
          debaterA={
            activeSession?.debaterAId
              ? (() => {
                  const ai = enabledAis.find(a => a.id === activeSession.debaterAId);
                  return ai
                    ? {
                        name: ai.name,
                        avatar: ai.avatar,
                        color: ai.color,
                        provider: ai.provider,
                      }
                    : undefined;
                })()
              : undefined
          }
          debaterB={
            activeSession?.debaterBId
              ? (() => {
                  const ai = enabledAis.find(a => a.id === activeSession.debaterBId);
                  return ai
                    ? {
                        name: ai.name,
                        avatar: ai.avatar,
                        color: ai.color,
                        provider: ai.provider,
                      }
                    : undefined;
                })()
              : undefined
          }
          debaterC={
            {
              name: "你",
            }
          }
          isDebating={isDebating}
          currentRound={activeSession?.currentRound ?? 0}
          totalRounds={activeSession?.debateRounds ?? 50}
          contextRounds={currentSessionContextRounds}
          onBackHome={() => navigate("/")}
          onOpenSettings={() => navigate(buildSettingsPath(mode))}
          onSwitchMode={switchWorkspaceMode}
          onNewDebate={() => openDraftSession("debate")}
          onOpenSession={handleOpenSession}
          onDeleteSession={handleDeleteSession}
          onOpenDebateSetup={() => setShowDebateSetup(true)}
          onStartDebate={beginPreparedDebate}
          onClaimDebateSide={handleClaimOpenDebateSide}
          onStopDebate={stopDebate}
          onInputChange={setInput}
          onSend={handleDebateComposerSend}
          onPickAttachment={handlePickAttachment}
          onClearAttachment={clearAttachedContext}
          onQuickStance={handleQuickStance}
        />
      )}

      {showAiSelector && (
        <AiSelector
          allAis={enabledAis}
          selectedIds={selectedAiIds}
          replyOrder={replyOrder}
          onConfirm={handleAiSelectionConfirm}
          onClose={() => setShowAiSelector(false)}
        />
      )}

      {/* Debate Setup Modal */}
      {showDebateSetup && (
        <DebateSetup
          allAis={enabledAis}
          participantIds={resolveParticipantIds()}
          contextRounds={currentSessionContextRounds}
          initialTopic={input.trim() || activeSession?.debateTopic?.trim() || ""}
          onStart={startDebate}
          onClose={() => {
            setShowDebateSetup(false);
            setDebateDraftThirdSeat(null);
          }}
        />
      )}
    </>
  );
}

// ==================== Sub Components ====================

function WelcomeScreen({
  enabledAis,
  onNewChat,
  onNewDebate,
  onGoSettings,
}: {
  enabledAis: AiConfig[];
  onNewChat: () => void;
  onNewDebate: () => void | Promise<void>;
  onGoSettings: () => void;
}) {
  return (
    <div className="relative flex h-full flex-col items-center justify-center px-6 py-10">
      <div className="absolute top-0 left-8 bottom-0 w-px bg-black/20" />
      <div className="absolute top-0 right-8 bottom-0 w-px bg-black/20" />

      <header className="z-10 mb-12 text-center">
        <h1 className="text-4xl font-bold tracking-widest md:text-5xl">
          Multi-AI Workspace
        </h1>
        <p className="mt-4 text-sm tracking-wide text-gray-600">
          请选择您的对话协同范式
        </p>
      </header>

      {enabledAis.length === 0 ? (
        <div className="brutal-card z-10 flex max-w-sm flex-col items-center bg-white p-8 text-center">
          <div className="mb-3 text-3xl">⚙️</div>
          <p className="text-sm leading-7 text-muted-foreground">
            还没有配置任何 AI，先去添加吧
          </p>
          <button
            onClick={onGoSettings}
            type="button"
            className="brutal-chip mt-5 bg-black px-5 py-2.5 font-bold text-[#ECEAE4]"
          >
            <Settings className="h-4 w-4" />
            去配置 AI
          </button>
        </div>
      ) : (
        <>
          <div className="brutal-welcome-grid z-10 grid-cols-1 lg:grid-cols-2">
            <button
              type="button"
              onClick={onNewChat}
              className="brutal-select-card group text-left"
            >
              <div className="brutal-select-card__hero bg-white">
                <svg
                  width="160"
                  height="160"
                  viewBox="0 0 100 100"
                  fill="none"
                  stroke="#111"
                  strokeWidth="1.5"
                  className="opacity-80"
                >
                  <circle cx="50" cy="50" r="40" strokeDasharray="2 4" />
                  <circle cx="50" cy="50" r="25" />
                  <circle cx="50" cy="50" r="10" fill="#111" />
                  <circle cx="50" cy="10" r="4" fill="#ECEAE4" stroke="#111" />
                  <circle cx="90" cy="50" r="4" fill="#ECEAE4" stroke="#111" />
                  <circle cx="50" cy="90" r="4" fill="#ECEAE4" stroke="#111" />
                  <circle cx="10" cy="50" r="4" fill="#ECEAE4" stroke="#111" />
                  <path d="M50 14 L50 25 M86 50 L75 50 M50 86 L50 75 M14 50 L25 50" />
                  <path
                    d="M21.7 21.7 L32.3 32.3 M78.3 78.3 L67.7 67.7 M78.3 21.7 L67.7 32.3 M21.7 78.3 L32.3 67.7"
                    strokeDasharray="1 3"
                  />
                </svg>
                <div className="absolute top-0 left-0 flex h-8 w-8 items-center justify-center border-r border-b border-black bg-black text-xs font-bold text-[#ECEAE4]">
                  01
                </div>
              </div>
              <div className="brutal-select-card__body">
                <div>
                  <h2 className="text-2xl font-bold tracking-wide underline-offset-4 group-hover:underline">
                    圆桌派
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-gray-700">
                    温暖协作风格。多个 AI 助手将围坐一桌，共同为您出谋划策。适合头脑风暴、方案打磨与多角度分析。
                  </p>
                </div>
                <div className="flex items-center justify-between border-t border-black pt-4 text-xs font-bold uppercase tracking-widest">
                  <span>Collaborative</span>
                  <span className="flex h-6 w-6 items-center justify-center border border-black transition-colors">
                    →
                  </span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onNewDebate}
              className="brutal-select-card group text-left"
            >
              <div className="brutal-select-card__hero brutal-select-card__hero-dark">
                <svg
                  width="160"
                  height="160"
                  viewBox="0 0 100 100"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  className="opacity-80"
                >
                  <defs>
                    <pattern id="grid-roundtable" width="10" height="10" patternUnits="userSpaceOnUse">
                      <path d="M 10 0 L 0 0 0 10" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="0.5" />
                    </pattern>
                  </defs>
                  <rect width="100" height="100" fill="url(#grid-roundtable)" />
                  <circle cx="50" cy="50" r="20" />
                  <circle cx="50" cy="50" r="3" fill="currentColor" />
                  <line x1="10" y1="50" x2="40" y2="50" />
                  <line x1="60" y1="50" x2="90" y2="50" />
                  <line x1="50" y1="10" x2="50" y2="40" />
                  <line x1="50" y1="60" x2="50" y2="90" />
                  <path d="M30 30 L40 40 M70 30 L60 40 M30 70 L40 60 M70 70 L60 60" />
                </svg>
                <div className="absolute top-0 right-0 flex h-8 w-8 items-center justify-center border-b border-l border-white bg-white text-xs font-bold text-black">
                  02
                </div>
              </div>
              <div className="brutal-select-card__body">
                <div>
                  <h2 className="text-2xl font-bold tracking-wide underline-offset-4 group-hover:underline">
                    擂台
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-gray-700">
                    竞技对抗风格。正反方 AI 将就您的议题展开激烈辩论，由裁判 AI 进行控场。适合挖掘逻辑漏洞、双面论证。
                  </p>
                </div>
                <div className="flex items-center justify-between border-t border-black pt-4 text-xs font-bold uppercase tracking-widest">
                  <span>Adversarial</span>
                  <span className="flex h-6 w-6 items-center justify-center border border-black transition-colors">
                    →
                  </span>
                </div>
              </div>
            </button>
          </div>

          <footer className="absolute bottom-8 z-10 text-xs tracking-widest text-gray-500">
            V 1.0.0 // SYSTEM READY
          </footer>
        </>
      )}
    </div>
  );
}

function RoundtableStage({
  title,
  currentSessionId,
  enabledAis,
  messages,
  contextRounds,
  participantIds,
}: {
  title: string;
  currentSessionId: number | null;
  enabledAis: AiConfig[];
  messages: (Message | StreamingMessage)[];
  contextRounds: number;
  participantIds: number[];
}) {
  const latestUserMessage = [...messages]
    .reverse()
    .find(message => "role" in message && message.role === "user") as
    | Message
    | undefined;
  const topicText =
    latestUserMessage
      ? parseAttachedContext(latestUserMessage.content).visibleContent ||
        "请继续输入议题"
      : title || "输入议题开始讨论";
  const stageAis = (participantIds.length > 0
    ? participantIds
    : enabledAis.map(ai => ai.id)
  )
    .map(id => enabledAis.find(ai => ai.id === id))
    .filter(Boolean)
    .slice(0, 6) as AiConfig[];
  const participantCount =
    participantIds.length > 0 ? participantIds.length : enabledAis.length;
  const slotClasses = [
    "absolute -top-6 left-1/2 -translate-x-1/2 flex flex-col items-center",
    "absolute top-[15%] left-[5%] flex flex-col items-center",
    "absolute top-[15%] right-[5%] flex flex-col items-center",
    "absolute bottom-[15%] left-[5%] flex flex-col items-center",
    "absolute bottom-[15%] right-[5%] flex flex-col items-center",
    "absolute -bottom-2 left-1/2 -translate-x-1/2 flex flex-col items-center",
  ];

  return (
    <div className="flex flex-col items-center gap-8">
      <div className="text-center">
        <div className="text-xs font-bold uppercase tracking-[0.32em] text-gray-500">
          Collaborative
        </div>
        <h2 className="mt-3 text-4xl font-bold tracking-widest">圆桌派</h2>
        <p className="mt-3 text-sm leading-7 text-gray-600">
          温暖协作风格。多个 AI 助手将围坐一桌，共同为您出谋划策。适合头脑风暴、方案打磨与多角度分析。
        </p>
      </div>

      <div className="relative flex h-[500px] w-[500px] items-center justify-center rounded-full border border-dashed border-black bg-[radial-gradient(circle_at_center,_rgba(17,17,17,0.04),_transparent_58%)]">
        <div className="flex h-[200px] w-[200px] flex-col items-center justify-center rounded-full border-2 border-black bg-[#e8e6df] text-center shadow-[inset_4px_4px_10px_rgba(0,0,0,0.05)]">
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            className="mb-2 opacity-50"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 2a10 10 0 0 1 10 10" />
          </svg>
          <span className="font-bold tracking-widest text-black/70">
            议题进行中
          </span>
          <span className="mt-1 text-xs text-black/50">{topicText}</span>
        </div>

        <div className="absolute -bottom-6 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center">
          <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-full border-2 border-black bg-black font-bold text-white shadow-[2px_2px_0_0_#111]">
            我
          </div>
          <span className="border border-black bg-white px-2 py-0.5 text-xs font-bold">
            主持
          </span>
        </div>

        {stageAis.map((ai, index) => {
          const info = PROVIDER_INFO[ai.provider];
          const positionClass = slotClasses[index] ?? slotClasses[slotClasses.length - 1];
          return (
            <div key={ai.id} className={cn(positionClass, "z-10")}>
              <span className="mb-2 border border-black bg-white px-2 py-0.5 text-xs font-bold">
                {ai.name}
              </span>
              <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-black bg-white shadow-[2px_2px_0_0_#111]">
                <ProviderLogo
                  provider={ai.provider}
                  avatar={ai.avatar}
                  color={ai.color ?? info?.color ?? undefined}
                  size={40}
                  variant="brand"
                />
              </div>
              {index === 0 && (
                <div className="absolute top-16 -right-32 w-48 border border-black bg-white p-2 text-xs shadow-[2px_2px_0_0_#111]">
                  我建议我们先梳理出核心的用户痛点，再进入界面排版环节。
                  <div className="absolute -top-1 left-4 h-2 w-2 rotate-45 border-t border-l border-black bg-white" />
                </div>
              )}
            </div>
          );
        })}

        <div className="absolute right-4 top-4 flex flex-col gap-2 text-xs">
          <span className="border border-black bg-white px-2 py-1 font-bold">
            {currentSessionId ? `会话 #${currentSessionId}` : "草稿会话"}
          </span>
          <span className="border border-black bg-[#fffac8] px-2 py-1 font-bold">
            最近 {contextRounds} 轮上下文
          </span>
          <span className="border border-black bg-white px-2 py-1 font-bold">
            {participantCount} 个 AI 参与
          </span>
        </div>
      </div>
    </div>
  );
}

function MessageBubble({
  message,
  mode,
  isPending = false,
  aiConfig,
}: {
  message: Message;
  mode: "chat" | "debate";
  isPending?: boolean;
  aiConfig?: AiConfig;
}) {
  const isUser = message.role === "user";
  const isDebateA = message.debateSide === "A";
  const isDebateB = message.debateSide === "B";
  const { visibleContent, attachment } = isUser
    ? parseAttachedContext(message.content)
    : { visibleContent: message.content, attachment: null };

  if (isUser) {
    return (
      <div className="flex justify-end fade-in-up">
        <div
          className={cn(
            "msg-bubble-user max-w-[72%] px-4 py-3",
            isPending && "opacity-80"
          )}
        >
          {visibleContent ? (
            <p className="text-sm whitespace-pre-wrap leading-7 text-[#ECEAE4]">
              {visibleContent}
            </p>
          ) : (
            <p className="text-sm text-[#ECEAE4]/70">
              已附加文件上下文
            </p>
          )}
          {attachment && (
            <div className="mt-3 inline-flex max-w-full items-center gap-2 border border-[#ECEAE4]/30 bg-[#ECEAE4]/10 px-3 py-1.5 text-[11px] text-[#ECEAE4]/85">
              <Paperclip className="h-3.5 w-3.5 text-[#ECEAE4]" />
              <span className="truncate">{attachment.name}</span>
              <span className="text-[#ECEAE4]/70">
                {Math.max(1, Math.round(attachment.size / 1024))}KB
              </span>
            </div>
          )}
          {isPending && (
            <p className="mt-1 text-[11px] text-[#ECEAE4]/70">
              已发送，等待 AI 响应
            </p>
          )}
        </div>
      </div>
    );
  }

  if (mode === "debate" && (isDebateA || isDebateB)) {
    return (
      <div
        className={cn(
          "flex gap-3 animate-fade-in-up",
          isDebateB && "flex-row-reverse"
        )}
      >
        <ProviderLogo
          provider={aiConfig?.provider ?? "custom"}
          avatar={message.aiAvatar}
          color={aiConfig?.color ?? message.aiColor ?? undefined}
          size={36}
          className="gap-0"
          imgClassName="p-2"
        />
        <div className={cn("max-w-[60%]", isDebateB && "items-end")}>
          <div
            className={cn(
              "mb-1 flex items-center gap-2",
              isDebateB && "flex-row-reverse"
            )}
          >
            <span
              className="text-xs font-medium"
              style={{ color: message.aiColor || "#6B7280" }}
            >
              {message.aiName}
            </span>
            <span
              className={cn(
                "text-xs px-1.5 py-0.5 rounded-full font-medium",
                isDebateA
                  ? "bg-blue-500/20 text-blue-400"
                  : "bg-orange-500/20 text-orange-400"
              )}
            >
              {isDebateA ? "正方" : "反方"} R{message.roundNumber}
            </span>
          </div>
          <div
            className={cn(
              "border-2 border-black px-4 py-3 text-sm shadow-[4px_4px_0_0_#111]",
              isDebateA
                ? "bg-white"
                : "bg-[#fff7c8]"
            )}
          >
            <Streamdown className="prose-dark">{message.content}</Streamdown>
          </div>
        </div>
      </div>
    );
  }

  // Chat mode AI message
  return (
    <div className="flex gap-3 fade-in-up">
      <ProviderLogo
        provider={aiConfig?.provider ?? "custom"}
        avatar={message.aiAvatar}
        color={aiConfig?.color ?? message.aiColor ?? undefined}
        size={36}
        className="gap-0"
        imgClassName="p-2"
      />
      <div className="max-w-[75%]">
        <div className="mb-1.5 flex items-center gap-2">
          <span
            className="text-xs font-bold tracking-wide"
            style={{ color: message.aiColor || "#a78bfa" }}
          >
            {message.aiName}
          </span>
        </div>
        <div className="msg-bubble-ai px-4 py-3 text-sm leading-7">
          <Streamdown className="prose-dark">{message.content}</Streamdown>
        </div>
      </div>
    </div>
  );
}

function StreamingBubble({
  message,
  mode,
  aiConfig,
}: {
  message: StreamingMessage;
  mode: "chat" | "debate";
  aiConfig?: AiConfig;
}) {
  const isDebateA = message.debateSide === "A";
  const isDebateB = message.debateSide === "B";

  if (mode === "debate" && (isDebateA || isDebateB)) {
    return (
      <div
        className={cn(
          "flex gap-3 animate-fade-in-up",
          isDebateB && "flex-row-reverse"
        )}
      >
        <ProviderLogo
          provider={aiConfig?.provider ?? "custom"}
          avatar={message.aiAvatar}
          color={aiConfig?.color ?? message.aiColor ?? undefined}
          size={36}
          className="gap-0"
          imgClassName="p-2"
        />
        <div className={cn("max-w-[60%]", isDebateB && "items-end")}>
          <div
            className={cn(
              "mb-1 flex items-center gap-2",
              isDebateB && "flex-row-reverse"
            )}
          >
            <span
              className="text-xs font-medium"
              style={{ color: message.aiColor }}
            >
              {message.aiName}
            </span>
            <span
              className={cn(
                "text-xs px-1.5 py-0.5 rounded-full font-medium",
                isDebateA
                  ? "bg-blue-500/20 text-blue-400"
                  : "bg-orange-500/20 text-orange-400"
              )}
            >
              {isDebateA ? "正方" : "反方"} R{message.roundNumber}
            </span>
          </div>
          <div
            className={cn(
              "border-2 border-black px-4 py-3 text-sm shadow-[4px_4px_0_0_#111]",
              isDebateA
                ? "bg-white"
                : "bg-[#fff7c8]"
            )}
          >
            <Streamdown className="prose-dark">
              {message.content || ""}
            </Streamdown>
            {message.isStreaming && (
              <span className="inline-block w-1 h-4 bg-current animate-pulse ml-0.5" />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3 animate-fade-in-up">
      <ProviderLogo
        provider={aiConfig?.provider ?? "custom"}
        avatar={message.aiAvatar}
        color={aiConfig?.color ?? message.aiColor ?? undefined}
        size={36}
        className="gap-0"
        imgClassName="p-2"
      />
      <div className="max-w-[75%]">
        <div className="mb-1 flex items-center gap-2">
          <span
            className="text-xs font-bold tracking-wide"
            style={{ color: message.aiColor }}
          >
            {message.aiName}
          </span>
          {message.isStreaming && (
            <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
          )}
        </div>
        <div className="border-2 border-black bg-white px-4 py-3 text-sm shadow-[4px_4px_0_0_#111]">
          <Streamdown className="prose-dark">
            {message.content || ""}
          </Streamdown>
          {message.isStreaming && message.content === "" && (
            <div className="flex gap-1">
              <span
                className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground"
                style={{ animationDelay: "0ms" }}
              />
              <span
                className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground"
                style={{ animationDelay: "150ms" }}
              />
              <span
                className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground"
                style={{ animationDelay: "300ms" }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
