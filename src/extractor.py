import re
from typing import Optional

YEAR_PATTERN = re.compile(r"\b(19\d{2}|20\d{2})\b")

import spacy
from src.models import Claim

nlp = spacy.load("en_core_web_sm")

IGNORED_ENT_LABELS = {
    "DATE", "TIME", "PERCENT", "MONEY",
    "QUANTITY", "ORDINAL", "CARDINAL",
}


def _extract_year(text: str) -> Optional[int]:
    match = YEAR_PATTERN.search(text)
    return int(match.group(1)) if match else None

from spacy.tokens import Span


def _extract_metric(
    sent: Span,
    entity_text: str,
    unit: Optional[str] = None,
) -> Optional[str]:
    entity_words = set(entity_text.lower().split())
    unit_words = set()
    if unit:
        unit_words.add(unit.lower())
        if unit == "%":
            unit_words.add("percent")

    num_positions = [
        tok.i for tok in sent
        if tok.like_num and not YEAR_PATTERN.fullmatch(tok.text)
    ]
    anchor = num_positions[0] if num_positions else None

    candidates = []
    for chunk in sent.noun_chunks:
        kept = [
            tok for tok in chunk
            if tok.pos_ in ("NOUN", "ADJ")
            and tok.is_alpha
            and tok.text.lower() not in entity_words
        ]
        if not kept:
            continue

        non_unit_words = [
            tok.lemma_.lower() for tok in kept
            if tok.text.lower() not in unit_words
        ]
        distance = abs(chunk.root.i - anchor) if anchor is not None else 0

        if non_unit_words:
            candidates.append((distance, " ".join(non_unit_words)))
        else:
            unit_label = " ".join(tok.lemma_.lower() for tok in kept)
            candidates.append((distance + 3, unit_label))

    if not candidates:
        return None

    candidates.sort(key=lambda item: item[0])
    return candidates[0][1]

NUMBER_PATTERN = re.compile(
    r"([-+]?\d+(?:,\d+)*(?:\.\d+)?)\s*(%|[a-zA-Z]+)?"
)

NON_UNITS = {
    "in", "of", "to", "for", "by", "on", "at",
    "and", "or", "from", "with", "as", "is", "was",
}

NEGATIVE_CUES = (
    "decline", "declined", "fell", "drop", "dropped",
    "decrease", "decreased", "loss", "down", "reduced",
)


def _extract_number_and_unit(
    text: str, valid_year: Optional[int]
) -> tuple[Optional[float], Optional[str]]:
    cleaned = text.replace(str(valid_year), "") if valid_year else text
    match = NUMBER_PATTERN.search(cleaned)
    if not match:
        return None, None

    value = float(match.group(1).replace(",", ""))
    raw_unit = match.group(2)

    unit = raw_unit.lower() if raw_unit else None
    if unit == "percent":
        unit = "%"
    elif unit in NON_UNITS:
        unit = None

    lowered = text.lower()
    if (
        value > 0
        and (unit == "%" or " by " in lowered)
        and any(cue in lowered for cue in NEGATIVE_CUES)
    ):
        value = -value

    return value, unit

def extract_claims(
    text: str,
    doc_id: str,
    page_number: Optional[int] = None,
) -> list[Claim]:
    claims: list[Claim] = []

    for line_match in re.finditer(r"[^\n]+", text):
        block = line_match.group(0)
        offset = line_match.start()
        spacy_doc = nlp(block)

        for sent in spacy_doc.sents:
            sent_text = sent.text.strip()
            if len(sent_text.split()) < 4:
                continue
            if not sent_text.endswith((".", "!", "?")):
                continue
            if not any(tok.pos_ in ("VERB", "AUX") for tok in sent):
                continue

            entities = [
                ent.text for ent in sent.ents
                if ent.label_ not in IGNORED_ENT_LABELS
            ]

            if entities:
                entity = entities[0]
            else:
                subject_chunks = [
                    chunk for chunk in sent.noun_chunks
                    if chunk.root.dep_ in ("nsubj", "nsubjpass")
                    and chunk.root.pos_ != "PRON"
                ]
                if not subject_chunks:
                    continue
                reported_subjects = [
                    chunk for chunk in subject_chunks
                    if chunk.root.head.dep_ == "ccomp"
                ]
                entity = (
                    reported_subjects[0] if reported_subjects else subject_chunks[0]
                ).text

            valid_year = _extract_year(sent_text)
            numeric_value, unit = _extract_number_and_unit(sent_text, valid_year)
            metric = _extract_metric(sent, entity, unit)

            claims.append(
                Claim(
                    doc_id=doc_id,
                    text=sent_text,
                    entity=entity,
                    metric=metric,
                    numeric_value=numeric_value,
                    unit=unit,
                    valid_year=valid_year,
                    page_number=page_number,
                    char_start=offset + sent.start_char,
                    char_end=offset + sent.end_char,
                )
            )

    return claims