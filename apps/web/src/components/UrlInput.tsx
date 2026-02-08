import { useState, type FormEvent } from "react";

interface UrlInputProps {
  onSubmit: (url: string) => void;
  disabled?: boolean;
  size?: "large" | "normal";
}

const EXAMPLES = [
  { name: "react", repo: "facebook/react" },
  { name: "express", repo: "expressjs/express" },
  { name: "next.js", repo: "vercel/next.js" },
  { name: "vite", repo: "vitejs/vite" },
];

export function UrlInput({ onSubmit, disabled, size = "normal" }: UrlInputProps) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Please enter a GitHub URL");
      return;
    }

    const match = trimmed.match(
      /^(?:https?:\/\/)?(?:github\.com\/)?([^\/\s]+\/[^\/\s]+)\/?$/
    );
    if (!match) {
      setError("Enter a valid GitHub URL (e.g. github.com/user/repo)");
      return;
    }

    setError("");
    onSubmit(trimmed);
  }

  const isLarge = size === "large";

  return (
    <div>
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError("");
          }}
          placeholder="github.com/user/repo"
          disabled={disabled}
          className={`
            flex-1 bg-[var(--bg-tertiary)] border border-[var(--border)] rounded-lg
            text-[var(--text-primary)] placeholder-[var(--text-muted)]
            focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]
            transition-all duration-200
            ${isLarge ? "px-6 py-4 text-xl" : "px-4 py-3 text-base"}
            ${disabled ? "opacity-50 cursor-not-allowed" : ""}
          `}
        />
        <button
          type="submit"
          disabled={disabled}
          className={`
            bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-medium
            rounded-lg transition-colors duration-200
            ${isLarge ? "px-8 py-4 text-xl" : "px-6 py-3 text-base"}
            ${disabled ? "opacity-50 cursor-not-allowed" : ""}
          `}
        >
          Analyze
        </button>
      </form>

      {error && (
        <p className="text-red-400 text-sm mt-2">{error}</p>
      )}

      <div className="flex gap-3 mt-3 text-sm">
        <span className="text-[var(--text-muted)]">Try:</span>
        {EXAMPLES.map((ex) => (
          <button
            key={ex.repo}
            onClick={() => {
              setUrl(ex.repo);
              onSubmit(ex.repo);
            }}
            disabled={disabled}
            className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors disabled:opacity-50"
          >
            {ex.name}
          </button>
        ))}
      </div>
    </div>
  );
}
