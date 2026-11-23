import type { PcmReader } from '../processing/dsp';
import { checkCancelled } from '../processing/modelManifest';
import { PianoFft } from './pianoSpectrum';

const rate = 16000,
    size = 2048,
    hop = 512,
    bands = 229;
const hann = Float32Array.from({ length: size }, (_, i) => (1 - Math.cos((2 * Math.PI * i) / (size - 1))) / 2);
const mel = (hz: number) => 1125 * Math.log1p(hz / 700);
const edges = Float32Array.from(
    { length: bands + 2 },
    (_, i) => 700 * Math.expm1(Math.fround(mel(30) + ((mel(8000) - mel(30)) * i) / (bands + 1)) / 1125),
);
const filters = Array.from({ length: bands }, (_, i) => {
    const lo = edges[i]!,
        mid = edges[i + 1]!,
        hi = edges[i + 2]!;
    const first = Math.ceil((lo * size) / rate),
        last = Math.floor((hi * size) / rate);
    const weights = Float32Array.from({ length: last - first + 1 }, (_, j) => {
        const hz = ((first + j) * rate) / size;
        return (Math.fround(Math.min((hz - lo) / (mid - lo), (hi - hz) / (hi - mid))) * 2) / (hi - lo);
    });
    return { first, weights };
});

// The original browser checkpoint receives channel zero from a resampling
// AudioBufferSourceNode. Match that linear interpolation inside the worker.
export function pianoMelReader(source: PcmReader, signal: AbortSignal) {
    const ratio = source.sampleRate / rate,
        samples = Math.max(1, Math.floor(source.frames / ratio));
    const frameCount = 1 + Math.floor(samples / hop),
        fft = new PianoFft(2048);
    return {
        frameCount,
        async read(start: number, count: number) {
            checkCancelled(signal);
            const origin = start * hop - size / 2,
                stop = origin + (count - 1) * hop + size;
            const first = Math.max(0, Math.min(origin, 2 * (samples - 1) - (stop - 1)));
            const last = Math.min(samples - 1, Math.max(stop - 1, -origin));
            const low = Math.floor(first * ratio),
                high = Math.min(source.frames, Math.floor(last * ratio) + 2);
            const pcm = await source.read(0, low, high - low);
            const mono = new Float32Array(last - first + 1);
            for (let i = first; i <= last; i++) {
                const pos = i * ratio,
                    k = Math.floor(pos) - low,
                    a = pcm[k]!,
                    b = pcm[k + 1] ?? a;
                mono[i - first] = a + (b - a) * (pos - Math.floor(pos));
            }
            const result = new Float32Array(count * bands),
                power = new Float32Array(size / 2 + 1);
            for (let f = 0; f < count; f++) {
                for (let i = 0; i < size; i++) {
                    const t = origin + f * hop + i;
                    const index = t < 0 ? -t : t >= samples ? 2 * (samples - 1) - t : t;
                    fft.real[i] = Math.fround((mono[index - first] ?? 0) * hann[i]!);
                }
                fft.imag.fill(0);
                fft.transform();
                for (let k = 0; k < power.length; k++)
                    power[k] = Math.fround(Math.hypot(Math.fround(fft.real[k]!), Math.fround(fft.imag[k]!))) ** 2;
                const row = result.subarray(f * bands, (f + 1) * bands);
                let max = -Infinity;
                for (let b = 0; b < bands; b++) {
                    const filter = filters[b]!;
                    let total = 0;
                    for (let j = 0; j < filter.weights.length; j++)
                        total += Math.fround(power[filter.first + j]! * filter.weights[j]!);
                    row[b] = 10 * Math.log10(Math.max(1e-10, Math.fround(total)));
                    max = Math.max(max, row[b]!);
                }
                for (let b = 0; b < bands; b++) row[b] = Math.max(row[b]!, max - 80);
            }
            return result;
        },
    };
}
