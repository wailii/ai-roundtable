import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { GripVertical } from "lucide-react";
import type { AiConfig } from "@/types";
import { PROVIDER_INFO } from "@/types";
import { cn } from "@/lib/utils";
import ProviderLogo from "@/components/ProviderLogo";

interface AiSelectorProps {
  allAis: AiConfig[];
  selectedIds: number[];
  replyOrder: number[];
  onConfirm: (ids: number[], order: number[]) => void;
  onClose: () => void;
}

function buildOrder(allAis: AiConfig[], replyOrder: number[]) {
  const availableIds = new Set(allAis.map(ai => ai.id));
  const nextOrder: number[] = [];

  replyOrder.forEach(id => {
    if (!availableIds.has(id) || nextOrder.includes(id)) return;
    nextOrder.push(id);
  });

  allAis.forEach(ai => {
    if (!nextOrder.includes(ai.id)) {
      nextOrder.push(ai.id);
    }
  });

  return nextOrder;
}

export default function AiSelector({
  allAis,
  selectedIds,
  replyOrder,
  onConfirm,
  onClose,
}: AiSelectorProps) {
  const [selected, setSelected] = useState<number[]>(
    selectedIds.length > 0 ? selectedIds : allAis.map(a => a.id)
  );
  const [order, setOrder] = useState<number[]>(buildOrder(allAis, replyOrder));
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  useEffect(() => {
    setSelected(selectedIds.length > 0 ? selectedIds : allAis.map(a => a.id));
    setOrder(buildOrder(allAis, replyOrder));
    setDragIndex(null);
  }, [allAis, replyOrder, selectedIds]);

  const toggle = (id: number) => {
    setSelected(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
    setOrder(prev => (prev.includes(id) ? prev : [...prev, id]));
  };

  const orderedSelected = order.filter(id => selected.includes(id));

  const handleDragStart = (index: number) => setDragIndex(index);
  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (dragIndex === null || dragIndex === index) return;
    const reorderedSelected = [...orderedSelected];
    const [moved] = reorderedSelected.splice(dragIndex, 1);
    reorderedSelected.splice(index, 0, moved);
    setOrder(prev => {
      let cursor = 0;
      return prev.map(id =>
        selected.includes(id) ? reorderedSelected[cursor++] : id
      );
    });
    setDragIndex(index);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="flex w-[min(42rem,calc(100vw-2rem))] min-h-0 max-h-[min(80vh,calc(100vh-2rem))] max-w-none flex-col overflow-hidden rounded-none border-2 border-black bg-[#ECEAE4] p-0 shadow-[6px_6px_0_0_#111]">
        <DialogHeader className="border-b-2 border-black bg-white px-6 py-5">
          <DialogTitle className="text-xl font-bold tracking-widest">选择参与的 AI</DialogTitle>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-5">
          {/* Select AIs */}
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-black">
              选择参与对话的 AI（可多选）
            </p>
            <div className="space-y-2">
              {allAis.length === 0 && (
                <div className="border-2 border-dashed border-black px-3 py-4 text-center text-xs text-muted-foreground">
                  还没有可用的 AI，请先到设置里添加并启用
                </div>
              )}
              {allAis.map(ai => {
                const info = PROVIDER_INFO[ai.provider];
                return (
                  <label
                    key={ai.id}
                    className="flex cursor-pointer items-center gap-3 border-2 border-black bg-white p-2.5 transition-colors hover:bg-[#fff7c8]"
                  >
                    <Checkbox
                      checked={selected.includes(ai.id)}
                      onCheckedChange={() => toggle(ai.id)}
                    />
                    <div
                      className="flex-shrink-0 border border-black bg-[#ECEAE4] p-0.5"
                      style={{
                        backgroundColor: `${ai.color || info?.color || "#6B7280"}22`,
                      }}
                    >
                      <ProviderLogo
                        provider={ai.provider}
                        avatar={ai.avatar}
                        color={ai.color ?? info?.color ?? undefined}
                        size={32}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-foreground">
                        {ai.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {info?.label || ai.provider} · {ai.model}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Reply Order */}
          {orderedSelected.length > 1 && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-black">
                拖拽调整回复顺序
              </p>
              <div className="space-y-1.5">
                {orderedSelected.map((id, index) => {
                  const ai = allAis.find(a => a.id === id);
                  if (!ai) return null;
                  const info = PROVIDER_INFO[ai.provider];
                  return (
                    <div
                      key={id}
                      draggable
                      onDragStart={() => handleDragStart(index)}
                      onDragOver={e => handleDragOver(e, index)}
                    onDragEnd={() => setDragIndex(null)}
                    onDrop={() => setDragIndex(null)}
                    className={cn(
                        "flex cursor-grab items-center gap-2 border-2 border-black bg-[#f7f5ef] p-2 active:cursor-grabbing",
                        dragIndex === index && "opacity-50"
                      )}
                    >
                      <GripVertical className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                      <span className="text-xs text-muted-foreground w-4">
                        {index + 1}
                      </span>
                      <ProviderLogo
                        provider={ai.provider}
                        avatar={ai.avatar}
                        color={ai.color ?? info?.color ?? undefined}
                        size={24}
                      />
                      <span className="text-sm text-foreground">{ai.name}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 border-t-2 border-black bg-white px-6 py-4">
          <Button variant="outline" onClick={onClose} type="button" className="border-2 border-black bg-white shadow-[2px_2px_0_0_#111]">
            取消
          </Button>
          <Button
            onClick={() => onConfirm(selected, orderedSelected)}
            disabled={orderedSelected.length === 0}
            type="button"
            className="border-2 border-black bg-black text-[#ECEAE4] shadow-[2px_2px_0_0_#111]"
          >
            确认 ({orderedSelected.length} 个)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
