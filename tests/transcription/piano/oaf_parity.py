"""Check both recurrent stages, chunk boundaries and decoded MIDI events against Magenta.js."""
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort

from convert_oaf import convert


def notes(onsets, frames, duration):
    events = []
    for i in range(88):
        start = None
        was_on = False
        for t in range(len(onsets)+1):
            onset = t < len(onsets) and onsets[t,i] > 0.5
            active = onset or (t < len(frames) and frames[t,i] > 0.5)
            if start is not None and (not active or (onset and not was_on)):
                events.append([i+21,start*.032,min(t*.032,duration)])
                start = None
            if onset and start is None:
                start = t
            was_on = onset
    return sorted(events)


root = Path("artifacts/evals/piano")
checkpoint = root/"tools/magenta"
folder = root/"tools/oaf-onnx"
folder.mkdir(exist_ok=True)
manifest = json.loads((checkpoint/"weights_manifest.json").read_text(encoding="utf-8"))
graph = folder/"piano.onnx"
graph.write_bytes(convert(manifest).SerializeToString())
with (folder/"weights.bin").open("wb") as handle:
    for group in manifest:
        for part in group["paths"]:
            handle.write((checkpoint/part).read_bytes())
ref = json.loads((root/"oaf-original-reference.json").read_text(encoding="utf-8"))
mel = np.asarray(ref["mel"], dtype=np.float32)
opts = ort.SessionOptions()
opts.intra_op_num_threads = 4
session = ort.InferenceSession(str(graph),opts,providers=["CPUExecutionProvider"])
rows = []
for chunk in [64, 250]:
    states = {name:np.zeros((1,1,384),np.float32) for name in ["onsets_h","onsets_c","frame_h","frame_c"]}
    onset_chunks, frame_chunks = [], []
    for at in range(0,len(mel),chunk):
        left = max(0,at-3)
        end = min(len(mel),at+chunk)
        inputs = dict(mel=mel[None,left:end+3], first=np.asarray([at-left],dtype=np.int64),
                      last=np.asarray([end-left],dtype=np.int64), **states)
        onset, frame, *new_states = session.run(None,inputs)
        onset_chunks.append(onset)
        frame_chunks.append(frame)
        states = dict(zip(states,new_states))
    onsets, frames = np.concatenate(onset_chunks), np.concatenate(frame_chunks)
    row = {"chunk":chunk,"frames":len(mel)}
    for name,actual in [("onsets",onsets),("frames",frames)]:
        expected = np.asarray(ref[name]).reshape(actual.shape)
        error = abs(expected-actual)
        row[name+"MaxAbs"] = float(error.max())
        row[name+"MeanAbs"] = float(error.mean())
        row[name+"ThresholdDifferences"] = int(np.count_nonzero((actual>.5)!=(expected>.5)))
    row["identicalNotes"] = notes(onsets,frames,len(mel)*.032)==sorted(ref["notes"])
    rows.append(row)
    print(row, flush=True)
(root/"oaf-onnx-parity.json").write_text(json.dumps(rows,indent=2),encoding="utf-8")
if not all(r["identicalNotes"] for r in rows):
    raise RuntimeError("ONNX decoding differs from the original")
