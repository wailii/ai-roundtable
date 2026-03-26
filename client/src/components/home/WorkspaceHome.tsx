import { useEffect } from "react";
import { useLocation } from "wouter";
import HomeModeCard from "@/components/home/HomeModeCard";
import { cn } from "@/lib/utils";

type WorkspaceHomeProps = {
  theme: "light" | "dark";
};

export default function WorkspaceHome({ theme }: WorkspaceHomeProps) {
  const [, navigate] = useLocation();
  const isDark = theme === "dark";

  useEffect(() => {
    document.title = isDark ? "Multi-AI Workspace - Dark Mode" : "多AI对话平台";
  }, [isDark]);

  const buildModePath = (mode: "chat" | "debate") =>
    `${isDark ? "/dark" : ""}/chat?mode=${mode}`;

  return (
    <div
      className={cn(
        "home-root flex min-h-screen flex-col items-center justify-center px-6 py-8 sm:py-10",
        isDark && "home-root--dark"
      )}
    >
      <div className={cn("home-rail left-8 hidden md:block", isDark && "home-rail--dark")} />
      <div className={cn("home-rail right-8 hidden md:block", isDark && "home-rail--dark")} />

      <header className="relative z-10 mb-14 max-w-3xl text-center sm:mb-16">
        <p
          className={cn(
            "mx-auto mb-4 inline-flex rounded-full border px-3 py-1 text-[10px] font-mono tracking-[0.22em]",
            isDark
              ? "border-white/10 bg-white/5 text-zinc-500"
              : "border-black/15 bg-white/60 text-gray-500"
          )}
        >
          SYSTEM_READY // {isDark ? "DARK_THEME_ACTIVE" : "LIGHT_THEME_ACTIVE"}
        </p>
        <h1
          className={cn(
            "text-4xl font-bold tracking-[0.18em] sm:text-5xl",
            isDark && "text-white"
          )}
        >
          Multi-AI Workspace
        </h1>
        <p
          className={cn(
            "mt-4 text-sm tracking-[0.16em] sm:text-base",
            isDark ? "text-zinc-500" : "text-gray-600"
          )}
        >
          请选择您的对话协同范式
        </p>
      </header>

      <main className="relative z-10 flex w-full max-w-6xl flex-col gap-6 lg:h-[460px] lg:flex-row lg:items-stretch lg:justify-center lg:gap-12">
        <HomeModeCard
          theme={theme}
          index="01"
          variant="roundtable"
          title="圆桌派"
          description="温暖协作风格。多个 AI 助手将围坐一桌，共同为您出谋划策。适合头脑风暴、方案打磨与多角度分析。"
          tag="Collaborative"
          actionLabel="进入圆桌聊天室"
          onClick={() => navigate(buildModePath("chat"))}
        />

        <HomeModeCard
          theme={theme}
          index="02"
          variant="arena"
          title="擂台"
          description="竞技对抗风格。正反方 AI 将就您的议题展开激烈辩论，由裁判 AI 进行控场。适合挖掘逻辑漏洞、双面论证。"
          tag="Adversarial"
          actionLabel="进入擂台对抗空间"
          onClick={() => navigate(buildModePath("debate"))}
        />
      </main>

      <footer
        className={cn(
          "absolute bottom-8 z-10 text-xs font-mono tracking-[0.22em]",
          isDark ? "text-zinc-600" : "text-gray-500"
        )}
      >
        V 1.0.0 // SYSTEM READY
      </footer>
    </div>
  );
}
