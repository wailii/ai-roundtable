import type { ChangeEvent, RefObject } from "react";
import {
  ArrowLeft,
  Clock3,
  History,
  MoreHorizontal,
  Paperclip,
  Plus,
  Send,
  Settings,
  Square,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Streamdown } from "streamdown";
import type { AiConfig, Message, Session, StreamingMessage } from "@/types";
import { PROVIDER_INFO } from "@/types";
import ProviderLogo from "@/components/ProviderLogo";
import { cn } from "@/lib/utils";

type AttachedContext = {
  name: string;
  mime: string;
  size: number;
  text: string;
};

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

  return [
    { label: "今天", items: groups.get("今天") ?? [] },
    { label: "昨天", items: groups.get("昨天") ?? [] },
    { label: "上周", items: groups.get("上周") ?? [] },
  ].filter(group => group.items.length > 0);
}

function deriveTopic(title?: string | null, latestUserMessage?: string | null) {
  if (title && title !== "新对话") return title;
  if (latestUserMessage?.trim()) {
    return latestUserMessage.trim().slice(0, 40);
  }
  return "尚未开始研讨";
}

type RoundtableWorkspaceProps = {
  sessions: Session[];
  currentSessionId: number | null;
  currentSession: Session | null | undefined;
  messages: Message[];
  streamingMessages: StreamingMessage[];
  enabledAis: AiConfig[];
  participantIds: number[];
  input: string;
  attachedContext: AttachedContext | null;
  isReadingAttachment: boolean;
  isSending: boolean;
  contextRounds: number;
  chatMessagesRef: RefObject<HTMLDivElement | null>;
  chatTextareaRef: RefObject<HTMLTextAreaElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onScroll: () => void;
  onBackHome: () => void;
  onOpenSettings: () => void;
  onOpenAiSelector: () => void;
  onSwitchToDebate: () => void;
  onNewChat: () => void;
  onOpenSession: (sessionId: number) => void;
  onDeleteSession: (sessionId: number, title: string) => void;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  onCopySummary: (text: string) => void;
  onPickAttachment: (event: ChangeEvent<HTMLInputElement>) => void;
  onClearAttachment: () => void;
};

