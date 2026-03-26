import { useEffect, useState } from "react";
import { DEFAULT_CONTEXT_ROUNDS, type WorkbenchSettings } from "@/types";
import { trpc } from "@/lib/trpc";

const STORAGE_KEY = "ai-roundtable:workbench-settings";
export const MAX_CONTEXT_ROUNDS = 20;

const DEFAULT_SETTINGS: WorkbenchSettings = {
  contextRounds: DEFAULT_CONTEXT_ROUNDS,
};

function normalizeContextRounds(value: number) {
  if (!Number.isFinite(value)) return DEFAULT_CONTEXT_ROUNDS;
  return Math.min(MAX_CONTEXT_ROUNDS, Math.max(1, Math.round(value)));
}

function normalizeSettings(
  value?: Partial<WorkbenchSettings> | null
): WorkbenchSettings {
  return {
    contextRounds: normalizeContextRounds(value?.contextRounds ?? DEFAULT_CONTEXT_ROUNDS),
  };
}

export function useWorkbenchSettings(options?: { enabled?: boolean }) {
  const enabled = options?.enabled ?? true;
  const utils = trpc.useUtils();
  const settingsQuery = trpc.workspaceSettings.get.useQuery(undefined, {
    enabled,
    retry: false,
  });
  const updateMutation = trpc.workspaceSettings.update.useMutation({
    onSuccess: async (nextSettings) => {
      const normalized = normalizeSettings(nextSettings);
      setSettings(normalized);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      }
      await Promise.all([
        utils.workspaceSettings.get.invalidate(),
        utils.session.list.invalidate(),
      ]);
    },
  });
  const [settings, setSettings] = useState<WorkbenchSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<WorkbenchSettings>;
      setSettings(normalizeSettings(parsed));
    } catch {
      setSettings(DEFAULT_SETTINGS);
    }
  }, []);

  useEffect(() => {
    if (!settingsQuery.data) return;

    const nextSettings = normalizeSettings(settingsQuery.data);
    setSettings(nextSettings);

    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSettings));
    }
  }, [settingsQuery.data]);

  const updateSettings = (next: Partial<WorkbenchSettings>) => {
    setSettings(current => {
      const merged = normalizeSettings({ ...current, ...next });

      if (typeof window !== "undefined") {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      }

      if (enabled) {
        updateMutation.mutate(merged);
      }

      return merged;
    });
  };

  return {
    settings,
    updateSettings,
    isLoading: enabled ? settingsQuery.isLoading : false,
    isSaving: enabled ? updateMutation.isPending : false,
  };
}
