import re
import numpy as np
from sentence_transformers import SentenceTransformer
from src.models import Claim

MODEL_NAME = "all-MiniLM-L6-v2"
_embedder: SentenceTransformer | None = None

LEGAL_SUFFIX_PATTERN = re.compile(
    r"\s+(inc|corp|corporation|llc|ltd|limited|co|company|plc)$"
)


def normalize_entity(entity: str) -> str:
    cleaned = entity.strip().lower()
    cleaned = re.sub(r"[^\w\s]", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)
    cleaned = LEGAL_SUFFIX_PATTERN.sub("", cleaned).strip()
    return cleaned

def embed_claims(claims: list[Claim]) -> np.ndarray:
    global _embedder

    if not claims:
        return np.empty((0, 0), dtype=np.float32)

    if _embedder is None:
        _embedder = SentenceTransformer(MODEL_NAME)

    texts = [claim.text for claim in claims]
    embeddings = _embedder.encode(
        texts,
        normalize_embeddings=True,
        convert_to_numpy=True,
        show_progress_bar=False,
    )
    return embeddings.astype(np.float32)

def find_candidate_pairs(
    claims: list[Claim],
    embeddings: np.ndarray,
    threshold: float = 0.55,
) -> list[tuple[Claim, Claim, float]]:
    if len(claims) < 2 or embeddings.size == 0:
        return []

    similarity_matrix = embeddings @ embeddings.T
    pairs: list[tuple[Claim, Claim, float]] = []

    for i in range(len(claims)):
        for j in range(i + 1, len(claims)):
            score = float(similarity_matrix[i, j])
            if score >= threshold:
                pairs.append((claims[i], claims[j], score))

    pairs.sort(key=lambda item: item[2], reverse=True)
    return pairs