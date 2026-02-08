import { useEffect, useRef, useState, useCallback } from "react";
import * as d3 from "d3";
import type { GraphData, GraphNode, GraphEdge } from "@repomap/graph-format";
import { Sidebar } from "./Sidebar";

interface GraphViewProps {
  graph: GraphData;
  onReset: () => void;
}

interface SimNode extends d3.SimulationNodeDatum, GraphNode {}
interface SimLink extends d3.SimulationLinkDatum<SimNode> {
  edgeType: string;
  symbols: string[];
}

export function GraphView({ graph, onReset }: GraphViewProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [layout, setLayout] = useState<"force" | "hierarchy" | "radial">("force");

  const clusterColors = new Map<string, string>();
  graph.clusters.forEach((c) => {
    c.nodes.forEach((n) => clusterColors.set(n, c.color));
  });

  const getColor = useCallback(
    (nodeId: string) => clusterColors.get(nodeId) || "#6b7280",
    [clusterColors]
  );

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;

    // Create nodes and links
    const nodes: SimNode[] = graph.nodes.map((n) => ({ ...n }));
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));

    const links: SimLink[] = graph.edges
      .filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target))
      .map((e) => ({
        source: e.source,
        target: e.target,
        edgeType: e.type,
        symbols: e.symbols,
      }));

    // Zoom
    const g = svg.append("g");
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 8])
      .on("zoom", (event) => {
        g.attr("transform", event.transform);
      });
    svg.call(zoom);

    // Fit to screen initially
    const initialScale = Math.min(
      width / (Math.sqrt(nodes.length) * 80),
      1
    );
    svg.call(
      zoom.transform,
      d3.zoomIdentity
        .translate(width / 2, height / 2)
        .scale(Math.max(initialScale, 0.3))
    );

    // Arrow marker
    svg
      .append("defs")
      .append("marker")
      .attr("id", "arrowhead")
      .attr("viewBox", "0 -5 10 10")
      .attr("refX", 20)
      .attr("refY", 0)
      .attr("markerWidth", 6)
      .attr("markerHeight", 6)
      .attr("orient", "auto")
      .append("path")
      .attr("d", "M0,-5L10,0L0,5")
      .attr("fill", "#555");

    // Links
    const link = g
      .append("g")
      .selectAll("line")
      .data(links)
      .join("line")
      .attr("stroke", (d) => {
        const sourceId = typeof d.source === "string" ? d.source : (d.source as SimNode).id;
        const color = getColor(sourceId);
        return color;
      })
      .attr("stroke-opacity", 0.2)
      .attr("stroke-width", (d) => Math.max(1, Math.min(d.symbols.length, 4)))
      .attr("stroke-dasharray", (d) => (d.edgeType === "type" ? "4,4" : ""))
      .attr("marker-end", "url(#arrowhead)");

    // Nodes
    const nodeRadius = (d: SimNode) =>
      Math.max(4, Math.min(2 + d.inDegree * 1.5, 20));

    const node = g
      .append("g")
      .selectAll("circle")
      .data(nodes)
      .join("circle")
      .attr("r", nodeRadius)
      .attr("fill", (d) => getColor(d.id))
      .attr("stroke", "rgba(255,255,255,0.1)")
      .attr("stroke-width", 1)
      .attr("cursor", "pointer")
      .call(
        d3
          .drag<SVGCircleElement, SimNode>()
          .on("start", (event, d) => {
            if (!event.active) simulation.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
          })
          .on("drag", (event, d) => {
            d.fx = event.x;
            d.fy = event.y;
          })
          .on("end", (event, d) => {
            if (!event.active) simulation.alphaTarget(0);
            d.fx = null;
            d.fy = null;
          })
      );

    // Labels (only for nodes with high in-degree)
    const label = g
      .append("g")
      .selectAll("text")
      .data(nodes.filter((n) => n.inDegree >= 2 || nodes.length <= 30))
      .join("text")
      .text((d) => d.label)
      .attr("font-size", 10)
      .attr("fill", "var(--text-secondary)")
      .attr("text-anchor", "middle")
      .attr("dy", (d) => -nodeRadius(d) - 4)
      .attr("pointer-events", "none");

    // Hover interactions
    node
      .on("mouseover", function (event, d) {
        // Highlight connected
        const connected = new Set<string>();
        connected.add(d.id);
        links.forEach((l) => {
          const sId = typeof l.source === "string" ? l.source : (l.source as SimNode).id;
          const tId = typeof l.target === "string" ? l.target : (l.target as SimNode).id;
          if (sId === d.id) connected.add(tId);
          if (tId === d.id) connected.add(sId);
        });

        node.attr("opacity", (n) => (connected.has(n.id) ? 1 : 0.15));
        link.attr("stroke-opacity", (l) => {
          const sId = typeof l.source === "string" ? l.source : (l.source as SimNode).id;
          const tId = typeof l.target === "string" ? l.target : (l.target as SimNode).id;
          return sId === d.id || tId === d.id ? 0.6 : 0.05;
        });
        label.attr("opacity", (n) => (connected.has(n.id) ? 1 : 0.1));

        d3.select(this).attr("r", nodeRadius(d) * 1.3).attr("stroke-width", 2);
      })
      .on("mouseout", function (_, d) {
        node.attr("opacity", 1);
        link.attr("stroke-opacity", 0.2);
        label.attr("opacity", 1);
        d3.select(this).attr("r", nodeRadius(d)).attr("stroke-width", 1);
      })
      .on("click", (_, d) => {
        setSelectedNode(d);
      });

    // Simulation
    const simulation = d3
      .forceSimulation(nodes)
      .force(
        "link",
        d3
          .forceLink(links)
          .id((d) => (d as SimNode).id)
          .distance(60)
      )
      .force("charge", d3.forceManyBody().strength(-120))
      .force("center", d3.forceCenter(0, 0))
      .force("collision", d3.forceCollide().radius((d) => nodeRadius(d as SimNode) + 2))
      .on("tick", () => {
        link
          .attr("x1", (d) => (d.source as SimNode).x!)
          .attr("y1", (d) => (d.source as SimNode).y!)
          .attr("x2", (d) => (d.target as SimNode).x!)
          .attr("y2", (d) => (d.target as SimNode).y!);

        node.attr("cx", (d) => d.x!).attr("cy", (d) => d.y!);
        label.attr("x", (d) => d.x!).attr("y", (d) => d.y!);
      });

    // Keyboard shortcuts
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedNode(null);
      } else if (e.key === "f" || e.key === "F") {
        // Fit to screen
        const bounds = g.node()?.getBBox();
        if (bounds) {
          const scale = Math.min(
            width / (bounds.width + 40),
            height / (bounds.height + 40),
            2
          );
          svg
            .transition()
            .duration(500)
            .call(
              zoom.transform,
              d3.zoomIdentity
                .translate(width / 2, height / 2)
                .scale(scale)
                .translate(
                  -(bounds.x + bounds.width / 2),
                  -(bounds.y + bounds.height / 2)
                )
            );
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      simulation.stop();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [graph, layout, getColor]);

  return (
    <div className="flex flex-1 h-full">
      <div className="flex-1 relative">
        {/* Toolbar */}
        <div className="absolute top-4 left-4 z-10 flex gap-2">
          <button
            onClick={onReset}
            className="px-3 py-1.5 bg-[var(--bg-tertiary)] border border-[var(--border)] rounded text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            &larr; New
          </button>
          {(["force", "hierarchy", "radial"] as const).map((l) => (
            <button
              key={l}
              onClick={() => setLayout(l)}
              className={`px-3 py-1.5 rounded text-sm transition-colors ${
                layout === l
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--bg-tertiary)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {l.charAt(0).toUpperCase() + l.slice(1)}
            </button>
          ))}
        </div>

        {/* Stats bar */}
        <div className="absolute bottom-4 left-4 z-10 flex gap-4 text-xs text-[var(--text-muted)]">
          <span>{graph.meta.totalFiles} files</span>
          <span>{graph.edges.length} imports</span>
          <span>{graph.clusters.length} clusters</span>
          <span>Press F to fit, Esc to deselect</span>
        </div>

        {/* Cluster legend */}
        <div className="absolute bottom-4 right-4 z-10 flex flex-wrap gap-2 max-w-xs justify-end">
          {graph.clusters.slice(0, 8).map((c) => (
            <span
              key={c.id}
              className="flex items-center gap-1 text-xs text-[var(--text-secondary)]"
            >
              <span
                className="w-2.5 h-2.5 rounded-sm inline-block"
                style={{ backgroundColor: c.color }}
              />
              {c.label}
            </span>
          ))}
        </div>

        <svg
          ref={svgRef}
          className="w-full h-full bg-[var(--bg-primary)]"
          style={{ minHeight: "100vh" }}
        />
      </div>

      {selectedNode && (
        <Sidebar
          node={selectedNode}
          graph={graph}
          onClose={() => setSelectedNode(null)}
        />
      )}
    </div>
  );
}
