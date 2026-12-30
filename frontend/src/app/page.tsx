"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SyntheticEvent,
} from "react";
import GraphCanvas from "@/components/GraphCanvas";
import UploadPanel from "@/components/UploadPanel";
import {
  fetchConflicts,
  fetchGraph,
  fetchTimeline,
  type Claim,
  type ConflictCluster,
  type GraphResponse,
  type RelationType,
  type TimelineResponse,
} from "@/lib/api";

type Tab = "conflicts" | "timeline" | "graph";
type EdgeFilter = "ALL" | "CONTRADICTS" | "UPDATES" | "SUPPORTS";

const EDGE_FILTERS: EdgeFilter[] = ["ALL", "CONTRADICTS", "UPDATES", "SUPPORTS"];

function relationBadgeClass(relation: RelationType): string {
  switch (relation) {
    case "CONTRADICTS":
      return "border border-rose-500/30 bg-rose-500/15 text-rose-300";
    case "UPDATES":
      return "border border-amber-500/30 bg-amber-500/15 text-amber-300";
    case "SUPPORTS":
      return "border border-emerald-500/30 bg-emerald-500/15 text-emerald-300";
    case "REFINES":
      return "border border-sky-500/30 bg-sky-500/15 text-sky-300";
    default:
      return "border border-zinc-700 bg-zinc-800 text-zinc-300";
  }
}

