"use client";

import { useMemo, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import type { Claim, ClaimEdge, RelationType } from "@/lib/api";

type EdgeFilter = "ALL" | "CONTRADICTS" | "UPDATES" | "SUPPORTS";
type NodeAccent = "conflict" | "update" | "support" | "default";

interface ClaimNodeData extends Record<string, unknown> {
  claim: Claim;
  docTitle?: string;
  dimmed: boolean;
  selected: boolean;
  accent: NodeAccent;
}

type ClaimFlowNode = Node<ClaimNodeData, "claim">;

type Selection =
  | { type: "node"; id: string }
  | { type: "edge"; id: string }
  | null;

interface GraphCanvasProps {
  nodes: Claim[];
  allEdges: ClaimEdge[];
  visibleEdges: ClaimEdge[];
  documents: Record<string, string>;
  activeFilter: EdgeFilter;
  onInspectEntity: (entity: string) => void;
}

const NODE_WIDTH = 256;
const NODE_HEIGHT = 122;
const COL_GAP = 420;
const ROW_GAP = 185;
const CLUSTER_GAP_X = 96;
const CLUSTER_GAP_Y = 84;
const MAX_ROW_WIDTH = 1560;

const RELATION_COLOR: Record<RelationType, string> = {
  CONTRADICTS: "#f43f5e",
  UPDATES: "#f59e0b",
  SUPPORTS: "#10b981",
  REFINES: "#38bdf8",
  UNRELATED: "#71717a",
};

const RELATION_LABEL_COLOR: Record<RelationType, string> = {
  CONTRADICTS: "#fda4af",
  UPDATES: "#fcd34d",
  SUPPORTS: "#6ee7b7",
  REFINES: "#7dd3fc",
  UNRELATED: "#a1a1aa",
};

function accentBorderClass(accent: NodeAccent, selected: boolean): string {
  if (selected) return "border-indigo-400 ring-2 ring-indigo-500/40";
  switch (accent) {
    case "conflict":
      return "border-rose-500/60";
    case "update":
      return "border-amber-500/50";
    case "support":
      return "border-emerald-500/50";
    default:
      return "border-zinc-700";
  }
}

function ClaimNode({ data }: NodeProps<ClaimFlowNode>) {
  const { claim, docTitle, dimmed, selected, accent } = data;

  return (
    <div
      className={`w-64 rounded-xl border bg-zinc-900 p-3 text-left shadow-lg transition-opacity ${accentBorderClass(accent, selected)} ${
        dimmed ? "opacity-25" : "opacity-100"
      }`}
    >
      <Handle
        id="left-target"
        type="target"
        position={Position.Left}
        isConnectable={false}
        className="!h-2 !w-2 !border-zinc-950 !bg-zinc-500"
      />
      <Handle
        id="left-source"
        type="source"
        position={Position.Left}
        isConnectable={false}
        className="!h-2 !w-2 !border-zinc-950 !bg-zinc-500"
      />
      <Handle
        id="top-target"
        type="target"
        position={Position.Top}
        isConnectable={false}
        className="!h-2 !w-2 !border-zinc-950 !bg-zinc-500"
      />
      <Handle
        id="top-source"
        type="source"
        position={Position.Top}
        isConnectable={false}
        className="!h-2 !w-2 !border-zinc-950 !bg-zinc-500"
      />

      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span className="truncate font-semibold text-zinc-100">
          {claim.entity}
        </span>
        {claim.valid_year !== null && (
          <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">
            {claim.valid_year}
          </span>
        )}
      </div>

      <p className="line-clamp-3 text-xs leading-relaxed text-zinc-300">
        {claim.text}
      </p>

      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-zinc-500">
        <span className="truncate font-mono">
          {docTitle ? `${docTitle} · ` : ""}p.{claim.page_number ?? "?"}
        </span>
        {claim.numeric_value !== null && (
          <span className="shrink-0 font-mono text-indigo-300">
            {claim.numeric_value}
            {claim.unit ? ` ${claim.unit}` : ""}
          </span>
        )}
      </div>

      <Handle
        id="right-source"
        type="source"
        position={Position.Right}
        isConnectable={false}
        className="!h-2 !w-2 !border-zinc-950 !bg-zinc-500"
      />
      <Handle
        id="right-target"
        type="target"
        position={Position.Right}
        isConnectable={false}
        className="!h-2 !w-2 !border-zinc-950 !bg-zinc-500"
      />
      <Handle
        id="bottom-source"
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        className="!h-2 !w-2 !border-zinc-950 !bg-zinc-500"
      />
      <Handle
        id="bottom-target"
        type="target"
        position={Position.Bottom}
        isConnectable={false}
        className="!h-2 !w-2 !border-zinc-950 !bg-zinc-500"
      />
    </div>
  );
}

// Keep outside the component so React Flow does not remount nodes on render.
const nodeTypes = { claim: ClaimNode };

function sortClaimsChronologically(a: Claim, b: Claim): number {
  const yearA = a.valid_year ?? Number.MAX_SAFE_INTEGER;
  const yearB = b.valid_year ?? Number.MAX_SAFE_INTEGER;
  if (yearA !== yearB) return yearA - yearB;
  const pageA = a.page_number ?? 0;
  const pageB = b.page_number ?? 0;
  if (pageA !== pageB) return pageA - pageB;
  return a.char_start - b.char_start;
}

function computeClusterPositions(
  claims: Claim[],
  edges: ClaimEdge[],
): Map<string, { x: number; y: number }> {
  const claimMap = new Map(claims.map((c) => [c.claim_id, c]));
  const adj = new Map<string, Set<string>>();
  for (const c of claims) adj.set(c.claim_id, new Set());
  for (const e of edges) {
    if (adj.has(e.source_claim_id) && adj.has(e.target_claim_id)) {
      adj.get(e.source_claim_id)?.add(e.target_claim_id);
      adj.get(e.target_claim_id)?.add(e.source_claim_id);
    }
  }

  const visited = new Set<string>();
  const clusters: Claim[][] = [];
  const singletons: Claim[] = [];

  for (const claim of claims) {
    if (visited.has(claim.claim_id)) continue;
    const queue = [claim.claim_id];
    const group: Claim[] = [];
    visited.add(claim.claim_id);

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) continue;
      const node = claimMap.get(current);
      if (node) group.push(node);
      for (const next of adj.get(current) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }

    group.sort(sortClaimsChronologically);
    if (group.length === 1) {
      singletons.push(group[0]);
    } else {
      clusters.push(group);
    }
  }

  clusters.sort((a, b) => b.length - a.length);

  const positions = new Map<string, { x: number; y: number }>();
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;

  for (const group of clusters) {
    const yearCols = new Map<number, Claim[]>();
    for (const c of group) {
      const key = c.valid_year ?? 9999;
      if (!yearCols.has(key)) yearCols.set(key, []);
      yearCols.get(key)?.push(c);
    }

    let columns: Claim[][];
    if (yearCols.size >= 2) {
      columns = Array.from(yearCols.entries())
        .sort(([a], [b]) => a - b)
        .map(([, list]) => list);
    } else if (group.length === 2) {
      columns = [[group[0]], [group[1]]];
    } else {
      columns = [[], []];
      group.forEach((c, idx) => columns[idx % 2].push(c));
    }

    const clusterWidth =
      (columns.length - 1) * COL_GAP + NODE_WIDTH;
    const maxColLen = Math.max(...columns.map((col) => col.length));
    const clusterHeight =
      (maxColLen - 1) * ROW_GAP + NODE_HEIGHT;

    if (cursorX > 0 && cursorX + clusterWidth > MAX_ROW_WIDTH) {
      cursorX = 0;
      cursorY += rowHeight + CLUSTER_GAP_Y;
      rowHeight = 0;
    }

    columns.forEach((col, colIdx) => {
      col.forEach((claim, rowIdx) => {
        positions.set(claim.claim_id, {
          x: cursorX + colIdx * COL_GAP,
          y: cursorY + rowIdx * ROW_GAP,
        });
      });
    });

    cursorX += clusterWidth + CLUSTER_GAP_X;
    rowHeight = Math.max(rowHeight, clusterHeight);
  }

  if (singletons.length > 0) {
    singletons.sort(sortClaimsChronologically);
    const startY = clusters.length > 0 ? cursorY + rowHeight + CLUSTER_GAP_Y : 0;
    const perRow = 4;
    singletons.forEach((claim, idx) => {
      const col = idx % perRow;
      const row = Math.floor(idx / perRow);
      positions.set(claim.claim_id, {
        x: col * (NODE_WIDTH + 48),
        y: startY + row * ROW_GAP,
      });
    });
  }

  return positions;
}

