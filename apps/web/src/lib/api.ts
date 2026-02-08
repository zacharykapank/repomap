import type {
  AnalyzeResponse,
  AnalysisProgress,
  GraphData,
} from "@repomap/graph-format";

const API_BASE = "/api";

export async function startAnalysis(repoUrl: string): Promise<string> {
  const res = await fetch(`${API_BASE}/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ repoUrl }),
  });

  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || "Failed to start analysis");
  }

  const data: AnalyzeResponse = await res.json();
  return data.jobId;
}

export function subscribeToProgress(
  jobId: string,
  onProgress: (progress: AnalysisProgress) => void,
  onComplete: () => void,
  onError: (error: string) => void
): () => void {
  const eventSource = new EventSource(`${API_BASE}/status/${jobId}`);

  eventSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      onProgress(data.progress || data);

      if (data.status === "complete" || data.progress?.stage === "complete") {
        eventSource.close();
        onComplete();
      } else if (data.status === "error" || data.progress?.stage === "error") {
        eventSource.close();
        onError(data.progress?.message || "Analysis failed");
      }
    } catch {
      // ignore parse errors
    }
  };

  eventSource.onerror = () => {
    eventSource.close();
    onError("Connection lost");
  };

  return () => eventSource.close();
}

export async function fetchGraph(jobId: string): Promise<GraphData> {
  const res = await fetch(`${API_BASE}/graph/${jobId}`);

  if (!res.ok) {
    throw new Error("Failed to fetch graph");
  }

  return res.json();
}
