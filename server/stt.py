"""Đọc từng dòng JSON {"id","file"} từ stdin, chép lời đọc tiếng Anh, trả về {"id","ok","text"}. Nạp model một lần rồi giữ trong RAM."""
import json, sys
from faster_whisper import WhisperModel

model = WhisperModel(sys.argv[1], device="cpu", compute_type="int8", cpu_threads=4)
for line in sys.stdin:
    job = json.loads(line)
    out = {"id": job["id"], "ok": False, "text": ""}
    try:
        # Không gợi ý câu gốc cho model, nếu không nó sẽ "nghe" ra câu đúng dù người học đọc sai.
        parts, _ = model.transcribe(job["file"], language="en", beam_size=5, temperature=0, vad_filter=True, condition_on_previous_text=False)
        out.update(ok=True, text=" ".join(p.text.strip() for p in parts))
    except Exception as e:
        print(e, file=sys.stderr)
    print(json.dumps(out), flush=True)
