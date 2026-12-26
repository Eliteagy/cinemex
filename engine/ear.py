"""Cinemex: G1's ear. Stays open and turns short pieces of speech into text on this PC (faster-whisper).

Usage: python -E -P engine/ear.py
stdin:  one JSON line {"id": 1, "mode": "wake"|"command", "bytes": N}, then N bytes of 16 kHz mono int16 PCM.
stdout: {"ready": true, "model": "small"} once, then one line per piece: {"id": 1, "text": "...", "sure": true}.
"wake" uses a small model on the CPU; "command" uses the best model on this PC (GPU when it works), which
is dropped again after a few minutes without commands. Nothing is downloaded and nothing leaves the PC.
"""
import json
import os
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from transcribe import CANDIDATES, cached  # noqa: E402  (also adds the CUDA folders to the PATH)

import numpy as np  # noqa: E402
from faster_whisper import WhisperModel  # noqa: E402

WAKE = ["models--Systran--faster-whisper-small", "models--Systran--faster-whisper-base", "models--Systran--faster-whisper-medium"]
PROMPT = {"wake": "Vocabulário: Cinemex, G1, ativar.", "command": "Pedido a um editor de vídeo, em português de Portugal: corta aqui, põe legendas, sobe a música, timeline, clip, zoom."}
KEEP = 180  # seconds the big model stays in memory after the last command


def say(o):
    sys.stdout.buffer.write((json.dumps(o, ensure_ascii=False) + "\n").encode("utf-8"))
    sys.stdout.buffer.flush()


def first(names):
    return next((p for p in map(cached, names) if p), None)


def load_big(small):
    path = first(CANDIDATES)
    if not path:
        return small
    try:
        m = WhisperModel(path, device="cuda", compute_type="int8_float16")
        m.transcribe(np.zeros(8000, np.float32), language="pt")  # CUDA problems only show here
        return m
    except Exception:
        return small  # a large model on the CPU would be too slow for talking


def text_of(model, pcm, mode):
    segments, _ = model.transcribe(pcm, language="pt", beam_size=1 if mode == "wake" else 5, initial_prompt=PROMPT[mode],
                                   condition_on_previous_text=False, vad_filter=True, without_timestamps=True)
    segs = list(segments)
    text = " ".join(s.text.strip() for s in segs).strip()
    # Whisper repeats its prompt when there is only noise: those pieces have a low confidence.
    sure = bool(segs) and all(s.no_speech_prob < 0.6 and s.avg_logprob > -1.0 for s in segs)
    return text, sure


def main():
    path = first(WAKE)
    if not path:
        say({"error": "no-model"})
        return
    small = WhisperModel(path, device="cpu", compute_type="int8", cpu_threads=2)
    state = {"big": None, "used": 0.0}
    lock = threading.Lock()

    def sweep():
        while True:
            time.sleep(20)
            with lock:
                if state["big"] is not None and time.time() - state["used"] > KEEP:
                    state["big"] = None

    threading.Thread(target=sweep, daemon=True).start()
    say({"ready": True, "model": path.split("faster-whisper-")[-1].split(os.sep)[0]})
    inp = sys.stdin.buffer
    while True:
        line = inp.readline()
        if not line:
            return
        head = json.loads(line)
        raw = inp.read(int(head["bytes"]))
        try:
            pcm = np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0
            mode = "command" if head.get("mode") == "command" else "wake"
            with lock:
                if mode == "command":
                    state["used"] = time.time()
                    if state["big"] is None:
                        state["big"] = load_big(small)
                text, sure = text_of(state["big"] if mode == "command" else small, pcm, mode)
                state["used"] = time.time()
            say({"id": head["id"], "text": text, "sure": sure})
        except Exception as e:  # one bad piece must not close the ear
            say({"id": head["id"], "error": str(e)[:300]})


if __name__ == "__main__":
    main()
