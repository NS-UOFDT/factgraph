from src.graph import build_graph, get_conflict_clusters, get_entity_timeline
from src.models import Claim, ClaimEdge, Document
from src.storage import (
    load_claims,
    load_documents,
    load_edges,
    save_ingestion,
)


def test_sqlite_round_trip_preserves_ids_and_bitemporal_timestamps(isolated_db):
    doc = Document(title="report_v1.pdf")
    c1 = Claim(
        doc_id=doc.doc_id,
        text="OpenAI operated 10 offices in 2024.",
        entity="OpenAI",
        numeric_value=10.0,
        unit="offices",
        valid_year=2024,
        page_number=1,
        char_start=0,
        char_end=35,
    )
    c2 = Claim(
        doc_id=doc.doc_id,
        text="OpenAI expanded to 15 offices in 2025.",
        entity="OpenAI",
        numeric_value=15.0,
        unit="offices",
        valid_year=2025,
        page_number=1,
        char_start=36,
        char_end=74,
    )
    edge = ClaimEdge(
        source_claim_id=c1.claim_id,
        target_claim_id=c2.claim_id,
        relation_type="UPDATES",
        detector="rule_temporal",
        score=0.95,
        reason="10.0 in 2024 -> 15.0 in 2025.",
    )

    save_ingestion(doc, [c1, c2], [edge])

    docs = load_documents()
    loaded_claims = {c.claim_id: c for c in load_claims(doc_id=doc.doc_id)}
    loaded_edges = load_edges(relation_type="UPDATES")

    assert docs == {doc.doc_id: "report_v1.pdf"}
    assert set(loaded_claims.keys()) == {c1.claim_id, c2.claim_id}
    assert loaded_claims[c1.claim_id].recorded_at == c1.recorded_at
    assert len(loaded_edges) == 1
    assert loaded_edges[0].edge_id == edge.edge_id
    assert loaded_edges[0].detected_at == edge.detected_at


def test_graph_separates_distinct_disputes_on_same_entity_and_sorts_timeline():
    office_2024 = Claim(
        doc_id="d1",
        text="OpenAI operated 10 offices in 2024.",
        entity="OpenAI",
        valid_year=2024,
        page_number=1,
        char_start=0,
        char_end=35,
    )
    office_15 = Claim(
        doc_id="d1",
        text="OpenAI expanded to 15 offices in 2025.",
        entity="OpenAI",
        valid_year=2025,
        page_number=1,
        char_start=36,
        char_end=74,
    )
    office_8 = Claim(
        doc_id="d2",
        text="OpenAI had only 8 offices in 2025.",
        entity="OpenAI",
        valid_year=2025,
        page_number=1,
        char_start=0,
        char_end=34,
    )
    acq_yes = Claim(
        doc_id="d1",
        text="OpenAI acquired Startup Y in 2025.",
        entity="OpenAI",
        valid_year=2025,
        page_number=1,
        char_start=100,
        char_end=134,
    )
    acq_no = Claim(
        doc_id="d2",
        text="OpenAI abandoned acquisition talks with Startup Y in 2025.",
        entity="OpenAI",
        valid_year=2025,
        page_number=1,
        char_start=40,
        char_end=98,
    )
    undated = Claim(
        doc_id="d2",
        text="OpenAI builds frontier models.",
        entity="OpenAI",
        valid_year=None,
        page_number=1,
        char_start=100,
        char_end=130,
    )

    edges = [
        ClaimEdge(
            source_claim_id=office_2024.claim_id,
            target_claim_id=office_15.claim_id,
            relation_type="UPDATES",
            detector="rule_temporal",
            score=0.95,
            reason="10 -> 15",
        ),
        ClaimEdge(
            source_claim_id=office_15.claim_id,
            target_claim_id=office_8.claim_id,
            relation_type="CONTRADICTS",
            detector="rule_numeric",
            score=0.95,
            reason="15 vs 8",
        ),
        ClaimEdge(
            source_claim_id=acq_yes.claim_id,
            target_claim_id=acq_no.claim_id,
            relation_type="CONTRADICTS",
            detector="nli_cross_encoder",
            score=0.99,
            reason="acquired vs abandoned",
        ),
    ]

    graph = build_graph(
        [undated, office_15, acq_yes, office_2024, office_8, acq_no], edges
    )

    clusters = get_conflict_clusters(graph)
    assert len(clusters) == 2
    assert all(cluster["size"] == 2 for cluster in clusters)

    timeline = get_entity_timeline(graph, "OpenAI")
    years = [claim.valid_year for claim in timeline["claims"]]
    assert years[0] == 2024
    assert years[-1] is None
    assert len(timeline["edges"]) == 3