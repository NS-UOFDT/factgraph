export type RelationType =
  | "CONTRADICTS"
  | "SUPPORTS"
  | "UPDATES"
  | "REFINES"
  | "UNRELATED";

export interface Claim {
  claim_id: string;
  doc_id: string;
  text: string;
  entity: string;
  metric: string | null;
  numeric_value: number | null;
  unit: string | null;
  qualifiers: Record<string, unknown>;
  valid_year: number | null;
  recorded_at: string;
  page_number: number | null;
  char_start: number;
  char_end: number;
  extraction_method: string;
}

export interface ClaimEdge {
  edge_id: string;
  source_claim_id: string;
  target_claim_id: string;
  relation_type: RelationType;
  detector: string;
  score: number;
  reason: string;
  detected_at: string;
}

export interface GraphResponse {
  nodes: Claim[];
  edges: ClaimEdge[];
}

export interface ConflictCluster {
  size: number;
  claims: Claim[];
  edges: ClaimEdge[];
}

export interface TimelineResponse {
  entity: string;
  claims: Claim[];
  edges: ClaimEdge[];
}

export interface UploadResponse {
  doc_id: string;
  title: string;
  claims_extracted: number;
  edges_created: number;
}

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000"
).replace(/\/$/, "");

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (typeof data.detail === "string" && data.detail.trim()) {
        message = data.detail;
      }
    } catch {
      // Non-JSON error body; keep the HTTP status fallback.
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function uploadDocument(
  file: File,
  threshold = 0.55,
  nliThreshold = 0.65,
): Promise<UploadResponse> {
  const params = new URLSearchParams({
    threshold: String(threshold),
    nli_threshold: String(nliThreshold),
  });
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`${API_BASE}/documents/upload?${params.toString()}`, {
    method: "POST",
    body: formData,
  });
  return handleResponse<UploadResponse>(res);
}

export async function fetchGraph(
  relationType?: RelationType,
): Promise<GraphResponse> {
  const params = new URLSearchParams();
  if (relationType) {
    params.set("relation_type", relationType);
  }
  const query = params.toString();
  const url = query ? `${API_BASE}/graph?${query}` : `${API_BASE}/graph`;
  const res = await fetch(url, { cache: "no-store" });
  return handleResponse<GraphResponse>(res);
}

export async function fetchConflicts(): Promise<ConflictCluster[]> {
  const res = await fetch(`${API_BASE}/conflicts`, { cache: "no-store" });
  return handleResponse<ConflictCluster[]>(res);
}

export async function fetchTimeline(entity: string): Promise<TimelineResponse> {
  const encoded = encodeURIComponent(entity);
  const res = await fetch(`${API_BASE}/timeline/${encoded}`, {
    cache: "no-store",
  });
  return handleResponse<TimelineResponse>(res);
}

export interface GraphResponse {
  nodes: Claim[];
  edges: ClaimEdge[];
  documents?: Record<string, string>;
}