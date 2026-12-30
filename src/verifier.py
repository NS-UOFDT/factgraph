import math
from typing import Literal, Optional
from src.matcher import normalize_entity
from src.models import Claim, ClaimEdge
import numpy as np
from sentence_transformers import CrossEncoder

NLI_MODEL_NAME = "cross-encoder/nli-deberta-v3-xsmall"
_nli_model: CrossEncoder | None = None



LABEL_TO_RELATION: dict[str, Literal["CONTRADICTS", "SUPPORTS"]] = {
    "contradiction": "CONTRADICTS",
    "entailment": "SUPPORTS",
}

def _check_numeric_rules(
    claim_a: Claim, claim_b: Claim
) -> Optional[ClaimEdge]:
    if (
        claim_a.numeric_value is None
        or claim_b.numeric_value is None
        or claim_a.valid_year is None
        or claim_b.valid_year is None
    ):
        return None

    if normalize_entity(claim_a.entity) != normalize_entity(claim_b.entity):
        return None

    if not claim_a.unit or not claim_b.unit:
        return None
    if claim_a.unit.lower() != claim_b.unit.lower():
        return None

    if claim_a.valid_year != claim_b.valid_year:
        older, newer = (
            (claim_a, claim_b)
            if claim_a.valid_year < claim_b.valid_year
            else (claim_b, claim_a)
        )
        return ClaimEdge(
            source_claim_id=older.claim_id,
            target_claim_id=newer.claim_id,
            relation_type="UPDATES",
            detector="rule_temporal",
            score=0.95,
            reason=(
                f"Same entity ({older.entity}) and unit ({older.unit}) "
                f"across years: {older.numeric_value} in {older.valid_year} "
                f"-> {newer.numeric_value} in {newer.valid_year}."
            ),
        )

    if math.isclose(claim_a.numeric_value, claim_b.numeric_value, abs_tol=1e-6):
        return ClaimEdge(
            source_claim_id=claim_a.claim_id,
            target_claim_id=claim_b.claim_id,
            relation_type="SUPPORTS",
            detector="rule_numeric",
            score=0.95,
            reason=(
                f"Same entity ({claim_a.entity}), year ({claim_a.valid_year}), "
                f"and value: {claim_a.numeric_value} {claim_a.unit}."
            ),
        )

    return ClaimEdge(
        source_claim_id=claim_a.claim_id,
        target_claim_id=claim_b.claim_id,
        relation_type="CONTRADICTS",
        detector="rule_numeric",
        score=0.95,
        reason=(
            f"Same entity ({claim_a.entity}) and year ({claim_a.valid_year}), "
            f"but values differ: {claim_a.numeric_value} {claim_a.unit} "
            f"vs {claim_b.numeric_value} {claim_b.unit}."
        ),
    )

def _check_nli(
    claim_a: Claim,
    claim_b: Claim,
    threshold: float = 0.65,
) -> Optional[ClaimEdge]:
    global _nli_model

    if _nli_model is None:
        _nli_model = CrossEncoder(NLI_MODEL_NAME)

    raw_logits = np.asarray(
        _nli_model.predict(
            [(claim_a.text, claim_b.text)],
            show_progress_bar=False,
        ),
        dtype=np.float32,
    ).reshape(-1)

    shifted = raw_logits - np.max(raw_logits)
    exp_scores = np.exp(shifted)
    probs = exp_scores / np.sum(exp_scores)

    model = _nli_model.model

    if model is None:
        raise RuntimeError(f"Model {NLI_MODEL_NAME} failed to load.")

    raw_id2label = model.config.id2label
    if raw_id2label is None:
        raise RuntimeError(f"Model {NLI_MODEL_NAME} is missing id2label config.")

    id2label: dict[int, str] = {
        int(key): label for key, label in raw_id2label.items()
    }
    label_probs = {
        id2label[idx].lower(): float(prob)
        for idx, prob in enumerate(probs)
    }

    best_label = max(label_probs, key=lambda name: label_probs[name])
    best_score = label_probs[best_label]

    if best_label not in LABEL_TO_RELATION or best_score < threshold:
        return None

    return ClaimEdge(
        source_claim_id=claim_a.claim_id,
        target_claim_id=claim_b.claim_id,
        relation_type=LABEL_TO_RELATION[best_label],
        detector="nli_cross_encoder",
        score=best_score,
        reason=(
            f"NLI model predicted {best_label} "
            f"({best_score:.2f} confidence)."
        ),
    )

def verify_pair(
    claim_a: Claim,
    claim_b: Claim,
    nli_threshold: float = 0.65,
) -> Optional[ClaimEdge]:
    rule_edge = _check_numeric_rules(claim_a, claim_b)
    if rule_edge is not None:
        return rule_edge

    return _check_nli(claim_a, claim_b, threshold=nli_threshold)