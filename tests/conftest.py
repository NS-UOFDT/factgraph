from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import src.storage as storage


@pytest.fixture()
def isolated_db(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[Path]:
    db_path = tmp_path / "test_factgraph.db"
    test_engine = create_engine(
        f"sqlite:///{db_path.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    test_session = sessionmaker(bind=test_engine, autoflush=False)

    monkeypatch.setattr(storage, "DB_PATH", db_path)
    monkeypatch.setattr(storage, "engine", test_engine)
    monkeypatch.setattr(storage, "SessionLocal", test_session)

    storage.init_db()
    yield db_path
    test_engine.dispose()