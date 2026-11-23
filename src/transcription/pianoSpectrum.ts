/** Fixed power-of-two transforms shared by the piano separator and mel front end. */
export class PianoFft {
    readonly real: Float64Array;
    readonly imag: Float64Array;
    private readonly reverse: Uint16Array;
    private readonly cos: Float64Array;
    private readonly sin: Float64Array;
    readonly size: 2048 | 4096;
    constructor(size: 2048 | 4096) {
        this.size = size;
        this.real = new Float64Array(size);
        this.imag = new Float64Array(size);
        this.reverse = new Uint16Array(size);
        for (let i = 1; i < size; i++) this.reverse[i] = (this.reverse[i >> 1]! >> 1) | ((i & 1) * (size >> 1));
        this.cos = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / size));
        this.sin = Float64Array.from({ length: size / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / size));
    }
    transform(inverse = false) {
        const { real, imag, size } = this;
        for (let i = 0; i < size; i++) {
            const j = this.reverse[i]!;
            if (j > i) {
                [real[i], real[j]] = [real[j]!, real[i]!];
                [imag[i], imag[j]] = [imag[j]!, imag[i]!];
            }
        }
        for (let width = 2; width <= size; width *= 2) {
            const half = width / 2;
            for (let start = 0; start < size; start += width)
                for (let i = 0; i < half; i++) {
                    const a = start + i,
                        b = a + half,
                        k = (i * size) / width,
                        c = this.cos[k]!,
                        s = this.sin[k]! * (inverse ? 1 : -1);
                    const r = real[b]! * c - imag[b]! * s,
                        im = real[b]! * s + imag[b]! * c;
                    real[b] = real[a]! - r;
                    imag[b] = imag[a]! - im;
                    real[a] = real[a]! + r;
                    imag[a] = imag[a]! + im;
                }
        }
        if (inverse)
            for (let i = 0; i < size; i++) {
                real[i] = real[i]! / size;
                imag[i] = imag[i]! / size;
            }
    }
}
