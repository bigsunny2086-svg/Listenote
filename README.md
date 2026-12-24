# Listenote

Listenote is a self-hosted app for practicing English with your own recordings. Select a line in a transcript to play it again, slow it down, and save unfamiliar words with simple English definitions. Each learner can return to their own notes, bookmarks, and playback position.

**Free for personal learning.** Commercial use requires prior written permission. [Read the license](LICENSE) or [request commercial permission](#commercial-use).

## Screenshots

In this sample lesson, the player repeats the highlighted sentence. Select **came into view** to see its meaning and a tip on how the words sound together.

[![Listenote playing The Last Train Through the Alps with a timed transcript and a vocabulary tip](screenshots/study.png)](screenshots/study.png)

| Vocabulary in context | Dictation feedback |
| --- | --- |
| [![The Words tab pairs phrases with simple English definitions and timestamps](screenshots/vocabulary.png)](screenshots/vocabulary.png) | [![Audio-only dictation highlights the missed word “tiny” in the transcript](screenshots/dictation.png)](screenshots/dictation.png) |

| Personal library | Sharing controls |
| --- | --- |
| [![Three lessons with individual progress bars in a learner's library](screenshots/library.png)](screenshots/library.png) | [![An administrator can preview lessons and choose which ones to share with everyone](screenshots/sharing.png)](screenshots/sharing.png) |

## Run locally

Use **Node.js 22 or later**. The web app uses built-in Node.js modules and runs directly from source.

```sh
git clone https://github.com/bigsunny2086-svg/Listenote.git
cd Listenote
node server.mjs
```

1. Open [http://127.0.0.1:3000/](http://127.0.0.1:3000/).
2. Sign in as `admin` with the temporary password from `data/admin-initial-password.txt`. Choose a new password when prompted. Listenote then deletes the temporary file.
3. Import a recording and its English captions, or select one or more `.listenote.zip` lesson packages. A new library starts empty.
4. Select a sentence to replay it. Save a word or write a note, then return to the library to choose another recording.

The server listens on the loopback interface. Stop it with **Ctrl+C**. For background use on Linux with a running systemd user session, see [Local controls](#local-controls).

## Accounts and sharing

- The administrator can create accounts, reset passwords, disable access, and review materials across accounts.
- Each account manages its own uploads. An administrator can make a lesson available to all signed-in learners or withdraw it.
- Shared lessons are read-only for other learners. Notes, saved words, and progress stay with each learner.

Account records and study data live in JSON files alongside media under `data/`. Keep this directory private and back it up before upgrading. Run one server process per data directory.

## Create a lesson

Download the [Listenote Skill](public/downloads/Listenote-Skill.zip) from the sign-in page, or use its [source and preparation guide](skills/listenote/SKILL.md). It creates an English transcript, listening tips, and a glossary for each recording. Review the draft before packaging it.

The preparation tools use FFprobe to inspect media and FFmpeg when conversion is needed. Local speech recognition is optional. It requires Python with `faster-whisper` and a model already on disk. You can import timed captions without speech recognition.

## Configuration

| Environment variable | Purpose |
| --- | --- |
| `LISTENOTE_PORT` | HTTP port. Defaults to `3000`. |
| `LISTENOTE_DATA` | Persistent storage directory. Defaults to `data/` beside the server. |
| `LISTENOTE_PYTHON` | Path to the Python interpreter for optional transcription. |
| `LISTENOTE_MODEL` | Directory containing a local faster-whisper model. |
| `LISTENOTE_TRUST_PROXY` | Leave unset for direct access. Enable only behind a trusted loopback proxy that replaces client-supplied country and IP headers. |

The interface supports English, Simplified Chinese, Traditional Chinese, Japanese, Korean, Spanish, French, Portuguese, and Arabic. Learners can choose a language on the sign-in page. Automatic selection uses an available country hint, then browser preferences, with English as the fallback.

Country lookup tables are optional. To build them locally, obtain the `user-country-ipv4.csv` and `user-country-ipv6.csv` datasets from [ip-location-db](https://github.com/sapics/ip-location-db) under their applicable terms, then run `python3 build-regions.py /path/to/csv-directory`. The app works without these files.

## Local controls

To run the app in the background on Linux, use the optional Bash helper from the project directory. It runs under your own account. Stop any foreground copy first.

```sh
bash listenote.sh start
bash listenote.sh status
bash listenote.sh restart 8080
bash listenote.sh stop
```

The helper uses a transient systemd user service. It keeps the selected port for the current run. Set `LISTENOTE_PORT` to choose a default for future starts. Restarting signs everyone out.

## Development

```sh
node tests/smoke.mjs
python3 build-skill.py
```

The smoke test creates an isolated temporary server and checks the login flow, languages, personal libraries, uploads, and sharing permissions. The Python script rebuilds the downloadable Skill from the files in `skills/listenote/`.

The repository excludes recordings, personal libraries, account credentials, local speech models, and machine-specific connection details.

## License

Listenote is source-available under the [Listenote Personal Learning License](LICENSE). You can study, run, self-host and modify the app and the Skill for your own noncommercial learning. Keep the license and copyright notices with your copies.

### Commercial use

Get written permission before using Listenote commercially, including in paid courses, hosted services supported by fees or ads, or commercial products.

[Request a commercial license](https://github.com/bigsunny2086-svg/Listenote/issues/new?title=Commercial%20license%20request) with a brief description of your intended use. GitHub issues are public, so leave out confidential details. Wait for written approval before starting commercial use.
