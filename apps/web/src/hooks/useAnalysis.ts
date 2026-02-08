import { useState, useCallback, useRef } from "react";
import type { AnalysisProgress, GraphData } from "@repomap/graph-format";
import { startAnalysis, subscribeToProgress, fetchGraph } from "../lib/api";

type AnalysisState =
  | { phase: "idle" }
  | { phase: "analyzing"; progress: AnalysisProgress }
  | { phase: "complete"; graph: GraphData }
  | { phase: "error"; message: string };

export function useAnalysis() {
  const [state, setState] = useState<AnalysisState>({ phase: "idle" });
  const unsubRef = useRef<(() => void) | null>(null);

  const analyze = useCallback(async (repoUrl: string) => {
    // Cleanup any existing subscription
    unsubRef.current?.();

    setState({
      phase: "analyzing",
      progress: { stage: "queued", message: "Starting analysis..." },
    });

    try {
      const jobId = await startAnalysis(repoUrl);

      // Update URL
      const repoPath = repoUrl
        .replace(/^https?:\/\/github\.com\//, "")
        .replace(/\.git$/, "")
        .replace(/\/$/, "");
      window.history.pushState({}, "", `/r/${repoPath}`);

      const unsub = subscribeToProgress(
        jobId,
        (progress) => {
          setState({ phase: "analyzing", progress });
        },
        async () => {
          try {
            const graph = await fetchGraph(jobId);
            setState({ phase: "complete", graph });
          } catch {
            setState({ phase: "error", message: "Failed to load graph data" });
          }
        },
        (error) => {
          setState({ phase: "error", message: error });
        }
      );

      unsubRef.current = unsub;
    } catch (err) {
      setState({
        phase: "error",
        message: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }, []);

  const reset = useCallback(() => {
    unsubRef.current?.();
    setState({ phase: "idle" });
    window.history.pushState({}, "", "/");
  }, []);

  return { state, analyze, reset };
}
