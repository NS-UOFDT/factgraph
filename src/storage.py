from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
    select,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from src.models import Claim, ClaimEdge, Document

DB_PATH = Path("data/factgraph.db")
DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)
SessionLocal = sessionmaker(bind=engine, autoflush=False)


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


class Base(DeclarativeBase):
    pass


class DocumentRow(Base):
    __tablename__ = "documents"

    doc_id: Mapped[str] = mapped_column(String, primary_key=True)
    title: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class ClaimRow(Base):
    __tablename__ = "claims"

    claim_id: Mapped[str] = mapped_column(String, primary_key=True)
    doc_id: Mapped[str] = mapped_column(
        String, ForeignKey("documents.doc_id"), nullable=False, index=True
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    entity: Mapped[str] = mapped_column(String, nullable=False, index=True)
    metric: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    numeric_value: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    unit: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    valid_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    page_number: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    char_start: Mapped[int] = mapped_column(Integer, nullable=False)
    char_end: Mapped[int] = mapped_column(Integer, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )


class ClaimEdgeRow(Base):
    __tablename__ = "claim_edges"

    edge_id: Mapped[str] = mapped_column(String, primary_key=True)
    source_claim_id: Mapped[str] = mapped_column(
        String, ForeignKey("claims.claim_id"), nullable=False, index=True
    )
    target_claim_id: Mapped[str] = mapped_column(
        String, ForeignKey("claims.claim_id"), nullable=False, index=True
    )
    relation_type: Mapped[str] = mapped_column(
        String, nullable=False, index=True
    )
    detector: Mapped[str] = mapped_column(String, nullable=False)
    score: Mapped[float] = mapped_column(Float, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    detected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)


def save_ingestion(
    document: Document,
    claims: list[Claim],
    edges: list[ClaimEdge],
) -> None:
    doc_row = DocumentRow(
        doc_id=document.doc_id,
        title=document.title,
    )
    claim_rows = [
        ClaimRow(
            claim_id=claim.claim_id,
            doc_id=claim.doc_id,
            text=claim.text,
            entity=claim.entity,
            metric=claim.metric,
            numeric_value=claim.numeric_value,
            unit=claim.unit,
            valid_year=claim.valid_year,
            page_number=claim.page_number,
            char_start=claim.char_start,
            char_end=claim.char_end,
            recorded_at=_as_utc(claim.recorded_at),
        )
        for claim in claims
    ]
    edge_rows = [
        ClaimEdgeRow(
            edge_id=edge.edge_id,
            source_claim_id=edge.source_claim_id,
            target_claim_id=edge.target_claim_id,
            relation_type=edge.relation_type,
            detector=edge.detector,
            score=edge.score,
            reason=edge.reason,
            detected_at=_as_utc(edge.detected_at),
        )
        for edge in edges
    ]

    with SessionLocal() as session:
        with session.begin():
            session.add(doc_row)
            session.flush()
            session.add_all(claim_rows)
            session.flush()
            session.add_all(edge_rows)


def load_documents() -> dict[str, str]:
    stmt = select(DocumentRow)
    with SessionLocal() as session:
        rows = session.scalars(stmt).all()
        return {row.doc_id: row.title for row in rows}


def load_claims(doc_id: Optional[str] = None) -> list[Claim]:
    stmt = select(ClaimRow)
    if doc_id is not None:
        stmt = stmt.where(ClaimRow.doc_id == doc_id)

    with SessionLocal() as session:
        rows = session.scalars(stmt).all()
        return [
            Claim(
                claim_id=row.claim_id,
                doc_id=row.doc_id,
                text=row.text,
                entity=row.entity,
                metric=row.metric,
                numeric_value=row.numeric_value,
                unit=row.unit,
                valid_year=row.valid_year,
                page_number=row.page_number,
                char_start=row.char_start,
                char_end=row.char_end,
                recorded_at=_as_utc(row.recorded_at),
            )
            for row in rows
        ]


def load_edges(relation_type: Optional[str] = None) -> list[ClaimEdge]:
    stmt = select(ClaimEdgeRow)
    if relation_type is not None:
        stmt = stmt.where(ClaimEdgeRow.relation_type == relation_type)

    with SessionLocal() as session:
        rows = session.scalars(stmt).all()
        return [
            ClaimEdge.model_validate(
                {
                    "edge_id": row.edge_id,
                    "source_claim_id": row.source_claim_id,
                    "target_claim_id": row.target_claim_id,
                    "relation_type": row.relation_type,
                    "detector": row.detector,
                    "score": row.score,
                    "reason": row.reason,
                    "detected_at": _as_utc(row.detected_at),
                }
            )
            for row in rows
        ]