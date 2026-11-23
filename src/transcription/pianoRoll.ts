import type { OrtModule } from '../processing/runtime';
import { checkCancelled } from '../processing/modelManifest';
import type { ModelSession } from './modelSession';
import type { PitchNote } from './pitchNotes';

// Magenta Onsets and Frames uses a 512-sample hop at 16 kHz. Convolution needs
// three context frames on each side; recurrent state crosses chunks exactly once.
const hopSeconds = 0.032;
const stateNames = ['onsets_h', 'onsets_c', 'frame_h', 'frame_c'] as const;
export async function transcribePianoRoll(
    ort: OrtModule,
    session: ModelSession,
    frameCount: number,
    duration: number,
    readMel: (start: number, count: number) => Promise<Float32Array<ArrayBuffer>>,
    signal: AbortSignal,
    progress: (frames: number) => void,
    observe?: (onsets: Float32Array, frames: Float32Array) => void,
): Promise<PitchNote[]> {
    const starts = new Int32Array(88).fill(-1),
        previous = new Uint8Array(88);
    const notes: PitchNote[] = [];
    const states = stateNames.map(() => new Float32Array(384));
    function end(p: number, frame: number) {
        const startSeconds = starts[p]! * hopSeconds,
            endSeconds = Math.min(duration, frame * hopSeconds);
        if (endSeconds > startSeconds)
            notes.push({ pitch: p + 21, startSeconds, endSeconds, strength: 1, onsetStrength: 1 });
        starts[p] = -1;
    }
    for (let at = 0; at < frameCount; at += 64) {
        checkCancelled(signal);
        const first = Math.max(0, at - 3),
            stop = Math.min(frameCount, at + 64),
            last = Math.min(frameCount, stop + 3);
        const mel = await readMel(first, last - first);
        checkCancelled(signal);
        const feeds: Record<string, InstanceType<OrtModule['Tensor']>> = {};
        let outputs: Awaited<ReturnType<ModelSession['run']>> | undefined;
        try {
            feeds.mel = new ort.Tensor('float32', mel, [1, last - first, 229]);
            feeds.first = new ort.Tensor('int64', BigInt64Array.of(BigInt(at - first)), [1]);
            feeds.last = new ort.Tensor('int64', BigInt64Array.of(BigInt(stop - first)), [1]);
            stateNames.forEach((name, i) => {
                feeds[name] = new ort.Tensor('float32', states[i]!, [1, 1, 384]);
            });
            outputs = await session.run(feeds);
            checkCancelled(signal);
            const onset = outputs.onset_probs!.data as Float32Array,
                frame = outputs.frame_probs!.data as Float32Array;
            if (
                onset.length !== (stop - at) * 88 ||
                frame.length !== onset.length ||
                !onset.every(Number.isFinite) ||
                !frame.every(Number.isFinite)
            )
                throw Error('Invalid piano probabilities');
            observe?.(onset, frame);
            for (let i = 0; i < onset.length; i++) {
                const p = i % 88,
                    t = at + Math.floor(i / 88),
                    on = onset[i]! > 0.5;
                if (starts[p]! >= 0 && ((!on && frame[i]! <= 0.5) || (on && !previous[p]))) end(p, t);
                if (on && starts[p] === -1) starts[p] = t;
                previous[p] = Number(on);
            }
            stateNames.forEach((name, i) =>
                states[i]!.set(outputs![name.replace('_', '_next_')]!.data as Float32Array),
            );
        } finally {
            Object.values(feeds).forEach(t => t.dispose());
            Object.values(outputs ?? {}).forEach(t => t.dispose());
        }
        progress(stop);
    }
    for (let p = 0; p < 88; p++) if (starts[p]! >= 0) end(p, frameCount);
    return notes;
}
