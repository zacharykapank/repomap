import type { AnalysisProgress } from "@repomap/graph-format";

interface ProgressViewProps {
  progress: AnalysisProgress;
  repoName?: string;
}

const STAGES = [
  { key: "cloning", label: "Cloning repository" },
  { key: "parsing", label: "Parsing imports" },
  { key: "building", label: "Building dependency graph" },
  { key: "clustering", label: "Detecting module clusters" },
] as const;

export function ProgressView({ progress, repoName }: ProgressViewProps) {
  const currentStageIdx = STAGES.findIndex((s) => s.key === progress.stage);

  const percent = progress.totalFiles && progress.parsedFiles
    ? Math.round((progress.parsedFiles / progress.totalFiles) * 100)
    : currentStageIdx >= 0
      ? Math.round(((currentStageIdx + 1) / STAGES.length) * 100)
      : 10;

  return (
    <div className="max-w-lg mx-auto mt-16">
      <h2 className="text-xl font-semibold mb-6">
        Analyzing {repoName || "repository"}
      </h2>

      <div className="space-y-3">
        {STAGES.map((stage, i) => {
          const isDone = i < currentStageIdx;
          const isCurrent = i === currentStageIdx;

          return (
            <div key={stage.key} className="flex items-center gap-3">
              <span className="w-5 text-center">
                {isDone ? (
                  <span className="text-emerald-400">&#10003;</span>
                ) : isCurrent ? (
                  <span className="text-[var(--accent)] animate-pulse">&#9679;</span>
                ) : (
                  <span className="text-[var(--text-muted)]">&#9675;</span>
                )}
              </span>
              <span
                className={
                  isDone
                    ? "text-[var(--text-secondary)]"
                    : isCurrent
                      ? "text-[var(--text-primary)] font-medium"
                      : "text-[var(--text-muted)]"
                }
              >
                {stage.label}
                {isCurrent && progress.parsedFiles && progress.totalFiles
                  ? ` (${progress.parsedFiles}/${progress.totalFiles})`
                  : ""}
              </span>
            </div>
          );
        })}
      </div>

      {/* Progress bar */}
      <div className="mt-6 h-2 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
        <div
          className="h-full bg-[var(--accent)] rounded-full transition-all duration-500 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-[var(--text-muted)] text-sm mt-2 text-center">
        {progress.message || `${percent}%`}
      </p>
    </div>
  );
}
