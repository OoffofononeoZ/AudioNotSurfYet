import type { PcmReader } from '../processing/dsp';
import { checkCancelled } from '../processing/modelManifest';
import { loadModel } from '../processing/modelCache';
import type { OrtModule } from '../processing/runtime';
import manifest from './piano-artifacts.json';
import { PianoFft } from './pianoSpectrum';
import type { TranscriptionProgress, ModelSession } from './modelSession';

const size = 4096,
    hop = 1024,
    segment = 512,
    bins = 1024;
const hann = Float64Array.from({ length: size }, (_, i) => (1 - Math.cos((2 * Math.PI * i) / size)) / 2);
type Stereo = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];
export async function separatePiano(
    ort: OrtModule,
    source: PcmReader,
    signal: AbortSignal,
    progress: TranscriptionProgress,
    write: (pcm: Stereo) => Promise<void>,
    modelBase?: string,
) {
    return separateSpleeter(ort, source, signal, progress, ['piano'], (_role, pcm) => write(pcm), modelBase);
}
export async function separateSpleeter<R extends string>(
    ort: OrtModule,
    source: PcmReader,
    signal: AbortSignal,
    progress: TranscriptionProgress,
    roles: readonly R[],
    write: (role: R, pcm: Stereo) => Promise<void>,
    modelBase?: string,
) {
    if (source.sampleRate !== 44100) throw Error('Expected 44.1 kHz piano input');
    const sessions: ModelSession[] = [];
    const fft = new PianoFft(4096),
        frames = Math.ceil((source.frames + size) / hop);
    const outputs = roles.map(role => {
        const index = manifest.separation.findIndex(asset => asset.stem === role);
        if (index < 0) throw Error('Unknown Spleeter output');
        return { role, index, tail: [new Float64Array(size - hop), new Float64Array(size - hop)] };
    });
    const started = performance.now();
    try {
        for (const model of manifest.separation) {
            const asset = await loadModel(
                model,
                signal,
                progress,
                (modelBase ?? '/processing-runtime/transcription/spleeter') + '/' + model.file,
            );
            sessions.push(await ort.InferenceSession.create(asset.bytes, { executionProviders: ['wasm'] }));
        }
        const modelMs = performance.now() - started;
        for (let frame = 0; frame < frames; frame += segment) {
            checkCancelled(signal);
            const count = Math.min(segment, frames - frame),
                origin = frame * hop - size,
                length = count * hop + size - hop;
            const specSize = count * bins,
                mag = new Float32Array(2 * segment * bins);
            const real = new Float32Array(2 * specSize),
                imag = new Float32Array(real.length);
            const windowStart = Math.max(0, origin),
                windowEnd = Math.min(source.frames, origin + length);
            for (let ch = 0; ch < 2; ch++) {
                const pcm = await source.read(
                    Math.min(ch, source.channels - 1),
                    windowStart,
                    Math.max(0, windowEnd - windowStart),
                );
                if (pcm.length !== Math.max(0, windowEnd - windowStart) || !pcm.every(Number.isFinite))
                    throw Error('Invalid piano input PCM');
                for (let f = 0; f < count; f++) {
                    for (let i = 0; i < size; i++)
                        fft.real[i] = (pcm[origin + f * hop + i - windowStart] ?? 0) * hann[i]!;
                    fft.imag.fill(0);
                    fft.transform();
                    for (let k = 0; k < bins; k++) {
                        const p = ch * specSize + f * bins + k;
                        real[p] = fft.real[k]!;
                        imag[p] = fft.imag[k]!;
                        mag[(ch * segment + f) * bins + k] = Math.hypot(real[p]!, imag[p]!);
                    }
                }
            }
            const logits: Float32Array[] = [],
                input = new ort.Tensor('float32', mag, [1, 2, segment, bins]);
            try {
                for (const session of sessions) {
                    checkCancelled(signal);
                    const output = await session.run({ x: input });
                    try {
                        if (
                            output.y?.dims.join(',') !== '1,2,512,1024' ||
                            !(output.y.data instanceof Float32Array) ||
                            !output.y.data.every(Number.isFinite)
                        )
                            throw Error('Invalid Spleeter logits');
                        logits.push(output.y.data.slice());
                    } finally {
                        Object.values(output).forEach(t => t.dispose());
                    }
                }
            } finally {
                input.dispose();
            }
            for (const { role, index: stemIndex, tail } of outputs) {
                const start = Math.max(0, -origin),
                    end = Math.min(count * hop, source.frames - origin);
                const channels: Stereo = [
                    new Float32Array(Math.max(0, end - start)),
                    new Float32Array(Math.max(0, end - start)),
                ];
                for (let ch = 0; ch < 2; ch++) {
                    const mix = new Float64Array(length);
                    mix.set(tail[ch]!);
                    for (let f = 0; f < count; f++) {
                        fft.real.fill(0);
                        fft.imag.fill(0);
                        for (let k = 0; k < bins; k++) {
                            const i = (ch * segment + f) * bins + k,
                                p = ch * specSize + f * bins + k;
                            let max = -Infinity,
                                sum = 0,
                                sum2 = 0,
                                weight = 0;
                            for (const l of logits) max = Math.max(max, l[i]!);
                            for (let s = 0; s < logits.length; s++) {
                                const e = Math.exp(logits[s]![i]! - max);
                                sum += e;
                                sum2 += e * e;
                                if (s === stemIndex) weight = e;
                            }
                            const power = mag[i]! ** 2,
                                epsilon = 1e-10 * sum * sum;
                            const mask = (power * weight * weight + epsilon / 5) / (power * sum2 + epsilon);
                            fft.real[k] = real[p]! * mask;
                            fft.imag[k] = imag[p]! * mask;
                            if (k) {
                                fft.real[size - k] = fft.real[k]!;
                                fft.imag[size - k] = -fft.imag[k]!;
                            }
                        }
                        fft.transform(true);
                        for (let i = 0; i < size; i++)
                            mix[f * hop + i] = mix[f * hop + i]! + fft.real[i]! * hann[i]! * (2 / 3);
                    }
                    tail[ch]!.set(mix.subarray(count * hop));
                    channels[ch]!.set(mix.subarray(start, end));
                }
                checkCancelled(signal);
                if (channels[0].length) await write(role, channels);
            }
            progress('auxiliary-persist', Math.min(source.frames, Math.max(0, origin + count * hop)), source.frames);
        }
        return { modelMs };
    } finally {
        await Promise.allSettled(sessions.map(s => s.release()));
    }
}
