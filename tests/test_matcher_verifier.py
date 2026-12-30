from src.matcher import normalize_entity
from src.models import Claim
from src.verifier import _check_numeric_rules, verify_pair


def _make_claim(
    *,
    entity: str = "OpenAI",
    text: str = "OpenAI operated 10 offices in 2024.",
    numeric_value: float | None = 10.0,
    unit: str | None = "offices",
    valid_year: int | None = 2024,
) -> Claim:
    return Claim(
        doc_id="doc-1",
        text=text,
        entity=entity,
        numeric_value=numeric_value,
        unit=unit,
        valid_year=valid_year,
        page_number=1,
        char_start=0,
        char_end=len(text),
    )


def test_normalize_entity_strips_case_whitespace_and_suffix():
    assert normalize_entity("  OpenAI  ") == "openai"
    assert normalize_entity("Acme Corporation") == normalize_entity("Acme Corp")


def test_numeric_rule_detects_same_year_contradiction():
    a = _make_claim(
        text="OpenAI expanded to 15 offices in 2025.",
        numeric_value=15.0,
        valid_year=2025,
    )
    b = _make_claim(
        text="OpenAI had only 8 offices in 2025.",
        numeric_value=8.0,
        valid_year=2025,
    )

    edge = _check_numeric_rules(a, b)
    assert edge is not None
    assert edge.relation_type == "CONTRADICTS"
    assert edge.detector == "rule_numeric"


def test_temporal_rule_orients_updates_chronologically_when_reversed():
    newer = _make_claim(
        text="OpenAI expanded to 15 offices in 2025.",
        numeric_value=15.0,
        valid_year=2025,
    )
    older = _make_claim(
        text="OpenAI operated 10 offices in 2024.",
        numeric_value=10.0,
        valid_year=2024,
    )

    edge = _check_numeric_rules(newer, older)
    assert edge is not None
    assert edge.relation_type == "UPDATES"
    assert edge.detector == "rule_temporal"
    assert edge.source_claim_id == older.claim_id
    assert edge.target_claim_id == newer.claim_id


def test_numeric_rule_escalates_on_unit_mismatch_or_missing_year():
    kelvin = _make_claim(
        entity="Qubits",
        text="Qubits operated at 4 Kelvin in 2024.",
        numeric_value=4.0,
        unit="kelvin",
        valid_year=2024,
    )
    percent = _make_claim(
        entity="Qubits",
        text="Qubits achieved 99.4% fidelity in 2024.",
        numeric_value=99.4,
        unit="%",
        valid_year=2024,
    )
    undated = _make_claim(
        entity="Qubits",
        text="Qubits operated at 4 Kelvin.",
        numeric_value=4.0,
        unit="kelvin",
        valid_year=None,
    )

    assert _check_numeric_rules(kelvin, percent) is None
    assert _check_numeric_rules(kelvin, undated) is None


def test_verify_pair_detects_supports_for_matching_numeric_claims():
    a = _make_claim(
        entity="Helios Robotics",
        text="Helios Robotics achieved 91.5% grasping accuracy in 2025.",
        numeric_value=91.5,
        unit="%",
        valid_year=2025,
    )
    b = _make_claim(
        entity="Helios Robotics",
        text="Independent testing confirmed Helios Robotics achieved 91.5% grasping accuracy in 2025.",
        numeric_value=91.5,
        unit="%",
        valid_year=2025,
    )

    edge = verify_pair(a, b)
    assert edge is not None
    assert edge.relation_type == "SUPPORTS"