import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { aiConfigRouter } from "./routers/aiConfig";
import { workbenchRouter } from "./routers/workbench";
import { sessionRouter } from "./routers/session";
import { workspaceSettingsRouter } from "./routers/workspaceSettings";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  aiConfig: aiConfigRouter,
  session: sessionRouter,
  workbench: workbenchRouter,
  workspaceSettings: workspaceSettingsRouter,
});

export type AppRouter = typeof appRouter;
