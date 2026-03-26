/**
 * SSE 流式聊天接口
 * POST /api/chat/stream  - 聊天室模式：单个 AI 流式回复
 * POST /api/debate/prepare - 辩论模式：先让 AI 选择正反方，等待用户开始
 * POST /api/debate/stream - 辩论模式：启动自动接力辩论
 */
import express, { Request, Response } from "express";
import { authenticateRequestOrDev } from "./_core/auth";
import { PROVIDER_DEFAULTS, streamAiResponse } from "./aiProviders";
import {
  createMessage,
  deleteMessage,
  getAiConfigByIdForUser,
  getMessagesBySessionId,
  getSessionByIdForUser,
  getWorkspaceSettingsByUserId,
  updateMessage,
  updateSession,
} from "./db";

type DebateSide = "A" | "B" | "C";
type DebateThirdRole = "gap_finder" | "judge" | "summarizer";
type RoundtableHistoryMessage = {
  role: "user" | "assistant";
  content: string;
  aiName?: string;
};
type DebateHistoryEntry = {
  role: "user" | "assistant";
  content: string;
  speakerName: string;
  debateSide: DebateSide | null;
  roundNumber: number | null;
};
type DebateAiConfig = NonNullable<
  Awaited<ReturnType<typeof getAiConfigByIdForUser>>
>;
type DebateTeams = {
  A: DebateAiConfig[];
  B: DebateAiConfig[];
  historyEntries: DebateHistoryEntry[];
};

function getDisplayRoundFromTurn(turnIndex: number) {
  return Math.max(1, Math.floor(Math.max(turnIndex, 0) / 2) + 1);
}

function getDebateTurnSide(turnIndex: number): "A" | "B" {
  return Math.max(turnIndex, 0) % 2 === 0 ? "A" : "B";
}

