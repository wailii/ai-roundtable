import { useLayoutEffect, type RefObject } from "react";

type AutosizeOptions = {
  enabled?: boolean;
  minHeight?: number;
  maxHeight?: number;
};

export function useAutosizeTextarea(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  options: AutosizeOptions = {}
) {
  const { enabled = true, minHeight = 52, maxHeight = 160 } = options;

  useLayoutEffect(() => {
    if (!enabled) return;

    const element = ref.current;
    if (!element) return;

    element.style.height = "0px";
    const nextHeight = Math.min(
      Math.max(element.scrollHeight, minHeight),
      maxHeight
    );

    element.style.height = `${nextHeight}px`;
    element.style.overflowY =
      element.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [enabled, maxHeight, minHeight, ref, value]);
}