export default function RoundtableWorkspace({
  sessions,
  currentSessionId,
  currentSession,
  messages,
  streamingMessages,
  enabledAis,
  participantIds,
  input,
  attachedContext,
  isReadingAttachment,
  isSending,
  contextRounds,
  chatMessagesRef,
  chatTextareaRef,
  fileInputRef,
  onScroll,
  onBackHome,
  onOpenSettings,
  onOpenAiSelector,
  onSwitchToDebate,
  onNewChat,
  onOpenSession,
  onDeleteSession,
  onInputChange,
  onSend,
  onStop,
  onPickAttachment,
  onClearAttachment,
}: RoundtableWorkspaceProps) {
  const sessionGroups = groupSessions(sessions);
  const activeMessages = [...messages, ...streamingMessages];
  const latestUserMessage = [...messages]
    .reverse()
    .find(message => message.role === "user")?.content;
  const topic = deriveTopic(currentSession?.title, latestUserMessage);
  const participantAis = (participantIds.length > 0 ? participantIds : enabledAis.map(ai => ai.id))
    .map(id => enabledAis.find(ai => ai.id === id))
    .filter(Boolean) as AiConfig[];
  const visibleParticipantAis = participantAis.slice(0, 6);
  const hiddenParticipantCount = Math.max(
    participantAis.length - visibleParticipantAis.length,
    0
  );
  const participantCount =
    participantAis.length > 0 ? participantAis.length : enabledAis.length;
  const topActionClass =
    "inline-flex h-8 items-center justify-center rounded-full border paper-hairline px-3 text-xs font-medium transition-colors";

  return (
    <div className="paper-workspace flex h-screen w-full flex-col overflow-hidden bg-[#ECEAE4] text-gray-800">
      <header className="relative flex h-14 shrink-0 items-center justify-between border-b paper-hairline bg-[#ECEAE4] px-6 pr-28 sm:pr-32">
        <div className="pointer-events-none absolute left-1/2 top-1/2 flex max-w-[42vw] -translate-x-1/2 -translate-y-1/2 items-center gap-2">
          <Users className="h-5 w-5 shrink-0 text-gray-700" />
          <h1 className="truncate text-center text-sm font-semibold tracking-wide text-gray-800 sm:text-base">
            圆桌派 - 学术研讨模式
          </h1>
        </div>

        <div className="min-w-[124px]">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex h-8 items-center gap-2 text-sm font-medium text-gray-600 transition-colors hover:text-black"
          >
            <ArrowLeft className="h-4 w-4" />
            返回首页
          </button>
        </div>

        <div className="ml-auto flex min-w-[236px] items-center justify-end gap-2">
            <button
              type="button"
              onClick={onNewChat}
              className={cn(
                topActionClass,
                "bg-white/70 text-gray-700 hover:bg-white hover:text-black"
              )}
            >
              新建研讨
            </button>
            <button
              type="button"
              onClick={onSwitchToDebate}
              className={cn(
                topActionClass,
                "bg-white/70 text-gray-600 hover:bg-white hover:text-black"
              )}
            >
              切到擂台
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border paper-hairline transition-colors hover:bg-black/5"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="relative z-0 flex min-h-0 w-[30%] min-w-[320px] max-w-[400px] flex-col border-r paper-hairline bg-[#ECEAE4]/50">
          <div className="flex shrink-0 items-center justify-between border-b border-black/5 px-5 py-4">
            <h2 className="flex items-center gap-2 font-semibold text-gray-800">
              <History className="h-4 w-4 text-gray-500" />
              过往研讨
            </h2>
            <button
              type="button"
              onClick={onNewChat}
              className="flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-black/5"
              title="新建研讨"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="paper-scrollbar flex-1 overflow-y-auto px-3 py-3">
            {sessionGroups.length === 0 ? (
              <div className="px-3 py-10 text-sm text-gray-400">还没有研讨记录</div>
            ) : (
              <div className="space-y-6">
                {sessionGroups.map(group => (
                  <div key={group.label}>
                    <h3 className="mb-2 px-3 text-xs font-medium uppercase tracking-[0.22em] text-gray-400">
                      {group.label}
                    </h3>
                    <div className="space-y-1">
                      {group.items.map(session => {
                        const isActive = currentSessionId === session.id;
                        let participantCount = 0;

                        try {
                          participantCount = JSON.parse(session.participantIds ?? "[]").length;
                        } catch {
                          participantCount = 0;
                        }

                        return (
                          <div
                            key={session.id}
                            className={cn(
                              "group relative cursor-pointer overflow-hidden rounded-[12px] border p-3 transition-all",
                              isActive
                                ? "border-[#d9cdb3] bg-[#F5E6C8] shadow-sm"
                                : "border-transparent hover:border-black/10 hover:bg-black/[0.02]"
                            )}
                            onClick={() => onOpenSession(session.id)}
                          >
                            {isActive && (
                              <div className="absolute bottom-0 left-0 top-0 w-1 rounded-l-[12px] bg-yellow-700" />
                            )}

                            <div className="mb-1.5 flex items-start justify-between pl-1">
                              <h4
                                className={cn(
                                  "line-clamp-1 text-[15px] font-medium leading-snug",
                                  isActive ? "text-gray-900" : "text-gray-700"
                                )}
                              >
                                {session.title}
                              </h4>
                              {isActive && (
                                <span className="ml-2 shrink-0 rounded bg-yellow-700/10 px-1.5 py-0.5 text-[10px] font-medium text-yellow-700">
                                  进行中
                                </span>
                              )}
                            </div>

                            <div
                              className={cn(
                                "mt-2 flex items-center gap-4 pl-1 text-xs",
                                isActive ? "text-yellow-800/70" : "text-gray-500"
                              )}
                            >
                              <span className="flex items-center gap-1">
                                <Users className="h-3.5 w-3.5" />
                                {Math.max(participantCount, 1)}位学者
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
                              className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md text-gray-400 opacity-0 transition-all hover:bg-black/5 hover:text-black group-hover:opacity-100"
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

        <section className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[#ECEAE4]">
          <div className="flex h-16 shrink-0 items-center justify-between border-b paper-hairline bg-white/30 px-6 backdrop-blur-sm">
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="rounded border border-gray-300 px-1.5 py-0.5 text-xs font-semibold text-gray-500">
                  当前议题
                </span>
                <h2 className="text-lg font-bold text-gray-800">{topic}</h2>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <span className="text-xs font-medium text-gray-500">
                参与学者 ({participantCount})
              </span>
              <div className="flex -space-x-2">
                {visibleParticipantAis.map(ai => {
                  return (
                    <ProviderLogo
                      key={ai.id}
                      provider={ai.provider}
                      avatar={ai.avatar}
                      color={ai.color}
                      size={32}
                      className="!gap-0 shrink-0"
                    />
                  );
                })}
                {hiddenParticipantCount > 0 && (
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border paper-hairline bg-white text-[11px] font-semibold text-gray-600">
                    +{hiddenParticipantCount}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenAiSelector}
                className="ml-2 flex h-8 w-8 items-center justify-center rounded-full border paper-hairline text-gray-500 transition-colors hover:bg-black/5 hover:text-black"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            ref={chatMessagesRef}
            onScroll={onScroll}
            className="paper-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-8 py-8"
          >
            {activeMessages.length === 0 ? (
              <RoundtableDraftState
                topic={topic}
                participantCount={participantCount}
              />
            ) : (
              <div className="flex flex-col gap-8">
                <div className="flex items-center justify-center gap-4">
                  <div className="h-px w-16 bg-black/10" />
                  <span className="text-xs font-medium text-gray-400">
                    {currentSession ? `${formatSessionMeta(currentSession)} 开始` : "本轮研讨进行中"}
                  </span>
                  <div className="h-px w-16 bg-black/10" />
                </div>

                {activeMessages.map((message, index) => {
                  const aiConfig =
                    "aiConfigId" in message && message.aiConfigId
                      ? enabledAis.find(ai => ai.id === message.aiConfigId)
                      : undefined;

                  return (
                    <RoundtableMessageItem
                      key={message.id ?? `stream-${index}`}
                      message={message}
                      aiConfig={aiConfig}
                      roleLabel={
                        aiConfig
                          ? PROVIDER_INFO[aiConfig.provider]?.label ?? aiConfig.name
                          : "学术研讨"
                      }
                    />
                  );
                })}
              </div>
            )}
          </div>

          <div className="shrink-0 border-t paper-hairline bg-[#ECEAE4]/90 px-6 py-4 shadow-[0_-4px_20px_rgba(0,0,0,0.03)] backdrop-blur-md">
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
                onClick={() => fileInputRef.current?.click()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border paper-hairline bg-white text-gray-500 transition-colors hover:bg-black/5 hover:text-black"
                title="上传参考资料"
              >
                {isReadingAttachment ? (
                  <Upload className="h-4 w-4 animate-pulse" />
                ) : (
                  <Paperclip className="h-4 w-4" />
                )}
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
                  placeholder="向圆桌提出新问题，或回应某位学者..."
                  className="min-h-[72px] h-[72px] max-h-[180px] w-full resize-none overflow-hidden rounded-[12px] border paper-hairline bg-[#FAF9F6] px-4 py-3 pr-14 text-[15px] leading-relaxed text-gray-800 placeholder:text-gray-400 shadow-inner outline-none transition-all focus:border-gray-400 focus:ring-1 focus:ring-gray-400"
                />

                <button
                  type="button"
                  onClick={isSending ? onStop : onSend}
                  disabled={!isSending && !input.trim() && !attachedContext}
                  className="absolute bottom-2 right-2 flex h-8 min-w-8 items-center justify-center rounded-lg bg-gray-800 px-2 text-white shadow-sm transition-colors hover:bg-black disabled:opacity-50"
                >
                  {isSending ? <Square className="h-3.5 w-3.5" /> : <Send className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {attachedContext && (
              <div className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full border paper-hairline bg-white px-3 py-1.5 text-[11px] text-gray-700">
                <Paperclip className="h-3.5 w-3.5" />
                <span className="max-w-56 truncate">{attachedContext.name}</span>
                <span className="text-gray-400">
                  {Math.max(1, Math.round(attachedContext.size / 1024))}KB
                </span>
                <button
                  type="button"
                  className="rounded-full p-0.5 text-gray-400 transition-colors hover:bg-black/5 hover:text-black"
                  onClick={onClearAttachment}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            <div className="mt-2 text-center">
              <span className="text-[10px] text-gray-400">
                Shift + Enter 换行 · Enter 发送 · 最近 {contextRounds} 轮上下文
              </span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function RoundtableMessageItem({
  message,
  aiConfig,
  roleLabel,
}: {
  message: Message | StreamingMessage;
  aiConfig?: AiConfig;
  roleLabel: string;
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
        <div className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gray-800 text-sm font-bold text-white shadow-sm">
          我
        </div>
        <div className="flex max-w-[75%] flex-col items-end">
          <div className="mb-1 mr-1 text-xs text-gray-400">{time}</div>
          <div className="seminar-bubble-user relative z-10 rounded-[12px] border paper-hairline bg-[#E2DFD8] p-4 text-[15px] leading-relaxed text-gray-800 paper-soft-shadow">
            {parsed.visibleContent ? (
              <p className="whitespace-pre-wrap">{parsed.visibleContent}</p>
            ) : (
              <p>已附加文件上下文</p>
            )}
            {parsed.attachment && (
              <div className="mt-3 inline-flex items-center gap-2 rounded-full border paper-hairline bg-white/70 px-3 py-1 text-[11px] text-gray-600">
                <Paperclip className="h-3 w-3" />
                <span className="truncate">{parsed.attachment.name}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const aiName = "aiName" in message ? message.aiName ?? aiConfig?.name ?? "学者" : aiConfig?.name ?? "学者";
  const isStreaming = "isStreaming" in message ? message.isStreaming : false;
  const provider = aiConfig?.provider ?? "custom";

  return (
    <div className="flex items-start gap-4">
      <ProviderLogo
        provider={provider}
        avatar={aiConfig?.avatar ?? aiName}
        color={aiConfig?.color ?? undefined}
        size={40}
        className="!gap-0 mt-1 shrink-0"
      />
      <div className="flex max-w-[80%] flex-col items-start">
        <div className="mb-1 ml-1 flex items-center gap-2">
          <span className="text-sm font-semibold text-gray-700">{aiName}</span>
          <span className="rounded bg-black/5 px-1.5 py-0.5 text-[10px] text-gray-500">
            {roleLabel}
          </span>
          <span className="ml-1 text-xs text-gray-400">
            {isStreaming ? "正在输入..." : time}
          </span>
        </div>
        <div className="seminar-bubble-ai relative z-10 rounded-[12px] border paper-hairline bg-[#FAF9F6] p-4 text-[15px] leading-relaxed text-gray-800 paper-soft-shadow">
          <Streamdown className="prose-dark">{message.content || ""}</Streamdown>
          {isStreaming && !message.content && (
            <div className="flex gap-1.5 items-center py-1">
              <div className="h-2 w-2 animate-bounce rounded-full bg-gray-400" />
              <div
                className="h-2 w-2 animate-bounce rounded-full bg-gray-400"
                style={{ animationDelay: "0.2s" }}
              />
              <div
                className="h-2 w-2 animate-bounce rounded-full bg-gray-400"
                style={{ animationDelay: "0.4s" }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RoundtableDraftState({
  topic,
  participantCount,
}: {
  topic: string;
  participantCount: number;
}) {
  return (
    <div className="flex h-full items-center justify-center px-4">
      <div className="w-full max-w-2xl rounded-[28px] border paper-hairline bg-[linear-gradient(180deg,rgba(255,255,255,0.78),rgba(247,245,239,0.92))] p-8 text-center paper-soft-shadow">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border paper-hairline bg-white text-gray-700 shadow-sm">
          <Users className="h-7 w-7" />
        </div>
        <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.3em] text-gray-400">
          Draft Roundtable
        </p>
        <h3 className="mt-3 text-3xl font-semibold text-gray-900">
          开启一场新的圆桌研讨
        </h3>
        <p className="mt-4 text-sm leading-7 text-gray-600">
          {topic === "尚未开始研讨"
            ? "先确认参与 AI，再直接从底部输入框发起问题，或者切到擂台开始对抗式推演。"
            : `当前草稿议题是“${topic}”。先确认参与 AI，再直接从底部输入框发起问题，或者切到擂台开始对抗式推演。`}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs text-gray-500">
          <span className="rounded-full border paper-hairline bg-white px-3 py-1.5">
            {Math.max(participantCount, 1)} 个 AI 可参与
          </span>
          <span className="rounded-full border paper-hairline bg-white px-3 py-1.5">
            支持附件上下文
          </span>
          <span className="rounded-full border paper-hairline bg-white px-3 py-1.5">
            多轮协同回复
          </span>
        </div>
      </div>
    </div>
  );
}