function formatIso(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function GraphCanvas({
  nodes,
  allEdges,
  visibleEdges,
  documents,
  activeFilter,
  onInspectEntity,
}: GraphCanvasProps) {
  const [selection, setSelection] = useState<Selection>(null);

  const positions = useMemo(
    () => computeClusterPositions(nodes, allEdges),
    [nodes, allEdges],
  );

  const connectedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const edge of visibleEdges) {
      ids.add(edge.source_claim_id);
      ids.add(edge.target_claim_id);
    }
    return ids;
  }, [visibleEdges]);

  const accentByNode = useMemo(() => {
    const map = new Map<string, NodeAccent>();
    const priority: Record<NodeAccent, number> = {
      conflict: 3,
      update: 2,
      support: 1,
      default: 0,
    };
    const promote = (id: string, next: NodeAccent) => {
      const curr = map.get(id) ?? "default";
      if (priority[next] > priority[curr]) map.set(id, next);
    };

    for (const edge of visibleEdges) {
      const accent: NodeAccent =
        edge.relation_type === "CONTRADICTS"
          ? "conflict"
          : edge.relation_type === "UPDATES"
            ? "update"
            : edge.relation_type === "SUPPORTS"
              ? "support"
              : "default";
      promote(edge.source_claim_id, accent);
      promote(edge.target_claim_id, accent);
    }
    return map;
  }, [visibleEdges]);

  const flowNodes: ClaimFlowNode[] = useMemo(
    () =>
      nodes.map((claim) => ({
        id: claim.claim_id,
        type: "claim",
        position: positions.get(claim.claim_id) ?? { x: 0, y: 0 },
        data: {
          claim,
          docTitle: documents[claim.doc_id],
          dimmed:
            activeFilter !== "ALL" && !connectedIds.has(claim.claim_id),
          selected:
            selection?.type === "node" && selection.id === claim.claim_id,
          accent: accentByNode.get(claim.claim_id) ?? "default",
        },
      })),
    [nodes, positions, documents, activeFilter, connectedIds, selection, accentByNode],
  );

  const flowEdges: Edge[] = useMemo(
    () =>
      visibleEdges.map((edge) => {
        const color = RELATION_COLOR[edge.relation_type];
        const posA = positions.get(edge.source_claim_id);
        const posB = positions.get(edge.target_claim_id);

        let sourceHandle = "right-source";
        let targetHandle = "left-target";
        if (posA && posB) {
          if (posA.x === posB.x) {
            if (posA.y <= posB.y) {
              sourceHandle = "bottom-source";
              targetHandle = "top-target";
            } else {
              sourceHandle = "top-source";
              targetHandle = "bottom-target";
            }
          } else if (posA.x > posB.x) {
            sourceHandle = "left-source";
            targetHandle = "right-target";
          }
        }

        const isSelected =
          selection?.type === "edge" && selection.id === edge.edge_id;

        return {
          id: edge.edge_id,
          source: edge.source_claim_id,
          target: edge.target_claim_id,
          sourceHandle,
          targetHandle,
          label: `${edge.relation_type} ${edge.score.toFixed(2)}`,
          animated: edge.relation_type === "CONTRADICTS",
          style: {
            stroke: color,
            strokeWidth: isSelected ? 3 : 2,
            strokeDasharray:
              edge.relation_type === "CONTRADICTS" ? "6 4" : undefined,
          },
          labelStyle: {
            fill: RELATION_LABEL_COLOR[edge.relation_type],
            fontSize: 10,
            fontWeight: 600,
          },
          labelBgStyle: {
            fill: "#18181b",
            fillOpacity: 0.92,
          },
          labelBgPadding: [6, 3],
          labelBgBorderRadius: 4,
          markerEnd:
            edge.relation_type === "UPDATES" ||
            edge.relation_type === "SUPPORTS"
              ? { type: MarkerType.ArrowClosed, color }
              : undefined,
        };
      }),
    [visibleEdges, positions, selection],
  );

  const claimById = useMemo(
    () => new Map(nodes.map((claim) => [claim.claim_id, claim])),
    [nodes],
  );

  const selectedClaim =
    selection?.type === "node" ? claimById.get(selection.id) ?? null : null;
  const selectedEdge =
    selection?.type === "edge"
      ? allEdges.find((e) => e.edge_id === selection.id) ?? null
      : null;

  return (
    <div className="space-y-3">
      <div className="h-[560px] w-full overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
        <ReactFlow
          key={nodes.length}
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          nodesDraggable={false}
          fitView
          fitViewOptions={{ padding: "10%" }}
          minZoom={0.2}
          maxZoom={1.6}
          forceColorMode="dark"
          onNodeClick={(_event, node) =>
            setSelection({ type: "node", id: node.id })
          }
          onEdgeClick={(_event, edge) =>
            setSelection({ type: "edge", id: edge.id })
          }
          onPaneClick={() => setSelection(null)}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1}
            color="#27272a"
          />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            nodeColor={(node) => {
              const accent = (node.data as ClaimNodeData | undefined)?.accent;
              if (accent === "conflict") return "#f43f5e";
              if (accent === "update") return "#f59e0b";
              if (accent === "support") return "#10b981";
              return "#52525b";
            }}
          />
        </ReactFlow>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-zinc-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-5 border-t-2 border-dashed border-rose-500" />
            CONTRADICTS
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-5 bg-amber-500" />
            UPDATES
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-5 bg-emerald-500" />
            SUPPORTS
          </span>
        </div>
        <span>Scroll to zoom · Drag canvas to pan · Click any node or edge</span>
      </div>

      {selectedClaim && (
        <div className="space-y-2 rounded-xl border border-indigo-500/30 bg-zinc-900/90 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-indigo-300">
              Selected Claim
            </span>
            <button
              type="button"
              onClick={() => onInspectEntity(selectedClaim.entity)}
              className="rounded-md bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
            >
              Open {selectedClaim.entity} timeline →
            </button>
          </div>
          <p className="leading-relaxed text-zinc-100">{selectedClaim.text}</p>
          <div className="flex flex-wrap gap-3 font-mono text-xs text-zinc-400">
            <span>
              {documents[selectedClaim.doc_id] ?? selectedClaim.doc_id.slice(0, 8)}
              {" · "}p.{selectedClaim.page_number ?? "?"}
              {" · "}chars {selectedClaim.char_start}–{selectedClaim.char_end}
            </span>
            <span>recorded: {formatIso(selectedClaim.recorded_at)}</span>
            <span>id: {selectedClaim.claim_id.slice(0, 8)}</span>
          </div>
        </div>
      )}

      {selectedEdge && (
        <div className="space-y-2 rounded-xl border border-zinc-700 bg-zinc-900/90 p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className="rounded-full px-2.5 py-0.5 font-medium text-zinc-950"
              style={{
                backgroundColor: RELATION_COLOR[selectedEdge.relation_type],
              }}
            >
              {selectedEdge.relation_type}
            </span>
            <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-zinc-300">
              {selectedEdge.detector}
            </span>
            <span className="font-mono text-zinc-400">
              score {selectedEdge.score.toFixed(3)}
            </span>
          </div>
          <p className="text-zinc-200">{selectedEdge.reason}</p>
          <div className="grid grid-cols-1 gap-2 text-xs text-zinc-400 md:grid-cols-2">
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
              <span className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
                Source
              </span>
              {claimById.get(selectedEdge.source_claim_id)?.text ??
                selectedEdge.source_claim_id}
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
              <span className="mb-1 block font-mono text-[10px] uppercase text-zinc-500">
                Target
              </span>
              {claimById.get(selectedEdge.target_claim_id)?.text ??
                selectedEdge.target_claim_id}
            </div>
          </div>
          <div className="flex flex-wrap gap-3 font-mono text-xs text-zinc-500">
            <span>detected: {formatIso(selectedEdge.detected_at)}</span>
            <span>edge_id: {selectedEdge.edge_id.slice(0, 8)}</span>
          </div>
        </div>
      )}
    </div>
  );
}