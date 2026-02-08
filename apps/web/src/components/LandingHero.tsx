import { UrlInput } from "./UrlInput";

interface LandingHeroProps {
  onAnalyze: (url: string) => void;
}

export function LandingHero({ onAnalyze }: LandingHeroProps) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6">
      <div className="max-w-2xl w-full text-center">
        {/* Logo */}
        <h1 className="text-5xl font-bold mb-4 tracking-tight">
          <span className="text-[var(--accent)]">repo</span>map
        </h1>

        <p className="text-xl text-[var(--text-secondary)] mb-8">
          Understand any codebase in seconds.
        </p>

        {/* URL Input */}
        <UrlInput onSubmit={onAnalyze} size="large" />

        {/* How it works */}
        <div className="mt-16 grid grid-cols-3 gap-8 text-center">
          <Step
            number="1"
            title="Paste a URL"
            description="Any public GitHub repository"
          />
          <Step
            number="2"
            title="We analyze"
            description="Parse imports, build dependency graph"
          />
          <Step
            number="3"
            title="Explore"
            description="Interactive architecture diagram"
          />
        </div>
      </div>

      {/* Footer */}
      <footer className="mt-auto py-6 text-center text-sm text-[var(--text-muted)]">
        Built with Rust + React + D3.js
      </footer>
    </div>
  );
}

function Step({
  number,
  title,
  description,
}: {
  number: string;
  title: string;
  description: string;
}) {
  return (
    <div>
      <div className="w-10 h-10 rounded-full bg-[var(--accent)]/20 text-[var(--accent)] flex items-center justify-center mx-auto mb-3 text-lg font-semibold">
        {number}
      </div>
      <h3 className="text-[var(--text-primary)] font-medium mb-1">{title}</h3>
      <p className="text-sm text-[var(--text-muted)]">{description}</p>
    </div>
  );
}
