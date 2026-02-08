import { Hono } from "hono";
import { cors } from "hono/cors";
import { nanoid } from "nanoid";
import { analyzeRepo } from "./analyzer";
import type {
  AnalyzeRequest,
  AnalyzeResponse,
  AnalysisJob,
  GraphData,
} from "@repomap/graph-format";

const app = new Hono();

// In-memory job store (swap for Redis in production)
const jobs = new Map<
  string,
  {
    status: AnalysisJob;
    graph?: GraphData;
    listeners: Set<ReadableStreamDefaultController>;
  }
>();

// CORS for frontend
app.use("/api/*", cors({ origin: "*" }));

// POST /api/analyze — start analysis
app.post("/api/analyze", async (c) => {
  const body = await c.req.json<AnalyzeRequest>();
  const repoUrl = body.repoUrl?.trim();

  if (!repoUrl) {
    return c.json({ error: "repoUrl is required" }, 400);
  }

  // Validate GitHub URL format
  const match = repoUrl.match(
    /^(?:https?:\/\/)?(?:github\.com\/)?([^\/]+\/[^\/]+)\/?$/
  );
  if (!match) {
    return c.json({ error: "Invalid GitHub URL format" }, 400);
  }

  const repoPath = match[1].replace(/\.git$/, "");
  const jobId = nanoid(12);

  const job: AnalysisJob = {
    id: jobId,
    repoUrl: `https://github.com/${repoPath}`,
    status: "queued",
    progress: { stage: "queued", message: "Queued for analysis" },
    createdAt: new Date().toISOString(),
  };

  jobs.set(jobId, { status: job, listeners: new Set() });

  // Start analysis in background
  analyzeInBackground(jobId, repoPath);

  const response: AnalyzeResponse = { jobId };
  return c.json(response);
});

// GET /api/status/:jobId — SSE progress stream
app.get("/api/status/:jobId", (c) => {
  const jobId = c.req.param("jobId");
  const job = jobs.get(jobId);

  if (!job) {
    return c.json({ error: "Job not found" }, 404);
  }

  const stream = new ReadableStream({
    start(controller) {
      // Send current status immediately
      const data = JSON.stringify(job.status);
      controller.enqueue(new TextEncoder().encode(`data: ${data}\n\n`));

      // If already complete, close
      if (
        job.status.status === "complete" ||
        job.status.status === "error"
      ) {
        controller.close();
        return;
      }

      // Keep-alive heartbeat to prevent idle timeout
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(new TextEncoder().encode(`:heartbeat\n\n`));
        } catch {
          clearInterval(heartbeat);
        }
      }, 5_000);

      // Register listener for updates
      job.listeners.add(controller);

      // Stash the interval so we can clear it on close
      (controller as any)._heartbeat = heartbeat;
    },
    cancel(controller) {
      const j = jobs.get(jobId);
      if (j) {
        j.listeners.delete(controller as any);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    },
  });
});

// GET /api/graph/:jobId — get computed graph
app.get("/api/graph/:jobId", (c) => {
  const jobId = c.req.param("jobId");
  const job = jobs.get(jobId);

  if (!job) {
    return c.json({ error: "Job not found" }, 404);
  }

  if (job.status.status !== "complete" || !job.graph) {
    return c.json({ error: "Analysis not complete", status: job.status.status }, 202);
  }

  return c.json(job.graph);
});

// GET /api/snapshot/:id — retrieve shared snapshot (alias for graph)
app.get("/api/snapshot/:id", (c) => {
  return c.redirect(`/api/graph/${c.req.param("id")}`);
});

// Health check
app.get("/api/health", (c) => c.json({ status: "ok" }));

function updateJob(
  jobId: string,
  update: Partial<AnalysisJob>,
  graph?: GraphData
) {
  const job = jobs.get(jobId);
  if (!job) return;

  Object.assign(job.status, update);
  if (graph) job.graph = graph;

  // Notify SSE listeners
  const data = JSON.stringify(job.status);
  const encoded = new TextEncoder().encode(`data: ${data}\n\n`);

  for (const controller of job.listeners) {
    try {
      controller.enqueue(encoded);
      if (
        job.status.status === "complete" ||
        job.status.status === "error"
      ) {
        clearInterval((controller as any)._heartbeat);
        controller.close();
      }
    } catch {
      clearInterval((controller as any)._heartbeat);
      job.listeners.delete(controller);
    }
  }

  if (job.status.status === "complete" || job.status.status === "error") {
    job.listeners.clear();
  }
}

async function analyzeInBackground(jobId: string, repoPath: string) {
  try {
    updateJob(jobId, {
      status: "cloning",
      progress: { stage: "cloning", message: `Cloning ${repoPath}...` },
    });

    const graph = await analyzeRepo(repoPath, (progress) => {
      updateJob(jobId, {
        status: progress.stage,
        progress,
      });
    });

    updateJob(
      jobId,
      {
        status: "complete",
        progress: { stage: "complete", message: "Analysis complete" },
        completedAt: new Date().toISOString(),
      },
      graph
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    updateJob(jobId, {
      status: "error",
      progress: { stage: "error", message },
    });
  }
}

const port = parseInt(process.env.PORT || "3001");
console.log(`Repomap API server running on http://localhost:${port}`);

export default {
  port,
  fetch: app.fetch,
  idleTimeout: 120, // seconds — allow long-lived SSE connections
};
