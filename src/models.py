from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4
from pydantic import BaseModel, Field
from typing import Literal, Optional
class Document(BaseModel):
    doc_id:str = Field(default_factory=lambda:str(uuid4()))
    title:str
    published_at: Optional[str] = None
    ingested_at:datetime = Field(default_factory=lambda:datetime.now(timezone.utc))


class Claim(BaseModel):
    # 1. Identity & link back to its source PDF
    claim_id: str = Field(default_factory=lambda: str(uuid4()))
    doc_id: str
    text: str

    # 2. Structured fact slots (used by rules to spot conflicts)
    entity: str
    metric: Optional[str] = None
    numeric_value: Optional[float] = None
    unit: Optional[str] = None
    qualifiers: dict[str, str] = Field(default_factory=dict)

    # 3. Bitemporal timestamps (valid time vs. transaction time)
    valid_year: Optional[int] = None
    recorded_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )

    # 4. Exact provenance (where to find this sentence in the PDF)
    page_number: Optional[int] = None
    char_start: int
    char_end: int
    extraction_method: str = "spacy_v1"

class ClaimEdge(BaseModel):
    edge_id: str = Field(default_factory=lambda: str(uuid4()))
    source_claim_id: str
    target_claim_id: str
    relation_type: Literal[
        "CONTRADICTS", "SUPPORTS", "UPDATES", "REFINES", "UNRELATED"
    ]
    detector: str
    score: float = Field(ge=0.0, le=1.0)
    reason: Optional[str] = None
    detected_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )