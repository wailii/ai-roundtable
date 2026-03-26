import { z } from "zod";
import {
  DEFAULT_CONTEXT_ROUNDS,
  getWorkspaceSettingsByUserId,
  upsertWorkspaceSettings,
} from "../db";
import { protectedProcedure, router } from "../_core/trpc";

export const workspaceSettingsRouter = router({
  get: protectedProcedure.query(({ ctx }) =>
    getWorkspaceSettingsByUserId(ctx.user.id)
  ),

  update: protectedProcedure
    .input(
      z.object({
        contextRounds: z.number().int().min(1).max(20).default(DEFAULT_CONTEXT_ROUNDS),
      })
    )
    .mutation(({ ctx, input }) =>
      upsertWorkspaceSettings(ctx.user.id, {
        contextRounds: input.contextRounds,
      })
    ),
});
