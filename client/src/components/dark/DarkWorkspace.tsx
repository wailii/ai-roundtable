import { useEffect, type ChangeEvent, type RefObject } from "react";
import {
  ArrowLeft,
  ArrowUp,
  Clock3,
  History,
  Lightbulb,
  MessageSquare,
  MoreHorizontal,
  Paperclip,
  Plus,
  Scale,
  Send,
  Settings,
  Square,
  Swords,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Streamdown } from "streamdown";
import type {
  AiConfig,
  DebateThirdRole,
  DebateThirdSeatConfig,
  Message,
  Session,
  StreamingMessage,
} from "@/types";
import { PROVIDER_INFO } from "@/types";
import { cn } from "@/lib/utils";
import ProviderLogo from "@/components/ProviderLogo";

type WorkspaceMode = "chat" | "debate";
type ReplyMode = "all" | "first";

type DebateRoleProfile = {
  name: string;
  avatar?: string | null;
  color?: string | null;
  provider?: string;
  role?: DebateThirdRole | null;
};

type AttachedContext = {
  name: string;
  mime: string;
  size: number;
  text: string;
};

type DebateTimelineItem = {
  id: string;
  side: "A" | "B" | "C" | "U";
  round: number | null;
  aiName: string;
  content: string;
  isStreaming: boolean;
};

type DarkWorkspaceProps = {
  mode: WorkspaceMode;
  sessions: Session[];
  currentSessionId: number | null;
  currentSession?: Session | null;
  dbMessages: Message[];
  pendingUserMessage: Message | null;
  streamingMessages: StreamingMessage[];
  enabledAis: AiConfig[];
  participantIds: number[];
  input: string;
  replyMode: ReplyMode;
  attachedContext: AttachedContext | null;
  isReadingAttachment: boolean;
  isSending: boolean;
  isDebating: boolean;
  contextRounds: number;
  currentRound: number;
  totalRounds: number;
  currentSessionThirdSeat: DebateThirdSeatConfig | null;
  debaterA?: DebateRoleProfile;
  debaterB?: DebateRoleProfile;
  debaterC?: DebateRoleProfile;
  chatMessagesRef: RefObject<HTMLDivElement | null>;
  chatTextareaRef: RefObject<HTMLTextAreaElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onScroll: () => void;
  onBackHome: () => void;
  onOpenSettings: () => void;
  onOpenAiSelector: () => void;
  onNewChat: () => void;
  onNewDebate: () => void;
  onOpenSession: (sessionId: number) => void;
  onDeleteSession: (sessionId: number, title: string) => void;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onPickAttachment: (event: ChangeEvent<HTMLInputElement>) => void;
  onClearAttachment: () => void;
  onSwitchMode: (mode: WorkspaceMode) => void;
  onOpenDebateSetup: () => void;
  onStartDebate: () => void;
  onClaimDebateSide: (side: "A" | "B") => void;
  onStopReplyBatch: () => void;
  onStopDebate: () => void;
  onQuickStance: (kind: "support" | "question" | "neutral") => void;
  onCopySummary: (text: string) => void;
};

const ROLE_META: Record<
  DebateThirdRole,
  { label: string; hint: string; accent: string }
> = {
  gap_finder: {
    label: "补缺官",
    hint: "抓遗漏角度，提醒双方漏掉的关键点。",
    accent: "#6B7A58",
  },
  judge: {
    label: "裁判官",
    hint: "点评攻防优劣，给出阶段性判断。",
    accent: "#B58A63",
  },
  summarizer: {
    label: "总结官",
    hint: "收束分歧与共识，整理当前结论。",
    accent: "#8A93A8",
  },
};

const TIME_LABELS = ["今天", "昨天", "上周"];

const ATTACHED_FILE_PATTERN =
  /\n\n<attached_file name="([^"]+)" mime="([^"]+)" size="(\d+)">\n([\s\S]*?)\n<\/attached_file>$/;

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

function getSessionBucketLabel(date: Date) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterday = today - 24 * 60 * 60 * 1000;
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

  if (target === today) return "今天";
  if (target === yesterday) return "昨天";
  return "上周";
}

function formatSessionMeta(session: Session) {
  const updated = new Date(session.updatedAt);
  const hours = `${updated.getHours()}`.padStart(2, "0");
  const minutes = `${updated.getMinutes()}`.padStart(2, "0");
  return `${hours}:${minutes}`;
}

function groupSessions(sessions: Session[]) {
  const groups = new Map<string, Session[]>();
  sessions.forEach(session => {
    const label = getSessionBucketLabel(new Date(session.updatedAt));
    const list = groups.get(label) ?? [];
    list.push(session);
    groups.set(label, list);
  });

  return TIME_LABELS.map(label => ({
    label,
    items: groups.get(label) ?? [],
  })).filter(group => group.items.length > 0);
}

function deriveTopic(
  currentSession: Session | null | undefined,
  dbMessages: Message[],
  pendingUserMessage: Message | null,
  fallback: string
) {
  if (currentSession?.debateTopic?.trim()) {
    return currentSession.debateTopic.trim();
  }

  const message = pendingUserMessage
    ? pendingUserMessage
    : [...dbMessages].reverse().find(item => item.role === "user");

  if (message?.content.trim()) {
    return message.content.trim();
  }

  if (currentSession?.title && currentSession.title !== "新对话") {
    return currentSession.title.replace(/^擂台：/, "").trim();
  }

  return fallback;
}

function deriveRoundLabel(currentRound: number, totalRounds: number) {
  const displayRound = currentRound <= 0 ? 0 : Math.ceil(currentRound / 2);
  return `${`${displayRound}`.padStart(2, "0")} / ${totalRounds}`;
}

function truncateText(content: string, limit = 110) {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) {
    return normalized;
  }
  return `${normalized.slice(0, limit)}...`;
}

function buildVisibleMessages(
  dbMessages: Message[],
  pendingUserMessage: Message | null,
  streamingMessages: StreamingMessage[]
) {
  const items: (Message | StreamingMessage)[] = [...dbMessages];
  if (pendingUserMessage) {
    items.push(pendingUserMessage);
  }
  items.push(...streamingMessages);
  return items;
}

function buildDebateTimeline(
  messages: (Message | StreamingMessage)[]
): DebateTimelineItem[] {
  return messages
    .filter(message => {
      const role = "role" in message ? message.role : "assistant";
      const side =
        "debateSide" in message
          ? message.debateSide
          : (message as Message).debateSide;
      return role === "user" || side === "A" || side === "B" || side === "C";
    })
    .map((message, index) => {
      const role = "role" in message ? message.role : "assistant";
      const rawAiName =
        "aiName" in message ? message.aiName : (message as Message).aiName;
      const rawSide =
        ("debateSide" in message
          ? message.debateSide
          : (message as Message).debateSide) ?? null;
      const side =
        role === "user"
          ? rawSide === "A" || rawSide === "B"
            ? rawSide
            : "U"
          : (rawSide ?? "A");
      const round =
        "roundNumber" in message
          ? message.roundNumber ?? null
          : (message as Message).roundNumber ?? null;
      const aiName =
        role === "user"
          ? side === "U"
            ? "引导者"
            : rawAiName ?? "你"
          : rawAiName ?? "";
      return {
        id: `${side}-${round ?? "x"}-${index}`,
        side: side as "A" | "B" | "C" | "U",
        round,
        aiName,
        content: "content" in message ? message.content : "",
        isStreaming: "isStreaming" in message ? message.isStreaming : false,
      };
    });
}

