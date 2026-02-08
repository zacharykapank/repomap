import { useAnalysis } from "./hooks/useAnalysis";
import { LandingHero } from "./components/LandingHero";
import { ProgressView } from "./components/ProgressView";
import { GraphView } from "./components/GraphView";

function App() {
  const { state, analyze, reset } = useAnalysis();

  if (state.phase === "complete") {
    return <GraphView graph={state.graph} onReset={reset} />;
  }

  return (
    <div className="flex-1 flex flex-col">
      {state.phase === "idle" && <LandingHero onAnalyze={analyze} />}

      {state.phase === "analyzing" && (
        <ProgressView progress={state.progress} />
      )}

      {state.phase === "error" && (
        <div className="flex-1 flex flex-col items-center justify-center px-6">
          <div className="max-w-md text-center">
            <div className="text-red-400 text-5xl mb-4">!</div>
            <h2 className="text-xl font-semibold mb-2">Analysis Failed</h2>
            <p className="text-[var(--text-secondary)] mb-6">{state.message}</p>
            <button
              onClick={reset}
              className="px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white rounded-lg transition-colors"
            >
              Try Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
