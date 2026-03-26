import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Scale, Swords } from "lucide-react";
import type { AiConfig } from "@/types";
import { DEFAULT_CONTEXT_ROUNDS, PROVIDER_INFO } from "@/types";
import ProviderLogo from "@/components/ProviderLogo";

export interface DebateStartConfig {
  participantIds: number[];
  topic: string;
  rounds: number;
}

interface DebateSetupProps {
  allAis: AiConfig[];
  participantIds: number[];
  contextRounds?: number;
  initialTopic?: string;
  onStart: (config: DebateStartConfig) => void;
  onClose: () => void;
}

export default function DebateSetup({
  allAis,
  participantIds,
  contextRounds = DEFAULT_CONTEXT_ROUNDS,
  initialTopic = "",
  onStart,
  onClose,
}: DebateSetupProps) {
  const [topic, setTopic] = useState(initialTopic);
  const [rounds, setRounds] = useState(12);

  useEffect(() => {
    setTopic(initialTopic);
  }, [initialTopic]);

  const debateAis = useMemo(() => {
    const idSet = new Set(participantIds);
    return allAis.filter(ai => idSet.has(ai.id));
  }, [allAis, participantIds]);

  const handleStart = () => {
    if (debateAis.length < 2 || !topic.trim()) return;

    onStart({
      participantIds: debateAis.map(ai => ai.id),
      topic: topic.trim(),
      rounds,
    });
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="flex w-[min(48rem,calc(100vw-2rem))] min-h-0 max-h-[min(82vh,calc(100vh-2rem))] max-w-none flex-col overflow-hidden rounded-none border-2 border-black bg-[#ECEAE4] p-0 shadow-[6px_6px_0_0_#111]">
        <DialogHeader className="border-b-2 border-black bg-white px-6 py-5">
          <DialogTitle className="flex items-center gap-2 text-xl font-bold tracking-widest">
            <Swords className="h-5 w-5 text-black" />
            发起擂台
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm text-gray-600">
            只保留参辩模型、辩题和轮数。确认后 AI 会先自行站队，展示结果后再由你点击开始攻防。
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-6 py-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold uppercase tracking-[0.24em] text-black">
                参辩 AI
              </Label>
              <span className="text-xs font-medium text-gray-500">
                已选 {debateAis.length} 位
              </span>
            </div>

            {debateAis.length >= 2 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {debateAis.map(ai => (
                  <div
                    key={ai.id}
                    className="flex items-center gap-3 border-2 border-black bg-white px-3 py-3 shadow-[2px_2px_0_0_#111]"
                  >
                    <ProviderLogo
                      provider={ai.provider}
                      avatar={ai.avatar}
                      color={ai.color ?? PROVIDER_INFO[ai.provider]?.color ?? undefined}
                      size={26}
                      className="!gap-0 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-black">
                        {ai.name}
                      </div>
                      <div className="truncate text-xs uppercase tracking-[0.18em] text-gray-500">
                        {PROVIDER_INFO[ai.provider]?.label ?? ai.provider}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="border-2 border-black bg-white px-4 py-4 text-sm leading-7 text-gray-600 shadow-[2px_2px_0_0_#111]">
                至少需要 2 个已选 AI 才能发起擂台。先去圆桌或 AI 选择器里把参辩成员选好。
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label>辩论话题 *</Label>
            <Input
              value={topic}
              onChange={event => setTopic(event.target.value)}
              placeholder="例如：AI 会取代人类工作"
              className="bg-input border-border"
            />
            <p className="text-xs leading-6 text-gray-500">
              确认后系统会先让所有 AI 根据这个题目自行选择更愿意捍卫的方向。
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>攻防轮数</Label>
              <span className="text-sm font-medium text-primary">{rounds} 轮</span>
            </div>
            <Slider
              value={[rounds]}
              onValueChange={([value]) => setRounds(value)}
              min={1}
              max={20}
              step={1}
              className="w-full"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>1 轮（快速）</span>
              <span>20 轮（深度）</span>
            </div>
            <p className="text-xs leading-6 text-gray-500">
              1 轮 = 一次完整来回攻防。上下文窗口仍沿用当前工作台设置，最近 {contextRounds} 轮会被带入下一次回应。
            </p>
          </div>
        </div>

        <DialogFooter className="shrink-0 border-t-2 border-black bg-white px-6 py-4">
          <Button
            variant="outline"
            onClick={onClose}
            type="button"
            className="border-2 border-black bg-white shadow-[2px_2px_0_0_#111]"
          >
            取消
          </Button>
          <Button
            onClick={handleStart}
            disabled={debateAis.length < 2 || !topic.trim()}
            className="gap-2 border-2 border-black bg-black text-[#ECEAE4] shadow-[2px_2px_0_0_#111]"
            type="button"
          >
            <Swords className="h-4 w-4" />
            先生成站队
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
