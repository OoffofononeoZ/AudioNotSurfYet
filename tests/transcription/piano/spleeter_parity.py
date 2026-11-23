"""Compare exported five-stem logits and the training-time STFT contract to upstream piano PCM."""

import argparse
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
import soundfile as sf


def separate(pcm, sessions):
    window = np.hanning(4097)[:-1].astype(np.float32)
    padded = np.pad(pcm, ((4096, 4096), (0, 0)))
    frames = (len(pcm) + 4096 + 1023) // 1024
    output = np.zeros_like(padded)
    for start in range(0, frames, 512):
        count = min(512, frames - start)
        slices = np.lib.stride_tricks.sliding_window_view(padded[start*1024:], 4096, axis=0)[::1024][:count]
        spectrum = np.fft.rfft(slices * window, axis=-1)[..., :1024]
        magnitude = np.zeros((1, 2, 512, 1024), dtype=np.float32)
        magnitude[0, :, :count] = np.abs(spectrum).transpose(1, 0, 2)
        logits = np.stack([session.run(['y'], {'x': magnitude})[0] for session in sessions])
        exp = np.exp(logits-logits.max(axis=0))
        estimates = (exp / exp.sum(axis=0) * magnitude) ** 2
        mask = (estimates[1] + 2e-11) / (estimates.sum(axis=0) + 1e-10)
        masked = spectrum * mask[0, :, :count].transpose(1, 0, 2)
        waveform = np.fft.irfft(masked, n=4096, axis=-1) * window * (2/3)
        for i in range(count):
            at = (start+i)*1024
            part = output[at:at+4096]
            part += waveform[i].T[:len(part)]
    return output[4096:4096+len(pcm)]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=Path("artifacts/evals/piano"))
    args = parser.parse_args()
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    sessions = [ort.InferenceSession(str(args.root/"tools/spleeter-onnx"/f"spleeter-5stem-{stem}-logits-fp16.onnx"),
                                     opts, providers=["CPUExecutionProvider"])
                for stem in ["vocals", "piano", "drums", "bass", "other"]]
    manifest = json.loads((args.root/"corpus/manifest.json").read_text(encoding="utf-8"))
    rows = []
    for song in manifest["songs"]:
        mix, rate = sf.read(args.root/"corpus"/song["split"]/song["song"]/"mix.wav", dtype="float32")
        reference, _ = sf.read(args.root/"spleeter"/song["song"]/"piano.wav", dtype="float32")
        actual = separate(mix, sessions)
        difference = actual-reference
        rows.append(dict(song=song["song"], maxAbs=float(abs(difference).max()), referencePeak=float(abs(reference).max()),
                         relativeRms=float(np.linalg.norm(difference)/np.linalg.norm(reference))))
        print(rows[-1], flush=True)
    (args.root/"spleeter-onnx-parity.json").write_text(json.dumps(rows,indent=2),encoding="utf-8")
