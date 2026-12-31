"use client";
import { useCallback, useEffect, useState } from "react";
import { api, type ApiError } from "@/services/api";

export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ data?: T; error?: ApiError; loading: boolean; path?: string }>({ loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api<T>(path).then(
      (data) => { if (live) setState({ data, loading: false, path }); },
      (error: ApiError) => { if (live) setState({ error, loading: false, path }); },
    );
    return () => { live = false; };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, loading: state.loading || state.path !== path, reload };
}
