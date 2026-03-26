import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import {
  createSession,
  deleteSession,
  getMessagesBySessionId,
  getSessionById,
  getSessionsByUserId,
  getWorkspaceSettingsByUserId,
  updateSession,
} from "../db";

const debateThirdRoleSchema = z.enum(["gap_finder", "judge", "summarizer"]);

async function attachContextRounds<T extends { userId: number }>(
  session: T | null
) {
  if (!session) {
    return null;
  }

  const settings = await getWorkspaceSettingsByUserId(session.userId);
  return {
    ...session,
    contextRounds: settings.contextRounds,
  };
}

async function attachContextRoundsToList<T extends { userId: number }>(items: T[]) {
  if (items.length === 0) {
    return [];
  }

  const settings = await getWorkspaceSettingsByUserId(items[0].userId);
  return items.map(item => ({
    ...item,
    contextRounds: settings.contextRounds,
  }));
}

export const sessionRouter = router({
  list: protectedProcedure.query(async ({ ctx }) =>
    attachContextRoundsToList(await getSessionsByUserId(ctx.user.id))
  ),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const session = await getSessionById(input.id);
      if (!session || session.userId !== ctx.user.id) return null;
      return attachContextRounds(session);
    }),

  getMessages: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ ctx, input }) => {
      const session = await getSessionById(input.sessionId);
      if (!session || session.userId !== ctx.user.id) return [];
      return getMessagesBySessionId(input.sessionId);
    }),

  create: protectedProcedure
    .input(
      z.object({
        title: z.string().optional(),
        mode: z.enum(["chat", "debate"]).default("chat"),
        participantIds: z.array(z.number()).optional(),
        debaterAId: z.number().optional(),
        debaterBId: z.number().optional(),
        debaterCId: z.number().nullable().optional(),
        debaterCRole: debateThirdRoleSchema.nullable().optional(),
        debateRounds: z.number().optional(),
        debateTopic: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const id = await createSession({
        userId: ctx.user.id,
        title: input.title ?? "新对话",
        mode: input.mode,
        participantIds: JSON.stringify(input.participantIds ?? []),
        debaterAId: input.debaterAId ?? null,
        debaterBId: input.debaterBId ?? null,
        debaterCId: input.debaterCId ?? null,
        debaterCRole: input.debaterCRole ?? null,
        debateRounds: input.debateRounds ?? 50,
        debateTopic: input.debateTopic ?? null,
        currentRound: 0,
        debateStatus: "idle",
      });
      return { id };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().optional(),
        participantIds: z.array(z.number()).optional(),
        debaterAId: z.number().nullable().optional(),
        debaterBId: z.number().nullable().optional(),
        debaterCId: z.number().nullable().optional(),
        debaterCRole: debateThirdRoleSchema.nullable().optional(),
        debateRounds: z.number().optional(),
        debateTopic: z.string().optional(),
        debateStatus: z.enum(["idle", "running", "paused", "finished"]).optional(),
        currentRound: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const session = await getSessionById(input.id);
      if (!session || session.userId !== ctx.user.id) throw new Error("Not found");
      const { id, participantIds, ...rest } = input;
      await updateSession(id, {
        ...rest,
        ...(participantIds !== undefined ? { participantIds: JSON.stringify(participantIds) } : {}),
      });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deleteSession(input.id, ctx.user.id);
    }),
});
