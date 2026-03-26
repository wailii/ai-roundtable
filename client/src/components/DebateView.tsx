import { useEffect, type ChangeEvent, type RefObject, useRef } from "react";
import {
  ArrowLeft,
  ArrowUp,
  Clock3,
  CircleDot,
  FileStack,
  Gavel,
  History,
  Paperclip,
  Play,
  Scale,
  Square,
  Swords,
  TimerReset,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Streamdown } from "streamdown";
import type {
  DebateThirdRole,
  Message,
  Session,
  StreamingMessage,
} from "@/types";
import { cn } from "@/lib/utils";
import ProviderLogo from "@/components/ProviderLogo";

type DebateRoleProfile = {
  name: string;
  avatar?: string | null;
  color?: string | null;
  provider?: string;
  role?: DebateThirdRole | null;
};

type DebateTimelineEntry = {
  id: string;
  side: "A" | "B" | "C" | "U";
  speaker: string;
  round: number | null;
  content: string;
  isStreaming: boolean;
};

type AttachedContext = {
  name: string;
  mime: string;
  size: number;
  text: string;
};

interface DebateViewProps {
  sessions: Session[];
  currentSessionId: number | null;
  currentSession?: Session | null;
  messages: (Message | StreamingMessage)[];
  input: string;
  attachedContext: AttachedContext | null;
  isReadingAttachment: boolean;
  isSending: boolean;
  chatTextareaRef: RefObject<HTMLTextAreaElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  debaterA?: DebateRoleProfile;
  debaterB?: DebateRoleProfile;
  debaterC?: DebateRoleProfile;
  isDebating: boolean;
  currentRound?: number;
  totalRounds?: number;
  contextRounds?: number;
  onBackHome: () => void;
  onOpenSettings: () => void;
  onSwitchMode: (mode: "chat" | "debate") => void;
  onNewDebate: () => void;
  onOpenSession: (sessionId: number) => void;
  onDeleteSession: (sessionId: number, title: string) => void;
  onOpenDebateSetup: () => void;
  onStartDebate: () => void;
  onClaimDebateSide: (side: "A" | "B") => void;
  onStopDebate: () => void;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onPickAttachment: (event: ChangeEvent<HTMLInputElement>) => void;
  onClearAttachment: () => void;
  onQuickStance: (kind: "support" | "question" | "neutral") => void;
}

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

const ROLE_META: Record<
  DebateThirdRole,
  { label: string; hint: string; accent: string; tint: string }
> = {
  gap_finder: {
    label: "补缺官",
    hint: "实时指出双方漏掉的变量、证据和关键前提。",
    accent: "#6C7A57",
    tint: "#EEF0E7",
  },
  judge: {
    label: "裁判官",
    hint: "跟踪当前攻防得失，给出阶段性裁决倾向。",
    accent: "#8D5A3B",
    tint: "#F5E9DE",
  },
  summarizer: {
    label: "总结官",
    hint: "收束分歧与共识，维持辩论的结论密度。",
    accent: "#5B6476",
    tint: "#ECEFF5",
  },
};

const SIDE_META = {
  A: {
    eyebrow: "Proposition",
    label: "正方立论",
    badge: "正方",
    cardClass: "bg-[#F7EEE1] border-[#D4B596] text-[#6C4627]",
    accent: "#8D5A3B",
  },
  B: {
    eyebrow: "Opposition",
    label: "反方驳论",
    badge: "反方",
    cardClass: "bg-[#EEF2F7] border-[#B8C7D8] text-[#45566E]",
    accent: "#4C5D78",
  },
  C: {
    eyebrow: "Arbiter",
    label: "实时裁决",
    badge: "裁决",
    cardClass: "bg-[#F4ECE5] border-[#D4B39F] text-[#6E4937]",
    accent: "#7B4E38",
  },
  U: {
    eyebrow: "Next Input",
    label: "下一轮采用",
    badge: "采用中",
    cardClass: "bg-[#F3F1F8] border-[#CFC7E4] text-[#5E5875]",
    accent: "#7C73A3",
  },
} as const;