function findRoundGroups(
  messages: (Message | StreamingMessage)[]
): Array<{ round: number; items: DebateTimelineItem[] }> {
  const groups = new Map<number, DebateTimelineItem[]>();
  const timeline = buildDebateTimeline(messages);

  timeline.forEach(entry => {
    const round = entry.round ?? 0;
    const list = groups.get(round) ?? [];
    list.push(entry);
    groups.set(round, list);
  });

  return Array.from(groups.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([round, items]) => ({ round, items }));
}

function DarkSidebarItem({
  session,
  active,
  onOpenSession,
  onDeleteSession,
}: {
  session: Session;
  active: boolean;
  onOpenSession: (sessionId: number) => void;
  onDeleteSession: (sessionId: number, title: string) => void;
}) {
  let participantCount = 0;
  try {
    participantCount = JSON.parse(session.participantIds ?? "[]").length;
  } catch {
    participantCount = 0;
  }

  return (
    <div
      onClick={() => onOpenSession(session.id)}
      className={cn(
        "group relative flex w-full items-center gap-2 rounded-xl border px-3 py-3 text-left transition-all",
        active
          ? "border-amber-500/30 bg-[#252525] shadow-[0_0_20px_rgba(255,191,0,0.05)]"
          : "border-transparent bg-transparent hover:border-white/5 hover:bg-white/5"
      )}
      role="button"
      tabIndex={0}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpenSession(session.id);
        }
      }}
    >
      {active && <span className="absolute left-0 top-3 bottom-3 w-1 rounded-r bg-amber-500" />}
      <span className="flex-1 min-w-0 pl-2">
        <span className={cn("block truncate text-sm font-medium", active ? "text-amber-500" : "text-gray-400")}>
          {session.title}
        </span>
        <span className="mt-1 flex items-center gap-3 text-[10px] text-gray-500">
          <span className="flex items-center gap-1">
            <Users className="h-3 w-3" />
            {Math.max(1, participantCount)}位学者
          </span>
          <span className="flex items-center gap-1">
            <Clock3 className="h-3 w-3" />
            {formatSessionMeta(session)}
          </span>
        </span>
      </span>
      <button
        type="button"
        aria-label={`删除 ${session.title}`}
        className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-gray-500 opacity-0 transition-all hover:bg-white/5 group-hover:opacity-100 hover:text-white"
        onClick={event => {
          event.stopPropagation();
          onDeleteSession(session.id, session.title);
        }}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function DarkRoundtableBubble({
  message,
  aiConfig,
}: {
  message: Message | StreamingMessage;
  aiConfig?: AiConfig;
}) {
  const isUser = "role" in message && message.role === "user";
  const timestamp = new Date(
    "createdAt" in message && message.createdAt ? message.createdAt : Date.now()
  );
  const time = `${timestamp.getHours()}`.padStart(2, "0") + ":" + `${timestamp.getMinutes()}`.padStart(2, "0");

  if (isUser) {
    const parsed = parseAttachedContext(message.content);
    return (
      <div className="flex flex-row-reverse items-start gap-4">
        <div className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gray-700 text-sm font-bold text-white shadow-lg">
          我
        </div>
        <div className="flex max-w-[70%] flex-col items-end">
          <div className="mb-1 mr-1 text-[10px] text-gray-600">{time}</div>
          <div className="bubble-user relative rounded-2xl border border-white/10 bg-[#2a2a2a] p-4 text-[14px] leading-relaxed text-gray-300 shadow-xl">
            {parsed.visibleContent ? (
              <p className="whitespace-pre-wrap">{parsed.visibleContent}</p>
            ) : (
              <p>已附加文件上下文</p>
            )}
            {parsed.attachment && (
              <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-gray-400">
                <Paperclip className="h-3 w-3" />
                <span className="truncate">{parsed.attachment.name}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const aiName =
    "aiName" in message
      ? message.aiName ?? "学者"
      : (message as Message).aiName ?? "学者";
  const isStreaming = "isStreaming" in message ? message.isStreaming : false;
  const provider = aiConfig?.provider ?? "custom";
  const metaLabel = aiConfig
    ? PROVIDER_INFO[aiConfig.provider]?.label ?? aiConfig.name
    : "协同研讨";

  return (
    <div className="flex items-start gap-4">
      <ProviderLogo
        provider={provider}
        avatar={aiConfig?.avatar ?? aiName}
        color={aiConfig?.color ?? undefined}
        size={40}
        className="!gap-0 mt-1 shrink-0"
      />
      <div className="flex max-w-[75%] flex-col items-start">
        <div className="mb-1 ml-1 flex items-center gap-2">
          <span className="text-sm font-semibold text-gray-200">{aiName}</span>
          <span className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] uppercase tracking-tighter text-gray-500">
            {metaLabel}
          </span>
          <span className="ml-1 text-[10px] text-gray-600">{isStreaming ? "正在输入..." : time}</span>
        </div>
        <div className="bubble-ai relative rounded-2xl border border-white/10 bg-[#1e1e1e] p-5 text-[14px] leading-relaxed text-gray-300 shadow-2xl">
          <Streamdown>{message.content || ""}</Streamdown>
          {isStreaming && !message.content && (
            <div className="mt-3 flex gap-1 py-1">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          )}
          {isStreaming && message.content && (
            <span className="mt-3 inline-block h-4 w-0.5 animate-pulse bg-current opacity-70" />
          )}
        </div>
      </div>
    </div>
  );
}

function DarkTopicHeader({
  topic,
  participantIds,
  enabledAis,
  onOpenAiSelector,
}: {
  topic: string;
  participantIds: number[];
  enabledAis: AiConfig[];
  onOpenAiSelector: () => void;
}) {
  const participants = (participantIds.length > 0
    ? participantIds
    : enabledAis.map(ai => ai.id)
  )
    .map(id => enabledAis.find(candidate => candidate.id === id))
    .filter(Boolean) as AiConfig[];
  const visibleParticipants = participants.slice(0, 6);
  const hiddenParticipantCount = Math.max(
    participants.length - visibleParticipants.length,
    0
  );
  const participantCount = participants.length > 0 ? participants.length : enabledAis.length;

  return (
    <div className="flex h-16 items-center justify-between gap-4 border-b border-white/5 bg-[#1e1e1e]/80 px-6 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <span className="rounded border border-amber-500/20 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.24em] text-amber-500">
          TOPIC
        </span>
        <h2 className="max-w-3xl truncate text-base font-bold text-gray-100">
          {topic}
        </h2>
      </div>

      <div className="flex items-center gap-3">
        <span className="text-xs font-medium text-gray-500">
          参与学者 ({participantCount})
        </span>
        <div className="flex -space-x-2">
          {visibleParticipants.map((ai, index) => (
            <ProviderLogo
              key={`${ai.id}-${index}`}
              provider={ai.provider ?? "custom"}
              avatar={ai.avatar ?? ai.name ?? "AI"}
              color={ai.color ?? undefined}
              size={28}
              className="!gap-0 shrink-0"
            />
          ))}
          {hiddenParticipantCount > 0 && (
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#1a1a1a] text-[10px] font-semibold text-gray-400">
              +{hiddenParticipantCount}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenAiSelector}
          className="ml-1 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 text-gray-400 transition-colors hover:bg-white/5 hover:text-white"
          title="配置参与 AI"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function DarkRoundtableView({
  sessions,
  currentSessionId,
  currentSession,
  dbMessages,
  pendingUserMessage,
  streamingMessages,
  enabledAis,
  participantIds,
  input,
  replyMode,
  attachedContext,
  isReadingAttachment,
  isSending,
  isDebating,
  contextRounds,
  chatMessagesRef,
  chatTextareaRef,
  fileInputRef,
  onScroll,
  onBackHome,
  onOpenSettings,
  onOpenAiSelector,
  onNewChat,
  onOpenSession,
  onDeleteSession,
  onInputChange,
  onSend,
  onPickAttachment,
  onClearAttachment,
  onSwitchMode,
  onStopReplyBatch,
}: DarkWorkspaceProps) {
  const sessionGroups = groupSessions(sessions);
  const visibleMessages = buildVisibleMessages(dbMessages, pendingUserMessage, streamingMessages);
  const topic = deriveTopic(
    currentSession,
    dbMessages,
    pendingUserMessage,
    "尚未开始研讨"
  );
  const lastVisibleLength =
    visibleMessages[visibleMessages.length - 1]?.content.length ?? 0;

  useEffect(() => {
    const container = chatMessagesRef.current;
    if (!container) return;

    const frame = window.requestAnimationFrame(() => {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: visibleMessages.length <= 1 ? "auto" : "smooth",
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [lastVisibleLength, visibleMessages.length, chatMessagesRef]);

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#121212] text-zinc-200">
      <header className="relative flex h-14 shrink-0 items-center justify-between border-b border-white/5 bg-[#161616]/90 px-6 pr-28 backdrop-blur-md sm:pr-32">
        <div className="pointer-events-none absolute left-1/2 top-1/2 flex max-w-[42vw] -translate-x-1/2 -translate-y-1/2 items-center gap-2">
          <Users className="h-5 w-5 shrink-0 text-blue-400/80" />
          <h1 className="truncate text-sm font-semibold tracking-wide text-gray-100 sm:text-base">
            圆桌派 - 深夜研讨模式
          </h1>
        </div>

        <div className="min-w-[124px]">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex h-8 items-center gap-2 text-sm text-gray-400 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            返回首页
          </button>
        </div>

        <div className="ml-auto flex min-w-[236px] items-center justify-end gap-2">
            <button
              type="button"
              onClick={onNewChat}
              className="inline-flex h-8 items-center justify-center rounded-full border border-white/10 bg-white/5 px-3 text-xs font-medium text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              新建研讨
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode("debate")}
              className="inline-flex h-8 items-center justify-center rounded-full border border-white/10 bg-white/5 px-3 text-xs font-medium text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              切到擂台
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 text-gray-400 transition-colors hover:bg-white/5"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="flex min-h-0 w-[30%] min-w-[320px] max-w-[400px] flex-col border-r border-white/5 bg-[#1c1c1c]/50">
          <div className="flex shrink-0 items-center justify-between border-b border-white/5 px-5 py-4">
            <h2 className="flex items-center gap-2 font-semibold text-gray-200">
              <History className="h-4 w-4 text-gray-500" />
              过往研讨
            </h2>
            <button
              type="button"
              onClick={onNewChat}
              className="flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-white/5 hover:text-white"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3">
            {sessionGroups.length === 0 ? (
              <div className="px-3 py-10 text-sm text-gray-500">还没有研讨记录</div>
            ) : (
              <div className="space-y-4">
                {sessionGroups.map(group => (
                  <div key={group.label}>
                    <h3 className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.24em] text-gray-600">
                      {group.label}
                    </h3>
                    <div className="space-y-2">
                      {group.items.map(session => (
                        <DarkSidebarItem
                          key={session.id}
                          session={session}
                          active={currentSessionId === session.id}
                          onOpenSession={onOpenSession}
                          onDeleteSession={onDeleteSession}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#161616]">
          <DarkTopicHeader
            topic={topic}
            participantIds={participantIds}
            enabledAis={enabledAis}
            onOpenAiSelector={onOpenAiSelector}
          />

          <div
            ref={chatMessagesRef}
            onScroll={onScroll}
            className="flex-1 overflow-y-auto overscroll-contain px-6 py-8"
          >
            {visibleMessages.length === 0 ? (
              <div className="flex h-full items-center justify-center px-4">
                <div className="max-w-lg rounded-[24px] border border-white/10 bg-[#1c1c1c] p-8 text-center shadow-[0_0_20px_rgba(255,255,255,0.03)]">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center border border-white/10 bg-white/5 text-2xl text-blue-400">
                    <MessageSquare className="h-7 w-7" />
                  </div>
                  <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.3em] text-gray-500">
                    Roundtable Draft
                  </p>
                  <h3 className="mt-3 text-3xl font-medium text-gray-100">
                    从一条问题开始新的圆桌夜谈
                  </h3>
                  <p className="mt-4 text-sm leading-7 text-zinc-400">
                    先选择参与 AI，再从底部输入框发起问题。需要对抗式结构时，直接切到擂台。
                  </p>
                </div>
              </div>
            ) : (
              <div className="mx-auto flex max-w-5xl flex-col gap-8">
                <div className="flex items-center justify-center gap-4">
                  <div className="h-px w-16 bg-white/10" />
                  <span className="text-xs font-medium text-gray-500">
                    {currentSession ? `${formatSessionMeta(currentSession)} 开始` : "本轮研讨进行中"}
                  </span>
                  <div className="h-px w-16 bg-white/10" />
                </div>

                {visibleMessages.map((message, index) => (
                  <DarkRoundtableBubble
                    key={message.id ?? index}
                    message={message}
                    aiConfig={
                      "aiConfigId" in message && message.aiConfigId
                        ? enabledAis.find(ai => ai.id === message.aiConfigId)
                        : undefined
                    }
                  />
                ))}
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-white/5 bg-[#1e1e1e]/95 px-6 py-5 shadow-[0_-10px_30px_rgba(0,0,0,0.3)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-3 pb-3">
              {isSending && (
                <button
                  type="button"
                  onClick={onStopReplyBatch}
                  className="inline-flex items-center gap-2 rounded-full border border-rose-500/20 bg-rose-500/10 px-4 py-2 text-sm text-rose-300 transition-colors hover:bg-rose-500/15"
                >
                  <Square className="h-4 w-4" />
                  停止回复
                </button>
              )}
              <span className="text-[11px] text-gray-600">
                最近 {contextRounds} 轮上下文
              </span>
            </div>

            <div className="relative flex items-end gap-3">
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept=".c,.cpp,.css,.csv,.go,.html,.java,.js,.json,.jsx,.log,.md,.py,.rb,.rs,.sh,.sql,.svg,.ts,.tsx,.txt,.xml,.yaml,.yml,text/*"
                onChange={onPickAttachment}
              />
              <button
                type="button"
                aria-label={isReadingAttachment ? "正在读取附件" : "添加附件"}
                onClick={() => fileInputRef.current?.click()}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-gray-400 transition-colors hover:text-white"
              >
                {isReadingAttachment ? <Upload className="h-4 w-4 animate-pulse" /> : <Paperclip className="h-4 w-4" />}
              </button>

              <div className="relative flex-1">
                <textarea
                  ref={chatTextareaRef}
                  value={input}
                  onChange={event => onInputChange(event.target.value)}
                  onKeyDown={event => {
                    const shouldQuickSend =
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !(event.nativeEvent as KeyboardEvent).isComposing;

                    if (shouldQuickSend) {
                      event.preventDefault();
                      onSend();
                    }
                  }}
                  rows={3}
                  placeholder={
                    attachedContext
                      ? "结合已附加文件，继续给圆桌下一个问题..."
                      : "给圆桌发起新问题，让多个 AI 接力讨论..."
                  }
                  className="min-h-[88px] max-h-[180px] w-full resize-none overflow-hidden rounded-xl border border-white/10 bg-[#161616] px-4 py-3.5 pr-14 text-[14px] leading-7 text-gray-200 placeholder:text-gray-600 outline-none transition-all focus:border-white/20"
                />

                <button
                  type="button"
                  aria-label={isSending ? "发送中" : "发送消息"}
                  onClick={onSend}
                  disabled={isSending || (!input.trim() && !attachedContext) || enabledAis.length === 0}
                  className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-200 text-black transition-colors hover:bg-white disabled:opacity-50"
                >
                  {isSending ? <Send className="h-4 w-4 animate-pulse" /> : <ArrowUp className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {attachedContext && (
              <div className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] text-gray-400">
                <Paperclip className="h-3.5 w-3.5" />
                <span className="max-w-56 truncate">{attachedContext.name}</span>
                <span className="text-gray-600">
                  {Math.max(1, Math.round(attachedContext.size / 1024))}KB
                </span>
                <button
                  type="button"
                  onClick={onClearAttachment}
                  className="rounded-full p-0.5 text-gray-500 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            <div className="mt-3 text-center">
              <span className="text-[10px] font-mono tracking-widest text-gray-600 uppercase">
                Shift + Enter 换行 // Enter 发送 // 最近 {contextRounds} 轮上下文
              </span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function DebateCard({
  message,
  side,
  profile,
}: {
  message: DebateTimelineItem;
  side: "A" | "B";
  profile?: DebateRoleProfile;
}) {
  const isA = side === "A";
  return (
    <article
      className={cn(
        "border-hairline relative rounded-[12px] border bg-[#242424] p-6 shadow-[0_0_20px_rgba(255,255,255,0.03)] transition-colors",
        isA ? "glow-amber" : "glow-cyan"
      )}
    >
      <div className={cn("flex items-center justify-between gap-3", !isA && "flex-row-reverse")}>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "border-hairline rounded px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.18em]",
              isA
                ? "border border-[#d4a574]/20 bg-[#d4a574]/10 text-[#d4a574]"
                : "border border-[#6b9ac4]/20 bg-[#6b9ac4]/10 text-[#6b9ac4]"
            )}
          >
            {isA ? "正方" : "反方"}
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-gray-500">
            R{message.round ?? "?"}
          </span>
        </div>
        <div className={cn("flex items-center gap-2", !isA && "flex-row-reverse")}>
          <ProviderLogo
            provider={profile?.provider ?? "custom"}
            avatar={profile?.avatar ?? profile?.name ?? message.aiName}
            color={profile?.color ?? undefined}
            size={28}
            className="!gap-0 shrink-0"
          />
          <span className="truncate text-xs text-gray-500">{profile?.name ?? message.aiName}</span>
        </div>
      </div>

      <div className="mt-4 text-[14px] leading-7 text-gray-300">
        <Streamdown>{message.content || ""}</Streamdown>
      </div>

      {message.isStreaming && message.content === "" && (
        <div className="mt-3 flex gap-1 py-1">
          <span className="typing-dot" />
          <span className="typing-dot" />
          <span className="typing-dot" />
        </div>
      )}
    </article>
  );
}

function ModeratorNoteCard({ message }: { message: DebateTimelineItem }) {
  const parsed = parseAttachedContext(message.content);

  return (
    <article className="rounded-[12px] border border-white/10 bg-white/[0.04] p-5 text-center shadow-[0_0_20px_rgba(255,255,255,0.02)]">
      <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#b4a8c9]/20 bg-[#2d2a33] px-3 py-1 text-[11px] font-medium tracking-[0.18em] text-[#b4a8c9]">
        <Lightbulb className="h-3.5 w-3.5" />
        下一轮采用
      </div>
      <div className="text-sm leading-7 text-gray-300">
        <Streamdown>{parsed.visibleContent || "已附加一条引导备注。"}</Streamdown>
      </div>
      {parsed.attachment && (
        <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-gray-400">
          <Paperclip className="h-3 w-3" />
          <span className="truncate">{parsed.attachment.name}</span>
        </div>
      )}
    </article>
  );
}

function ThirdRoleCard({
  message,
  roleMeta,
  profile,
}: {
  message: DebateTimelineItem;
  roleMeta: { label: string; hint: string; accent: string };
  profile?: DebateRoleProfile;
}) {
  return (
    <article
      className="rounded-[12px] border border-white/10 bg-[#242424] p-6 shadow-[0_0_20px_rgba(255,255,255,0.03)]"
      style={{
        borderColor: `${roleMeta.accent}33`,
        backgroundColor: `${roleMeta.accent}10`,
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            className="rounded border border-white/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.18em]"
            style={{
              borderColor: `${roleMeta.accent}33`,
              color: roleMeta.accent,
              backgroundColor: `${roleMeta.accent}12`,
            }}
          >
            {roleMeta.label}
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-gray-500">
            R{message.round ?? "?"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <ProviderLogo
            provider={profile?.provider ?? "custom"}
            avatar={profile?.avatar ?? profile?.name ?? message.aiName}
            color={profile?.color ?? undefined}
            size={28}
            className="!gap-0 shrink-0"
          />
          <span className="truncate text-xs text-gray-500">{profile?.name ?? message.aiName}</span>
        </div>
      </div>

      <div className="mt-4 text-[14px] leading-7 text-gray-300">
        <Streamdown>{message.content || ""}</Streamdown>
      </div>
    </article>
  );
}

function DarkSeatPanelCard({
  title,
  eyebrow,
  profile,
  empty,
  tone,
  roleMeta,
}: {
  title: string;
  eyebrow: string;
  profile?: DebateRoleProfile;
  empty: string;
  tone: string;
  roleMeta?: { label: string; hint: string; accent: string } | null;
}) {
  const fallback = profile?.name?.slice(0, 2) || title.slice(0, 1);

  return (
    <article className={cn("rounded-[18px] border p-4 shadow-[0_0_20px_rgba(255,255,255,0.03)]", tone)}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-gray-500">{eyebrow}</p>
          <h3 className="mt-1 text-base font-semibold text-gray-100">{title}</h3>
        </div>
        <ProviderLogo
          provider={profile?.provider ?? "custom"}
          avatar={profile?.avatar ?? profile?.name ?? fallback}
          color={profile?.color ?? undefined}
          size={28}
          className="!gap-0 shrink-0"
        />
      </div>

      {profile ? (
        <div className="mt-4 space-y-1">
          <p className="text-sm font-medium text-gray-100">{profile.name}</p>
          {roleMeta ? (
            <>
              <p className="text-xs font-medium" style={{ color: roleMeta.accent }}>
                {roleMeta.label}
              </p>
              <p className="text-xs leading-6 text-gray-400">{roleMeta.hint}</p>
            </>
          ) : profile.name === "你" ? (
            <p className="text-xs leading-6 text-gray-400">
              你是本场唯一的第三方介入者。底部输入的追问、补证和快评会在下一轮直接进入攻防上下文。
            </p>
          ) : (
            <p className="text-xs leading-6 text-gray-400">
              当前作为本场擂台的主要辩手参与实时攻防。
            </p>
          )}
        </div>
      ) : (
        <p className="mt-4 text-xs leading-6 text-gray-500">{empty}</p>
      )}
    </article>
  );
}

function DarkDraftLaneCard({
  side,
  title,
  hint,
  profile,
  roleMeta,
}: {
  side: "A" | "B" | "C";
  title: string;
  hint: string;
  profile?: DebateRoleProfile;
  roleMeta?: { label: string; hint: string; accent: string } | null;
}) {
  const meta = {
    A: { badge: "正方", accent: "#d4a574" },
    B: { badge: "反方", accent: "#6b9ac4" },
    C: { badge: roleMeta?.label ?? "第3席位", accent: roleMeta?.accent ?? "#b4a8c9" },
  }[side];
  const fallback = profile?.name?.slice(0, 2) || title.slice(0, 1);

  return (
    <article
      className="rounded-[20px] border bg-[#242424]/92 p-5 shadow-[0_0_20px_rgba(255,255,255,0.03)]"
      style={{ borderColor: `${meta.accent}33` }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="rounded border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.24em]"
            style={{
              borderColor: `${meta.accent}33`,
              color: meta.accent,
              backgroundColor: `${meta.accent}12`,
            }}
          >
            {meta.badge}
          </span>
          <span className="text-sm font-semibold text-gray-100">
            {profile?.name ?? title}
          </span>
        </div>
        <ProviderLogo
          provider={profile?.provider ?? "custom"}
          avatar={profile?.avatar ?? profile?.name ?? fallback}
          color={profile?.color ?? undefined}
          size={28}
          className="!gap-0 shrink-0"
        />
      </div>

      <p className="mt-4 text-sm leading-7 text-gray-400">
        {roleMeta ? roleMeta.hint : hint}
      </p>
    </article>
  );
}

function DarkDraftDebateStage({
  currentSessionId,
  debaterA,
  debaterB,
  debaterC,
  isDebating,
  thirdRoleMeta,
  onOpenDebateSetup,
}: {
  currentSessionId: number | null;
  debaterA?: DebateRoleProfile;
  debaterB?: DebateRoleProfile;
  debaterC?: DebateRoleProfile;
  isDebating: boolean;
  thirdRoleMeta?: { label: string; hint: string; accent: string } | null;
  onOpenDebateSetup: () => void;
}) {
  const heading = isDebating
    ? "正在启动这场擂台"
    : currentSessionId
      ? "这场擂台还没正式开打"
      : "先配置擂台，再开始实时裁决";
  const note = isDebating
    ? "系统正在让已选 AI 根据辩题自动站队。完成后会先展示阵营表态，再由你决定何时开始首轮攻防。"
    : currentSessionId
      ? "卷宗已建立，但双方还没正式进入攻防。配置辩题与席位后，系统会先展示阵营表态，再由你点击开始。"
      : "不再预塞示例论点。先确认参辩 AI 与辩题，系统会让所有 AI 先自行站队，而你作为唯一的第三方介入者加入。";

  return (
    <div className="space-y-8 pt-8">
      <div className="rounded-[20px] border border-white/10 bg-[#1c1c1e] p-5 shadow-[0_0_24px_rgba(255,255,255,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gray-500">
              Debate Draft
            </p>
            <h3 className="mt-3 text-2xl font-medium text-gray-100">{heading}</h3>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-gray-400">{note}</p>
          </div>
          <button
            type="button"
            onClick={onOpenDebateSetup}
            disabled={isDebating}
            className="rounded-full border border-[#b4a8c9]/20 bg-[#2d2a33] px-4 py-2 text-sm font-medium text-[#d7cfe5] transition-colors hover:bg-[#363240]"
          >
            {isDebating
              ? "正在启动..."
              : currentSessionId
                ? "重新配置擂台"
                : "配置擂台"}
          </button>
        </div>
      </div>

      {isDebating && (
        <div className="rounded-[18px] border border-[#b4a8c9]/20 bg-[#2d2a33] px-5 py-4 text-sm text-[#d7cfe5] shadow-[0_0_24px_rgba(180,168,201,0.08)]">
          <div className="flex items-center gap-2 font-medium">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#b4a8c9]" />
            正在邀请 AI 站队
          </div>
          <p className="mt-2 leading-7 text-gray-400">
            这一步会先让所有参辩模型各自选择更愿意捍卫的方向。站队完成后会先展示在页面上，再由你点击开始攻防。
          </p>
        </div>
      )}

      <div className="relative space-y-8">
        <div className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-white/5" />
        <div className="flex justify-center">
          <div className="rounded-full border border-white/10 bg-[#1a1a1a] px-3 py-1 text-xs font-mono text-gray-500">
            ROUND 01
          </div>
        </div>

        <div className="grid gap-8 md:grid-cols-[45%_10%_45%]">
          <div className="md:pr-8">
            <DarkDraftLaneCard
              side="A"
              title="正方席位"
              profile={debaterA}
              hint="第一轮立论会从左侧发起。先定正方，再让系统正式开打。"
            />
          </div>
          <div />
          <div className="md:pl-8">
            <DarkDraftLaneCard
              side="B"
              title="反方席位"
              profile={debaterB}
              hint="反方首轮驳论会沿着右侧时间线展开，和深色正式擂台保持同一阅读动线。"
            />
          </div>
        </div>

        <div className="flex justify-center">
          <div className="w-full max-w-2xl">
            <DarkDraftLaneCard
              side="C"
              title={debaterC?.name === "你" ? "你的介入位" : thirdRoleMeta?.label ?? "第 3 席位"}
              profile={debaterC}
              roleMeta={thirdRoleMeta}
              hint="这里不再由 AI 占位，而是保留给你。你的介入会在输入后插入下一轮攻防。"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function DarkDebateView({
  sessions,
  currentSessionId,
  currentSession,
  dbMessages,
  pendingUserMessage,
  streamingMessages,
  enabledAis,
  participantIds,
  input,
  attachedContext,
  isReadingAttachment,
  isSending,
  isDebating,
  contextRounds,
  currentRound,
  totalRounds,
  currentSessionThirdSeat,
  debaterA,
  debaterB,
  debaterC,
  chatMessagesRef,
  chatTextareaRef,
  fileInputRef,
  onScroll,
  onBackHome,
  onOpenSettings,
  onOpenAiSelector,
  onNewDebate,
  onOpenSession,
  onDeleteSession,
  onInputChange,
  onSend,
  onPickAttachment,
  onClearAttachment,
  onSwitchMode,
  onOpenDebateSetup,
  onStartDebate,
  onClaimDebateSide,
  onStopDebate,
  onQuickStance,
}: DarkWorkspaceProps) {
  const sessionGroups = groupSessions(sessions);
  const timeline = buildDebateTimeline(buildVisibleMessages(dbMessages, pendingUserMessage, streamingMessages));
  const roundGroups = findRoundGroups(buildVisibleMessages(dbMessages, pendingUserMessage, streamingMessages));
  const topic = deriveTopic(
    currentSession,
    dbMessages,
    pendingUserMessage,
    "尚未设置辩题"
  );
  const hasPreparedTeams = timeline.some(
    item =>
      item.round === 0 &&
      (item.side === "A" || item.side === "B")
  );
  const preparedSideAExists = timeline.some(
    item => item.round === 0 && item.side === "A"
  );
  const preparedSideBExists = timeline.some(
    item => item.round === 0 && item.side === "B"
  );
  const emptyPreparedSide =
    hasPreparedTeams && currentRound <= 0
      ? !preparedSideAExists
        ? "A"
        : !preparedSideBExists
          ? "B"
          : null
      : null;
  const canStartPreparedDebate =
    Boolean(currentSessionId) &&
    !isDebating &&
    currentRound <= 0 &&
    hasPreparedTeams &&
    !emptyPreparedSide;
  const displayRound = currentRound <= 0 ? 0 : Math.ceil(currentRound / 2);
  const progress = totalRounds > 0 ? Math.min((displayRound / totalRounds) * 100, 100) : 0;
  const thirdRoleMeta = currentSessionThirdSeat?.role ? ROLE_META[currentSessionThirdSeat.role] : null;
  const liveClock = new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date());
  const lastTimelineLength = timeline[timeline.length - 1]?.content.length ?? 0;
  const latestRefereeEntry = [...timeline].reverse().find(item => item.side === "C");
  const latestModeratorEntry = [...timeline].reverse().find(item => item.side === "U");
  const latestArgumentEntry = [...timeline]
    .reverse()
    .find(item => item.side === "A" || item.side === "B");

  useEffect(() => {
    const container = chatMessagesRef.current;
    if (!container) return;

    const frame = window.requestAnimationFrame(() => {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: timeline.length <= 1 ? "auto" : "smooth",
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [lastTimelineLength, timeline.length, chatMessagesRef]);

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#161616] text-zinc-200">
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between border-b border-white/5 bg-[#1c1c1c]/90 px-6 pr-20 backdrop-blur-md sm:pr-24">
        <button
          type="button"
          onClick={onBackHome}
          className="flex items-center gap-2 text-sm text-gray-400 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          返回首页
        </button>

        <div className="absolute left-1/2 flex -translate-x-1/2 items-center justify-center">
          <div className="flex items-center gap-2 rounded-full border border-[#b4a8c9]/20 bg-[#2d2a33] px-5 py-1.5 text-sm font-medium tracking-widest text-[#b4a8c9]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b4a8c9]" />
            你负责第三方介入
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs text-gray-500">
          <button
            type="button"
            onClick={() => onSwitchMode("chat")}
            className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 transition-colors hover:bg-white/10 hover:text-white"
          >
            回到圆桌
          </button>
          <button
            type="button"
            onClick={onNewDebate}
            className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 transition-colors hover:bg-white/10 hover:text-white"
          >
            新建擂台
          </button>
          <button
            type="button"
            className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 transition-colors hover:bg-white/10"
            onClick={onOpenSettings}
          >
            设置
          </button>
          {isDebating ? (
            <button
              type="button"
              onClick={onStopDebate}
              className="rounded-full border border-rose-500/20 bg-rose-500/10 px-3 py-1.5 text-rose-300 transition-colors hover:bg-rose-500/15"
            >
              <Square className="mr-1.5 h-3.5 w-3.5" />
              停止裁决
            </button>
          ) : emptyPreparedSide ? (
            <button
              type="button"
              onClick={() => onClaimDebateSide(emptyPreparedSide)}
              className="rounded-full border border-[#b4a8c9]/40 bg-[#2d2a33] px-3 py-1.5 font-medium text-[#d7cfe5] transition-colors hover:bg-[#363240]"
            >
              <Scale className="mr-1.5 inline h-3.5 w-3.5" />
              我来加入{emptyPreparedSide === "A" ? "正方" : "反方"}
            </button>
          ) : canStartPreparedDebate ? (
            <button
              type="button"
              onClick={onStartDebate}
              className="rounded-full border border-[#b4a8c9]/40 bg-[#2d2a33] px-3 py-1.5 font-medium text-[#d7cfe5] transition-colors hover:bg-[#363240]"
            >
              <Swords className="mr-1.5 inline h-3.5 w-3.5" />
              开始攻防
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenDebateSetup}
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 transition-colors hover:bg-white/10"
            >
              重设辩题
            </button>
          )}
          <span className="flex items-center gap-2 font-mono tracking-wider">
            <Clock3 className="h-4 w-4" />
            {liveClock}
          </span>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden xl:grid-cols-[320px_minmax(0,1fr)_340px]">
        <aside className="hidden min-h-0 border-r border-white/5 bg-[#191919]/90 xl:flex xl:flex-col">
          <div className="flex shrink-0 items-center justify-between border-b border-white/5 px-5 py-4">
            <h2 className="flex items-center gap-2 font-semibold text-gray-200">
              <History className="h-4 w-4 text-gray-500" />
              擂台卷宗
            </h2>
            <button
              type="button"
              onClick={onNewDebate}
              className="flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-white/5 hover:text-white"
              title="新建擂台"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3">
            {sessionGroups.length === 0 ? (
              <div className="px-3 py-10 text-sm text-gray-500">还没有擂台记录</div>
            ) : (
              <div className="space-y-4">
                {sessionGroups.map(group => (
                  <div key={group.label}>
                    <h3 className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.24em] text-gray-600">
                      {group.label}
                    </h3>
                    <div className="space-y-2">
                      {group.items.map(session => {
                        const isActive = currentSessionId === session.id;

                        return (
                          <div
                            key={session.id}
                            className={cn(
                              "group relative cursor-pointer overflow-hidden rounded-xl border px-3 py-3 transition-all",
                              isActive
                                ? "border-[#b4a8c9]/30 bg-[#252525] shadow-[0_0_20px_rgba(180,168,201,0.08)]"
                                : "border-transparent hover:border-white/5 hover:bg-white/5"
                            )}
                            onClick={() => onOpenSession(session.id)}
                          >
                            {isActive && (
                              <div className="absolute bottom-0 left-0 top-0 w-1 rounded-l-xl bg-[#b4a8c9]" />
                            )}

                            <div className="mb-2 flex items-start justify-between gap-2 pl-1">
                              <h4
                                className={cn(
                                  "line-clamp-2 text-[15px] font-medium leading-snug",
                                  isActive ? "text-gray-100" : "text-gray-300"
                                )}
                              >
                                {session.title}
                              </h4>
                              {isActive && (
                                <span className="shrink-0 rounded bg-[#b4a8c9]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#d7cfe5]">
                                  当前
                                </span>
                              )}
                            </div>

                            <div
                              className={cn(
                                "mt-2 flex items-center gap-4 pl-1 text-xs",
                                isActive ? "text-[#c7bdd9]" : "text-gray-500"
                              )}
                            >
                              <span className="flex items-center gap-1">
                                <Scale className="h-3.5 w-3.5" />
                                {session.debateRounds ?? 50}轮
                              </span>
                              <span className="flex items-center gap-1">
                                <Clock3 className="h-3.5 w-3.5" />
                                {formatSessionMeta(session)}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={event => {
                                event.stopPropagation();
                                onDeleteSession(session.id, session.title);
                              }}
                              className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md text-gray-400 opacity-0 transition-all hover:bg-white/5 hover:text-white group-hover:opacity-100"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col">
          <div
            ref={chatMessagesRef}
            onScroll={onScroll}
            className="scrollbar-hide relative flex-1 overflow-y-auto overscroll-contain"
          >
            <div className="mx-auto flex w-full max-w-5xl flex-col items-center px-8 pt-12 pb-8 text-center">
              <div className="mb-3 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-500">
                当前辩题
              </div>
              <h1 className="text-2xl font-medium tracking-wide text-gray-200">
                {topic}
              </h1>
            </div>

            <div className="mx-auto w-full max-w-5xl px-8 pb-32">
              <div className="sticky top-4 z-20 mb-8 flex items-start justify-between gap-4 px-4">
                <div className="flex items-center gap-3 rounded-[12px] border border-white/10 bg-[#242424]/90 px-4 py-2 shadow-[0_0_20px_rgba(255,191,0,0.05)] backdrop-blur-md">
                  <ProviderLogo
                    provider={debaterA?.provider ?? "custom"}
                    avatar={debaterA?.avatar ?? debaterA?.name ?? "正"}
                    color={debaterA?.color ?? undefined}
                    size={30}
                    className="!gap-0 shrink-0"
                  />
                  <div className="flex flex-col">
                    <span className="text-sm font-medium leading-none text-[#d4a574]">
                      {debaterA?.name || "正方待定"}
                    </span>
                    <span className="mt-1 text-[10px] text-gray-500">正方选手</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-[12px] border border-white/10 bg-[#242424]/90 px-4 py-2 shadow-[0_0_20px_rgba(107,154,196,0.05)] backdrop-blur-md">
                  <div className="flex flex-col text-right">
                    <span className="text-sm font-medium leading-none text-[#6b9ac4]">
                      {debaterB?.name || "反方待定"}
                    </span>
                    <span className="mt-1 text-[10px] text-gray-500">反方选手</span>
                  </div>
                  <ProviderLogo
                    provider={debaterB?.provider ?? "custom"}
                    avatar={debaterB?.avatar ?? debaterB?.name ?? "反"}
                    color={debaterB?.color ?? undefined}
                    size={30}
                    className="!gap-0 shrink-0"
                  />
                </div>
              </div>

              <div className="mb-8 flex items-center justify-between gap-4 rounded-[12px] border border-white/10 bg-white/5 px-4 py-3 text-xs text-gray-500">
                <span className="font-mono tracking-[0.22em]">DEBATE_PROGRESS</span>
                <div className="flex min-w-[220px] items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/5">
                    <div
                      className="h-full rounded-full bg-[#b4a8c9]"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <span className="w-20 text-right font-mono">{`${displayRound
                    .toString()
                    .padStart(2, "0")} / ${totalRounds}`}</span>
                </div>
              </div>

              {(canStartPreparedDebate || emptyPreparedSide) && (
                <div className="mb-8 flex items-center justify-between gap-4 rounded-[18px] border border-[#b4a8c9]/20 bg-[#2d2a33] px-5 py-4 text-sm text-[#d7cfe5] shadow-[0_0_24px_rgba(180,168,201,0.08)]">
                  <div>
                    <div className="font-medium">
                      {emptyPreparedSide
                        ? `站队完成，当前暂无 AI 选择${emptyPreparedSide === "A" ? "正方" : "反方"}`
                        : "站队完成，等待你开始首轮攻防"}
                    </div>
                    <p className="mt-1 leading-7 text-gray-400">
                      {emptyPreparedSide
                        ? `下方已展示所有 AI 的阵营表态。你可以直接从${emptyPreparedSide === "A" ? "正方" : "反方"}补位，发送首轮立场后系统会自动继续另一侧的攻防。`
                        : "下方已展示所有 AI 的阵营表态。确认之后点击开始，才会正式进入 ROUND 01。"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={onOpenDebateSetup}
                      className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm transition-colors hover:bg-white/10"
                    >
                      重设辩题
                    </button>
                    {emptyPreparedSide ? (
                      <button
                        type="button"
                        onClick={() => onClaimDebateSide(emptyPreparedSide)}
                        className="rounded-full border border-[#b4a8c9]/40 bg-[#3a3346] px-4 py-2 text-sm font-medium text-[#efeaf8] transition-colors hover:bg-[#433b52]"
                      >
                        <Scale className="mr-1.5 inline h-4 w-4" />
                        我来加入{emptyPreparedSide === "A" ? "正方" : "反方"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onStartDebate}
                        className="rounded-full border border-[#b4a8c9]/40 bg-[#3a3346] px-4 py-2 text-sm font-medium text-[#efeaf8] transition-colors hover:bg-[#433b52]"
                      >
                        <Swords className="mr-1.5 inline h-4 w-4" />
                        开始攻防
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="relative mb-16">
                <div className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-white/5" />

                {roundGroups.length === 0 ? (
                  <DarkDraftDebateStage
                    currentSessionId={currentSessionId}
                    debaterA={debaterA}
                    debaterB={debaterB}
                    debaterC={debaterC}
                    isDebating={isDebating}
                    thirdRoleMeta={thirdRoleMeta}
                    onOpenDebateSetup={onOpenDebateSetup}
                  />
                ) : (
                  <div className="space-y-10 pt-16">
                    {roundGroups.map(group => {
                      const sideA = group.items.filter(item => item.side === "A");
                      const sideB = group.items.filter(item => item.side === "B");
                      const sideC = group.items.filter(item => item.side === "C");
                      const sideU = group.items.filter(item => item.side === "U");
                      return (
                        <div key={group.round} className="relative">
                          <div className="mb-8 flex justify-center">
                            <div className="rounded-full border border-white/10 bg-[#1a1a1a] px-3 py-1 text-xs font-mono text-gray-500">
                              {group.round <= 0
                                ? "阵营表态"
                                : `ROUND ${`${group.round}`.padStart(2, "0")}`}
                            </div>
                          </div>

                          {sideU.length > 0 && (
                            <div className="mb-8 flex justify-center">
                              <div className="w-full max-w-2xl space-y-4">
                                {sideU.map(item => (
                                  <ModeratorNoteCard key={item.id} message={item} />
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="grid gap-8 md:grid-cols-[45%_10%_45%]">
                            <div className="space-y-6 md:pr-8">
                              {sideA.map(item => (
                                <DebateCard key={item.id} message={item} side="A" profile={debaterA} />
                              ))}
                            </div>
                            <div />
                            <div className="space-y-6 md:pl-8">
                              {sideB.map(item => (
                                <DebateCard key={item.id} message={item} side="B" profile={debaterB} />
                              ))}
                            </div>
                          </div>

                          {sideC.length > 0 && (
                            <div className="mt-8 flex justify-center">
                              <div className="w-full max-w-2xl">
                                {sideC.map(item => (
                                  <ThirdRoleCard
                                    key={item.id}
                                    message={item}
                                    roleMeta={thirdRoleMeta ?? ROLE_META.judge}
                                    profile={debaterC}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <aside className="hidden min-h-0 overflow-y-auto border-l border-white/5 bg-[#191919]/90 px-5 py-5 xl:block">
          <div className="space-y-4">
            <div className="rounded-[18px] border border-white/10 bg-[#242424]/90 p-5 shadow-[0_0_20px_rgba(255,255,255,0.03)]">
              <div className="flex items-center gap-2 text-gray-100">
                <Scale className="h-4 w-4 text-[#b4a8c9]" />
                <h2 className="text-sm font-semibold tracking-[0.16em] uppercase text-gray-400">
                  参辩阵容
                </h2>
              </div>
              <div className="mt-4 space-y-3">
                <DarkSeatPanelCard
                  title="正方"
                  eyebrow="Lead Side A"
                  profile={debaterA}
                  empty="当前还没有 AI 站在正方；若一直无人选择，你会从这一侧补位。"
                  tone="bg-[#2b2621] border-[#d4a574]/20"
                />
                <DarkSeatPanelCard
                  title="反方"
                  eyebrow="Lead Side B"
                  profile={debaterB}
                  empty="当前还没有 AI 站在反方；若一直无人选择，你会从这一侧补位。"
                  tone="bg-[#20262d] border-[#6b9ac4]/20"
                />
                <DarkSeatPanelCard
                  title="你的介入位"
                  eyebrow="Adaptive Seat"
                  profile={debaterC}
                  empty="你会作为第三方介入者出现在这里。"
                  tone="bg-[#262228] border-white/10"
                  roleMeta={thirdRoleMeta}
                />
              </div>
            </div>

            <div className="rounded-[18px] border border-white/10 bg-[#242424]/90 p-5 shadow-[0_0_20px_rgba(255,255,255,0.03)]">
              <div className="flex items-center gap-2 text-gray-100">
                <Lightbulb className="h-4 w-4 text-[#b4a8c9]" />
                <h2 className="text-sm font-semibold tracking-[0.16em] uppercase text-gray-400">
                  当前聚焦
                </h2>
              </div>
              <div className="mt-4 space-y-3 text-sm leading-7 text-gray-400">
                <p>
                  {latestRefereeEntry
                    ? `最近一次裁决：${truncateText(latestRefereeEntry.content)}`
                    : latestArgumentEntry
                      ? `最近一次核心攻防来自${latestArgumentEntry.aiName}：${truncateText(latestArgumentEntry.content)}`
                      : "先配置辩题与参辩 AI，再由系统生成真正的攻防与裁决摘要。"}
                </p>
                <p>
                  {latestModeratorEntry
                    ? `你的最新介入将用于 R${latestModeratorEntry.round ?? "?"}：${truncateText(parseAttachedContext(latestModeratorEntry.content).visibleContent || "已附加参考文件")}`
                    : thirdRoleMeta
                      ? `${thirdRoleMeta.label} 当前负责：${thirdRoleMeta.hint}`
                      : "你在底部输入的补充论据会作为“引导备注”直接插入时间线，并进入后续攻防。"}
                </p>
              </div>
            </div>
          </div>
        </aside>
      </main>

      <footer className="border-t border-white/5 bg-[#1a1a1a]/95 px-6 py-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl flex-col gap-3">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="inline-flex rounded-[12px] border border-white/10 bg-[#242424] p-1">
              <button
                type="button"
                onClick={() => onQuickStance("support")}
                className="inline-flex items-center gap-2 rounded-lg border border-[#d4a574]/20 bg-[#d4a574]/10 px-5 py-1.5 text-sm font-medium text-[#d4a574] transition-colors hover:bg-[#d4a574]/20"
              >
                <Scale className="h-4 w-4" />
                追问漏洞
              </button>
              <button
                type="button"
                onClick={() => onQuickStance("question")}
                className="inline-flex items-center gap-2 rounded-lg px-5 py-1.5 text-sm text-gray-500 transition-colors hover:text-[#6b9ac4] hover:bg-white/5"
              >
                <MessageSquare className="h-4 w-4" />
                要求举例
              </button>
            </div>
            <div className="h-4 w-px bg-white/10" />
            <button
              type="button"
              onClick={() => onQuickStance("neutral")}
              className="inline-flex items-center gap-1 text-xs text-gray-500 transition-colors hover:text-[#b4a8c9]"
            >
              <Lightbulb className="h-4 w-4" />
              申请裁判快评
            </button>
          </div>

          <div className="relative flex items-end gap-3 rounded-[12px] border border-white/10 bg-[#242424] p-2.5 shadow-[0_0_20px_rgba(0,0,0,0.35)] transition-all duration-300 focus-within:ring-1 focus-within:ring-white/10">
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept=".c,.cpp,.css,.csv,.go,.html,.java,.js,.json,.jsx,.log,.md,.py,.rb,.rs,.sh,.sql,.svg,.ts,.tsx,.txt,.xml,.yaml,.yml,text/*"
              onChange={onPickAttachment}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="添加附件"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-gray-500 transition-colors hover:bg-white/10 hover:text-gray-300"
            >
              {isReadingAttachment ? (
                <Upload className="h-4 w-4 animate-pulse" />
              ) : (
                <Paperclip className="h-4 w-4" />
              )}
            </button>
            <textarea
              ref={chatTextareaRef}
              value={input}
              onChange={event => onInputChange(event.target.value)}
              onKeyDown={event => {
                const shouldQuickSend =
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !(event.nativeEvent as KeyboardEvent).isComposing;

                if (shouldQuickSend) {
                  event.preventDefault();
                  onSend();
                }
              }}
              rows={3}
              className="min-h-[76px] max-h-[160px] flex-1 resize-none bg-transparent px-3 py-1.5 text-sm leading-relaxed text-gray-300 outline-none placeholder:text-gray-600"
              placeholder="输入你的追问、补证要求或裁判快评指令..."
            />
            <div className="mb-0.5 mr-0.5 flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={onOpenDebateSetup}
                title="配置本场擂台"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-white/5 hover:text-gray-300"
              >
                <Scale className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onSend}
                disabled={isSending || (!input.trim() && !attachedContext)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#333] text-gray-400 transition-all hover:border-white/20 hover:text-white disabled:opacity-50"
              >
                {isSending ? <Send className="h-4 w-4 animate-pulse" /> : <ArrowUp className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {attachedContext && (
            <div className="flex items-center justify-between gap-3 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-[11px] text-gray-400">
              <div className="flex min-w-0 items-center gap-2">
                <Paperclip className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{attachedContext.name}</span>
                <span className="text-gray-600">{Math.max(1, Math.round(attachedContext.size / 1024))}KB</span>
              </div>
              <button
                type="button"
                onClick={onClearAttachment}
                className="rounded-full p-0.5 text-gray-500 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          <div className="text-center">
            <span className="text-[11px] font-mono tracking-wide text-gray-600 uppercase">
              Shift + Enter 换行 // Enter 发送 // 发送后会继续把你的介入纳入下一轮攻防
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function DarkWorkspace(props: DarkWorkspaceProps) {
  if (props.mode === "debate") {
    return <DarkDebateView {...props} />;
  }

  return <DarkRoundtableView {...props} />;
}
