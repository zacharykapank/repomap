import { spawn } from "child_process";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import type { AnalysisProgress, GraphData } from "@repomap/graph-format";

const ENGINE_PATH =
  process.env.ENGINE_PATH ||
  join(import.meta.dir, "../../../engine/target/release/repomap");

const CLONE_TIMEOUT = 30_000;
const ANALYSIS_TIMEOUT = 60_000;

export async function analyzeRepo(
  repoPath: string,
  onProgress: (progress: AnalysisProgress) => void
): Promise<GraphData> {
  const tmpDir = await mkdtemp(join(tmpdir(), "repomap-"));

  try {
    // Stage 1: Clone the repo
    onProgress({ stage: "cloning", message: `Cloning ${repoPath}...` });

    await cloneRepo(`https://github.com/${repoPath}.git`, tmpDir);

    // Stage 2: Run the analysis engine
    onProgress({
      stage: "parsing",
      message: "Starting analysis...",
    });

    const graph = await runEngine(tmpDir, onProgress);

    // Patch the repo name in the output
    graph.meta.repo = repoPath;

    return graph;
  } finally {
    // Cleanup temp directory
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

function cloneRepo(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      "git",
      [
        "clone",
        "--depth",
        "1",
        "--single-branch",
        url,
        dest + "/repo",
      ],
      { timeout: CLONE_TIMEOUT }
    );

    let stderr = "";
    proc.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    proc.on("close", (code: number | null) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`git clone failed (code ${code}): ${stderr}`));
      }
    });

    proc.on("error", reject);
  });
}

function runEngine(
  tmpDir: string,
  onProgress: (progress: AnalysisProgress) => void
): Promise<GraphData> {
  return new Promise((resolve, reject) => {
    const repoDir = join(tmpDir, "repo");

    const proc = spawn(ENGINE_PATH, [repoDir, "--progress-json"], {
      timeout: ANALYSIS_TIMEOUT,
    });

    let stdout = "";
    let stderr = "";

    proc.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });

    proc.stderr?.on("data", (chunk: Buffer) => {
      const lines = chunk.toString().split("\n").filter(Boolean);
      for (const line of lines) {
        stderr += line + "\n";
        try {
          const progress = JSON.parse(line) as AnalysisProgress;
          onProgress(progress);
        } catch {
          // Not JSON, just a log line
        }
      }
    });

    proc.on("close", (code: number | null) => {
      if (code === 0) {
        try {
          const graph = JSON.parse(stdout) as GraphData;
          resolve(graph);
        } catch (err) {
          reject(new Error(`Failed to parse engine output: ${err}`));
        }
      } else {
        reject(
          new Error(`Analysis engine failed (code ${code}): ${stderr}`)
        );
      }
    });

    proc.on("error", reject);
  });
}
