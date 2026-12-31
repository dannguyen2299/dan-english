#!/usr/bin/env bash
# Cài lại trên máy mới: giọng đọc offline (khoảng 60MB), phần nghe câu (khoảng 460MB) và audio cho toàn bộ từ. Cần node 22.13+, python3-venv, ffmpeg.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data/voice
[ -x data/venv/bin/python ] || python3 -m venv data/venv
data/venv/bin/pip install -q piper-tts faster-whisper
V=en_US-hfc_female-medium
for f in $V.onnx $V.onnx.json; do
  [ -s "data/voice/$f" ] || { curl -fL "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/hfc_female/medium/$f" -o "data/voice/$f.part"; mv "data/voice/$f.part" "data/voice/$f"; }
done
[ -s data/whisper/small.en/model.bin ] || data/venv/bin/python -c "from faster_whisper import download_model; download_model('small.en', output_dir='data/whisper/small.en')"
npm run content
