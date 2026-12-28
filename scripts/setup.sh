#!/usr/bin/env bash
# Cài lại trên máy mới: giọng đọc offline (khoảng 60MB) và audio cho toàn bộ từ. Cần node 22.13+, python3-venv, ffmpeg.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data/voice
[ -x data/venv/bin/python ] || python3 -m venv data/venv
data/venv/bin/pip install -q piper-tts
V=en_US-hfc_female-medium
for f in $V.onnx $V.onnx.json; do
  [ -s "data/voice/$f" ] || { curl -fL "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/hfc_female/medium/$f" -o "data/voice/$f.part"; mv "data/voice/$f.part" "data/voice/$f"; }
done
npm run content
