"""Download the Kaggle "jira-dataset-public" CSV into data/jira-dataset/ (gitignored).

The Kaggle anonymous download API no longer works with plain curl; kagglehub
downloads public datasets without credentials.

    pip install kagglehub
    python scripts/jira-dataset/download-dataset.py
"""

import shutil
import sys
from pathlib import Path

try:
    import kagglehub
except ImportError:
    sys.exit("kagglehub is not installed. Run: pip install kagglehub")

DEST = Path(__file__).resolve().parent.parent.parent / "data" / "jira-dataset"
CSV_NAME = "GFG_FINAL.csv"


def main() -> None:
    source_dir = Path(kagglehub.dataset_download("cesaranasco/jira-dataset-public"))
    source = source_dir / CSV_NAME
    if not source.is_file():
        found = sorted(p.name for p in source_dir.iterdir())
        sys.exit(f"Unexpected dataset layout (no {CSV_NAME} in {source_dir}); found: {found}")
    DEST.mkdir(parents=True, exist_ok=True)
    destination = DEST / CSV_NAME
    if destination.exists():
        destination.unlink()
    shutil.copyfile(source, destination)
    print(f"Copied {source} -> {destination}")


if __name__ == "__main__":
    main()
