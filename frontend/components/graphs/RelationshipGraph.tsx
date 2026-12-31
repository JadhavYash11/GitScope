"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core } from "cytoscape";
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
  Info,
  Crosshair,
  EyeOff,
  Eye,
  Minimize2,
} from "lucide-react";
import type { GraphResponse } from "@/types/repository";
import { useTheme } from "@/components/common/ThemeProvider";

export type GraphLayoutMode = "breadthfirst" | "cose" | "grid" | "circle";

interface RelationshipGraphProps {
  graph: GraphResponse;
  directed?: boolean;
  accentColor?: string;
  layoutMode: GraphLayoutMode;
  nodeMeaning?: string;
  edgeMeaning?: string;
  sizeMeaning?: string;
  searchQuery?: string;
  directoryFilter?: string;
  selectedId?: string | null;
  isolateNeighbors?: boolean;
  onToggleIsolate?: () => void;
  onSelectNode?: (id: string, data: Record<string, unknown>, stats: { inDegree: number; outDegree: number; neighbors: string[] }) => void;
  onSelectEdge?: (id: string, data: Record<string, unknown>, endpoints: { source: string; target: string }) => void;
  onClearSelection?: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  truncatedNote?: string | null;
}

export function RelationshipGraph({
  graph,
  directed = true,
  accentColor = "#2563eb",
  layoutMode,
  nodeMeaning = "Files or modules",
  edgeMeaning = "Relationship link",
  sizeMeaning = "Connection count",
  searchQuery = "",
  directoryFilter = "",
  selectedId = null,
  isolateNeighbors = false,
  onToggleIsolate,
  onSelectNode,
  onSelectEdge,
  onClearSelection,
  isFullscreen = false,
  onToggleFullscreen,
  truncatedNote = null,
}: RelationshipGraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const { theme } = useTheme();
  const [zoomPct, setZoomPct] = useState(100);
  const [hoverTip, setHoverTip] = useState<{
    x: number;
    y: number;
    kind: "node" | "edge";
    title: string;
    subtitle: string;
    meta: string;
  } | null>(null);

  // Filter nodes/edges cleanly by directory if selected
  const filteredGraph = useMemo(() => {
    if (!directoryFilter) return graph;
    const matchedNodes = new Set(
      graph.nodes
        .filter((n) => String(n.data?.directory || "").startsWith(directoryFilter))
        .map((n) => n.id)
    );
    // Keep matched nodes plus direct neighbors so edge context stays intact
    const keptNodeIds = new Set(matchedNodes);
    const keptEdges = graph.edges.filter((e) => {
      const hit = matchedNodes.has(e.source) || matchedNodes.has(e.target);
      if (hit) {
        keptNodeIds.add(e.source);
        keptNodeIds.add(e.target);
      }
      return hit;
    });
    return {
      ...graph,
      nodes: graph.nodes.filter((n) => keptNodeIds.has(n.id)),
      edges: keptEdges,
    };
  }, [graph, directoryFilter]);

  const applyAdaptiveLabels = useCallback((cy: Core) => {
    const z = cy.zoom();
    setZoomPct(Math.round(z * 100));
    // Zoomed out (< 0.72): show labels only for hubs (degree >= 4) or selected nodes
    // Mid zoom (0.72–1.05): show labels for moderate+ nodes (degree >= 2)
    // Zoomed in (>= 1.05): show all node labels clearly
    cy.batch(() => {
      cy.nodes().forEach((n) => {
        const isSelected = n.hasClass("selected-node") || n.hasClass("neighbor-active");
        const deg = n.degree(false);
        const rawLabel = String(n.data("label") || n.id());
        if (isSelected || z >= 1.05) {
          n.style({ label: rawLabel, "font-size": Math.max(12, Math.min(14, 13 / Math.max(z * 0.85, 0.85))) });
        } else if (z >= 0.72) {
          const short = rawLabel.length > 22 ? rawLabel.slice(0, 19) + "…" : rawLabel;
          n.style({ label: deg >= 2 || cy.nodes().length <= 28 ? short : "", "font-size": 12 });
        } else {
          const short = rawLabel.length > 18 ? rawLabel.slice(0, 15) + "…" : rawLabel;
          n.style({ label: deg >= 4 || cy.nodes().length <= 16 ? short : "", "font-size": 12 });
        }
      });
    });
  }, []);

  useEffect(() => {
    if (!containerRef.current || filteredGraph.nodes.length === 0) return;

    const isDark = theme === "dark";
    const textColor = isDark ? "#f8fafc" : "#0f172a";
    const labelBg = isDark ? "#0f172a" : "#ffffff";
    const borderColor = isDark ? "#0f172a" : "#ffffff";
    const edgeBase = isDark ? "#64748b" : "#94a3b8";

    const elements = [
      ...filteredGraph.nodes.map((n) => ({
        group: "nodes" as const,
        data: {
          ...n.data,
          id: n.id,
          label: n.label,
        },
      })),
      ...filteredGraph.edges.map((e) => ({
        group: "edges" as const,
        data: {
          ...e.data,
          id: e.id,
          source: e.source,
          target: e.target,
          weight: Number(e.data?.weight || 1),
        },
      })),
    ];

    const layoutConfig: cytoscape.LayoutOptions =
      layoutMode === "breadthfirst"
        ? ({
            name: "breadthfirst",
            directed,
            padding: 64,
            spacingFactor: filteredGraph.nodes.length > 50 ? 1.15 : 1.55,
            animate: false,
          } as cytoscape.LayoutOptions)
        : layoutMode === "cose"
        ? ({
            name: "cose",
            animate: false,
            padding: 64,
            nodeRepulsion: () => 14000,
            idealEdgeLength: () => 150,
            edgeElasticity: () => 80,
            gravity: 0.25,
          } as cytoscape.LayoutOptions)
        : ({
            name: layoutMode,
            animate: false,
            padding: 64,
            avoidOverlap: true,
          } as cytoscape.LayoutOptions);

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      layout: layoutConfig,
      minZoom: 0.18,
      maxZoom: 3.2,
      wheelSensitivity: 0.22,
      style: [
        {
          selector: "node",
          style: {
            "background-color": accentColor,
            width: 30,
            height: 30,
            label: "data(label)",
            color: textColor,
            "font-family": "Inter, ui-sans-serif, system-ui, sans-serif",
            "font-size": 13,
            "font-weight": 500,
            "text-valign": "bottom",
            "text-margin-y": 9,
            "text-background-color": labelBg,
            "text-background-opacity": 0.94,
            "text-background-padding": "4px",
            "text-background-shape": "roundrectangle",
            "border-width": 2.5,
            "border-color": borderColor,
            "transition-property": "opacity, border-color, width, height",
            "transition-duration": 140,
          },
        },
        {
          selector: "node.selected-node",
          style: {
            width: 44,
            height: 44,
            "border-width": 4,
            "border-color": textColor,
            "z-index": 30,
          },
        },
        {
          selector: "node.neighbor-active",
          style: {
            "z-index": 20,
            "border-width": 3,
            "border-color": accentColor,
          },
        },
        {
          selector: "node.dimmed",
          style: { opacity: 0.12 },
        },
        {
          selector: "node.hidden-node",
          style: { display: "none" },
        },
        {
          selector: "edge",
          style: {
            width: 1.8,
            "line-color": edgeBase,
            "curve-style": "bezier",
            "target-arrow-shape": directed ? "triangle" : "none",
            "target-arrow-color": edgeBase,
            "arrow-scale": 1.15,
            "line-style": directed ? "solid" : "dashed",
            opacity: filteredGraph.edges.length > 80 ? 0.35 : 0.55,
          },
        },
        {
          selector: "edge.highlighted",
          style: {
            "line-color": accentColor,
            "target-arrow-color": accentColor,
            width: 3,
            opacity: 1,
            "z-index": 25,
          },
        },
        {
          selector: "edge.dimmed",
          style: { opacity: 0.06 },
        },
        {
          selector: "edge.hidden-edge",
          style: { display: "none" },
        },
      ],
    });

    // Scale node size & edge width subtly from real degree / weight
    cy.nodes().forEach((n) => {
      const deg = n.degree(false);
      const size = Math.min(24 + deg * 3.5, 52);
      n.style({ width: size, height: size });
    });
    cy.edges().forEach((e) => {
      const w = Number(e.data("weight") || 1);
      const width = directed ? Math.min(1.5 + w * 0.4, 3.6) : Math.min(1.4 + w * 3.2, 4.2);
      e.style({ width });
    });

    cy.on("tap", "node", (evt) => {
      const node = evt.target;
      const connected = node.closedNeighborhood();
      const neighbors = node.neighborhood("node").map((n: cytoscape.NodeSingular) => n.id());
      const inDegree = node.indegree(false);
      const outDegree = node.outdegree(false);

      cy.elements().removeClass("highlighted selected-node neighbor-active dimmed hidden-node hidden-edge");
      cy.elements().addClass("dimmed");
      node.removeClass("dimmed").addClass("selected-node");
      connected.nodes().removeClass("dimmed").addClass("neighbor-active");
      node.connectedEdges().removeClass("dimmed").addClass("highlighted");

      applyAdaptiveLabels(cy);
      if (onSelectNode) {
        onSelectNode(node.id(), node.data(), { inDegree, outDegree, neighbors });
      }
    });

    cy.on("tap", "edge", (evt) => {
      const edge = evt.target;
      cy.elements().removeClass("highlighted selected-node neighbor-active dimmed hidden-node hidden-edge");
      cy.elements().addClass("dimmed");
      edge.removeClass("dimmed").addClass("highlighted");
      edge.connectedNodes().removeClass("dimmed").addClass("neighbor-active");

      applyAdaptiveLabels(cy);
      if (onSelectEdge) {
        onSelectEdge(edge.id(), edge.data(), {
          source: edge.source().id(),
          target: edge.target().id(),
        });
      }
    });

    cy.on("tap", (evt) => {
      if (evt.target === cy) {
        cy.elements().removeClass("dimmed highlighted selected-node neighbor-active hidden-node hidden-edge");
        applyAdaptiveLabels(cy);
        if (onClearSelection) onClearSelection();
      }
    });

    cy.on("mouseover", "node", (evt) => {
      const n = evt.target;
      const pos = evt.renderedPosition;
      const deg = n.degree(false);
      const fullPath = String(n.data("path") || n.data("email") || n.id());
      setHoverTip({
        x: pos.x,
        y: pos.y,
        kind: "node",
        title: String(n.data("label") || n.id()),
        subtitle: fullPath,
        meta: `${deg} direct connection${deg === 1 ? "" : "s"}`,
      });
      if (containerRef.current) containerRef.current.style.cursor = "pointer";
    });

    cy.on("mouseover", "edge", (evt) => {
      const e = evt.target;
      const pos = evt.renderedPosition;
      const relKind = String(e.data("evidence_kind") || "") === "confirmed"
        ? "Confirmed static dependency"
        : "Statistical co-change / collaboration";
      const evLabel = String(e.data("label") || "");
      setHoverTip({
        x: pos.x,
        y: pos.y,
        kind: "edge",
        title: `${e.source().data("label")} → ${e.target().data("label")}`,
        subtitle: relKind,
        meta: evLabel || `Weight: ${e.data("weight") || 1}`,
      });
      if (containerRef.current) containerRef.current.style.cursor = "pointer";
    });

    cy.on("mouseout", "node, edge", () => {
      setHoverTip(null);
      if (containerRef.current) containerRef.current.style.cursor = "grab";
    });

    cy.on("zoom", () => applyAdaptiveLabels(cy));

    cy.fit(undefined, 60);
    applyAdaptiveLabels(cy);
    cyRef.current = cy;

    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [filteredGraph, theme, directed, accentColor, layoutMode, applyAdaptiveLabels, onSelectNode, onSelectEdge, onClearSelection]);

  // Apply isolate-neighbors visibility toggle cleanly without re-running layout
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.elements().removeClass("hidden-node hidden-edge");
    if (isolateNeighbors && selectedId) {
      const target = cy.getElementById(selectedId);
      if (target.length > 0 && target.isNode()) {
        const keep = target.closedNeighborhood();
        cy.nodes().difference(keep.nodes()).addClass("hidden-node");
        cy.edges().difference(keep.edges()).addClass("hidden-edge");
        cy.animate({ fit: { eles: keep, padding: 90 } }, { duration: 240 });
      }
    }
  }, [isolateNeighbors, selectedId]);

  // Search-driven highlight & focus
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const term = searchQuery.trim().toLowerCase();
    if (!term) {
      if (!selectedId) {
        cy.elements().removeClass("dimmed");
      }
      applyAdaptiveLabels(cy);
      return;
    }
    const matching = cy.nodes().filter((n) => {
      const label = String(n.data("label") || "").toLowerCase();
      const id = n.id().toLowerCase();
      return label.includes(term) || id.includes(term);
    });
    cy.elements().addClass("dimmed");
    matching.removeClass("dimmed").addClass("neighbor-active");
    matching.connectedEdges().removeClass("dimmed").addClass("highlighted");
    applyAdaptiveLabels(cy);
  }, [searchQuery, selectedId, applyAdaptiveLabels]);

  const handleFocusSelected = () => {
    const cy = cyRef.current;
    if (!cy || !selectedId) return;
    const target = cy.getElementById(selectedId);
    if (target.length > 0) {
      cy.animate({ fit: { eles: target.closedNeighborhood(), padding: 100 } }, { duration: 280 });
    }
  };

  if (filteredGraph.nodes.length === 0) {
    return (
      <div className="card flex h-[640px] items-center justify-center border-dashed p-8 text-center text-sm text-muted">
        No relationships match the current filter criteria.
      </div>
    );
  }

  return (
    <div className="card relative flex h-full w-full flex-col overflow-hidden">
      {/* Slim Status & Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-muted">
          <span>
            <strong className="text-foreground">{filteredGraph.nodes.length}</strong> nodes ·{" "}
            <strong className="text-foreground">{filteredGraph.edges.length}</strong> edges
          </span>
          <span className="hidden sm:inline">· Zoom {zoomPct}%</span>
          {zoomPct < 105 && (
            <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px]">
              Zoom in to reveal all file names
            </span>
          )}
          {truncatedNote && (
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
              {truncatedNote}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {selectedId && onToggleIsolate && (
            <button
              type="button"
              onClick={onToggleIsolate}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
                isolateNeighbors
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-border text-foreground hover:bg-surface-muted"
              }`}
              title="Show only direct neighbors of selected node"
            >
              {isolateNeighbors ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              {isolateNeighbors ? "Show all" : "Isolate"}
            </button>
          )}
          {selectedId && (
            <button
              type="button"
              onClick={handleFocusSelected}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-border px-3 text-xs font-medium hover:bg-surface-muted"
              title="Focus selected node"
            >
              <Crosshair className="h-3.5 w-3.5" /> Focus
            </button>
          )}
          <button
            type="button"
            onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 1.28)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted hover:bg-surface-muted hover:text-foreground"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 0.78)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted hover:bg-surface-muted hover:text-foreground"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => cyRef.current?.fit(undefined, 60)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted hover:bg-surface-muted hover:text-foreground"
            title="Fit to screen"
            aria-label="Fit to screen"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const cy = cyRef.current;
              if (!cy) return;
              cy.elements().removeClass("dimmed highlighted selected-node neighbor-active hidden-node hidden-edge");
              cy.fit(undefined, 60);
              applyAdaptiveLabels(cy);
              if (onClearSelection) onClearSelection();
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted hover:bg-surface-muted hover:text-foreground"
            title="Reset view"
            aria-label="Reset view"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted hover:bg-surface-muted hover:text-foreground"
              title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
              aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Dominant Spacious Graph Canvas */}
      <div
        ref={containerRef}
        className={`w-full flex-1 bg-background/40 ${isFullscreen ? "h-[calc(100vh-110px)]" : "h-[70vh] min-h-[600px]"}`}
      />

      {/* Node / Edge Hover Tooltip */}
      {hoverTip && (
        <div
          className="pointer-events-none absolute z-30 max-w-sm rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs shadow-xl"
          style={{
            left: Math.min(hoverTip.x + 18, 620),
            top: Math.max(hoverTip.y + 52, 54),
          }}
        >
          <p className="font-semibold text-foreground">{hoverTip.title}</p>
          <p className="mt-0.5 break-all font-mono text-[11px] text-muted">{hoverTip.subtitle}</p>
          <p className="mt-1 text-[11px] text-accent">{hoverTip.meta}</p>
        </div>
      )}

      {/* Compact Clear Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-muted/30 px-4 py-2.5 text-[11px] text-muted">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: accentColor }} />
            <span><strong>Nodes:</strong> {nodeMeaning}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className={`h-0 w-4 border-t-2 ${directed ? "border-solid" : "border-dashed"} border-muted`} />
            <span><strong>Edges:</strong> {edgeMeaning}</span>
          </span>
          <span><strong>Size:</strong> {sizeMeaning}</span>
        </div>
        <span className="inline-flex items-center gap-1">
          <Info className="h-3 w-3" /> {filteredGraph.meta.evidence_note}
        </span>
      </div>
    </div>
  );
}
