"""Rebuild the English Skill download from an explicit set of source files."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
FILES = (
    "LICENSE", "SKILL.md", "agents/openai.yaml", "scripts/lesson.mjs",
    "scripts/prepare.mjs", "scripts/importer.mjs", "scripts/transcribe.py",
)


def main():
    target = ROOT / "public" / "downloads" / "Listenote-Skill.zip"
    target.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(target, "w") as archive:
        for name in FILES:
            source = ROOT / name if name == "LICENSE" else ROOT / "skills" / "listenote" / name
            entry = ZipInfo("listenote/" + name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, source.read_text(encoding="utf-8").encode(), ZIP_DEFLATED)
    print(f"Packed {len(FILES)} files into {target.name}")


if __name__ == "__main__":
    main()
