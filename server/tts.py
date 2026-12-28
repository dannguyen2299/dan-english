"""Đọc từng dòng JSON {"id","text","out"} từ stdin, tạo file mp3, trả về {"id","ok"}. Nạp giọng một lần rồi giữ trong RAM."""
import json, os, subprocess, sys, wave
from piper_tts import PiperVoice, SynthesisConfig

voice = PiperVoice.load(sys.argv[1])
for line in sys.stdin:
    job = json.loads(line)
    tmp = f"{job['out']}.{os.getpid()}"
    try:
        text = job["text"]
        # Từ đơn đọc chậm hơn một chút; dấu chấm giúp giọng xuống tự nhiên.
        single = text.startswith("[[") or len(text.split()) <= 2
        if text[-1] not in ".?!":
            text += "."
        with wave.open(tmp + ".wav", "wb") as f:
            voice.synthesize_wav(text, f, syn_config=SynthesisConfig(length_scale=1.2 if single else 1.08))
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp + ".wav", "-ac", "1", "-b:a", "48k", "-f", "mp3", tmp + ".mp3"],
                       check=True, stdin=subprocess.DEVNULL)
        os.replace(tmp + ".mp3", job["out"])
        ok = True
    except Exception as e:
        print(e, file=sys.stderr)
        ok = False
    finally:
        if os.path.exists(tmp + ".wav"):
            os.remove(tmp + ".wav")
    print(json.dumps({"id": job["id"], "ok": ok}), flush=True)
