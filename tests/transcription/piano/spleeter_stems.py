"""Local five-stem experiment. Reads the pinned Deezer checkpoint, emits only piano."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import time

import soundfile as sf


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--corpus", type=Path, required=True)
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    os.environ["MODEL_PATH"] = str(args.models.resolve())
    os.environ.setdefault("TF_NUM_INTRAOP_THREADS", "4")
    os.environ.setdefault("TF_NUM_INTEROP_THREADS", "2")
    from spleeter.separator import Separator

    model = Separator("spleeter:5stems", multiprocess=False)
    manifest = json.loads((args.corpus / "manifest.json").read_text(encoding="utf-8"))
    for song in manifest["songs"]:
        path = args.corpus / song["split"] / song["song"] / "mix.wav"
        if hashlib.sha256(path.read_bytes()).hexdigest() != song["files"]["mix.wav"]:
            raise ValueError("Input mixture identity mismatch")
        pcm, rate = sf.read(path, dtype="float32", always_2d=True)
        if rate != 44100 or pcm.shape[1] != 2:
            raise ValueError("Expected stereo 44.1 kHz mixture")
        started = time.monotonic()
        stem = model.separate(pcm)["piano"]
        if stem.shape != pcm.shape:
            raise ValueError("Unexpected stem shape")
        directory = args.out / song["song"]
        directory.mkdir(parents=True, exist_ok=True)
        sf.write(directory / "piano.wav", stem, rate, subtype="FLOAT")
        report = dict(seconds=time.monotonic()-started, mixSha256=song["files"]["mix.wav"],
                      source="Deezer Spleeter v1.4.0 five-stem checkpoint", backend="TensorFlow CPU")
        (directory / "identity.json").write_text(json.dumps(report), encoding="utf-8")
        print(song["song"], flush=True)


if __name__ == "__main__":
    main()
