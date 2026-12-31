"use client";

import React, { useEffect, useRef, useState } from "react";
import cytoscape, { type Core } from "cytoscape";
import { ZoomIn, ZoomOut, Maximize2, RotateCcw, Search, Info, Crosshair } from "lucide-react";
import type { GraphResponse } from "@/types/repository";
import { useTheme } from "@/components/common/ThemeProvider";
import { formatDateTime } from "@/lib/utils";

interface CommitHistoryGraphProps {
  graph: GraphResponse;
  selectedSha: string | null;
  onSelectCommit: (sha: string) => void;
}

export function CommitHistoryGraph({
  graph,
  selectedSha,
  onSelectCommit,
}: CommitHistoryGraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const { theme } = useTheme();
  const [search, setSearch] = useState("");
  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    shortSha: string;
    subject: string;
    author: string;
    date: string;
    refs: string[];
    isMerge: boolean;
  } | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const isDark = theme === "dark";
    const textColor = isDark ? "#f8fafc" : "#0f172a";
    const labelBg = isDark ? "#0f172a" : "#ffffff";
    const nodeBorder = isDark ? "#0f172a" : "#ffffff";

    const elements = [
      ...graph.nodes.map((n) => ({
        group: "nodes" as const,
        data: {
          ...n.data,
          db_id: n.data.id,
          id: n.id,
          label: n.label,
        },
        position: {
          x: n.data.lane * 64 + 52,
          y: n.data.row * 68 + 48,
        },
      })),
      ...graph.edges.map((e) => ({
        group: "edges" as const,
        data: {
          ...e.data,
          id: e.id,
          source: e.source,
          target: e.target,
        },
      })),
    ];

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      layout: { name: "preset" },
      minZoom: 0.25,
      maxZoom: 2.5,
      wheelSensitivity: 0.2,
      style: [
        {
          selector: "node",
          style: {
            "background-color": "data(color)",
            "border-width": 2.5,
            "border-color": nodeBorder,
            width: 18,
            height: 18,
            label: "data(label)",
            color: textColor,
            "font-family": "Inter, ui-sans-serif, system-ui, sans-serif",
            "font-size": 13,
            "font-weight": 500,
            "text-valign": "center",
            "text-halign": "right",
            "text-margin-x": 14,
            "text-background-color": labelBg,
            "text-background-opacity": 0.92,
            "text-background-padding": "4px",
            "text-background-shape": "roundrectangle",
            "overlay-opacity": 0,
          },
        },
        {
          selector: "node[?is_merge]",
          style: {
            shape: "diamond",
            width: 22,
            height: 22,
            "border-width": 2.5,
            "border-color": textColor,
          },
        },
        {
          selector: "node[?has_refs]",
          style: {
            width: 22,
            height: 22,
            "border-width": 3,
            "border-color": isDark ? "#f8fafc" : "#0f172a",
          },
        },
        {
          selector: "node.selected-commit",
          style: {
            width: 26,
            height: 26,
            "border-width": 3.5,
            "border-color": "#2563eb",
            "z-index": 20,
          },
        },
        {
          selector: "node.dimmed",
          style: { opacity: 0.2 },
        },
        {
          selector: "edge",
          style: {
            width: 2.5,
            "line-color": "data(color)",
            "curve-style": "bezier",
            "target-arrow-shape": "none",
            opacity: 0.85,
          },
        },
        {
          selector: "edge[?is_merge_edge]",
          style: {
            "line-style": "dashed",
            width: 2,
          },
        },
        {
          selector: "edge.dimmed",
          style: { opacity: 0.14 },
        },
      ],
    });

    cy.on("tap", "node", (evt) => {
      const sha = evt.target.data("sha") as string;
      if (sha) onSelectCommit(sha);
    });

    cy.on("mouseover", "node", (evt) => {
      const node = evt.target;
      const pos = evt.renderedPosition;
      setTooltip({
        x: pos.x,
        y: pos.y,
        shortSha: node.data("short_sha"),
        subject: node.data("subject"),
        author: node.data("author_name"),
        date: formatDateTime(node.data("committed_at")),
        refs: node.data("refs") || [],
        isMerge: Boolean(node.data("is_merge")),
      });
      if (containerRef.current) containerRef.current.style.cursor = "pointer";
    });

    cy.on("mouseout", "node", () => {
      setTooltip(null);
      if (containerRef.current) containerRef.current.style.cursor = "grab";
    });

    cy.fit(undefined, 48);
    if (cy.zoom() > 1.05) {
      cy.zoom(1.0);
      cy.center();
    }

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [graph, theme, onSelectCommit]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().removeClass("selected-commit");
    if (selectedSha) {
      cy.getElementById(selectedSha).addClass("selected-commit");
    }
  }, [selectedSha]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const term = search.trim().toLowerCase();
    if (!term) {
      cy.elements().removeClass("dimmed");
      return;
    }
    const matching = cy.nodes().filter((n) => {
      const sha = String(n.data("sha") || "").toLowerCase();
      const subject = String(n.data("subject") || "").toLowerCase();
      const author = String(n.data("author_name") || "").toLowerCase();
      const refs = (n.data("refs") || []).join(" ").toLowerCase();
      return sha.includes(term) || subject.includes(term) || author.includes(term) || refs.includes(term);
    });
    cy.elements().addClass("dimmed");
    matching.removeClass("dimmed");
    matching.connectedEdges().removeClass("dimmed");
  }, [search]);

  const handleFocusSelected = () => {
    const cy = cyRef.current;
    if (!cy || !selectedSha) return;
    const target = cy.getElementById(selectedSha);
    if (target.length > 0) {
      cy.animate({ center: { eles: target }, zoom: 1.15 }, { duration: 300 });
    }
  };

  if (graph.nodes.length === 0) {
    return (
      <div className="card flex h-[560px] items-center justify-center border-dashed text-sm text-muted">
        No commits available to visualize.
      </div>
    );
  }

  return (
    <div className="card relative flex flex-col overflow-hidden">
      {/* Graph Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter commits, authors, refs…"
              className="h-9 w-64 rounded-full border border-border bg-background pl-9 pr-4 text-xs outline-none focus:border-accent"
            />
          </div>
          <span className="text-xs text-muted">
            {graph.meta.total_nodes} commits · {graph.meta.lane_count} lane
            {graph.meta.lane_count === 1 ? "" : "s"}
          </span>
          {graph.meta.truncated && (
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
              Latest {graph.meta.total_nodes} of {graph.meta.total_repository_commits}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {selectedSha && (
            <button
              type="button"
              onClick={handleFocusSelected}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-foreground transition hover:bg-surface-muted"
              title="Focus selected commit"
            >
              <Crosshair className="h-3.5 w-3.5" /> Focus
            </button>
          )}
          <button
            type="button"
            onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 1.25)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted transition hover:bg-surface-muted hover:text-foreground"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 0.8)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted transition hover:bg-surface-muted hover:text-foreground"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => cyRef.current?.fit(undefined, 48)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted transition hover:bg-surface-muted hover:text-foreground"
            title="Fit to screen"
            aria-label="Fit to screen"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              cyRef.current?.elements().removeClass("dimmed");
              cyRef.current?.fit(undefined, 48);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted transition hover:bg-surface-muted hover:text-foreground"
            title="Reset view"
            aria-label="Reset view"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Large Readable Graph Canvas */}
      <div ref={containerRef} className="h-[640px] w-full bg-background/50" />

      {tooltip && (
        <div
          className="pointer-events-none absolute z-30 max-w-xs rounded-xl border border-border bg-surface p-3.5 text-xs shadow-xl"
          style={{
            left: Math.min(tooltip.x + 18, 560),
            top: Math.max(tooltip.y + 72, 72),
          }}
        >
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold text-accent">{tooltip.shortSha}</span>
            {tooltip.isMerge && (
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium">
                merge commit
              </span>
            )}
          </div>
          <p className="mt-1.5 text-[13px] font-medium text-foreground">{tooltip.subject}</p>
          <p className="mt-1 text-muted">
            {tooltip.author} · {tooltip.date}
          </p>
          {tooltip.refs.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tooltip.refs.map((r) => (
                <span
                  key={r}
                  className="rounded-full bg-accent/15 px-2 py-0.5 font-mono text-[10px] text-accent"
                >
                  {r}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Explicit Beginner-Friendly Legend */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border bg-surface-muted/30 px-5 py-3 text-xs text-muted">
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-blue-500" />
            <span><strong>Circle:</strong> Standard commit</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-3 rotate-45 border-2 border-foreground bg-emerald-500" />
            <span><strong>Diamond:</strong> Merge commit (2+ parents)</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-0 w-5 border-t-2 border-dashed border-muted" />
            <span><strong>Dashed line:</strong> Merged branch parent</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-3 rounded-full border-2 border-foreground bg-blue-500" />
            <span><strong>Bold ring:</strong> Branch or tag ref</span>
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5" /> Confirmed Git parent DAG
        </span>
      </div>
    </div>
  );
}
