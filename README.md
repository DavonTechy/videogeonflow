# VideoGenFlow 🎬

> **Fully local, GPU-powered automated video generation pipeline.**  
> Turns a JSON prompt file into a polished, platform-ready short-form video — no cloud APIs required.

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178c6?logo=typescript)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GPU: CUDA](https://img.shields.io/badge/GPU-CUDA%20required-76b900?logo=nvidia)](https://developer.nvidia.com/cuda-toolkit)

---

## ✨ What It Does

VideoGenFlow is a modular pipeline that chains together:

| Step | Tool | What happens |
|------|------|-------------|
| 1 | **ComfyUI** | Generates AI images from your prompts (SD 1.5 / SDXL) |
| 2 | **Piper TTS** | Synthesizes voice narration locally, in English or Spanish |
| 3 | **FFmpeg** | Assembles clips with Ken Burns zoom, crossfade transitions, subtitles, and optional background music |
| 4 | **Exporter** | Re-encodes for TikTok, Instagram Reels, and YouTube Shorts |

**All processing is 100% local — no OpenAI, no ElevenLabs, no cloud fees.**

---

## 🎯 Key Features

- 🖼️ **AI Image Generation** — ComfyUI + Stable Diffusion (SD 1.5 / SDXL)
- 🎙️ **Local TTS** — Piper TTS, multi-language (English + Spanish included)
- 🎬 **Professional Video Assembly** — Ken Burns effect, crossfade transitions, styled subtitles
- 📱 **Platform Optimized** — TikTok, Instagram Reels, YouTube Shorts (9:16 vertical)
- ⚡ **GPU Optimized** — FP16, xformers, VRAM monitoring, batch processing
- 🔄 **Multiple Ingestion Modes** — CLI, HTTP webhook, or drop-a-file watcher
- 🛡️ **Robust Pipeline** — Typed job queue, retry logic, crash recovery, progress tracking
- 🔒 **Privacy First** — All models and compute stay on your machine

---

## 🗂️ Architecture

```
videogeonflow/
├── src/
│   ├── config/              # Configuration loader (YAML + env)
│   │   ├── config-manager.ts
│   │   └── default.yaml     # All tuneable defaults
│   ├── core/                # Pipeline engine
│   │   ├── pipeline.ts      # Stage orchestrator with retry + timeout
│   │   ├── job-queue.ts     # Persistent job queue (JSON-backed)
│   │   ├── job-context.ts   # Type-safe inter-stage artifact store
│   │   ├── vram-monitor.ts  # nvidia-smi integration
│   │   ├── logger.ts        # Winston logger (console + rotating files)
│   │   ├── env-validator.ts # Startup validation
│   │   └── types.ts         # Zod schemas + TypeScript types
│   ├── ingestion/           # Input modes
│   │   ├── json-reader.ts   # Read prompt JSON files
│   │   ├── webhook-server.ts# Express REST API + rate limiting
│   │   └── watcher.ts       # chokidar file-drop mode
│   ├── generators/
│   │   ├── image/           # ComfyUI client, workflow builder, batch processor
│   │   └── voice/           # Piper TTS wrapper, audio duration sync
│   ├── assembler/           # FFmpeg wrapper
│   │   ├── video-assembler.ts
│   │   ├── ken-burns.ts
│   │   └── subtitles.ts
│   ├── export/              # Platform encoders
│   │   └── platform-exporter.ts
│   ├── stages/              # Pipeline stage implementations
│   │   └── index.ts
│   ├── index.ts             # Main entry (server + watcher mode)
│   └── cli.ts               # CLI interface
├── workflows/               # ComfyUI workflow JSON templates
├── prompts/                 # Input JSON files (git-ignored)
├── assets/                  # Background music, fonts
├── output/                  # Generated videos (git-ignored)
└── scripts/
    └── setup.ts             # Downloads Piper binary + models
```

---

## 🚀 Quick Start

### 1. Prerequisites

| Requirement | Notes |
|-------------|-------|
| **Node.js 18+** | [nodejs.org](https://nodejs.org) |
| **NVIDIA GPU + CUDA** | RTX series recommended |
| **ComfyUI** | Running locally at `http://127.0.0.1:8188` |
| **FFmpeg** | On your system PATH or set `FFMPEG_PATH` in `.env` |

### 2. Install

```bash
git clone https://github.com/YOUR_USERNAME/videogeonflow.git
cd videogeonflow
npm install
```

### 3. Configure

```bash
cp .env.example .env
# Edit .env with your paths and settings
```

### 4. Download Piper TTS

```bash
npm run setup
```

This downloads the Piper binary and two voice models (~150 MB total).

### 5. Generate Your First Video

Create `prompts/hello-world.json`:

```json
{
  "project": "hello-world",
  "language": "en",
  "scenes": [
    {
      "prompt": "cinematic aerial view of a futuristic city at sunset, golden hour, 8k",
      "negative_prompt": "blurry, low quality, distorted",
      "voice_text": "Welcome to the future. A world built on innovation.",
      "duration": 5
    },
    {
      "prompt": "close up of glowing neon signs reflected in rain puddles, cyberpunk",
      "negative_prompt": "blurry, low quality",
      "voice_text": "Where every corner tells a story.",
      "duration": 4
    }
  ]
}
```

```bash
npm run generate -- --input prompts/hello-world.json
```

Output: `output/hello-world/{date}/{job-id}/final/video.mp4`

---

## 📖 Usage

### CLI Mode

```bash
# Generate video from a prompt file
npm run generate -- --input prompts/my-video.json

# Check status of a running or completed job
npm run generate -- --status <job-id>

# List all jobs
npm run generate -- --list
```

### Server Mode (Webhook + File Watcher)

```bash
npm run server
```

**Via HTTP:**
```bash
curl -X POST http://localhost:3000/api/generate \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-webhook-api-key" \
  -d @prompts/my-video.json
```

**Via file drop:** Place any `.json` file in the `prompts/` directory — it's auto-detected and queued.

**Status API:**
```bash
curl http://localhost:3000/api/status/<job-id> -H "X-API-Key: your-key"
curl http://localhost:3000/api/jobs -H "X-API-Key: your-key"
curl http://localhost:3000/health
```

---

## ⚙️ Configuration

Edit `src/config/default.yaml` to tune:

```yaml
gpu:
  batch_size: 4          # Lower if you get VRAM OOM errors
  precision: fp16        # fp16 for speed, fp32 for compatibility

comfyui:
  checkpoint: dreamshaper_8.safetensors  # Your loaded model
  steps: 25              # More steps = better quality + slower
  resolution:
    width: 768
    height: 768

video:
  fps: 30
  resolution:
    width: 1080
    height: 1920         # 9:16 vertical for TikTok/Reels/Shorts
  ken_burns:
    zoom_range: [1.0, 1.15]
  subtitles:
    enabled: true
    font_size: 48
```

---

## 🔧 Troubleshooting

| Problem | Fix |
|---------|-----|
| `Cannot connect to ComfyUI` | Start ComfyUI: `python main.py` in ComfyUI directory |
| `VRAM out of memory` | Lower `gpu.batch_size` in `default.yaml`, or switch from SDXL to SD 1.5 |
| `Piper TTS not found` | Run `npm run setup` to download the binary |
| `FFmpeg not found` | Install FFmpeg and add to PATH, or set `FFMPEG_PATH=` in `.env` |
| Job stuck `running` after crash | Restart the app — running jobs are automatically re-queued |

---

## 🤝 Contributing

Pull requests welcome! Please open an issue first for major changes.

1. Fork the repository
2. Create your branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m 'feat: add my feature'`
4. Push: `git push origin feature/my-feature`
5. Open a Pull Request

---

## 📄 License

MIT — see [LICENSE](LICENSE) for details.
