# 🚀 Quick Start Guide — VideoGenFlow

## Prerequisites Checklist

Before running VideoGenFlow, ensure you have:

- [x] **Node.js 18+** installed
- [x] **npm dependencies** installed (`npm install` ✅ completed)
- [ ] **ComfyUI** running at `http://127.0.0.1:8188`
- [ ] **FFmpeg** installed and on PATH
- [ ] **Piper TTS** downloaded (run `npm run setup`)

---

## Step-by-Step Setup

### 1. Download Piper TTS and Voice Models

```bash
npm run setup
```

This downloads:
- Piper TTS binary for Windows
- English voice model (`en_US-lessac-medium`)
- Spanish voice model (`es_ES-sharvard-medium`)

### 2. Install and Start ComfyUI

```bash
# Clone ComfyUI
git clone https://github.com/comfyanonymous/ComfyUI.git
cd ComfyUI

# Install dependencies
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu121
pip install -r requirements.txt

# Download a checkpoint (e.g., DreamShaper 8)
# Place .safetensors file in: ComfyUI/models/checkpoints/

# Start ComfyUI
python main.py
```

Verify it's running at: http://127.0.0.1:8188

### 3. Install FFmpeg

Download from: https://ffmpeg.org/download.html

Add to PATH and verify:
```bash
ffmpeg -version
```

### 4. Configure VideoGenFlow

Edit `.env` if needed (created automatically by setup script):
```env
COMFYUI_URL=http://127.0.0.1:8188
PIPER_PATH=./bin/piper/piper.exe
WEBHOOK_PORT=3000
VRAM_LIMIT_MB=15000
```

Edit `src/config/default.yaml` to customize:
- GPU batch size
- ComfyUI checkpoint name
- Video resolution and FPS
- Ken Burns effect parameters
- Subtitle styling

---

## Usage

### Generate a Video (CLI Mode)

```bash
npm run generate -- --input prompts/example.json
```

This will:
1. Generate 3 images using ComfyUI
2. Synthesize voice for each scene
3. Assemble video with Ken Burns effects and subtitles
4. Export to `output/example-video/{date}/{job-id}/final/video.mp4`

### Start Server Mode (Webhook + File Watcher)

```bash
npm run server
```

Then either:
- **Drop JSON files** into `prompts/` directory (auto-processed)
- **POST to webhook**: `http://localhost:3000/api/generate`

### Check Job Status

```bash
npm run generate -- --status <job-id>
```

### List All Jobs

```bash
npm run generate -- --list
```

---

## Creating Custom Prompts

Create a JSON file in `prompts/` directory:

```json
{
  "project": "my-video",
  "language": "en",
  "scenes": [
    {
      "prompt": "your image prompt here",
      "negative_prompt": "blurry, low quality",
      "voice_text": "Your narration text here.",
      "duration": 5
    }
  ]
}
```

**Tips:**
- Use detailed, descriptive prompts for better image quality
- Keep voice_text concise (5-10 seconds per scene)
- Add 3-5 scenes for a 15-30 second video

---

## Expected Output

Final video will be:
- **Resolution**: 1080×1920 (vertical 9:16)
- **Format**: MP4 (H.264, 8 Mbps)
- **Features**:
  - Ken Burns slow zoom effect on images
  - Voice narration synced to scenes
  - Styled subtitles at bottom
  - Optional background music

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| ComfyUI connection error | Ensure ComfyUI is running: `python main.py` |
| VRAM out of memory | Lower `gpu.batch_size` in `default.yaml` |
| Piper TTS not found | Run `npm run setup` |
| FFmpeg not found | Install FFmpeg and add to PATH |

---

## Next Steps

1. **Run setup**: `npm run setup`
2. **Start ComfyUI**: Ensure it's running
3. **Test generation**: `npm run generate -- --input prompts/example.json`
4. **Check output**: `output/example-video/{date}/{job-id}/final/video.mp4`

**You're ready to generate professional vertical videos automatically!** 🎬
