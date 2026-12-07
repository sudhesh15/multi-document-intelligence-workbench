import { useCallback, useEffect, useRef, useState } from "react";
import type { RunDto as RunDtoType } from "@workbench/shared";
import { createRun, getRun } from "../api/client.js";

export function useRun() {
  const [run, setRun] = useState<RunDtoType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void createRun()
      .then(setRun)
      .catch((cause: unknown) => {
        setError(
          cause instanceof Error ? cause.message : "Could not start a new run.",
        );
      })
      .finally(() => setLoading(false));
  }, []);

  const refresh = useCallback(async () => {
    if (!run) return;
    const updated = await getRun(run.id);
    setRun(updated);
  }, [run]);

  const updateRun = useCallback((updated: RunDtoType) => setRun(updated), []);

  return { run, loading, error, refresh, updateRun };
}