export function registerChatRoutes(app: express.Application) {
  app.post("/api/chat/save-user-message", async (req: Request, res: Response) => {
    try {
      const user = await getUserFromRequest(req);
      if (!user) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      const { sessionId, content } = req.body as {
        sessionId: number;
        content: string;
      };
      if (!isPositiveInteger(sessionId)) {
        res.status(400).json({ error: "Invalid sessionId" });
        return;
      }

      const normalizedContent = typeof content === "string" ? content.trim() : "";
      if (!normalizedContent) {
        res.status(400).json({ error: "Content is required" });
        return;
      }

      const session = await getSessionByIdForUser(sessionId, user.id);
      if (!session) {
        res.status(404).json({ error: "Not found" });
        return;
      }

      let debateSide: DebateSide | null = null;
      let speakerName: string | null =
        session.mode === "debate" ? "引导者" : null;
      let roundNumber =
        session.mode === "debate"
          ? getDisplayRoundFromTurn(Math.max(session.currentRound ?? 0, 0))
          : null;
      let consumedTurn = false;

      if (session.mode === "debate") {
        const configuredParticipantIds = normalizeDebateParticipantIds(
          parseParticipantIds(session.participantIds)
        );
        const legacyParticipantIds = normalizeDebateParticipantIds([
          session.debaterAId ?? null,
          session.debaterBId ?? null,
        ]);
        const participantIds =
          configuredParticipantIds.length >= 2
            ? configuredParticipantIds
            : legacyParticipantIds;

        if (participantIds.length >= 2) {
          const [existingMessages, participantConfigs] = await Promise.all([
            getMessagesBySessionId(sessionId),
            Promise.all(
              participantIds.map(id => getAiConfigByIdForUser(id, user.id))
            ),
          ]);
          const participants = participantConfigs.filter(
            (config): config is DebateAiConfig => Boolean(config)
          );

          if (participants.length === participantIds.length) {
            const teams =
              restoreDebateTeamsFromMessages(existingMessages, participants) ??
              restoreLegacyDebateTeams(session, existingMessages, participants);
            const currentTurn = Math.max(session.currentRound ?? 0, 0);
            const missingSide = teams ? getMissingDebateSide(teams) : null;
            const expectedSide = getDebateTurnSide(currentTurn);

            if (missingSide && missingSide === expectedSide) {
              debateSide = missingSide;
              speakerName = "你";
              roundNumber = getDisplayRoundFromTurn(currentTurn);
              consumedTurn = true;
            }
          }
        }
      }

      const msgId = await createMessage({
        sessionId,
        role: "user",
        content: normalizedContent,
        aiName: speakerName,
        debateSide,
        roundNumber,
      });

      if (session.mode === "debate" && consumedTurn) {
        await updateSession(sessionId, {
          currentRound: Math.max(session.currentRound ?? 0, 0) + 1,
          debateStatus: "paused",
        });
      }

      if (
        session.mode !== "debate" &&
        (!session.title || session.title === "新对话")
      ) {
        const title =
          normalizedContent.slice(0, 30) +
          (normalizedContent.length > 30 ? "..." : "");
        await updateSession(sessionId, { title });
      }

      res.json({
        msgId,
        aiName: speakerName,
        debateSide,
        roundNumber,
        consumedTurn,
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.post("/api/debate/configure", async (req: Request, res: Response) => {
    try {
      const user = await getUserFromRequest(req);
      if (!user) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      const {
        sessionId,
        participantIds,
        debaterAId,
        debaterBId,
        debaterCId,
        debaterCRole,
        topic,
        rounds,
      } = req.body as {
        sessionId: number;
        participantIds?: number[];
        debaterAId?: number;
        debaterBId?: number;
        debaterCId?: number | null;
        debaterCRole?: DebateThirdRole | null;
        topic: string;
        rounds: number;
      };

      if (!isPositiveInteger(sessionId)) {
        res.status(400).json({ error: "Invalid sessionId" });
        return;
      }
      const normalizedParticipantIds = normalizeDebateParticipantIds(
        Array.isArray(participantIds)
          ? participantIds
          : [debaterAId, debaterBId].filter(isPositiveInteger)
      );

      if (normalizedParticipantIds.length < 2) {
        res.status(400).json({ error: "At least two AI participants are required" });
        return;
      }

      const normalizedTopic = typeof topic === "string" ? topic.trim() : "";
      if (!normalizedTopic) {
        res.status(400).json({ error: "Topic is required" });
        return;
      }
      if (!Number.isInteger(rounds) || rounds < 1 || rounds > 20) {
        res.status(400).json({ error: "Rounds must be between 1 and 20" });
        return;
      }

      const session = await getSessionByIdForUser(sessionId, user.id);
      if (!session) {
        res.status(404).json({ error: "Not found" });
        return;
      }

      const participantConfigs = await Promise.all(
        normalizedParticipantIds.map(id => getAiConfigByIdForUser(id, user.id))
      );
      if (participantConfigs.some(config => !config)) {
        res.status(404).json({ error: "Debate AI config not found" });
        return;
      }

      await updateSession(sessionId, {
        participantIds: JSON.stringify(normalizedParticipantIds),
        debaterAId: null,
        debaterBId: null,
        debaterCId: null,
        debaterCRole: null,
        debateTopic: normalizedTopic,
        debateRounds: rounds,
        currentRound: 0,
        debateStatus: "idle",
        title: `擂台：${normalizedTopic.slice(0, 20)}`,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.post("/api/debate/prepare", async (req: Request, res: Response) => {
    try {
      const user = await getUserFromRequest(req);
      if (!user) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      const { sessionId } = req.body as { sessionId: number };
      if (!isPositiveInteger(sessionId)) {
        res.status(400).json({ error: "Invalid sessionId" });
        return;
      }

      const session = await getSessionByIdForUser(sessionId, user.id);
      if (!session) {
        res.status(404).json({ error: "Session not found" });
        return;
      }

      const topic = session.debateTopic?.trim();
      if (!topic) {
        res.status(400).json({ error: "Debate topic is required" });
        return;
      }

      const participantIds = getConfiguredDebateParticipantIds(session);
      if (participantIds.length < 2) {
        res.status(400).json({ error: "Debate requires at least two AI participants" });
        return;
      }

      const [participantConfigs, existingMessages] = await Promise.all([
        Promise.all(
          participantIds.map(id => getAiConfigByIdForUser(id, user.id))
        ),
        getMessagesBySessionId(sessionId),
      ]);
      if (participantConfigs.some(config => !config)) {
        res.status(404).json({ error: "Debate participant AI config not found" });
        return;
      }
      const participants = participantConfigs.filter(
        (config): config is DebateAiConfig => Boolean(config)
      );

      const prepared = await ensureDebateTeamsPrepared({
        sessionId,
        session,
        topic,
        participants,
        existingMessages,
      });

      await updateSession(sessionId, { debateStatus: "idle" });

      res.json({
        ok: true,
        ready: true,
        sessionId,
        topic,
        rounds: session.debateRounds ?? 0,
        assignmentSource: prepared.source,
        currentRound: 0,
        debateStatus: "idle",
        teams: {
          A: prepared.teams.A.map(serializeDebateParticipant),
          B: prepared.teams.B.map(serializeDebateParticipant),
        },
        previewMessages: prepared.previewEntries.map(entry => ({
          speakerName: entry.speakerName,
          debateSide: entry.debateSide,
          roundNumber: entry.roundNumber,
          content: entry.content,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.post("/api/chat/stream", async (req: Request, res: Response) => {
    try {
      const user = await getUserFromRequest(req);
      if (!user) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      const {
        sessionId,
        aiConfigId,
        userMessage,
        messageHistory,
        saveUserOnly,
        attachmentContext,
      } = req.body as {
        historyIncludesCurrentTurn?: boolean;
        sessionId: number;
        aiConfigId: number;
        userMessage: string;
        messageHistory?: RoundtableHistoryMessage[];
        saveUserOnly?: boolean;
        attachmentContext?: string;
      };

      if (!isPositiveInteger(sessionId)) {
        res.status(400).json({ error: "Invalid sessionId" });
        return;
      }

      const session = await getSessionByIdForUser(sessionId, user.id);
      if (!session) {
        res.status(404).json({ error: "Session not found" });
        return;
      }

      if (saveUserOnly) {
        res.status(204).end();
        return;
      }

      if (!isPositiveInteger(aiConfigId)) {
        res.status(400).json({ error: "Invalid aiConfigId" });
        return;
      }

      const normalizedUserMessage =
        typeof userMessage === "string" ? userMessage.trim() : "";
      if (!normalizedUserMessage) {
        res.status(400).json({ error: "User message is required" });
        return;
      }

      const aiConfig = await getAiConfigByIdForUser(aiConfigId, user.id);
      if (!aiConfig) {
        res.status(404).json({ error: "AI config not found" });
        return;
      }

      const workspaceSettings = await getWorkspaceSettingsByUserId(user.id);
      const includesCurrentTurn = req.body.historyIncludesCurrentTurn === true;
      const aiDefaults =
        PROVIDER_DEFAULTS[aiConfig.provider] ?? PROVIDER_DEFAULTS.custom;

      const msgId = await createMessage({
        sessionId,
        role: "assistant",
        content: "",
        aiConfigId,
        aiName: aiConfig.name,
        aiAvatar: aiDefaults.logoUrl ?? aiConfig.avatar ?? aiDefaults.emoji,
        aiColor: aiConfig.color,
      });

      const chatHistory = messageHistory ?? [];
      const effectiveChatHistory: RoundtableHistoryMessage[] = includesCurrentTurn
        ? chatHistory
        : [...chatHistory, { role: "user", content: normalizedUserMessage }];
      const trimmedChatHistory = trimHistoryByUserRounds(
        effectiveChatHistory,
        workspaceSettings.contextRounds
      );
      const messages = buildMessageHistory(
        trimmedChatHistory,
        aiConfig.name,
        attachmentContext
      );
      const chatSystemPrompt = buildChatSystemPrompt(
        aiConfig.systemPrompt,
        getAiIdentityLabel(aiConfig.provider, aiConfig.name),
        trimmedChatHistory,
        aiConfig.name
      );

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Message-Id", msgId.toString());
      res.flushHeaders();

      let fullContent = "";
      const upstreamAbortController = new AbortController();
      let clientClosed = false;

      req.on("close", () => {
        clientClosed = true;
        upstreamAbortController.abort();
      });

      try {
        for await (const chunk of streamAiResponse(
          {
            provider: aiConfig.provider,
            model: aiConfig.model,
            apiKey: aiConfig.apiKey,
            apiBase: aiConfig.apiBase,
            systemPrompt: chatSystemPrompt,
          },
          messages,
          { signal: upstreamAbortController.signal }
        )) {
          fullContent += chunk;
          res.write(
            `data: ${JSON.stringify({ type: "chunk", content: chunk, msgId })}\n\n`
          );
        }

        await safeUpdateMessage(msgId, { content: fullContent });
        if (!clientClosed) {
          res.write(
            `data: ${JSON.stringify({
              type: "done",
              msgId,
              content: fullContent,
            })}\n\n`
          );
        }
      } catch (err) {
        if (isAbortError(err) || clientClosed) {
          if (fullContent.trim()) {
            await safeUpdateMessage(msgId, { content: fullContent });
          } else {
            await safeDeleteMessage(msgId);
          }
        } else {
          const errMsg = err instanceof Error ? err.message : "Unknown error";
          await safeUpdateMessage(msgId, { content: `[错误: ${errMsg}]` });
          if (!clientClosed) {
            res.write(
              `data: ${JSON.stringify({
                type: "error",
                error: errMsg,
                msgId,
              })}\n\n`
            );
          }
        }
      }

      if (!clientClosed) {
        res.end();
      }
    } catch (err) {
      console.error("[ChatStream] Error:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error" });
        return;
      }
      res.end();
    }
  });

  app.post("/api/debate/stream", async (req: Request, res: Response) => {
    try {
      const user = await getUserFromRequest(req);
      if (!user) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      const { sessionId } = req.body as { sessionId: number };

      if (!isPositiveInteger(sessionId)) {
        res.status(400).json({ error: "Invalid sessionId" });
        return;
      }

      const session = await getSessionByIdForUser(sessionId, user.id);
      if (!session) {
        res.status(404).json({ error: "Session not found" });
        return;
      }

      const participantIds = getConfiguredDebateParticipantIds(session);

      if (participantIds.length < 2) {
        res.status(400).json({ error: "Debate requires at least two AI participants" });
        return;
      }

      const [participantConfigs, workspaceSettings] = await Promise.all([
        Promise.all(
          participantIds.map(id => getAiConfigByIdForUser(id, user.id))
        ),
        getWorkspaceSettingsByUserId(user.id),
      ]);

      if (participantConfigs.some(config => !config)) {
        res.status(404).json({ error: "Debate participant AI config not found" });
        return;
      }
      const participants = participantConfigs.filter(
        (config): config is NonNullable<typeof config> => Boolean(config)
      );

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders();

      const maxRounds = session.debateRounds ?? 50;
      const maxTurns = maxRounds * 2;
      const topic = session.debateTopic ?? "请就此话题展开辩论";
      const contextRounds = workspaceSettings.contextRounds;

      await updateSession(sessionId, { debateStatus: "running" });

      const existingMessages = await getMessagesBySessionId(sessionId);
      const debateHistory: DebateHistoryEntry[] = existingMessages
        .filter(msg => msg.role === "assistant" || msg.role === "user")
        .map(msg => {
          const persistedSide =
            msg.debateSide === "A" ||
            msg.debateSide === "B" ||
            msg.debateSide === "C"
              ? (msg.debateSide as DebateSide)
              : null;
          const speakerName =
            msg.aiName?.trim() ||
            (msg.role === "user"
              ? persistedSide === "A" || persistedSide === "B"
                ? "你"
                : "引导者"
              : "AI");

          return {
            role: msg.role as "user" | "assistant",
            content: formatDebateHistoryLine(
              speakerName,
              persistedSide,
              msg.content
            ),
            speakerName,
            debateSide: persistedSide,
            roundNumber: msg.roundNumber ?? null,
          };
        });

      let currentRound = session.currentRound ?? 0;
      if (!Number.isInteger(currentRound) || currentRound < 0) {
        currentRound = 0;
      }
      let isConnected = true;

      req.on("close", () => {
        isConnected = false;
      });

      const prepared = await ensureDebateTeamsPrepared({
        sessionId,
        session,
        topic,
        participants,
        existingMessages,
      });
      const teamAssignments = prepared.teams;

      if (prepared.source === "generated") {
        for (const assignment of prepared.previewEntries) {
          debateHistory.push(assignment);
        }
      }

      let endReason: "rounds_complete" | "disconnected" | "waiting_for_user" =
        "disconnected";
      let waitingSide: "A" | "B" | null = null;
      let waitingRound: number | null = null;

      while (currentRound < maxTurns && isConnected) {
        const isAsTurn = currentRound % 2 === 0;
        const displayRound = getDisplayRoundFromTurn(currentRound);
        const side: DebateSide = isAsTurn ? "A" : "B";
        const currentTeam = teamAssignments[side];
        if (currentTeam.length === 0) {
          endReason = "waiting_for_user";
          waitingSide = side;
          waitingRound = displayRound;
          break;
        }
        const speakerIndex = Math.floor(currentRound / 2) % currentTeam.length;
        const currentDebater = currentTeam[speakerIndex];
        const currentDefaults =
          PROVIDER_DEFAULTS[currentDebater.provider] ?? PROVIDER_DEFAULTS.custom;

        res.write(
          `data: ${JSON.stringify({
            type: "round_start",
            round: displayRound,
            side,
            aiName: currentDebater.name,
            aiConfigId: currentDebater.id,
            aiAvatar:
              currentDefaults.logoUrl ??
              currentDebater.avatar ??
              currentDefaults.emoji,
            aiColor: currentDebater.color,
          })}\n\n`
        );

        const debaterSystemPrompt = buildDebaterSystemPrompt(
          currentDebater.systemPrompt,
          side,
          topic,
          displayRound
        );

        const msgId = await createMessage({
          sessionId,
          role: "assistant",
          content: "",
          aiConfigId: currentDebater.id,
          aiName: currentDebater.name,
          aiAvatar:
            currentDefaults.logoUrl ??
            currentDebater.avatar ??
            currentDefaults.emoji,
          aiColor: currentDebater.color,
          debateSide: side,
          roundNumber: displayRound,
        });

        let roundContent = "";

        try {
          const messagesForDebater = buildDebateMessages(
            debateHistory,
            side,
            topic,
            currentRound,
            displayRound,
            contextRounds
          );

          for await (const chunk of streamAiResponse(
            {
              provider: currentDebater.provider,
              model: currentDebater.model,
              apiKey: currentDebater.apiKey,
              apiBase: currentDebater.apiBase,
              systemPrompt: debaterSystemPrompt,
            },
            messagesForDebater
          )) {
            if (!isConnected) break;
            roundContent += chunk;
            res.write(
              `data: ${JSON.stringify({
                type: "chunk",
                content: chunk,
                msgId,
                aiConfigId: currentDebater.id,
                side,
                round: displayRound,
              })}\n\n`
            );
          }

          await safeUpdateMessage(msgId, { content: roundContent });
          debateHistory.push({
            role: "assistant",
            content: formatDebateHistoryLine(currentDebater.name, side, roundContent),
            speakerName: currentDebater.name,
            debateSide: side,
            roundNumber: displayRound,
          });

          res.write(
            `data: ${JSON.stringify({
              type: "round_done",
              round: displayRound,
              side,
              msgId,
              content: roundContent,
            })}\n\n`
          );
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : "Unknown error";
          await safeUpdateMessage(msgId, { content: `[错误: ${errMsg}]` });
          res.write(
            `data: ${JSON.stringify({
              type: "error",
              error: errMsg,
              round: displayRound,
            })}\n\n`
          );
          break;
        }

        currentRound += 1;
        try {
          await updateSession(sessionId, { currentRound });
        } catch (error) {
          console.warn("[DebateStream] Failed to persist round state:", error);
        }

        await new Promise(resolve => setTimeout(resolve, 500));
      }

      if (endReason !== "waiting_for_user") {
        endReason = currentRound >= maxTurns ? "rounds_complete" : "disconnected";
      }

      try {
        await updateSession(sessionId, {
          debateStatus: endReason === "rounds_complete" ? "finished" : "paused",
        });
      } catch (error) {
        console.warn("[DebateStream] Failed to persist final debate state:", error);
      }

      res.write(
        `data: ${JSON.stringify({
          type: "debate_end",
          reason: endReason,
          side: waitingSide ?? undefined,
          round: waitingRound ?? undefined,
          totalRounds: Math.max(0, Math.ceil(currentRound / 2)),
        })}\n\n`
      );

      res.end();
    } catch (err) {
      console.error("[DebateStream] Error:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error" });
        return;
      }
      res.end();
    }
  });
}

async function getUserFromRequest(req: Request) {
  return authenticateRequestOrDev(req);
}

async function safeUpdateMessage(
  msgId: number,
  data: Parameters<typeof updateMessage>[1]
) {
  try {
    await updateMessage(msgId, data);
  } catch (error) {
    console.warn("[ChatStream] Failed to persist message:", error);
  }
}

async function safeDeleteMessage(msgId: number) {
  try {
    await deleteMessage(msgId);
  } catch (error) {
    console.warn("[ChatStream] Failed to delete message:", error);
  }
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

function isDebateThirdRole(value: unknown): value is DebateThirdRole {
  return (
    value === "gap_finder" || value === "judge" || value === "summarizer"
  );
}

function parseParticipantIds(raw: string | null | undefined) {
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((value): value is number => isPositiveInteger(value))
      : [];
  } catch {
    return [];
  }
}

function normalizeDebateParticipantIds(ids: Array<number | null | undefined>) {
  return Array.from(new Set(ids.filter(isPositiveInteger)));
}

function getMissingDebateSide(teams: Pick<DebateTeams, "A" | "B">) {
  const isAMissing = teams.A.length === 0;
  const isBMissing = teams.B.length === 0;
  if (isAMissing === isBMissing) {
    return null;
  }
  return isAMissing ? "A" : "B";
}

function parseDebateSideChoice(content: string): "A" | "B" {
  const normalized = content.toUpperCase();
  const explicitMatch = normalized.match(/SIDE\s*[:：]\s*([AB])/);
  if (explicitMatch?.[1] === "A" || explicitMatch?.[1] === "B") {
    return explicitMatch[1];
  }
  if (normalized.includes("正方") || normalized.includes("支持")) {
    return "A";
  }
  return "B";
}

function formatSideSelectionContent(side: "A" | "B", rawContent: string) {
  const reason = rawContent
    .replace(/SIDE\s*[:：]\s*[AB]/gi, "")
    .replace(/REASON\s*[:：]/gi, "")
    .trim();
  const prefix = side === "A" ? "我选择站在正方。" : "我选择站在反方。";
  return reason ? `${prefix} ${reason}` : prefix;
}

async function assignDebateSides({
  sessionId,
  topic,
  participants,
}: {
  sessionId: number;
  topic: string;
  participants: DebateAiConfig[];
}): Promise<DebateTeams> {
  const choices: Array<{
    participant: DebateAiConfig;
    side: "A" | "B";
    visibleContent: string;
  }> = [];

  for (const participant of participants) {
    let fullContent = "";

    for await (const chunk of streamAiResponse(
      {
        provider: participant.provider,
        model: participant.model,
        apiKey: participant.apiKey,
        apiBase: participant.apiBase,
        systemPrompt: buildSideSelectionSystemPrompt(
          participant.systemPrompt,
          topic
        ),
      },
      [
        {
          role: "user",
          content: buildSideSelectionUserPrompt(topic, participants.length),
        },
      ]
    )) {
      fullContent += chunk;
    }

    const side = parseDebateSideChoice(fullContent);
    choices.push({
      participant,
      side,
      visibleContent: formatSideSelectionContent(side, fullContent),
    });
  }

  const grouped: DebateTeams = {
    A: [],
    B: [],
    historyEntries: [],
  };

  for (const choice of choices) {
    const participantDefaults =
      PROVIDER_DEFAULTS[choice.participant.provider] ?? PROVIDER_DEFAULTS.custom;
    grouped[choice.side].push(choice.participant);

    await createMessage({
      sessionId,
      role: "assistant",
      content: choice.visibleContent,
      aiConfigId: choice.participant.id,
      aiName: choice.participant.name,
      aiAvatar:
        participantDefaults.logoUrl ??
        choice.participant.avatar ??
        participantDefaults.emoji,
      aiColor: choice.participant.color,
      debateSide: choice.side,
      roundNumber: 0,
    });
    grouped.historyEntries.push({
      role: "assistant",
      content: formatDebateHistoryLine(
        choice.participant.name,
        choice.side,
        choice.visibleContent
      ),
      speakerName: choice.participant.name,
      debateSide: choice.side,
      roundNumber: 0,
    });
  }

  return grouped;
}

function getConfiguredDebateParticipantIds(
  session: Awaited<ReturnType<typeof getSessionByIdForUser>>
) {
  if (!session) {
    return [];
  }

  const configuredParticipantIds = normalizeDebateParticipantIds(
    parseParticipantIds(session.participantIds)
  );
  const legacyParticipantIds = normalizeDebateParticipantIds([
    session.debaterAId ?? null,
    session.debaterBId ?? null,
  ]);

  return configuredParticipantIds.length >= 2
    ? configuredParticipantIds
    : legacyParticipantIds;
}

function buildRoundZeroPreviewEntries(
  messages: Awaited<ReturnType<typeof getMessagesBySessionId>>
): DebateHistoryEntry[] {
  return messages
    .filter(
      message =>
        message.role === "assistant" &&
        (message.debateSide === "A" || message.debateSide === "B") &&
        message.roundNumber === 0
    )
    .map(message => {
      const debateSide =
        message.debateSide === "A" || message.debateSide === "B"
          ? message.debateSide
          : null;
      const speakerName = message.aiName?.trim() || "AI";

      return {
        role: "assistant",
        content: formatDebateHistoryLine(
          speakerName,
          debateSide,
          message.content
        ),
        speakerName,
        debateSide,
        roundNumber: 0,
      };
    });
}

function serializeDebateParticipant(participant: DebateAiConfig) {
  return {
    id: participant.id,
    name: participant.name,
    provider: participant.provider,
    model: participant.model,
    avatar: participant.avatar,
    color: participant.color,
  };
}

async function ensureDebateTeamsPrepared({
  sessionId,
  session,
  topic,
  participants,
  existingMessages,
}: {
  sessionId: number;
  session: Awaited<ReturnType<typeof getSessionByIdForUser>>;
  topic: string;
  participants: DebateAiConfig[];
  existingMessages: Awaited<ReturnType<typeof getMessagesBySessionId>>;
}): Promise<{
  source: "restored" | "generated";
  teams: DebateTeams;
  previewEntries: DebateHistoryEntry[];
}> {
  let teams =
    restoreDebateTeamsFromMessages(existingMessages, participants) ??
    restoreLegacyDebateTeams(session, existingMessages, participants);
  let source: "restored" | "generated" = "restored";
  let previewEntries = buildRoundZeroPreviewEntries(existingMessages);

  if (!teams) {
    teams = await assignDebateSides({
      sessionId,
      topic,
      participants,
    });
    source = "generated";
    previewEntries = teams.historyEntries;
  }

  await updateSession(sessionId, {
    debaterAId: teams.A[0]?.id ?? null,
    debaterBId: teams.B[0]?.id ?? null,
    debaterCId: null,
    debaterCRole: null,
  });

  return {
    source,
    teams,
    previewEntries,
  };
}

function restoreDebateTeamsFromMessages(
  messages: Awaited<ReturnType<typeof getMessagesBySessionId>>,
  participants: DebateAiConfig[]
): DebateTeams | null {
  const assignments = new Map<number, "A" | "B">();

  for (const message of messages) {
    if (
      message.role === "assistant" &&
      (message.debateSide === "A" || message.debateSide === "B") &&
      message.roundNumber === 0 &&
      isPositiveInteger(message.aiConfigId)
    ) {
      assignments.set(message.aiConfigId, message.debateSide);
    }
  }

  if (assignments.size < participants.length) {
    return null;
  }

  const grouped: DebateTeams = {
    A: [],
    B: [],
    historyEntries: [],
  };

  participants.forEach(participant => {
    const side = assignments.get(participant.id);
    if (side === "A" || side === "B") {
      grouped[side].push(participant);
    }
  });

  return grouped;
}

function restoreLegacyDebateTeams(
  session: Awaited<ReturnType<typeof getSessionByIdForUser>>,
  messages: Awaited<ReturnType<typeof getMessagesBySessionId>>,
  participants: DebateAiConfig[]
): DebateTeams | null {
  if (!session || (session.currentRound ?? 0) <= 0) {
    return null;
  }

  const byId = new Map(participants.map(participant => [participant.id, participant]));
  let legacyA = session.debaterAId ? byId.get(session.debaterAId) : undefined;
  let legacyB = session.debaterBId ? byId.get(session.debaterBId) : undefined;

  if (!legacyA || !legacyB) {
    for (const message of messages) {
      if (
        message.role === "assistant" &&
        (message.debateSide === "A" || message.debateSide === "B") &&
        isPositiveInteger(message.aiConfigId)
      ) {
        if (message.debateSide === "A" && !legacyA) {
          legacyA = byId.get(message.aiConfigId);
        }
        if (message.debateSide === "B" && !legacyB) {
          legacyB = byId.get(message.aiConfigId);
        }
      }
    }
  }

  if (!legacyA || !legacyB) {
    return null;
  }

  return {
    A: [legacyA],
    B: [legacyB],
    historyEntries: [],
  };
}

function trimHistoryByUserRounds<T extends { role: "user" | "assistant" }>(
  history: T[],
  contextRounds: number
) {
  if (!Number.isInteger(contextRounds) || contextRounds <= 0) {
    return [...history];
  }

  const userIndices = history.reduce<number[]>((indices, item, index) => {
    if (item.role === "user") {
      indices.push(index);
    }
    return indices;
  }, []);

  if (userIndices.length <= contextRounds) {
    return [...history];
  }

  const cutoffIndex = userIndices[userIndices.length - contextRounds] ?? 0;
  return history.slice(cutoffIndex);
}

function buildMessageHistory(
  history: RoundtableHistoryMessage[],
  currentAiName: string,
  attachmentContext?: string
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

  const normalizedAttachmentContext =
    typeof attachmentContext === "string" ? attachmentContext.trim() : "";

  if (normalizedAttachmentContext) {
    messages.push({
      role: "user",
      content: normalizedAttachmentContext,
    });
  }

  return messages;
}

function buildChatSystemPrompt(
  customPrompt: string | null | undefined,
  currentAiIdentity: string,
  history: RoundtableHistoryMessage[],
  currentAiDisplayName?: string
) {
  const currentAliases = new Set(
    [currentAiIdentity, currentAiDisplayName]
      .map(name => name?.trim())
      .filter((name): name is string => Boolean(name))
  );
  const otherAiNames = Array.from(
    new Set(
      history
        .filter(
          msg =>
            msg.role === "assistant" &&
            typeof msg.aiName === "string" &&
            msg.aiName.trim() &&
            !currentAliases.has(msg.aiName.trim())
        )
        .map(msg => msg.aiName!.trim())
    )
  );

  const basePrompt = [
    `你正在参加一个多 AI 圆桌对话，你当前代表的发言者是「${currentAiIdentity}」。`,
    "你会看到用户消息、你自己先前的回复，以及其他 AI 的发言记录。",
    "被明确标记为其他 AI 的内容，表示系统传入给你的文本记录，不是你的自述。",
    "不要编造系统机制、模型厂商关系、训练来源、是否共用大脑、是否独立开发等元信息。",
    "如果用户问你能否看到其他 AI，请准确回答：你只能看到当前上下文里传入的聊天文本记录，看不到其他模型的内部状态、真实屏幕或后台实现。",
    "如果用户问当前有几位参与者，只根据当前可见记录回答，不要凭空猜测或扩展人数。",
    "如果你在更早的历史里说过与当前可见记录冲突的话，以当前可见记录为准，直接纠正，不要硬拗。",
    "优先直接回应用户问题；如果合适，可以点名回应其他 AI 的具体观点。",
  ];

  if (otherAiNames.length > 0) {
    basePrompt.push(
      `当前上下文中可见的其他 AI 发言者有：${otherAiNames.join("、")}。`
    );
  }

  if (customPrompt?.trim()) {
    basePrompt.push(`附加人设要求：\n${customPrompt.trim()}`);
  }

  return basePrompt.join("\n\n");
}

function getAiIdentityLabel(provider: string, fallbackName: string) {
  return PROVIDER_DEFAULTS[provider]?.label || fallbackName.trim() || "当前 AI";
}

function formatDebateHistoryLine(
  speakerName: string,
  side: DebateSide | null,
  content: string
) {
  const normalizedName = speakerName.trim() || "AI";
  if (side === "A") {
    return `[正方 ${normalizedName}] ${content}`;
  }
  if (side === "B") {
    return `[反方 ${normalizedName}] ${content}`;
  }
  if (side === "C") {
    return `[第三角色 ${normalizedName}] ${content}`;
  }
  return `[${normalizedName}] ${content}`;
}

function getDebateTurnNumber(entry: DebateHistoryEntry) {
  if (
    !Number.isInteger(entry.roundNumber) ||
    !entry.roundNumber ||
    entry.roundNumber < 1
  ) {
    return null;
  }

  return entry.roundNumber;
}

function trimDebateHistoryByRounds(
  history: DebateHistoryEntry[],
  contextRounds: number
) {
  if (
    !Number.isInteger(contextRounds) ||
    contextRounds <= 0 ||
    history.length === 0
  ) {
    return history;
  }

  const turnNumbers = history
    .map(getDebateTurnNumber)
    .filter((value): value is number => typeof value === "number");

  if (turnNumbers.length === 0) {
    return history;
  }

  const latestTurn = Math.max(...turnNumbers);
  const minimumTurn = Math.max(1, latestTurn - contextRounds + 1);

  return history.filter(entry => {
    const turnNumber = getDebateTurnNumber(entry);
    return turnNumber == null || turnNumber >= minimumTurn;
  });
}

function buildDebaterSystemPrompt(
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
5. 当前是第${round}轮辩论，请根据辩论进展调整策略`;
}

function buildSideSelectionSystemPrompt(
  customPrompt: string | null | undefined,
  topic: string
) {
  const basePrompt = [
    `你将参加一个多 AI 擂台，辩题是：「${topic}」。`,
    "现在先不要正式辩论，只需要选择你更愿意捍卫的阵营。",
    "A = 支持命题；B = 反对命题。",
    "输出必须严格遵守两行格式：",
    "SIDE: A 或 B",
    "REASON: 不超过60字说明你为什么站这一边",
  ].join("\n\n");

  return customPrompt?.trim()
    ? `${basePrompt}\n\n附加人设要求：\n${customPrompt.trim()}`
    : basePrompt;
}

function buildSideSelectionUserPrompt(topic: string, participantCount: number) {
  return [
    `辩题：「${topic}」`,
    `本场共有 ${participantCount} 位 AI 同时参辩。`,
    "请先做立场选择，再给一句简短说明。",
  ].join("\n\n");
}

function buildDebateMessages(
  history: DebateHistoryEntry[],
  side: "A" | "B",
  topic: string,
  turnIndex: number,
  displayRound: number,
  contextRounds: number
): Array<{ role: "user" | "assistant"; content: string }> {
  const sideLabel = side === "A" ? "正方" : "反方";

  if (turnIndex === 0) {
    return [
      {
        role: "user",
        content: `辩论话题：「${topic}」\n\n请作为${sideLabel}发表你的开场陈述。`,
      },
    ];
  }

  const recentHistory = trimDebateHistoryByRounds(history, contextRounds);
  const transcript = recentHistory.map(entry => entry.content).join("\n\n");
  const lastOpponentMessage = [...recentHistory]
    .reverse()
    .find(
      entry =>
        entry.debateSide != null &&
        entry.debateSide !== side &&
        entry.debateSide !== "C"
    );

  return [
    {
      role: "user",
      content: [
        `辩论话题：「${topic}」`,
        `当前要推进的是第 ${displayRound} 轮攻防。`,
        transcript ? `最近几轮辩论记录：\n${transcript}` : "",
        latestModeratorPrompt(recentHistory),
        `请继续以${sideLabel}身份发言。`,
        `对方最近一次发言：\n${lastOpponentMessage?.content ?? "暂无对方发言记录。"}`,
        "请先回应对方最强的一点，再补充你自己的核心论据，控制在200字以内。",
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  ];
}

function latestModeratorPrompt(history: DebateHistoryEntry[]) {
  const latestModeratorEntry = [...history]
    .reverse()
    .find(entry => entry.role === "user" && entry.debateSide == null);

  if (!latestModeratorEntry) {
    return "";
  }

  return `你必须优先吸收用户刚插入的引导意见：\n${latestModeratorEntry.content}`;
}

function getThirdRoleLabel(role: DebateThirdRole) {
  if (role === "gap_finder") {
    return "补缺官";
  }
  if (role === "judge") {
    return "裁判官";
  }
  return "总结官";
}

function buildThirdRoleSystemPrompt(
  customPrompt: string | null | undefined,
  role: DebateThirdRole,
  topic: string,
  round: number
) {
  if (customPrompt?.trim()) {
    return customPrompt.trim();
  }

  const roleInstructions: Record<DebateThirdRole, string> = {
    gap_finder:
      "你的任务是补缺，不站队。优先指出双方都忽略的角度、隐含假设、证据缺口和下一步应该澄清的问题。",
    judge:
      "你的任务是裁判。基于当前交锋质量给出阶段性判断，说明哪一方此轮更有说服力，以及原因。",
    summarizer:
      "你的任务是总结。提炼当前争议焦点、已有共识与剩余分歧，帮助用户快速理解辩论进展。",
  };

  return [
    `你正在担任多 AI 擂台的第三角色，当前身份是「${getThirdRoleLabel(role)}」。`,
    `辩题是：「${topic}」。当前是第 ${round} 个攻防回合后。`,
    roleInstructions[role],
    "保持简洁、具体，不要编造看不见的系统机制，也不要替用户做最终决定。",
  ].join("\n\n");
}

function buildThirdRoleMessages(
  history: DebateHistoryEntry[],
  topic: string,
  role: DebateThirdRole,
  round: number,
  contextRounds: number
): Array<{ role: "user" | "assistant"; content: string }> {
  const recentHistory = trimDebateHistoryByRounds(history, contextRounds);
  const transcript = recentHistory.map(entry => entry.content).join("\n\n");

  return [
    {
      role: "user",
      content: [
        `辩题：「${topic}」`,
        transcript ? `最近几轮记录：\n${transcript}` : "目前还没有足够的交锋记录。",
        `请以${getThirdRoleLabel(role)}身份，对第 ${round} 个攻防回合后的局面给出一句到三句的点评。`,
      ].join("\n\n"),
    },
  ];
}

function shouldTriggerThirdRole(
  role: DebateThirdRole,
  completedTurns: number,
  maxTurns: number
) {
  const completedRounds = Math.floor(completedTurns / 2);
  const isRoundBoundary = completedTurns % 2 === 0;
  const isFinal = completedTurns >= maxTurns;

  if ((!isRoundBoundary && !isFinal) || completedRounds <= 0) {
    return false;
  }

  if (role === "judge") {
    return isFinal || completedRounds % 2 === 0;
  }

  if (role === "gap_finder") {
    return isFinal || completedRounds % 2 === 0;
  }

  return isFinal || completedRounds % 3 === 0;
}
