import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import {
  createAiConfig,
  deleteAiConfig,
  getAiConfigById,
  getAiConfigsByUserId,
  updateAiConfig,
} from "../db";

export const aiConfigRouter = router({
  list: protectedProcedure.query(({ ctx }) => getAiConfigsByUserId(ctx.user.id)),

  create: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(100),
        provider: z.string().min(1),
        model: z.string().min(1),
        apiKey: z.string().min(1),
        apiBase: z.string().optional(),
        systemPrompt: z.string().optional(),
        avatar: z.string().optional(),
        color: z.string().optional(),
        sortOrder: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await createAiConfig({
        userId: ctx.user.id,
        name: input.name,
        provider: input.provider,
        model: input.model,
        apiKey: input.apiKey,
        apiBase: input.apiBase ?? null,
        systemPrompt: input.systemPrompt ?? null,
        avatar: input.avatar ?? null,
        color: input.color ?? null,
        sortOrder: input.sortOrder ?? 0,
        enabled: true,
      });
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().min(1).max(100).optional(),
        provider: z.string().optional(),
        model: z.string().optional(),
        apiKey: z.string().optional(),
        apiBase: z.string().nullable().optional(),
        systemPrompt: z.string().nullable().optional(),
        avatar: z.string().nullable().optional(),
        color: z.string().nullable().optional(),
        enabled: z.boolean().optional(),
        sortOrder: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      await updateAiConfig(id, ctx.user.id, data);
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deleteAiConfig(input.id, ctx.user.id);
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const config = await getAiConfigById(input.id);
      if (!config || config.userId !== ctx.user.id) return null;
      return config;
    }),
});
