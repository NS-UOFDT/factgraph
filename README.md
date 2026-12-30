# FactGraph

Evidence-based claim contradiction and temporal intelligence engine for PDF documents.

FactGraph extracts atomic claims with page and character-span provenance, matches cross-document candidates with sentence embeddings, verifies relationships via deterministic numeric/temporal rules with an NLI cross-encoder fallback, stores bitemporal records in SQLite, and visualizes conflict clusters and entity timelines in a Next.js + React Flow dashboard.

## Architecture

```text
PDF Upload (FastAPI)
  -> Page Parser & spaCy Claim Extractor (entity, metric, value, unit, year, page, char span)
  -> Entity Normalization & Bi-Encoder Candidate Filter (all-MiniLM-L6-v2 + NumPy cosine)
  -> Hybrid Verifier:
       1. Deterministic numeric/temporal rules (same entity + unit + year)
       2. Cross-Encoder NLI fallback (cross-encoder/nli-deberta-v3-xsmall)
  -> SQLite Persistence (SQLAlchemy 2.0, bitemporal recorded_at / detected_at)
  -> NetworkX Queries (connected conflict clusters & chronological entity timelines)
  -> Next.js App Router UI (@xyflow/react dark-mode graph, conflict cards, timeline explorer)
```

## Key Features

- **Cross-Document Verification:** Compares every newly uploaded PDF against all existing claims in SQLite while skipping old-vs-old pairs to prevent duplicate edges.
- **Hybrid Rule + NLI Engine:** Fast deterministic checks handle same-entity numeric contradictions, exact numeric confirmations (`SUPPORTS`), and chronological `UPDATES`, escalating qualitative or cross-attribution pairs to a DeBERTa NLI cross-encoder.
- **Bitemporal & Span Provenance:** Persists stable `claim_id`, `edge_id`, `recorded_at`, `detected_at`, document filename, page number, and `char_start`–`char_end` offsets.
- **Interactive Dark-Mode Graph UI:** Cluster-grouped `@xyflow/react` canvas with direction-aware edges, relation filtering (`CONTRADICTS`, `UPDATES`, `SUPPORTS`), click-to-inspect provenance, conflict cards, and entity timelines.

## Tech Stack

- **Backend:** Python, FastAPI, SQLAlchemy 2.0, SQLite, NetworkX, spaCy (`en_core_web_sm`), PyTorch (CPU), `sentence-transformers`
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, `@xyflow/react`
- **Testing:** `pytest`, FastAPI `TestClient` (`httpx`)

## Project Structure

```text
factgraph/
├── src/
│   ├── api/main.py             # FastAPI routes & CORS setup
│   ├── ingestion/pdf_parser.py # Page-by-page PDF text extraction
│   ├── models.py               # Pydantic schemas (Document, Claim, ClaimEdge)
│   ├── extractor.py            # spaCy atomic claim & span extractor
│   ├── matcher.py              # Entity normalization & bi-encoder candidate filter
│   ├── verifier.py             # Deterministic rules + DeBERTa NLI cross-encoder
│   ├── storage.py              # SQLAlchemy 2.0 SQLite persistence
│   └── graph.py                # NetworkX conflict clusters & entity timelines
├── frontend/                   # Next.js + Tailwind + @xyflow/react UI
├── scripts/
│   └── generate_cross_doc_pdfs.py
├── tests/                      # Unit, storage/graph, and FastAPI TestClient suite
├── pytest.ini
└── README.md
```

## Quick Start (Two Terminals)

### 1. Backend (`http://127.0.0.1:8000`)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install fastapi uvicorn python-multipart sqlalchemy networkx spacy sentence-transformers pymupdf pytest httpx
python -m spacy download en_core_web_sm
uvicorn src.api.main:app --reload
```

*(Swap `pymupdf` if your `src/ingestion/pdf_parser.py` uses `pypdf` or `pdfplumber`.)*  
Interactive Swagger docs: `http://127.0.0.1:8000/docs`

### 2. Frontend (`http://localhost:3000`)

```powershell
cd frontend
npm install
npm run dev
```

*(Set `NEXT_PUBLIC_API_URL` in `frontend/.env.local` if the API runs on a different host or port.)*

## API Endpoints

| Method & Path | Purpose |
| :--- | :--- |
| `GET /health` | Service health check |
| `POST /documents/upload` | Ingest a PDF (`threshold` and `nli_threshold` query params) and verify against existing SQLite claims |
| `GET /graph` | Return claim nodes, edges (optional `?relation_type=CONTRADICTS\|UPDATES\|SUPPORTS`), and `doc_id -> title` map |
| `GET /conflicts` | Return isolated NetworkX connected components of `CONTRADICTS` edges |
| `GET /timeline/{entity}` | Return chronologically sorted claims and internal edges for a normalized entity |

## Evaluation Benchmark (18 Candidate Pairs)

Thresholds: bi-encoder `threshold = 0.55`, NLI `nli_threshold = 0.65`.