function getDisplayedRound(currentTurn: number) {
  if (currentTurn <= 0) {
    return 0;
  }
  return Math.ceil(currentTurn / 2);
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

function deriveTopic(
  currentSession: Session | null | undefined,
  messages: (Message | StreamingMessage)[]
) {
  if (currentSession?.debateTopic?.trim()) {
    return currentSession.debateTopic.trim();
  }

  const userTopic = messages.find(
    message => "role" in message && message.role === "user"
  );
  if (userTopic && "content" in userTopic && userTopic.content.trim()) {
    return userTopic.content.trim();
  }

  if (currentSession?.title && currentSession.title !== "新对话") {
    return currentSession.title.replace(/^擂台：/, "").trim();
  }

  return "当生成式 AI 变成基础设施之后，人的判断力会更重要还是更稀缺？";
}

function deriveStatus(
  currentSession: Session | null | undefined,
  isDebating: boolean,
  currentSessionId: number | null,
  hasPreparedTeams: boolean,
  currentRound: number
) {
  if (isDebating) {
    return {
      label: "实时推演中",
      note: "系统正在滚动生成攻防与裁决。",
      tone: "bg-[#F7EEE1] text-[#8D5A3B] border-[#D4B596]",
    };
  }

  if (!currentSessionId) {
    return {
      label: "草拟中",
      note: "配置参辩 AI 与议题后，即可进入实时裁决。",
      tone: "bg-[#F2F0EA] text-[#5F5A51] border-black/10",
    };
  }

  if (currentSession?.debateStatus === "finished") {
    return {
      label: "已完成",
      note: "本场擂台已结束，可继续查看裁决记录。",
      tone: "bg-[#EAF2EA] text-[#45624A] border-[#B9D0BC]",
    };
  }

  if (hasPreparedTeams && currentRound <= 0) {
    return {
      label: "已站队",
      note: "阵营表态已经生成并展示在下方。确认后点击“开始攻防”，再进入首轮时间线。",
      tone: "bg-[#F7EEE1] text-[#8D5A3B] border-[#D4B596]",
    };
  }

  if (currentSession?.debateStatus === "paused") {
    return {
      label: "已暂停",
      note: "记录已保留，可重新配置后继续推演。",
      tone: "bg-[#ECEFF5] text-[#4F5E76] border-[#C5CFDF]",
    };
  }

  return {
    label: "待开始",
    note: "裁决卷宗已建立，等待发起本场辩论。",
    tone: "bg-[#F2F0EA] text-[#5F5A51] border-black/10",
  };
}

function buildTimeline(
  messages: (Message | StreamingMessage)[]
): DebateTimelineEntry[] {
  const debateMessages = messages.filter(message => {
    const role = "role" in message ? message.role : "assistant";
    const side =
      "debateSide" in message
        ? message.debateSide
        : (message as Message).debateSide;
    return role === "user" || side === "A" || side === "B" || side === "C";
  });

  return debateMessages.map((message, index) => {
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
    const speaker =
      role === "user"
        ? side === "U"
          ? "引导者"
          : rawAiName ?? "你"
        : rawAiName ?? SIDE_META[side as "A" | "B" | "C" | "U"].label;
    const isStreaming =
      "isStreaming" in message ? message.isStreaming : false;

    return {
      id: `${side}-${round ?? "x"}-${index}`,
      side: side as "A" | "B" | "C" | "U",
      speaker,
      round,
      content: "content" in message ? message.content : "",
      isStreaming,
    };
  });
}

function getSampleTimeline(): DebateTimelineEntry[] {
  return [
    {
      id: "sample-a",
      side: "A",
      speaker: "DeepSeek",
      round: 1,
      content:
        "效率被外包后，真正稀缺的将不再是生成能力，而是提出问题、判断证据和统摄复杂性的能力。",
      isStreaming: false,
    },
    {
      id: "sample-b",
      side: "B",
      speaker: "智谱清言",
      round: 1,
      content:
        "问题在于，判断力并不会自动增长。若人类长期跳过推演过程，判断本身也会随之变浅，最终形成对机器输出的依赖性信任。",
      isStreaming: false,
    },
    {
      id: "sample-c",
      side: "C",
      speaker: "Kimi · 裁判官",
      round: 1,
      content:
        "当前阶段反方在“判断力会不会自然增长”这一点上抓住了前提漏洞；正方则在长期结构性机会判断上更有张力。",
      isStreaming: false,
    },
  ];
}

function getProgress(currentRound: number, totalRounds: number) {
  if (totalRounds <= 0) return 0;
  const displayRound = currentRound <= 0 ? 0 : Math.ceil(currentRound / 2);
  return Math.max(0, Math.min((displayRound / totalRounds) * 100, 100));
}

function groupTimelineByRound(entries: DebateTimelineEntry[]) {
  const groups = new Map<number, DebateTimelineEntry[]>();

  entries.forEach(entry => {
    const round = entry.round ?? 0;
    const list = groups.get(round) ?? [];
    list.push(entry);
    groups.set(round, list);
  });

  return Array.from(groups.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([round, items]) => ({ round, items }));
}

function truncateText(content: string, limit = 110) {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) {
    return normalized;
  }
  return `${normalized.slice(0, limit)}...`;
}

function SpeakerMark({
  profile,
  fallback,
}: {
  profile?: DebateRoleProfile;
  fallback: string;
}) {
  if (profile?.provider) {
    return (
      <ProviderLogo
        provider={profile.provider}
        avatar={profile.avatar}
        color={profile.color ?? undefined}
        size={28}
      />
    );
  }

  return (
    <div className="flex h-7 w-7 items-center justify-center rounded-full border border-black/10 bg-white text-[11px] font-semibold text-gray-700">
      {fallback}
    </div>
  );
}

