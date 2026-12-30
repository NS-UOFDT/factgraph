from pathlib import Path
from pypdf import PdfReader
import re

def extract_pages(file_path:str | Path) -> list[tuple[int, str]]:
    reader = PdfReader(file_path)
    pages = []
    for page_number,page in enumerate(reader.pages, start=1):
        text = clean_text(page.extract_text() or "")
        if text:
            pages.append((page_number,text))
    if not pages:
        raise ValueError("No selectable text found in this pdf")
    return pages

def clean_text(raw_text: str) -> str:
    # 1. Stitch words split by a hyphen across a line break
    text = re.sub(r"-\s*\n\s*", "", raw_text)
    # 2. Collapse spaces and tabs only, keeping newlines intact
    text = re.sub(r"[ \t]+", " ", text)

    # 3. Trim each line and skip blank lines
    lines = [line.strip() for line in text.splitlines() if line.strip()]

    # 4. Rejoin lines only when a sentence wraps mid-thought
    merged: list[str] = []
    for line in lines:
        is_numbered_heading = bool(re.match(r"^\d+\.(\s|$)", line))
        if (
            merged
            and not merged[-1].endswith((".", "!", "?", ":"))
            and not is_numbered_heading
            and line[0].islower()
        ):
            merged[-1] = f"{merged[-1]} {line}"
        else:
            merged.append(line)

    return "\n".join(merged)