### Single-Document Suite (`sample.pdf`: 20 Claims -> 14 Candidate Pairs)

| # | Claim Pair | Expected | Predicted | Detector | Score | Outcome |
| :-: | :--- | :--- | :--- | :--- | :-: | :--- |
| 1 | Microsoft revenue +18% vs. -7% (2025) | `CONTRADICTS` | `CONTRADICTS` | `rule_numeric` | 0.950 | Pass |
| 2 | IBM coherence 300 vs. 180 microseconds (2025) | `CONTRADICTS` | `CONTRADICTS` | `rule_numeric` | 0.950 | Pass |
| 3 | OpenAI 15 vs. 8 offices (2025) | `CONTRADICTS` | `CONTRADICTS` | `rule_numeric` | 0.950 | Pass |
| 4 | OpenAI 10 offices (2024) -> 15 offices (2025) | `UPDATES` | `UPDATES` | `rule_temporal` | 0.950 | Pass |
| 5 | OpenAI 10 offices (2024) -> 8 offices (2025) | `UPDATES` | `UPDATES` | `rule_temporal` | 0.950 | Pass |
| 6 | AlphaNet 88.5% (2024) -> 94.2% (2025) | `UPDATES` | `UPDATES` | `rule_temporal` | 0.950 | Pass |
| 7 | DeepSeek latency -18.5 ms vs. +12 ms (2025) | `CONTRADICTS` | `CONTRADICTS` | `nli_cross_encoder` | 0.853 | Pass |
| 8 | GlobalTech launched vs. delayed processor (2024) | `CONTRADICTS` | `CONTRADICTS` | `nli_cross_encoder` | 0.977 | Pass |
| 9 | OpenAI acquired vs. abandoned Startup Y (2025) | `CONTRADICTS` | `CONTRADICTS` | `nli_cross_encoder` | 0.996 | Pass |
| 10 | Acme hired 1,500 (2024) vs. reduced by 300 (2025) | Delta events (not headcount) | `UPDATES` | `rule_temporal` | 0.950 | Edge case |
| 11 | Superconducting qubits 4 Kelvin (2024) vs. 99.4% (2025) | Dropped | Dropped | `nli_cross_encoder` | — | Pass (TN) |
| 12–14 | OpenAI offices (×3) vs. Startup Y acquisition | Dropped | Dropped | `nli_cross_encoder` | — | Pass (3/3 TN) |

### Cross-Document Suite (`report_v1.pdf` ↔ `audit_v2.pdf`: 8 Claims -> 4 Candidate Pairs)

| # | Claim Pair | Expected | Predicted | Detector | Score | Outcome |
| :-: | :--- | :--- | :--- | :--- | :-: | :--- |
| 15 | NovaCloud 12 data centers (2024) -> 19 data centers (2025) | `UPDATES` | `UPDATES` | `rule_temporal` | 0.950 | Pass |
| 16 | NovaCloud revenue +22% vs. -4% (2025) | `CONTRADICTS` | `CONTRADICTS` | `rule_numeric` | 0.950 | Pass |
| 17 | Helios Robotics 91.5% grasping accuracy vs. 91.5% (2025) | `SUPPORTS` | `SUPPORTS` | `rule_numeric` | 0.950 | Pass |
| 18 | Vortex Labs launched vs. canceled autonomous drone fleet (2025) | `CONTRADICTS` | `CONTRADICTS` | `nli_cross_encoder` | 0.980 | Pass |

**Overall Result:** **17 / 18** candidate pairs classified as intended (**13 / 13** core `CONTRADICTS`, `UPDATES`, and `SUPPORTS` pairs caught; **4 / 4** unrelated pairs dropped; **1** documented delta-vs-state edge case).

## Known Limitations & Roadmap

- **Delta vs. absolute state values:** Temporal rules compare change events (*"hired 1,500 employees"* vs. *"reduced workforce by 300 employees"*) like total-state measurements (`1500.0 -> -300.0`) when both share the same unit.
- **Attribution-clause entity drift:** Sentences framed by an external source (*"A separate research group ... reported that DeepSeek..."*) can assign the reporting subject as the claim entity; NLI still captures the contradiction cluster, but direct `/timeline/DeepSeek` lookups omit the attributed sentence.
- **Compound unit splitting & boilerplate:** Multi-word units like `"data centers"` parse as unit `"data"` / metric `"center"`, and meta-sentences (e.g., `"Extraction Note: ..."`) are kept as isolated nodes.
- **Scale & input formats:** Embeddings are currently recomputed in memory on upload, and only text-layer `.pdf` files are accepted. Planned v2 upgrades: SQLite embedding caching, coreference resolution for longer chapters, and direct URL ingestion.

## Running Tests

```powershell
python scripts/generate_cross_doc_pdfs.py
pytest -v
```

Runs 9 automated tests covering entity normalization, deterministic rules, isolated temp-SQLite bitemporal round-trips, NetworkX clustering/timelines, and cross-document FastAPI uploads.