function SideRosterCard({
  title,
  eyebrow,
  profile,
  empty,
  tone,
}: {
  title: string;
  eyebrow: string;
  profile?: DebateRoleProfile;
  empty: string;
  tone: string;
}) {
  const roleMeta = profile?.role ? ROLE_META[profile.role] : null;
  const fallback = profile?.name?.slice(0, 2) || title.slice(0, 1);

  return (
    <article className={cn("rounded-[18px] border p-4 paper-soft-shadow", tone)}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] opacity-65">{eyebrow}</p>
          <h3 className="mt-1 text-base font-semibold text-gray-900">{title}</h3>
        </div>
        <SpeakerMark profile={profile} fallback={fallback} />
      </div>

      {profile ? (
        <div className="mt-4 space-y-1">
          <p className="text-sm font-medium text-gray-900">{profile.name}</p>
          {roleMeta ? (
            <>
              <p className="text-xs font-medium" style={{ color: roleMeta.accent }}>
                {roleMeta.label}
              </p>
              <p className="text-xs leading-6 text-gray-600">{roleMeta.hint}</p>
            </>
          ) : profile.name === "你" ? (
            <p className="text-xs leading-6 text-gray-600">
              你是本场唯一的第三方介入者。底部输入的追问、补证和裁决意见会在下一轮直接进入攻防上下文。
            </p>
          ) : (
            <p className="text-xs leading-6 text-gray-600">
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

function DraftLaneCard({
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
  const meta = SIDE_META[side];
  const fallback = profile?.name?.slice(0, 2) || title.slice(0, 1);

  return (
    <article
      className="rounded-[20px] border bg-white/80 p-5 paper-soft-shadow backdrop-blur-sm"
      style={{ borderColor: `${meta.accent}35` }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              "rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.24em]",
              meta.cardClass
            )}
          >
            {meta.badge}
          </span>
          <span className="text-sm font-semibold text-gray-900">
            {profile?.name ?? title}
          </span>
        </div>
        <SpeakerMark profile={profile} fallback={fallback} />
      </div>

      <p className="mt-4 text-sm leading-7 text-gray-600">
        {roleMeta ? roleMeta.hint : hint}
      </p>
    </article>
  );
}

function DraftDebateStage({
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
      : "先配置擂台，再进入实时裁决";
  const note = isDebating
    ? "系统正在让已选 AI 根据辩题自动站队。完成后会先展示阵营表态，再由你决定何时开始首轮攻防。"
    : currentSessionId
      ? "卷宗已经建立，但你还没发起这一场攻防。确认参辩 AI 和议题后，他们会先自行站队，展示表态结果后再由你点击开始。"
      : "不再预填示例攻防。先确认参辩 AI 与议题，系统会让所有 AI 先自行分边，你则作为唯一的第三方介入者加入。";

  return (
    <div className="relative mx-auto max-w-5xl space-y-8 pb-12">
      <div className="rounded-[18px] border paper-hairline bg-[#F7F3EB] p-5 paper-soft-shadow">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.28em] text-gray-400">
              实时裁决草稿
            </p>
            <h3 className="mt-3 text-2xl font-semibold text-gray-900">{heading}</h3>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-gray-600">{note}</p>
          </div>
          <button
            type="button"
            onClick={onOpenDebateSetup}
            disabled={isDebating}
            className="inline-flex items-center gap-2 rounded-full border border-[#D4B596] bg-[#F5E8D8] px-4 py-2 text-sm font-medium text-[#7C552E] transition-colors hover:bg-[#F0DFC9]"
          >
            <Play className="h-4 w-4" />
            {isDebating
              ? "正在启动..."
              : currentSessionId
                ? "重新配置擂台"
                : "配置擂台"}
          </button>
        </div>
      </div>

      {isDebating && (
        <div className="rounded-[18px] border border-[#D4B596] bg-[#F7EEE1] px-5 py-4 text-sm text-[#8D5A3B] paper-soft-shadow">
          <div className="flex items-center gap-2 font-medium">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#8D5A3B]" />
            正在邀请 AI 站队
          </div>
          <p className="mt-2 leading-7">
            这一步会先让所有参辩模型各自选择更愿意捍卫的方向。站队完成后会先展示在页面上，再由你点击开始攻防。
          </p>
        </div>
      )}

      <div className="relative space-y-8">
        <div className="pointer-events-none absolute left-1/2 top-0 bottom-0 hidden w-px -translate-x-1/2 bg-black/10 md:block" />
        <div className="flex justify-center">
          <div className="rounded-full border paper-hairline bg-[#F7F4ED] px-3 py-1 text-xs font-mono text-gray-500">
            ROUND 01
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-[45%_10%_45%] md:gap-8">
          <div className="md:pr-8">
            <DraftLaneCard
              side="A"
              title="正方席位"
              profile={debaterA}
              hint="第一轮立论会从这里开始。先明确谁站正方，再让系统正式开打。"
            />
          </div>
          <div />
          <div className="md:pl-8">
            <DraftLaneCard
              side="B"
              title="反方席位"
              profile={debaterB}
              hint="反方首轮驳论会沿着右侧时间线展开，和深色擂台保持同一阅读结构。"
            />
          </div>
        </div>

        <div className="flex justify-center">
          <div className="w-full max-w-2xl">
            <DraftLaneCard
              side="C"
              title={debaterC?.name === "你" ? "你的介入位" : thirdRoleMeta?.label ?? "第 3 席位"}
              profile={debaterC}
              roleMeta={thirdRoleMeta}
              hint="这里不再由 AI 占位，而是保留给你。你的介入不会每轮强制触发，而是在你输入时插入下一轮攻防。"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function TimelineCard({
  entry,
  isSample,
  className,
}: {
  entry: DebateTimelineEntry;
  isSample: boolean;
  className?: string;
}) {
  const meta = SIDE_META[entry.side];
  const isReferee = entry.side === "C";
  const isModerator = entry.side === "U";
  const parsed = isModerator
    ? parseAttachedContext(entry.content)
    : { visibleContent: entry.content, attachment: null as AttachedContext | null };

  return (
    <article
      className={cn(
        "relative rounded-[20px] border bg-white/80 p-5 paper-soft-shadow backdrop-blur-sm",
        isSample && "opacity-80",
        className
      )}
      style={{
        borderColor: `${meta.accent}40`,
        backgroundColor: isReferee ? "#F9F2EC" : isModerator ? "#F4F2FA" : undefined,
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              "rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.24em]",
              meta.cardClass
            )}
          >
            {meta.eyebrow}
          </span>
          <span className="text-sm font-semibold text-gray-900">{entry.speaker}</span>
          {isModerator && (
            <span className="rounded-full border border-[#CFC7E4] bg-white/70 px-2 py-0.5 text-[10px] font-medium text-[#7C73A3]">
              将在本轮优先采用
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-gray-500">
          <span>{meta.badge}</span>
          <span>/</span>
          <span>R{entry.round ?? "?"}</span>
        </div>
      </div>

      <div className="mt-4 text-[15px] leading-8 text-gray-700">
        <Streamdown className="prose-dark">
          {parsed.visibleContent || ""}
        </Streamdown>
      </div>

      {parsed.attachment && (
        <div className="mt-4 inline-flex items-center gap-2 rounded-full border paper-hairline bg-white/70 px-3 py-1 text-[11px] text-gray-500">
          <Paperclip className="h-3 w-3" />
          <span className="truncate">{parsed.attachment.name}</span>
        </div>
      )}

      {entry.isStreaming && entry.content === "" && (
        <div className="mt-4 flex gap-1">
          <span className="typing-dot" />
          <span className="typing-dot" />
          <span className="typing-dot" />
        </div>
      )}

      {entry.isStreaming && entry.content !== "" && (
        <span className="mt-4 inline-block h-4 w-0.5 animate-pulse bg-current align-middle opacity-70" />
      )}
    </article>
  );
}

export default function DebateView({
  sessions,
  currentSessionId,
  currentSession,
  messages,
  input,
  attachedContext,
  isReadingAttachment,
  isSending,
  chatTextareaRef,
  fileInputRef,
  debaterA,
  debaterB,
  debaterC,
  isDebating,
  currentRound = 0,
  totalRounds = 50,
  contextRounds = 5,
  onBackHome,
  onOpenSettings,
  onSwitchMode,
  onNewDebate,
  onOpenSession,
  onDeleteSession,
  onOpenDebateSetup,
  onStartDebate,
  onClaimDebateSide,
  onStopDebate,
  onInputChange,
  onSend,
  onPickAttachment,
  onClearAttachment,
  onQuickStance,
}: DebateViewProps) {
  const timelineRef = useRef<HTMLDivElement>(null);
  const sessionGroups = groupSessions(sessions);
  const topic = deriveTopic(currentSession, messages);
  const entries = buildTimeline(messages);
  const hasPreparedTeams = entries.some(
    entry =>
      entry.round === 0 &&
      (entry.side === "A" || entry.side === "B")
  );
  const preparedSideAExists = entries.some(
    entry => entry.round === 0 && entry.side === "A"
  );
  const preparedSideBExists = entries.some(
    entry => entry.round === 0 && entry.side === "B"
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
  const status = deriveStatus(
    currentSession,
    isDebating,
    currentSessionId,
    hasPreparedTeams,
    currentRound
  );
  const showDraftTimeline = entries.length === 0;
  const usingSample = false;
  const timeline = entries;
  const roundGroups = groupTimelineByRound(timeline);
  const progress = getProgress(currentRound, totalRounds);
  const displayRound = getDisplayedRound(currentRound);
  const thirdRoleMeta = debaterC?.role ? ROLE_META[debaterC.role] : null;
  const lastEntryLength = timeline[timeline.length - 1]?.content.length ?? 0;
  const sessionClock = currentSession ? formatSessionMeta(currentSession) : "DRAFT";
  const latestRefereeEntry = [...timeline]
    .reverse()
    .find(entry => entry.side === "C");
  const latestModeratorEntry = [...timeline]
    .reverse()
    .find(entry => entry.side === "U");
  const latestArgumentEntry = [...timeline]
    .reverse()
    .find(entry => entry.side === "A" || entry.side === "B");

  useEffect(() => {
    const container = timelineRef.current;
    if (!container) return;

    const frame = window.requestAnimationFrame(() => {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: messages.length <= 1 ? "auto" : "smooth",
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [lastEntryLength, messages.length]);

  return (
    <div className="paper-workspace flex h-screen w-full flex-col overflow-hidden text-gray-800">
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between border-b paper-hairline bg-[#F6F2E9]/88 px-6 pr-20 backdrop-blur-md sm:pr-24">
        <button
          type="button"
          onClick={onBackHome}
          className="flex items-center gap-2 text-sm font-medium text-gray-600 transition-colors hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" />
          返回首页
        </button>

        <div className="absolute left-1/2 flex -translate-x-1/2 items-center justify-center">
          <div className="flex items-center gap-2 rounded-full border border-[#D4B596] bg-[#F5E8D8] px-5 py-1.5 text-sm font-medium tracking-widest text-[#8D5A3B]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#8D5A3B]" />
            你负责第三方介入
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs text-gray-500">
          <button
            type="button"
            onClick={() => onSwitchMode("chat")}
            className="rounded-full border border-black/10 bg-white/70 px-3 py-1.5 transition-colors hover:bg-white hover:text-black"
          >
            回到圆桌
          </button>
          <button
            type="button"
            onClick={onNewDebate}
            className="rounded-full border border-black/10 bg-white/70 px-3 py-1.5 transition-colors hover:bg-white hover:text-black"
          >
            新建擂台
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-full border border-black/10 bg-white/70 px-3 py-1.5 transition-colors hover:bg-white hover:text-black"
          >
            设置
          </button>
          {isDebating ? (
            <button
              type="button"
              onClick={onStopDebate}
              className="rounded-full border border-rose-500/20 bg-rose-500/10 px-3 py-1.5 text-rose-600 transition-colors hover:bg-rose-500/15"
            >
              <Square className="mr-1.5 inline h-3.5 w-3.5" />
              停止裁决
            </button>
          ) : emptyPreparedSide ? (
            <button
              type="button"
              onClick={() => onClaimDebateSide(emptyPreparedSide)}
              className="rounded-full border border-[#D4B596] bg-[#F5E8D8] px-3 py-1.5 font-medium text-[#8D5A3B] transition-colors hover:bg-[#F0DFC9]"
            >
              <Gavel className="mr-1.5 inline h-3.5 w-3.5" />
              我来加入{emptyPreparedSide === "A" ? "正方" : "反方"}
            </button>
          ) : canStartPreparedDebate ? (
            <button
              type="button"
              onClick={onStartDebate}
              className="rounded-full border border-[#D4B596] bg-[#F5E8D8] px-3 py-1.5 font-medium text-[#8D5A3B] transition-colors hover:bg-[#F0DFC9]"
            >
              <Play className="mr-1.5 inline h-3.5 w-3.5" />
              开始攻防
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenDebateSetup}
              className="rounded-full border border-black/10 bg-white/70 px-3 py-1.5 transition-colors hover:bg-white hover:text-black"
            >
              重设辩题
            </button>
          )}
          <span className="flex items-center gap-2 font-mono tracking-wider">
            <Clock3 className="h-4 w-4" />
            {sessionClock}
          </span>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden xl:grid-cols-[320px_minmax(0,1fr)_340px]">
        <aside className="hidden min-h-0 border-r paper-hairline bg-[#F6F3EC]/70 xl:flex xl:flex-col">
          <div className="flex shrink-0 items-center justify-between border-b border-black/5 px-5 py-4">
            <h2 className="flex items-center gap-2 font-semibold text-gray-800">
              <History className="h-4 w-4 text-gray-500" />
              擂台卷宗
            </h2>
            <button
              type="button"
              onClick={onNewDebate}
              className="flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-black/5"
              title="新建擂台"
            >
              <TimerReset className="h-4 w-4" />
            </button>
          </div>

          <div className="paper-scrollbar flex-1 overflow-y-auto px-3 py-3">
            {sessionGroups.length === 0 ? (
              <div className="px-3 py-10 text-sm text-gray-400">还没有擂台记录</div>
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

                        return (
                          <div
                            key={session.id}
                            className={cn(
                              "group relative cursor-pointer overflow-hidden rounded-[14px] border p-3 transition-all",
                              isActive
                                ? "border-[#D4B596] bg-[#F5E8D8] paper-soft-shadow"
                                : "border-transparent hover:border-black/10 hover:bg-black/[0.02]"
                            )}
                            onClick={() => onOpenSession(session.id)}
                          >
                            {isActive && (
                              <div className="absolute bottom-0 left-0 top-0 w-1 rounded-l-[14px] bg-[#8D5A3B]" />
                            )}

                            <div className="mb-2 flex items-start justify-between gap-2 pl-1">
                              <h4
                                className={cn(
                                  "line-clamp-2 text-[15px] font-medium leading-snug",
                                  isActive ? "text-gray-900" : "text-gray-700"
                                )}
                              >
                                {session.title}
                              </h4>
                              {isActive && (
                                <span className="shrink-0 rounded bg-[#8D5A3B]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#8D5A3B]">
                                  当前
                                </span>
                              )}
                            </div>

                            <div
                              className={cn(
                                "mt-2 flex items-center gap-4 pl-1 text-xs",
                                isActive ? "text-[#8D5A3B]/75" : "text-gray-500"
                              )}
                            >
                              <span className="flex items-center gap-1">
                                <Scale className="h-3.5 w-3.5" />
                                {session.debateRounds ?? 50}轮
                              </span>
                              <span className="flex items-center gap-1">
                                <CircleDot className="h-3.5 w-3.5" />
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
                              <Trash2 className="h-3.5 w-3.5" />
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

        <section className="flex min-h-0 min-w-0 flex-col border-r paper-hairline">
          <div
            ref={timelineRef}
            className="paper-scrollbar debate-ledger flex-1 overflow-y-auto px-6 py-8"
          >
            <div className="mx-auto flex w-full max-w-5xl flex-col items-center px-2 pb-8 text-center">
              <div className="mb-3 rounded-full border paper-hairline bg-white/70 px-3 py-1 text-xs text-gray-500">
                当前辩题
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-medium",
                    status.tone
                  )}
                >
                  {status.label}
                </span>
                <span className="rounded-full border paper-hairline bg-white/70 px-2.5 py-1 text-[11px] font-mono text-gray-500">
                  {currentSessionId ? `#${currentSessionId}` : "DRAFT"}
                </span>
              </div>
              <h2 className="mt-4 max-w-4xl text-2xl font-medium tracking-wide text-gray-900">
                {topic}
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-gray-600">
                {status.note}
              </p>
            </div>

            <div className="mx-auto w-full max-w-5xl pb-32">
              <div className="sticky top-4 z-20 mb-8 flex items-start justify-between gap-4 px-4">
                <div className="flex items-center gap-3 rounded-[12px] border border-[#D4B596]/45 bg-[#FBF3E8]/92 px-4 py-2 shadow-[0_10px_24px_rgba(141,90,59,0.08)] backdrop-blur-md">
                  <ProviderLogo
                    provider={debaterA?.provider ?? "custom"}
                    avatar={debaterA?.avatar ?? debaterA?.name ?? "正"}
                    color={debaterA?.color ?? undefined}
                    size={30}
                    className="!gap-0 shrink-0"
                  />
                  <div className="flex flex-col">
                    <span className="text-sm font-medium leading-none text-[#8D5A3B]">
                      {debaterA?.name || "正方待定"}
                    </span>
                    <span className="mt-1 text-[10px] text-gray-500">正方选手</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-[12px] border border-[#B8C7D8]/55 bg-[#F2F5F9]/92 px-4 py-2 shadow-[0_10px_24px_rgba(76,93,120,0.08)] backdrop-blur-md">
                  <div className="flex flex-col text-right">
                    <span className="text-sm font-medium leading-none text-[#4C5D78]">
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

              <div className="mb-8 flex items-center justify-between gap-4 rounded-[12px] border paper-hairline bg-white/70 px-4 py-3 text-xs text-gray-500 backdrop-blur-sm">
                <span className="font-mono tracking-[0.22em]">DEBATE_PROGRESS</span>
                <div className="flex min-w-[220px] items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/6">
                    <div
                      className="h-full rounded-full bg-[linear-gradient(90deg,#8D5A3B,#C29B75)] transition-[width] duration-500"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <span className="w-20 text-right font-mono">{`${displayRound
                    .toString()
                    .padStart(2, "0")} / ${totalRounds}`}</span>
                </div>
              </div>

            {(canStartPreparedDebate || emptyPreparedSide) && (
              <div className="mb-8 flex items-center justify-between gap-4 rounded-[16px] border border-[#D4B596] bg-[#F7EEE1] px-5 py-4 text-sm text-[#8D5A3B] paper-soft-shadow">
                <div>
                  <div className="font-medium">
                    {emptyPreparedSide
                      ? `站队完成，当前暂无 AI 选择${emptyPreparedSide === "A" ? "正方" : "反方"}`
                      : "站队完成，等待你开始首轮攻防"}
                  </div>
                  <p className="mt-1 leading-7 text-[#8D5A3B]/80">
                    {emptyPreparedSide
                      ? `下方已展示所有 AI 的阵营表态。你可以直接从${emptyPreparedSide === "A" ? "正方" : "反方"}补位，发送首轮立场后系统会自动继续另一侧的攻防。`
                      : "下方已展示所有 AI 的阵营表态。确认之后点击开始，才会正式进入 ROUND 01。"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenDebateSetup}
                    className="rounded-full border border-[#D4B596] bg-white/70 px-4 py-2 text-sm transition-colors hover:bg-white"
                  >
                    重设辩题
                  </button>
                  {emptyPreparedSide ? (
                    <button
                      type="button"
                      onClick={() => onClaimDebateSide(emptyPreparedSide)}
                      className="rounded-full border border-[#8D5A3B] bg-[#8D5A3B] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#7D4F35]"
                    >
                      <Gavel className="mr-1.5 inline h-4 w-4" />
                      我来加入{emptyPreparedSide === "A" ? "正方" : "反方"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onStartDebate}
                      className="rounded-full border border-[#8D5A3B] bg-[#8D5A3B] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#7D4F35]"
                    >
                      <Play className="mr-1.5 inline h-4 w-4" />
                      开始攻防
                    </button>
                  )}
                </div>
              </div>
            )}

            {showDraftTimeline ? (
                <DraftDebateStage
                  currentSessionId={currentSessionId}
                  debaterA={debaterA}
                  debaterB={debaterB}
                  debaterC={debaterC}
                  isDebating={isDebating}
                  thirdRoleMeta={thirdRoleMeta}
                  onOpenDebateSetup={onOpenDebateSetup}
                />
            ) : (
              <div className="relative mx-auto max-w-5xl space-y-10 pb-12">
                <div className="pointer-events-none absolute left-1/2 top-0 bottom-0 hidden w-px -translate-x-1/2 bg-black/10 md:block" />
                {roundGroups.map(group => {
                  const sideA = group.items.filter(entry => entry.side === "A");
                  const sideB = group.items.filter(entry => entry.side === "B");
                  const sideC = group.items.filter(entry => entry.side === "C");
                  const sideU = group.items.filter(entry => entry.side === "U");

                  return (
                    <div key={group.round} className="relative">
                      <div className="mb-8 flex justify-center">
                        <div className="rounded-full border paper-hairline bg-[#F7F4ED] px-3 py-1 text-xs font-mono text-gray-500">
                          {group.round <= 0
                            ? "阵营表态"
                            : `ROUND ${`${group.round}`.padStart(2, "0")}`}
                        </div>
                      </div>

                      {sideU.length > 0 && (
                        <div className="mb-8 flex justify-center">
                          <div className="w-full max-w-2xl space-y-4">
                            {sideU.map(entry => (
                              <TimelineCard
                                key={entry.id}
                                entry={entry}
                                isSample={usingSample}
                                className="bg-[#F4F2FA]"
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid gap-6 md:grid-cols-[45%_10%_45%] md:gap-8">
                        <div className="space-y-6 md:pr-8">
                          {sideA.map(entry => (
                            <TimelineCard
                              key={entry.id}
                              entry={entry}
                              isSample={usingSample}
                              className="bg-[#FBF3E8]"
                            />
                          ))}
                        </div>
                        <div />
                        <div className="space-y-6 md:pl-8">
                          {sideB.map(entry => (
                            <TimelineCard
                              key={entry.id}
                              entry={entry}
                              isSample={usingSample}
                              className="bg-[#F2F5F9]"
                            />
                          ))}
                        </div>
                      </div>

                      {sideC.length > 0 && (
                        <div className="mt-8 flex justify-center">
                          <div className="w-full max-w-2xl space-y-4">
                            {sideC.map(entry => (
                              <TimelineCard
                                key={entry.id}
                                entry={entry}
                                isSample={usingSample}
                                className="bg-[#F9F2EC]"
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
        </section>

        <aside className="paper-scrollbar flex min-h-0 flex-col overflow-y-auto bg-[#F6F3EC]/70 px-5 py-5">
          <div className="space-y-4">
            <div className="rounded-[20px] border paper-hairline bg-white/70 p-5 paper-soft-shadow">
              <div className="flex items-center gap-2 text-gray-900">
                <Gavel className="h-4 w-4" />
                <h2 className="text-sm font-semibold tracking-[0.16em] uppercase text-gray-600">
                  参辩阵容
                </h2>
              </div>
              <div className="mt-4 space-y-3">
                <SideRosterCard
                  title="正方"
                  eyebrow="Lead Side A"
                  profile={debaterA}
                  empty="当前还没有 AI 站在正方；若一直无人选择，你会从这一侧补位。"
                  tone="bg-[#FBF3E8]"
                />
                <SideRosterCard
                  title="反方"
                  eyebrow="Lead Side B"
                  profile={debaterB}
                  empty="当前还没有 AI 站在反方；若一直无人选择，你会从这一侧补位。"
                  tone="bg-[#F2F5F9]"
                />
                <SideRosterCard
                  title="你的介入位"
                  eyebrow="Adaptive Seat"
                  profile={debaterC}
                  empty="你会作为第三方介入者出现在这里。"
                  tone="bg-[#F8F1EB]"
                />
              </div>
            </div>

            <div className="rounded-[20px] border paper-hairline bg-white/70 p-5 paper-soft-shadow">
              <div className="flex items-center gap-2 text-gray-900">
                <FileStack className="h-4 w-4" />
                <h2 className="text-sm font-semibold tracking-[0.16em] uppercase text-gray-600">
                  当前聚焦
                </h2>
              </div>
              <div className="mt-4 space-y-3 text-sm leading-7 text-gray-600">
                <p>
                  {latestRefereeEntry
                    ? `最近一次裁决：${truncateText(latestRefereeEntry.content)}`
                    : latestArgumentEntry
                      ? `最近一次核心攻防来自${latestArgumentEntry.speaker}：${truncateText(latestArgumentEntry.content)}`
                      : "先设置辩题与参辩 AI，再由系统生成真正的攻防与裁决摘要。"}
                </p>
                <p>
                  {latestModeratorEntry
                    ? `你的最新介入将用于 R${latestModeratorEntry.round ?? "?"}：${truncateText(
                        parseAttachedContext(latestModeratorEntry.content)
                          .visibleContent || "已附加参考文件"
                      )}`
                    : thirdRoleMeta
                      ? `${thirdRoleMeta.label} 当前负责：${thirdRoleMeta.hint}`
                      : "你在底部输入的补充论据会作为“引导备注”直接插入时间线，并进入后续攻防。"}
                </p>
              </div>
            </div>

            <div className="rounded-[20px] border paper-hairline bg-white/70 p-5 paper-soft-shadow">
              <div className="flex items-center gap-2 text-gray-900">
                <Scale className="h-4 w-4" />
                <h2 className="text-sm font-semibold tracking-[0.16em] uppercase text-gray-600">
                  当前动作
                </h2>
              </div>
              <div className="mt-4 grid gap-2.5">
                <button
                  type="button"
                  onClick={onOpenDebateSetup}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-[#D4B596] bg-[#F5E8D8] px-4 py-2.5 text-sm font-medium text-[#7C552E] transition-colors hover:bg-[#F0DFC9]"
                >
                  {currentSessionId ? <Gavel className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  {currentSessionId ? "重新配置擂台" : "设置本场擂台"}
                </button>
                <button
                  type="button"
                  onClick={onNewDebate}
                  className="inline-flex items-center justify-center gap-2 rounded-full border paper-hairline bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-black/5"
                >
                  <TimerReset className="h-4 w-4" />
                  新建卷宗
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchMode("chat")}
                  className="inline-flex items-center justify-center gap-2 rounded-full border paper-hairline bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-black/5"
                >
                  <ArrowLeft className="h-4 w-4" />
                  回到圆桌
                </button>
                {isDebating && (
                  <button
                    type="button"
                    onClick={onStopDebate}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-[#7B4E38] bg-[#7B4E38] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#6C4430]"
                  >
                    <Square className="h-4 w-4" />
                    停止辩论
                  </button>
                )}
              </div>
            </div>
          </div>
        </aside>
      </main>

      <footer className="shrink-0 border-t paper-hairline bg-[#F7F4ED]/92 px-6 py-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl flex-col gap-3">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="inline-flex rounded-full border paper-hairline bg-white p-1">
              <button
                type="button"
                onClick={() => onQuickStance("support")}
                className="inline-flex items-center gap-2 rounded-full bg-[#F5E8D8] px-4 py-2 text-sm font-medium text-[#7C552E] transition-colors hover:bg-[#F0DFC9]"
              >
                <Scale className="h-4 w-4" />
                追问漏洞
              </button>
              <button
                type="button"
                onClick={() => onQuickStance("question")}
                className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-gray-500 transition-colors hover:bg-black/5 hover:text-[#4C5D78]"
              >
                <Swords className="h-4 w-4" />
                要求举例
              </button>
            </div>
            <button
              type="button"
              onClick={() => onQuickStance("neutral")}
              className="inline-flex items-center gap-1 text-xs text-gray-500 transition-colors hover:text-[#7C73A3]"
            >
              <Gavel className="h-4 w-4" />
              申请裁判快评
            </button>
          </div>

          <div className="relative flex items-end gap-3 rounded-[16px] border paper-hairline bg-white/85 p-2.5 paper-soft-shadow">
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
                placeholder="输入你的追问、补证要求或裁判快评指令..."
                className="min-h-[76px] max-h-[160px] w-full resize-none overflow-hidden rounded-[14px] border paper-hairline bg-[#FAF8F2] px-4 py-3 pr-14 text-[15px] leading-relaxed text-gray-800 placeholder:text-gray-400 outline-none transition-all focus:border-gray-400 focus:ring-1 focus:ring-gray-400"
              />

              <button
                type="button"
                onClick={onSend}
                disabled={isSending || (!input.trim() && !attachedContext)}
                className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-xl bg-gray-900 text-white shadow-sm transition-colors hover:bg-black disabled:opacity-50"
              >
                <ArrowUp className={cn("h-4 w-4", isSending && "animate-pulse")} />
              </button>
            </div>
          </div>

          {attachedContext && (
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border paper-hairline bg-white px-3 py-1.5 text-[11px] text-gray-700">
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

          <div className="text-center">
            <span className="text-[11px] text-gray-500">
              Shift + Enter 换行 · Enter 发送 · 你的介入会直接进入下一轮攻防与裁决
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
