"""Render paired piano mixtures and MIDI truth with FluidSynth and pretty_midi."""

import argparse
import hashlib
import json
from pathlib import Path
import random
import subprocess

import numpy as np
import pretty_midi as midi
import soundfile as sf


RATE = 44100
BACH_SHA = "874e07d0479542971bfceaf420d6117da8d602d89d26eea4610e7dd1ef58bf26"
BACH_URL = "https://www.mutopiaproject.org/ftp/BachJS/BWV846/wtk1-prelude1/wtk1-prelude1.mid"
# Each composition belongs to exactly one split, including its stems.
SPLITS = {"dev": [13, 31, 52, 79], "test": [103, 137, 162, 203, 269, 300]}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def composition(seed, index):
    rng = random.Random(seed)
    root = rng.randrange(48, 60)
    beat = rng.choice([0.32, 0.36, 0.43, 0.47])
    piano = midi.Instrument(index % 2, name="Acoustic piano")
    guitar = midi.Instrument(25, name="Picked guitar")
    synth = midi.Instrument(81, name="Synth")
    electric = midi.Instrument(4, name="Electric piano")
    for bar in range(4):
        chord = root + rng.choice([0, 2, 5, 7])
        start = 0.35 + bar * 4 * beat
        for offset in (0, 4, 7):
            piano.notes.append(midi.Note(rng.randrange(40, 90), chord + offset, start, start + 1.5 * beat))
        for step in range(3):
            at = start + (2 + step * 0.5) * beat
            piano.notes.append(midi.Note(50 + rng.randrange(35), chord + 12, at, at + 0.32 * beat))
        if bar == 1:
            for time, value in [(start, 127), (start + 1.9 * beat, 0)]:
                piano.control_changes.append(midi.ControlChange(64, value, time))
        if bar > 0:
            guitar.notes.append(midi.Note(88, chord, start, start + 2 * beat))
            synth.notes.append(midi.Note(70, chord - 12, start + beat, start + 3 * beat))
    # Isolated negative passages follow piano release, with a gap between timbres.
    for step in range(4):
        at = 9.5 + 0.48 * step
        guitar.notes.append(midi.Note(82, root + 2 * step, at, at + 0.22))
        synth.notes.append(midi.Note(72, root + 12, at, at + 0.38))
        electric.notes.append(midi.Note(86, root + 7 + step, at + 3, at + 3.28))
    return piano, [guitar, synth, electric], 15.5, [[9.3, 12.0]], [[12.35, 15.5]]


def bach(path, full=False):
    if digest(path) != BACH_SHA:
        raise ValueError("Public MIDI identity mismatch")
    score = midi.PrettyMIDI(str(path))
    piano = midi.Instrument(0, name="Acoustic grand")
    for track in score.instruments:
        piano.notes.extend(note for note in track.notes if full or note.end < 18)
    return piano, [], (score.get_end_time()+1 if full else 19), [], []


def render(tracks, name, frames, args):
    sequence = midi.PrettyMIDI(resolution=960)
    sequence.instruments.extend(tracks)
    score = name.with_suffix(".mid")
    sequence.write(str(score))
    # Re-read the emitted MIDI so the truth reflects tick quantization.
    rendered_score = midi.PrettyMIDI(str(score))
    wav = name.with_suffix(".wav")
    subprocess.run([str(args.fluidsynth), "-ni", "-R", "0", "-C", "0", "-g", "0.6",
                    "-r", str(RATE), "-F", str(wav), str(args.bank), str(score)], check=True,
                   stdout=subprocess.DEVNULL)
    pcm, rate = sf.read(wav, dtype="float32", always_2d=True)
    if rate != RATE or not np.any(pcm) or np.max(np.abs(pcm)) >= 1:
        raise ValueError(f"Invalid render: {wav}")
    pcm = np.pad(pcm[:frames], ((0, max(0, frames - len(pcm))), (0, 0)))
    sf.write(wav, pcm, RATE, subtype="PCM_16")
    return rendered_score


def write_song(args, name, split, material):
    piano, backing, duration, negatives, electric = material
    directory = args.out / split / name
    directory.mkdir(parents=True, exist_ok=True)
    render([piano, *backing], directory / "mix", round(duration * RATE), args)
    score = render([piano], directory / "piano", round(duration * RATE), args)
    track = score.instruments[0]
    truth = []
    for note in sorted(track.notes, key=lambda value: (value.start, value.pitch)):
        pedal = [cc for cc in track.control_changes if cc.number == 64]
        pressed = [cc for cc in pedal if cc.time <= note.end]
        release = note.end
        if pressed and pressed[-1].value >= 64:
            release = next((cc.time for cc in pedal if cc.time > note.end and cc.value < 64), duration)
        truth.append(dict(pitch=note.pitch, startSeconds=note.start, keyEndSeconds=note.end, endSeconds=release))
    return dict(song=name, split=split, duration=duration, notes=truth, negativeRanges=negatives,
                electricRanges=electric, files={p.name: digest(p) for p in sorted(directory.iterdir())
                                                if p.name in {"mix.wav", "mix.mid", "piano.wav", "piano.mid"}})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--fluidsynth", type=Path, required=True)
    parser.add_argument("--bank", type=Path, required=True)
    parser.add_argument("--bach", type=Path, required=True)
    parser.add_argument("--performance-only",action="store_true",
                        help="Render full BWV 846 in a separate corpus, outside selection scores.")
    args = parser.parse_args()
    if args.performance_only:
        songs=[write_song(args,"bach-bwv846-full","performance",bach(args.bach,full=True))]
    else:
        songs = [write_song(args, f"ensemble-{seed}", split, composition(seed, index))
                 for split, seeds in SPLITS.items() for index, seed in enumerate(seeds)]
        songs.append(write_song(args, "bach-bwv846", "test", bach(args.bach)))
    data = dict(sampleRate=RATE, bankSha256=digest(args.bank), publicMidi=dict(url=BACH_URL, sha256=BACH_SHA,
                credit="BWV 846, J. S. Bach; Mutopia edition by Tobias Erbsland, public domain"), songs=songs)
    (args.out / "manifest.json").write_text(json.dumps(data, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
