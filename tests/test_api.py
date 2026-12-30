from pathlib import Path

from fastapi.testclient import TestClient

from scripts.generate_cross_doc_pdfs import (
    AUDIT_V2_LINES,
    REPORT_V1_LINES,
    build_simple_pdf,
)
from src.api.main import app


def test_health_and_upload_validation(isolated_db):
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json() == {"status": "ok"}

        bad_ext = client.post(
            "/documents/upload",
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_ext.status_code == 400

        empty_pdf = client.post(
            "/documents/upload",
            files={"file": ("empty.pdf", b"", "application/pdf")},
        )
        assert empty_pdf.status_code == 400


def test_cross_document_upload_graph_conflicts_and_timeline(isolated_db):
    v1_path = Path("tests/fixtures/report_v1.pdf")
    v2_path = Path("tests/fixtures/audit_v2.pdf")
    v1_bytes = (
        v1_path.read_bytes()
        if v1_path.exists()
        else build_simple_pdf(REPORT_V1_LINES)
    )
    v2_bytes = (
        v2_path.read_bytes()
        if v2_path.exists()
        else build_simple_pdf(AUDIT_V2_LINES)
    )

    with TestClient(app) as client:
        res1 = client.post(
            "/documents/upload",
            files={"file": ("report_v1.pdf", v1_bytes, "application/pdf")},
        )
        assert res1.status_code == 200
        assert res1.json()["claims_extracted"] >= 4

        res2 = client.post(
            "/documents/upload",
            files={"file": ("audit_v2.pdf", v2_bytes, "application/pdf")},
        )
        assert res2.status_code == 200
        assert res2.json()["edges_created"] >= 3

        graph_res = client.get("/graph")
        assert graph_res.status_code == 200
        payload = graph_res.json()
        assert set(payload["documents"].values()) == {
            "report_v1.pdf",
            "audit_v2.pdf",
        }

        relations = {edge["relation_type"] for edge in payload["edges"]}
        assert "CONTRADICTS" in relations
        assert "UPDATES" in relations
        assert "SUPPORTS" in relations

        # Verify edge_id and timestamps stay identical across repeated reads.
        graph_res_2 = client.get("/graph").json()
        assert [e["edge_id"] for e in payload["edges"]] == [
            e["edge_id"] for e in graph_res_2["edges"]
        ]
        assert [n["recorded_at"] for n in payload["nodes"]] == [
            n["recorded_at"] for n in graph_res_2["nodes"]
        ]

        conflicts = client.get("/conflicts").json()
        assert len(conflicts) >= 2

        timeline = client.get("/timeline/NovaCloud").json()
        assert timeline["entity"] == "novacloud"
        assert len(timeline["claims"]) >= 3