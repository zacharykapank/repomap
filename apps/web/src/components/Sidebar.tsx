import type { GraphData, GraphNode } from "@repomap/graph-format";

interface SidebarProps {
  node: GraphNode;
  graph: GraphData;
  onClose: () => void;
}

export function Sidebar({ node, graph, onClose }: SidebarProps) {
  // Find imports (files this node imports from)
  const imports = graph.edges
    .filter((e) => e.source === node.id)
    .map((e) => ({
      path: e.target,
      symbols: e.symbols,
      type: e.type,
    }));

  // Find dependents (files that import this node)
  const dependents = graph.edges
    .filter((e) => e.target === node.id)
    .map((e) => ({
      path: e.source,
      symbols: e.symbols,
      type: e.type,
    }));

  // Find cluster
  const cluster = graph.clusters.find((c) => c.nodes.includes(node.id));

  return (
    <div className="w-80 bg-[var(--bg-secondary)] border-l border-[var(--border)] p-4 overflow-y-auto">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="text-lg font-semibold text-[var(--text-primary)]">
            {node.label}
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-0.5 break-all">
            {node.id}
          </p>
        </div>
        <button
          onClick={onClose}
          className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-xl leading-none"
        >
          &times;
        </button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <MetricCard label="Language" value={node.language} />
        <MetricCard label="Size" value={formatBytes(node.size)} />
        <MetricCard label="Imports" value={String(node.outDegree)} />
        <MetricCard label="Used by" value={String(node.inDegree)} />
      </div>

      {cluster && (
        <div className="mb-4 flex items-center gap-2 text-sm">
          <span
            className="w-3 h-3 rounded-sm"
            style={{ backgroundColor: cluster.color }}
          />
          <span className="text-[var(--text-secondary)]">{cluster.label}</span>
        </div>
      )}

      {/* Dependents */}
      {dependents.length > 0 && (
        <Section title={`Used by (${dependents.length})`}>
          {dependents.map((d) => (
            <FileLink key={d.path} path={d.path} symbols={d.symbols} />
          ))}
        </Section>
      )}

      {/* Imports */}
      {imports.length > 0 && (
        <Section title={`Imports (${imports.length})`}>
          {imports.map((d) => (
            <FileLink key={d.path} path={d.path} symbols={d.symbols} />
          ))}
        </Section>
      )}

      {/* GitHub link */}
      {graph.meta.repo && (
        <a
          href={`https://github.com/${graph.meta.repo}/blob/HEAD/${node.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="block mt-4 text-sm text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors"
        >
          View on GitHub &rarr;
        </a>
      )}
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4">
      <h4 className="text-xs uppercase tracking-wider text-[var(--text-muted)] mb-2">
        {title}
      </h4>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function FileLink({ path, symbols }: { path: string; symbols: string[] }) {
  const fileName = path.split("/").pop() || path;
  return (
    <div className="text-sm py-1">
      <div className="text-[var(--text-secondary)]">{fileName}</div>
      {symbols.length > 0 && (
        <div className="text-xs text-[var(--text-muted)] mt-0.5">
          {symbols.join(", ")}
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[var(--bg-tertiary)] rounded px-3 py-2">
      <div className="text-xs text-[var(--text-muted)]">{label}</div>
      <div className="text-sm font-medium text-[var(--text-primary)] mt-0.5">
        {value}
      </div>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
