from pathlib import Path

REPORT_V1_LINES = [
    "Q1 2025 Internal Operations Report",
    "NovaCloud operated 12 data centers in 2024.",
    "NovaCloud reported revenue growth of 22% in 2025.",
    "Helios Robotics achieved 91.5% grasping accuracy in 2025.",
    "Vortex Labs launched its autonomous drone fleet in 2025.",
]

AUDIT_V2_LINES = [
    "Independent External Audit Brief",
    "NovaCloud expanded to 19 data centers in 2025.",
    "An external audit found that NovaCloud reported a revenue decline of 4% in 2025.",
    "Independent testing confirmed that Helios Robotics achieved 91.5% grasping accuracy in 2025.",
    "Regulatory filings revealed that Vortex Labs canceled its autonomous drone fleet launch in 2025.",
]


def _escape_pdf_text(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace("(", "\\(")
        .replace(")", "\\)")
    )


def build_simple_pdf(lines: list[str]) -> bytes:
    stream_lines = ["BT", "/F1 11 Tf", "50 740 Td", "18 TL"]
    for idx, line in enumerate(lines):
        escaped = _escape_pdf_text(line)
        prefix = "" if idx == 0 else "T* "
        stream_lines.append(f"{prefix}({escaped}) Tj")
    stream_lines.append("ET")
    stream = "\n".join(stream_lines).encode("latin-1")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
        ),
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        (
            f"5 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("ascii")
            + stream
            + b"\nendstream\nendobj\n"
        ),
    ]

    output = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(output))
        output.extend(obj)

    xref_pos = len(output)
    output.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    output.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode("ascii"))

    output.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n"
        ).encode("ascii")
    )
    return bytes(output)


def main() -> None:
    fixtures_dir = Path("tests/fixtures")
    fixtures_dir.mkdir(parents=True, exist_ok=True)

    (fixtures_dir / "report_v1.pdf").write_bytes(
        build_simple_pdf(REPORT_V1_LINES)
    )
    (fixtures_dir / "audit_v2.pdf").write_bytes(
        build_simple_pdf(AUDIT_V2_LINES)
    )
    print("Generated tests/fixtures/report_v1.pdf and tests/fixtures/audit_v2.pdf")


if __name__ == "__main__":
    main()