import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Gauge,
  Layers3,
  Pencil,
  Plus,
  Sparkles,
  Shield,
  Trash2,
} from "lucide-react";
import { DEFAULT_CONTEXT_ROUNDS, PROVIDER_INFO } from "@/types";
import type { AiConfig } from "@/types";
import BrandMark from "@/components/BrandMark";
import ProviderLogo from "@/components/ProviderLogo";
import {
  MAX_CONTEXT_ROUNDS,
  useWorkbenchSettings,
} from "@/components/useWorkbenchSettings";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";

interface AiFormData {
  name: string;
  provider: string;
  model: string;
  apiKey: string;
  apiBase: string;
  systemPrompt: string;
  avatar: string;
  color: string;
}

const defaultForm: AiFormData = {
  name: "",
  provider: "deepseek",
  model: "",
  apiKey: "",
  apiBase: "",
  systemPrompt: "",
  avatar: "",
  color: "",
};

export default function Settings() {
  const [location, navigate] = useLocation();
  const { loading, isAuthenticated } = useAuth();
  const { settings, updateSettings, isSaving: isSavingWorkbenchSettings } =
    useWorkbenchSettings({ enabled: isAuthenticated });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<AiFormData>(defaultForm);
  const [contextRoundsDraft, setContextRoundsDraft] = useState(
    String(DEFAULT_CONTEXT_ROUNDS)
  );

  const utils = trpc.useUtils();
  const { data: configs = [], isLoading } = trpc.aiConfig.list.useQuery(
    undefined,
    {
      enabled: isAuthenticated,
    }
  );

  const createMutation = trpc.aiConfig.create.useMutation({
    onSuccess: () => {
      utils.aiConfig.list.invalidate();
      setDialogOpen(false);
      toast.success("AI 已添加");
    },
    onError: err => toast.error(err.message),
  });

  const updateMutation = trpc.aiConfig.update.useMutation({
    onSuccess: () => {
      utils.aiConfig.list.invalidate();
      setDialogOpen(false);
      toast.success("AI 已更新");
    },
    onError: err => toast.error(err.message),
  });

  const deleteMutation = trpc.aiConfig.delete.useMutation({
    onSuccess: () => {
      utils.aiConfig.list.invalidate();
      toast.success("AI 已删除");
    },
    onError: err => toast.error(err.message),
  });

  const toggleMutation = trpc.aiConfig.update.useMutation({
    onSuccess: () => utils.aiConfig.list.invalidate(),
  });

  const isDarkRoute = location.startsWith("/dark");
  const search =
    typeof window !== "undefined"
      ? window.location.search
      : location.includes("?")
        ? location.slice(location.indexOf("?"))
        : "";
  const returnMode =
    new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get(
      "mode"
    ) === "debate"
      ? "debate"
      : "chat";
  const fallbackChatPath = isDarkRoute
    ? `/dark/chat?mode=${returnMode}`
    : `/chat?mode=${returnMode}`;
  const returnLabel = returnMode === "debate" ? "回到擂台" : "回到圆桌";

  useEffect(() => {
    setContextRoundsDraft(String(settings.contextRounds));
  }, [settings.contextRounds]);

  if (loading) {
    return (
      <div
        className={cn(
          "settings-page min-h-screen flex items-center justify-center",
          isDarkRoute ? "settings-page--dark" : "bg-mesh"
        )}
      >
        <div className="settings-stat flex items-center gap-3 px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-primary animate-pulse" />
          <div className="text-sm text-muted-foreground">加载中...</div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div
        className={cn(
          "settings-page min-h-screen flex flex-col items-center justify-center gap-5 px-6 text-center",
          isDarkRoute ? "settings-page--dark" : "bg-mesh"
        )}
      >
        <div className="settings-shell max-w-md p-8">
          <BrandMark className="justify-center" size={64} />
          <h1 className="font-display text-3xl">请先登录</h1>
          <p className="mt-3 text-sm leading-7 text-muted-foreground">
            登录后可以管理 AI 配置、模型接入和每个角色的人设。
          </p>
          <Button
            className="mt-6 gap-2"
            onClick={() => {
              const loginUrl = getLoginUrl();
              if (!loginUrl) {
                toast.error("登录环境未配置，当前无法发起登录。");
                return;
              }
              window.location.href = loginUrl;
            }}
          >
            <Bot className="h-4 w-4" />
            登录
          </Button>
        </div>
      </div>
    );
  }

  const enabledConfigs = configs.filter(config => config.enabled);
  const promptConfigs = configs.filter(config => Boolean(config.systemPrompt));
  const providerCount = new Set(configs.map(config => config.provider)).size;
  const selectedProvider = PROVIDER_INFO[form.provider] ?? PROVIDER_INFO.custom;

  const commitContextRounds = (value: string) => {
    const digitsOnly = value.replace(/[^\d]/g, "");
    if (!digitsOnly) {
      setContextRoundsDraft(String(settings.contextRounds));
      return;
    }

    const parsed = Number.parseInt(digitsOnly, 10);
    const next = Number.isFinite(parsed)
      ? Math.min(MAX_CONTEXT_ROUNDS, Math.max(1, parsed))
      : settings.contextRounds;

    setContextRoundsDraft(String(next));
    if (next !== settings.contextRounds) {
      updateSettings({
        contextRounds: next,
      });
    }
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(defaultForm);
    setDialogOpen(true);
  };

  const openEdit = (config: AiConfig) => {
    setEditingId(config.id);
    setForm({
      name: config.name,
      provider: config.provider,
      model: config.model,
      apiKey: config.apiKey,
      apiBase: config.apiBase ?? "",
      systemPrompt: config.systemPrompt ?? "",
      avatar: config.avatar ?? "",
      color: config.color ?? "",
    });
    setDialogOpen(true);
  };

  const handleProviderChange = (provider: string) => {
    const info = PROVIDER_INFO[provider];
    setForm(prev => ({
      ...prev,
      provider,
      model: info?.defaultModel ?? "",
      apiBase: info?.apiBase ?? "",
      avatar: "",
      color: info?.color ?? "",
      name: prev.name || info?.label || "",
    }));
  };

  const handleSubmit = () => {
    if (!form.name || !form.provider || !form.model || !form.apiKey) {
      toast.error("请填写必填项：名称、提供商、模型、API Key");
      return;
    }

    const data = {
      name: form.name,
      provider: form.provider,
      model: form.model,
      apiKey: form.apiKey,
      apiBase: form.apiBase || undefined,
      systemPrompt: form.systemPrompt || undefined,
      avatar: form.avatar || undefined,
      color: form.color || undefined,
    };

    if (editingId) {
      updateMutation.mutate({ id: editingId, ...data });
    } else {
      createMutation.mutate(data);
    }
  };

  return (
    <div
      className={cn(
        "settings-page h-screen overflow-hidden text-foreground",
        isDarkRoute ? "settings-page--dark" : "bg-mesh"
      )}
    >
      <div className="settings-scroll-area h-screen overflow-y-auto overflow-x-hidden overscroll-contain">
        <div className="mx-auto min-h-full max-w-6xl px-4 pb-6 pt-20 sm:pt-24 lg:px-6 lg:pb-8 lg:pt-8">
          <section className="settings-shell p-5 sm:p-6 lg:p-7">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="ghost"
                    onClick={() => navigate(fallbackChatPath, { replace: true })}
                    className="w-fit gap-2 rounded-full border border-white/10 bg-white/5 px-3 text-muted-foreground hover:bg-white/10 hover:text-foreground"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    {returnLabel}
                  </Button>
                </div>

                <div className="space-y-3">
                  <span className="settings-eyebrow">AI registry</span>
                  <h1 className="font-display text-3xl sm:text-4xl">AI 配置</h1>
                  <p className="max-w-2xl text-sm leading-7 text-muted-foreground sm:text-base">
                    这里定义每个模型的接入方式、默认人设和视觉身份。保持配置清晰，聊天页会更像一个稳定的工作台，而不是一张浮躁的演示页。
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <span className="settings-chip">
                    <Bot className="h-3.5 w-3.5" />
                    {configs.length} 个配置
                  </span>
                  <span className="settings-chip">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {enabledConfigs.length} 个启用
                  </span>
                  <span className="settings-chip">
                    <Layers3 className="h-3.5 w-3.5" />
                    {providerCount} 种提供商
                  </span>
                  <span className="settings-chip">
                    <Sparkles className="h-3.5 w-3.5" />
                    {promptConfigs.length} 个有人设
                  </span>
                </div>
              </div>

              <div className="grid w-full gap-3 sm:grid-cols-3 lg:max-w-[460px]">
                <div className="settings-stat">
                  <div className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground">
                    总配置
                  </div>
                  <div className="mt-2 font-display text-2xl">
                    {configs.length}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    进入对话前可用的 AI 数量
                  </div>
                </div>
                <div className="settings-stat">
                  <div className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground">
                    启用中
                  </div>
                  <div className="mt-2 font-display text-2xl">
                    {enabledConfigs.length}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    会出现在聊天和辩论面板里
                  </div>
                </div>
                <div className="settings-stat">
                  <div className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground">
                    人设覆盖
                  </div>
                  <div className="mt-2 font-display text-2xl">
                    {promptConfigs.length}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    能形成更鲜明的角色边界
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            <section className="space-y-4">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.32em] text-muted-foreground/70">
                    AI library
                  </p>
                  <h2 className="mt-2 font-display text-2xl">模型清单</h2>
                </div>
                <Button onClick={openCreate} className="gap-2">
                  <Plus className="h-4 w-4" />
                  添加 AI
                </Button>
              </div>

              {isLoading ? (
                <div className="settings-stat flex items-center gap-3 px-5 py-4 text-muted-foreground">
                  <span className="h-2.5 w-2.5 rounded-full bg-primary animate-pulse" />
                  正在加载配置...
                </div>
              ) : configs.length === 0 ? (
                <div className="settings-shell flex flex-col items-center justify-center px-6 py-14 text-center">
                  <BrandMark className="justify-center" size={58} showLabel={false} />
                  <h3 className="font-display text-2xl">还没有配置任何 AI</h3>
                  <p className="mt-3 max-w-md text-sm leading-7 text-muted-foreground">
                    先添加一个默认模型，再补上不同立场的人设，整个产品会立刻更完整。
                  </p>
                  <Button
                    onClick={openCreate}
                    variant="outline"
                    className="mt-6 gap-2"
                  >
                    <Plus className="h-4 w-4" />
                    添加第一个 AI
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {configs.map(config => {
                    const info = PROVIDER_INFO[config.provider];
                    const providerLabel = info?.label || config.provider;
                    const accentColor = config.color || info?.color || "#6B7280";

                    return (
                      <div
                        key={config.id}
                        className={cn(
                          "ai-card flex flex-col gap-4 p-4 sm:p-5",
                          !config.enabled && "opacity-70"
                        )}
                      >
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                          <div
                            className="flex flex-shrink-0 items-center justify-center"
                            style={{
                              color: accentColor,
                            }}
                          >
                            <ProviderLogo
                              provider={config.provider}
                              avatar={config.avatar}
                              color={accentColor}
                              size={48}
                            />
                          </div>

                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-xl text-foreground">
                                {config.name}
                              </span>
                              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                                {providerLabel}
                              </span>
                              <span
                                className={cn(
                                  "rounded-full border px-2.5 py-1 text-[11px] uppercase tracking-[0.16em]",
                                  config.enabled
                                    ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300"
                                    : "border-white/10 bg-white/5 text-muted-foreground"
                                )}
                              >
                                {config.enabled ? "启用" : "停用"}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] tracking-[0.02em]">
                                {config.model}
                              </span>
                              {config.systemPrompt && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/15 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-200">
                                  <Sparkles className="h-3 w-3" />
                                  有人设
                                </span>
                              )}
                            </div>

                            <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
                              {config.systemPrompt
                                ? config.systemPrompt.slice(0, 120)
                                : "未设置人设，默认会以模型原生风格参与对话。"}
                              {config.systemPrompt &&
                              config.systemPrompt.length > 120
                                ? "..."
                                : ""}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 sm:ml-auto sm:pt-1">
                            <Switch
                              checked={config.enabled}
                              onCheckedChange={checked =>
                                toggleMutation.mutate({
                                  id: config.id,
                                  enabled: checked,
                                })
                              }
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openEdit(config)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:text-destructive"
                              onClick={() => {
                                if (confirm(`确定删除「${config.name}」？`)) {
                                  deleteMutation.mutate({ id: config.id });
                                }
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <aside className="settings-aside sticky top-6 h-fit p-5">
              <div className="space-y-3">
                <span className="settings-eyebrow">Control notes</span>
                <h2 className="font-display text-2xl">配置建议</h2>
                <p className="text-sm leading-7 text-muted-foreground">
                  把不同 AI
                  设计成明确分工的角色，效果会比“都差不多”的卡片集合好很多。
                </p>
              </div>

              <div className="mt-6 space-y-3">
                <div className="rounded-2xl border border-primary/20 bg-primary/10 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Layers3 className="h-4 w-4 text-primary" />
                    工作台设置
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    这是圆桌和擂台共用的工作台级配置，先控制上下文轮数窗口。
                  </p>

                  <div className="mt-4 space-y-2">
                    <Label
                      htmlFor="context-rounds"
                      className="text-xs uppercase tracking-[0.22em] text-muted-foreground"
                    >
                      上下文轮数
                    </Label>
                    <Input
                      id="context-rounds"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={2}
                      value={contextRoundsDraft}
                      onChange={e =>
                        setContextRoundsDraft(
                          e.target.value.replace(/[^\d]/g, "")
                        )
                      }
                      onBlur={e => commitContextRounds(e.target.value)}
                      onKeyDown={e => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        commitContextRounds(e.currentTarget.value);
                        e.currentTarget.blur();
                      }}
                      className={cn(
                        "settings-input bg-input border-border",
                        isDarkRoute && "settings-input--dark"
                      )}
                    />
                    <p className="text-xs leading-6 text-muted-foreground">
                      当前默认最近 {settings.contextRounds} 轮，允许 1 -{" "}
                      {MAX_CONTEXT_ROUNDS} 轮。圆桌和擂台共用，
                      {isSavingWorkbenchSettings ? "正在同步到工作台设置..." : "已同步到当前工作台。"}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Gauge className="h-4 w-4 text-primary" />
                    命名
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    用“模型 + 角色”的方式命名，比如「DeepSeek 分析员」或「Claude
                    质疑者」。
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Shield className="h-4 w-4 text-primary" />
                    人设
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    人设不必复杂，但要稳定。稳定的角色比堆很多关键词更重要。
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Sparkles className="h-4 w-4 text-primary" />
                    视觉身份
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    头像和主题色最好只承担识别，不要把每个配置都做成一块强噪声色卡。
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          className={cn(
            "settings-dialog flex max-h-[calc(100vh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-none flex-col overflow-hidden p-0 sm:max-w-4xl sm:rounded-[1.75rem]",
            isDarkRoute && "settings-dialog--dark"
          )}
        >
          <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[240px_1fr]">
            <div
              className={cn(
                "settings-panel hidden min-h-0 flex-col justify-between p-6 lg:flex",
                isDarkRoute && "settings-panel--dark"
              )}
            >
              <div>
                <span className="settings-eyebrow">Provider preview</span>
                <div className="mt-5 flex items-center gap-3">
                  <ProviderLogo
                    provider={form.provider}
                    avatar={form.avatar}
                    color={form.color || selectedProvider.color}
                    size={44}
                  />
                  <div className="min-w-0">
                    <p className="font-display text-2xl">
                      {selectedProvider.label}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {selectedProvider.defaultModel}
                    </p>
                  </div>
                </div>
                <p className="mt-5 text-sm leading-7 text-muted-foreground">
                  这里决定模型接入、默认模型和人设。越像“工作流配置”，后面的聊天越像真实工作台。
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <p className="text-xs uppercase tracking-[0.24em] text-muted-foreground">
                  Current snapshot
                </p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {form.name || "未命名"} / {selectedProvider.label}
                </p>
              </div>
            </div>

            <div className="min-h-0 overflow-y-auto overscroll-contain p-6 sm:p-7">
              <DialogHeader className="space-y-2">
                <DialogTitle className="font-display text-2xl">
                  {editingId ? "编辑 AI" : "添加 AI"}
                </DialogTitle>
                <p className="text-sm leading-6 text-muted-foreground">
                  把接入参数、人设和视觉身份分开管理，后续切换会更清楚。
                </p>
              </DialogHeader>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                    提供商 *
                  </Label>
                  <Select
                    value={form.provider}
                    onValueChange={handleProviderChange}
                  >
                    <SelectTrigger
                      className={cn(
                        "settings-input",
                        isDarkRoute && "settings-input--dark",
                        "h-11 bg-input border-border"
                      )}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border">
                      {Object.entries(PROVIDER_INFO).map(([key, info]) => (
                        <SelectItem key={key} value={key} textValue={info.label}>
                          <span className="inline-flex items-center gap-2">
                            <ProviderLogo provider={key} size={20} />
                            <span>{info.label}</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                    显示名称 *
                  </Label>
                  <Input
                    value={form.name}
                    onChange={e =>
                      setForm(prev => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="例如：DeepSeek 理性派"
                    className={cn(
                      "settings-input bg-input border-border",
                      isDarkRoute && "settings-input--dark"
                    )}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                    模型 ID *
                  </Label>
                  <Input
                    value={form.model}
                    onChange={e =>
                      setForm(prev => ({ ...prev, model: e.target.value }))
                    }
                    placeholder="例如：deepseek-chat"
                    className={cn(
                      "settings-input bg-input border-border font-mono text-sm",
                      isDarkRoute && "settings-input--dark"
                    )}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                    API Key *
                  </Label>
                  <Input
                    type="password"
                    value={form.apiKey}
                    onChange={e =>
                      setForm(prev => ({ ...prev, apiKey: e.target.value }))
                    }
                    placeholder="sk-..."
                    className={cn(
                      "settings-input bg-input border-border font-mono text-sm",
                      isDarkRoute && "settings-input--dark"
                    )}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                    API Base URL{" "}
                    <span className="text-muted-foreground/70 normal-case">
                      （可选，已预填）
                    </span>
                  </Label>
                  <Input
                    value={form.apiBase}
                    onChange={e =>
                      setForm(prev => ({ ...prev, apiBase: e.target.value }))
                    }
                    placeholder="https://api.example.com/v1"
                    className={cn(
                      "settings-input bg-input border-border font-mono text-sm",
                      isDarkRoute && "settings-input--dark"
                    )}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                    人设 / System Prompt{" "}
                    <span className="text-muted-foreground/70 normal-case">
                      （可选）
                    </span>
                  </Label>
                  <Textarea
                    value={form.systemPrompt}
                    onChange={e =>
                      setForm(prev => ({
                        ...prev,
                        systemPrompt: e.target.value,
                      }))
                    }
                    placeholder="你是一个...（留空则使用默认行为）"
                    className={cn(
                      "settings-input min-h-[120px] resize-none bg-input border-border",
                      isDarkRoute && "settings-input--dark"
                    )}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                    头像 Emoji{" "}
                    <span className="text-muted-foreground/70 normal-case">
                      （可选）
                    </span>
                  </Label>
                  <Input
                    value={form.avatar}
                    onChange={e =>
                      setForm(prev => ({ ...prev, avatar: e.target.value }))
                    }
                    placeholder="🤖"
                    className={cn(
                      "settings-input bg-input border-border",
                      isDarkRoute && "settings-input--dark"
                    )}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs uppercase tracking-[0.22em] text-muted-foreground">
                    主题色{" "}
                    <span className="text-muted-foreground/70 normal-case">
                      （可选）
                    </span>
                  </Label>
                  <Input
                    value={form.color}
                    onChange={e =>
                      setForm(prev => ({ ...prev, color: e.target.value }))
                    }
                    placeholder="#6366F1"
                    className={cn(
                      "settings-input bg-input border-border font-mono text-sm",
                      isDarkRoute && "settings-input--dark"
                    )}
                  />
                </div>
              </div>

              <DialogFooter className="mt-6 gap-3">
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  取消
                </Button>
                <Button
                  onClick={handleSubmit}
                  disabled={
                    createMutation.isPending || updateMutation.isPending
                  }
                >
                  {editingId ? "保存" : "添加"}
                </Button>
              </DialogFooter>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
