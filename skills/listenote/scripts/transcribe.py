"""Offline English transcription for Listenote (faster-whisper, CPU)."""
import json
import os
from pathlib import Path
import re
import sys

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1",
                  HF_HUB_DISABLE_TELEMETRY="1", TOKENIZERS_PARALLELISM="false")


def model_dir():
    explicit = os.environ.get("LISTENOTE_MODEL", "").strip()
    if explicit:
        candidates = [Path(explicit).expanduser()]
    else:
        home = Path.home() / ".cache" / "huggingface"
        hub = Path(os.environ.get("HF_HUB_CACHE", Path(os.environ.get("HF_HOME", home)) / "hub"))
        repo = hub / "models--mobiuslabsgmbh--faster-whisper-large-v3-turbo"
        candidates = sorted((repo / "snapshots").glob("*"), reverse=True)
    for path in candidates:
        if all((path / name).is_file() for name in ("model.bin", "config.json", "tokenizer.json")):
            return path.resolve()
    raise FileNotFoundError("Set LISTENOTE_MODEL to a local directory containing a complete faster-whisper model.")


def progress(percent):
    print("PROGRESS", int(percent), file=sys.stderr, flush=True)


def study_lines(words, duration):
    """Join decoder fragments, then split by punctuation, pauses and phrase length."""
    groups, group = [], []
    for n, word in enumerate(words):
        group.append(word)
        if n == len(words) - 1:
            break
        nxt = words[n + 1]
        elapsed = word.end - group[0].start
        pause = nxt.start - word.end
        terminal = re.search(r'[.!?…]["”’\')]*$', word.word)
        clause = re.search(r'[,;:—]["”’\')]*$', word.word)
        link = nxt.word.strip().lower()
        closing = any(re.search(r'[.!?…]["”’\')]*$', w.word)
                      for w in words[n + 1:n + 4])
        if (pause > 0.85 or (terminal and elapsed >= 1.4)
                or (not closing and (
                    (elapsed >= 3.2 and (clause or pause >= .26))
                    or (elapsed >= 3.7 and link in {"that", "which", "when", "where", "but", "because"})
                    or (elapsed >= 5.5 and link in {"and", "or", "so", "if"})
                    or elapsed >= 8 or len(group) >= 24))):
            groups.append(group)
            group = []
    if group:
        if (groups and group[-1].end - group[0].start < 1.2
                and group[0].start - groups[-1][-1].end < .6):
            groups[-1].extend(group)
        else:
            groups.append(group)

    lines = []
    for n, group in enumerate(groups):
        start, end = group[0].start, group[-1].end
        # Leave short breathing room around each phrase while keeping adjacent cues disjoint.
        left = groups[n-1][-1].end if n else 0
        right = groups[n+1][0].start if n+1 < len(groups) else duration
        start = max(0, start - .14, min(start, (left + start) / 2))
        end = min(duration, end + .18, max(end, (end + right) / 2))
        if lines:
            start = max(start, lines[-1]["end"])
        start, end = round(start, 3), round(end, 3)
        text = " ".join("".join(w.word for w in group).split())
        if not text:
            continue
        if end <= start and lines:
            lines[-1]["text"] += " " + text
        elif end > start:
            lines.append({"start": start, "end": end, "text": text})
    return lines


def transcribe(media):
    if not media.is_file():
        raise FileNotFoundError("Could not find the audio or video file.")
    model_path = model_dir()
    progress(2)
    from faster_whisper import WhisperModel
    threads = min(8, max(1, (os.cpu_count() or 4) // 2))
    progress(5)
    model = WhisperModel(str(model_path), device="cpu", cpu_threads=threads,
                         compute_type="int8", num_workers=1, local_files_only=True)
    progress(12)
    with media.open("rb") as fp:
        segments, info = model.transcribe(
            fp, language="en", beam_size=3, temperature=0.0, word_timestamps=True,
            condition_on_previous_text=False, vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 850, "speech_pad_ms": 350},
        )
        progress(16)
        words = []
        last = 16
        for segment in segments:
            words.extend(w for w in segment.words or [] if w.word.strip())
            pct = min(99, int(16 + 83 * segment.end / max(.01, info.duration)))
            if pct > last:
                progress(pct)
                last = pct
    lines = study_lines(words, info.duration)
    if not lines:
        raise ValueError("No English speech was detected. Check the audio track or provide captions.")
    return lines


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    try:
        result = transcribe(Path(sys.argv[1]))
        print(json.dumps({"lines": result}, ensure_ascii=False, allow_nan=False), flush=True)
        progress(100)
    except Exception as exc:
        print(f"ERROR {exc}", file=sys.stderr)
        sys.exit(1)
