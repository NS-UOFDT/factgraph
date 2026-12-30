from typing import Any

import networkx as nx

from src.matcher import normalize_entity
from src.models import Claim, ClaimEdge


def _claim_sort_key(claim: Claim) -> tuple[bool, int, int, int]:
    return (
        claim.valid_year is None,
        claim.valid_year or 0,
        claim.page_number or 0,
        claim.char_start,
    )


def build_graph(claims: list[Claim], edges: list[ClaimEdge]) -> nx.DiGraph:
    graph = nx.DiGraph()

    for claim in claims:
        graph.add_node(
            claim.claim_id,
            claim=claim,
            entity_key=normalize_entity(claim.entity),
            valid_year=claim.valid_year,
        )

    for edge in edges:
        if graph.has_node(edge.source_claim_id) and graph.has_node(
            edge.target_claim_id
        ):
            graph.add_edge(
                edge.source_claim_id,
                edge.target_claim_id,
                edge=edge,
                relation_type=edge.relation_type,
                score=edge.score,
            )

    return graph


def get_conflict_clusters(graph: nx.DiGraph) -> list[dict[str, Any]]:
    conflict_graph = nx.Graph()

    for u, v, data in graph.edges(data=True):
        if data["relation_type"] == "CONTRADICTS":
            conflict_graph.add_edge(u, v)

    clusters: list[dict[str, Any]] = []
    for component in nx.connected_components(conflict_graph):
        claims: list[Claim] = [
            graph.nodes[node_id]["claim"] for node_id in component
        ]
        claims.sort(key=_claim_sort_key)

        edges: list[ClaimEdge] = [
            data["edge"]
            for u, v, data in graph.edges(data=True)
            if u in component
            and v in component
            and data["relation_type"] == "CONTRADICTS"
        ]

        clusters.append(
            {
                "size": len(claims),
                "claims": claims,
                "edges": edges,
            }
        )

    clusters.sort(key=lambda item: item["size"], reverse=True)
    return clusters


def get_entity_timeline(graph: nx.DiGraph, entity: str) -> dict[str, Any]:
    target_key = normalize_entity(entity)
    node_ids = {
        node_id
        for node_id, data in graph.nodes(data=True)
        if data["entity_key"] == target_key
    }

    claims: list[Claim] = [
        graph.nodes[node_id]["claim"] for node_id in node_ids
    ]
    claims.sort(key=_claim_sort_key)

    edges: list[ClaimEdge] = [
        data["edge"]
        for u, v, data in graph.edges(data=True)
        if u in node_ids and v in node_ids
    ]

    return {
        "entity": target_key,
        "claims": claims,
        "edges": edges,
    }