function ClaimMeta({
  claim,
  docTitle,
}: {
  claim: Claim;
  docTitle?: string;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
      <span className="rounded bg-zinc-800 px-2 py-0.5 font-medium text-zinc-200">
        {claim.entity}
      </span>
      {claim.valid_year !== null && (
        <span className="rounded bg-zinc-800/80 px-2 py-0.5 font-mono text-zinc-300">
          {claim.valid_year}
        </span>
      )}
      {claim.numeric_value !== null && (
        <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-indigo-300">
          {claim.numeric_value}
          {claim.unit ? ` ${claim.unit}` : ""}
        </span>
      )}
      {claim.metric && (
        <span className="rounded bg-zinc-800/60 px-2 py-0.5 text-zinc-400">
          {claim.metric}
        </span>
      )}
      <span className="ml-auto font-mono text-zinc-500">
        {docTitle ? `${docTitle} · ` : ""}p.{claim.page_number ?? "?"} · chars{" "}
        {claim.char_start}–{claim.char_end}
      </span>
    </div>
  );
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<Tab>("conflicts");
  const [graph, setGraph] = useState<GraphResponse>({
    nodes: [],
    edges: [],
    documents: {},
  });
  const [conflicts, setConflicts] = useState<ConflictCluster[]>([]);
  const [edgeFilter, setEdgeFilter] = useState<EdgeFilter>("ALL");
  const [filteredEdges, setFilteredEdges] = useState<GraphResponse["edges"]>(
    [],
  );
  const [edgeFilterLoading, setEdgeFilterLoading] = useState(false);
  const [showListView, setShowListView] = useState(false);
  const filterReqRef = useRef(0);

  const [selectedEntity, setSelectedEntity] = useState("");
  const [entityQuery, setEntityQuery] = useState("");
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const documents = useMemo(() => graph.documents ?? {}, [graph.documents]);

  const loadOverview = useCallback(async () => {
    const [graphData, conflictData] = await Promise.all([
      fetchGraph(),
      fetchConflicts(),
    ]);
    setGraph({ ...graphData, documents: graphData.documents ?? {} });
    setConflicts(conflictData);
    return graphData;
  }, []);

  const handleSelectEntity = useCallback(async (entity: string) => {
    const trimmed = entity.trim();
    if (!trimmed) return;
    setSelectedEntity(trimmed);
    setEntityQuery(trimmed);
    setTimelineLoading(true);
    setTimelineError(null);
    try {
      const data = await fetchTimeline(trimmed);
      setTimeline(data);
    } catch (err) {
      setTimelineError(
        err instanceof Error ? err.message : "Failed to load timeline.",
      );
      setTimeline(null);
    } finally {
      setTimelineLoading(false);
    }
  }, []);

  const handleChangeEdgeFilter = useCallback(async (nextFilter: EdgeFilter) => {
    setEdgeFilter(nextFilter);
    const reqId = ++filterReqRef.current;

    if (nextFilter === "ALL") {
      setEdgeFilterLoading(false);
      return;
    }

    setEdgeFilterLoading(true);
    try {
      const data = await fetchGraph(nextFilter);
      if (filterReqRef.current === reqId) {
        setFilteredEdges(data.edges);
      }
    } catch (err) {
      if (filterReqRef.current === reqId) {
        setError(
          err instanceof Error ? err.message : "Failed to filter edges.",
        );
      }
    } finally {
      if (filterReqRef.current === reqId) {
        setEdgeFilterLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [graphData, conflictData] = await Promise.all([
          fetchGraph(),
          fetchConflicts(),
        ]);
        if (!active) return;
        setGraph({ ...graphData, documents: graphData.documents ?? {} });
        setConflicts(conflictData);
        setError(null);

        if (graphData.nodes.length > 0) {
          const firstEntity = graphData.nodes[0].entity;
          setSelectedEntity(firstEntity);
          setEntityQuery(firstEntity);
          try {
            const tl = await fetchTimeline(firstEntity);
            if (active) setTimeline(tl);
          } catch (tlErr) {
            if (active) {
              setTimelineError(
                tlErr instanceof Error
                  ? tlErr.message
                  : "Failed to load timeline.",
              );
            }
          }
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not reach the FactGraph API.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  async function refreshAll(showSpinner: boolean) {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const graphData = await loadOverview();
      if (edgeFilter !== "ALL") {
        const filtered = await fetchGraph(edgeFilter);
        setFilteredEdges(filtered.edges);
      }
      const nextEntity = selectedEntity || graphData.nodes[0]?.entity || "";
      if (nextEntity) {
        await handleSelectEntity(nextEntity);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not reach the FactGraph API.",
      );
    } finally {
      if (showSpinner) setLoading(false);
    }
  }

  function handleTimelineSearch(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    void handleSelectEntity(entityQuery);
  }

  const claimById = useMemo(
    () => new Map(graph.nodes.map((claim) => [claim.claim_id, claim])),
    [graph.nodes],
  );

  const entities = useMemo(() => {
    const map = new Map<string, string>();
    for (const claim of graph.nodes) {
      const key = claim.entity.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, claim.entity.trim());
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [graph.nodes]);

  const docCount = useMemo(
    () =>
      Object.keys(documents).length ||
      new Set(graph.nodes.map((claim) => claim.doc_id)).size,
    [documents, graph.nodes],
  );

  const visibleEdges = edgeFilter === "ALL" ? graph.edges : filteredEdges;

  const connectedNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const edge of visibleEdges) {
      ids.add(edge.source_claim_id);
      ids.add(edge.target_claim_id);
    }
    return ids;
  }, [visibleEdges]);

  const timelineClaimById = useMemo(
    () =>
      new Map((timeline?.claims ?? []).map((claim) => [claim.claim_id, claim])),
    [timeline],
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              FactGraph
            </h1>
            <p className="text-sm text-zinc-400">
              Evidence-based claim contradiction &amp; temporal intelligence
            </p>
          </div>
          <span className="w-fit rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 font-mono text-xs text-zinc-400">
            FastAPI · SQLite · NetworkX
          </span>
        </header>

        <UploadPanel onUploaded={() => refreshAll(false)} />

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => {
                void refreshAll(true);
              }}
              className="rounded-md border border-rose-400/40 px-3 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
            >
              Retry
            </button>
          </div>
        )}

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-xs text-zinc-400">Documents</p>
            <p className="mt-1 text-2xl font-semibold text-white">{docCount}</p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-xs text-zinc-400">Claims</p>
            <p className="mt-1 text-2xl font-semibold text-white">
              {graph.nodes.length}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-xs text-zinc-400">Conflict Clusters</p>
            <p className="mt-1 text-2xl font-semibold text-rose-300">
              {conflicts.length}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-xs text-zinc-400">Verified Edges</p>
            <p className="mt-1 text-2xl font-semibold text-indigo-300">
              {graph.edges.length}
            </p>
          </div>
        </section>

        <nav className="flex gap-2 border-b border-zinc-800">
          {(
            [
              ["conflicts", `Conflicts (${conflicts.length})`],
              ["timeline", "Entity Timeline"],
              ["graph", `Graph & Claims (${graph.edges.length})`],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                activeTab === tab
                  ? "border-indigo-500 text-white"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {loading ? (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-8 text-center text-sm text-zinc-400">
            Loading graph data from backend...
          </div>
        ) : activeTab === "conflicts" ? (
          <section className="space-y-4">
            {conflicts.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-8 text-center text-sm text-zinc-400">
                No conflict clusters found yet. Upload a PDF above to run
                extraction and contradiction verification.
              </div>
            ) : (
              conflicts.map((cluster, idx) => (
                <article
                  key={cluster.edges[0]?.edge_id ?? `cluster-${idx}`}
                  className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/70 p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-white">
                      Cluster {idx + 1}{" "}
                      <span className="font-normal text-zinc-400">
                        · {cluster.size} claims
                      </span>
                    </h2>
                    <span className="rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-xs font-medium text-rose-300">
                      CONTRADICTS
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {cluster.claims.map((claim) => (
                      <div
                        key={claim.claim_id}
                        className="flex flex-col justify-between rounded-lg border border-zinc-800 bg-zinc-950/80 p-4"
                      >
                        <p className="text-sm leading-relaxed text-zinc-100">
                          {claim.text}
                        </p>
                        <ClaimMeta
                          claim={claim}
                          docTitle={documents[claim.doc_id]}
                        />
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2 border-t border-zinc-800/80 pt-3">
                    {cluster.edges.map((edge) => (
                      <div
                        key={edge.edge_id}
                        className="flex flex-wrap items-center gap-2 text-xs text-zinc-300"
                      >
                        <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-zinc-300">
                          {edge.detector}
                        </span>
                        <span className="font-mono text-zinc-400">
                          score {edge.score.toFixed(2)}
                        </span>
                        <span className="text-zinc-400">— {edge.reason}</span>
                      </div>
                    ))}
                  </div>
                </article>
              ))
            )}
          </section>
        ) : activeTab === "timeline" ? (
          <section className="space-y-5">
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
              <form
                onSubmit={handleTimelineSearch}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <input
                  type="text"
                  value={entityQuery}
                  onChange={(e) => setEntityQuery(e.target.value)}
                  placeholder="Enter entity name (e.g., OpenAI, Acme Corp)"
                  className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-100 transition hover:bg-zinc-700"
                >
                  Load Timeline
                </button>
              </form>

              {entities.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {entities.map((entity) => {
                    const isSelected =
                      selectedEntity.trim().toLowerCase() ===
                      entity.trim().toLowerCase();
                    return (
                      <button
                        key={entity}
                        type="button"
                        onClick={() => {
                          void handleSelectEntity(entity);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                          isSelected
                            ? "bg-indigo-600 text-white"
                            : "border border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500"
                        }`}
                      >
                        {entity}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {timelineError && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
                {timelineError}
              </div>
            )}

            {timelineLoading ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-8 text-center text-sm text-zinc-400">
                Loading timeline...
              </div>
            ) : !timeline || timeline.claims.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-8 text-center text-sm text-zinc-400">
                No timeline claims found for{" "}
                <span className="text-zinc-200">
                  {selectedEntity || "this entity"}
                </span>
                .
              </div>
            ) : (
              <div className="space-y-6">
                <div className="ml-2 space-y-4 border-l border-zinc-800 pl-6">
                  {timeline.claims.map((claim) => (
                    <div
                      key={claim.claim_id}
                      className="relative rounded-xl border border-zinc-800 bg-zinc-900/70 p-4"
                    >
                      <span className="absolute -left-[31px] top-5 h-3 w-3 rounded-full border-2 border-zinc-950 bg-indigo-500" />
                      <p className="text-sm leading-relaxed text-zinc-100">
                        {claim.text}
                      </p>
                      <ClaimMeta
                        claim={claim}
                        docTitle={documents[claim.doc_id]}
                      />
                    </div>
                  ))}
                </div>

                {timeline.edges.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                      Connected Relations ({timeline.edges.length})
                    </h3>
                    {timeline.edges.map((edge) => {
                      const src = timelineClaimById.get(edge.source_claim_id);
                      const tgt = timelineClaimById.get(edge.target_claim_id);
                      return (
                        <div
                          key={edge.edge_id}
                          className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3.5 text-xs"
                        >
                          <div className="mb-1.5 flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 font-medium ${relationBadgeClass(edge.relation_type)}`}
                            >
                              {edge.relation_type}
                            </span>
                            <span className="font-mono text-zinc-400">
                              {edge.detector} · {edge.score.toFixed(2)}
                            </span>
                          </div>
                          <p className="text-zinc-300">{edge.reason}</p>
                          {src && tgt && (
                            <p className="mt-1.5 text-zinc-500">
                              &ldquo;{src.text}&rdquo; → &ldquo;{tgt.text}&rdquo;
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-xs uppercase tracking-wider text-zinc-500">
                  Filter edges:
                </span>
                {EDGE_FILTERS.map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => {
                      void handleChangeEdgeFilter(filter);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      edgeFilter === filter
                        ? "bg-indigo-600 text-white"
                        : "border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500"
                    }`}
                  >
                    {filter}
                  </button>
                ))}
                {edgeFilterLoading && (
                  <span className="ml-1 text-xs text-zinc-400">
                    Filtering...
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowListView((prev) => !prev)}
                className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-medium text-zinc-300 hover:border-zinc-500"
              >
                {showListView ? "Hide list view" : "Show list view"}
              </button>
            </div>

            {graph.nodes.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-8 text-center text-sm text-zinc-400">
                No claims in the graph yet. Upload a PDF above to generate nodes
                and verified edges.
              </div>
            ) : (
              <GraphCanvas
                nodes={graph.nodes}
                allEdges={graph.edges}
                visibleEdges={edgeFilterLoading ? [] : visibleEdges}
                documents={documents}
                activeFilter={edgeFilter}
                onInspectEntity={(entity) => {
                  setActiveTab("timeline");
                  void handleSelectEntity(entity);
                }}
              />
            )}

            {showListView && (
              <div className="space-y-6 border-t border-zinc-800 pt-5">
                <div className="space-y-3">
                  <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Edges ({edgeFilterLoading ? "..." : visibleEdges.length})
                  </h2>
                  {edgeFilterLoading ? (
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6 text-center text-sm text-zinc-400">
                      Loading filtered edges...
                    </div>
                  ) : visibleEdges.length === 0 ? (
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6 text-center text-sm text-zinc-400">
                      No edges match the selected filter.
                    </div>
                  ) : (
                    visibleEdges.map((edge) => {
                      const src = claimById.get(edge.source_claim_id);
                      const tgt = claimById.get(edge.target_claim_id);
                      return (
                        <article
                          key={edge.edge_id}
                          className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4"
                        >
                          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`rounded-full px-2.5 py-0.5 font-medium ${relationBadgeClass(edge.relation_type)}`}
                            >
                              {edge.relation_type}
                            </span>
                            <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-zinc-300">
                              {edge.detector}
                            </span>
                            <span className="font-mono text-zinc-400">
                              score {edge.score.toFixed(2)}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_1fr] md:items-center">
                            <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 text-sm text-zinc-200">
                              {src ? src.text : edge.source_claim_id}
                            </div>
                            <span className="text-center font-mono text-xs text-zinc-500">
                              →
                            </span>
                            <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 text-sm text-zinc-200">
                              {tgt ? tgt.text : edge.target_claim_id}
                            </div>
                          </div>
                          <p className="mt-2.5 text-xs text-zinc-400">
                            {edge.reason}
                          </p>
                        </article>
                      );
                    })
                  )}
                </div>

                <div className="space-y-3">
                  <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Claim Nodes ({graph.nodes.length})
                  </h2>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {graph.nodes.map((claim) => {
                      const isActive =
                        edgeFilter === "ALL" ||
                        connectedNodeIds.has(claim.claim_id);
                      return (
                        <div
                          key={claim.claim_id}
                          className={`rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 transition ${
                            isActive ? "opacity-100" : "opacity-40"
                          }`}
                        >
                          <p className="text-sm text-zinc-100">{claim.text}</p>
                          <ClaimMeta
                            claim={claim}
                            docTitle={documents[claim.doc_id]}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}