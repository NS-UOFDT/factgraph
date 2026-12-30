from contextlib import asynccontextmanager
from pathlib import Path
import tempfile
from typing import Any, Optional

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from src.extractor import extract_claims
from src.graph import build_graph, get_conflict_clusters, get_entity_timeline
from src.ingestion.pdf_parser import extract_pages
from src.matcher import embed_claims, find_candidate_pairs
from src.models import Claim, ClaimEdge, Document
from src.storage import (
    init_db,
    load_claims,
    load_documents,
    load_edges,
    save_ingestion,
)
from src.verifier import verify_pair


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="FactGraph API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/documents/upload")
def upload_document(
    file: UploadFile = File(...),
    threshold: float = Query(default=0.55, ge=0.0, le=1.0),
    nli_threshold: float = Query(default=0.65, ge=0.0, le=1.0),
) -> dict[str, Any]:
    raw_name = file.filename or "uploaded.pdf"
    filename = Path(raw_name).name or "uploaded.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400, detail="Only PDF files are supported."
        )

    content = file.file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    tmp_path: Optional[Path] = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
            tmp.write(content)
            tmp_path = Path(tmp.name)
        pages = extract_pages(str(tmp_path))
    except Exception as exc:
        raise HTTPException(
            status_code=400, detail=f"Failed to parse PDF: {exc}"
        ) from exc
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)

    doc = Document(title=filename)
    new_claims: list[Claim] = []
    for page_number, page_text in pages:
        new_claims.extend(
            extract_claims(
                page_text, doc_id=doc.doc_id, page_number=page_number
            )
        )

    new_edges: list[ClaimEdge] = []
    if new_claims:
        existing_claims = load_claims()
        new_claim_ids = {claim.claim_id for claim in new_claims}
        all_claims = existing_claims + new_claims

        embeddings = embed_claims(all_claims)
        pairs = find_candidate_pairs(
            all_claims, embeddings, threshold=threshold
        )
        for claim_a, claim_b, _ in pairs:
            if (
                claim_a.claim_id not in new_claim_ids
                and claim_b.claim_id not in new_claim_ids
            ):
                continue
            edge = verify_pair(claim_a, claim_b, nli_threshold=nli_threshold)
            if edge is not None:
                new_edges.append(edge)

    save_ingestion(doc, new_claims, new_edges)

    return {
        "doc_id": doc.doc_id,
        "title": doc.title,
        "claims_extracted": len(new_claims),
        "edges_created": len(new_edges),
    }


@app.get("/graph")
def get_graph(relation_type: Optional[str] = None) -> dict[str, Any]:
    claims = load_claims()
    edges = load_edges(relation_type=relation_type)
    documents = load_documents()
    return {"nodes": claims, "edges": edges, "documents": documents}


@app.get("/conflicts")
def get_conflicts() -> list[dict[str, Any]]:
    claims = load_claims()
    edges = load_edges()
    graph = build_graph(claims, edges)
    return get_conflict_clusters(graph)


@app.get("/timeline/{entity}")
def get_timeline(entity: str) -> dict[str, Any]:
    claims = load_claims()
    edges = load_edges()
    graph = build_graph(claims, edges)
    return get_entity_timeline(graph, entity)