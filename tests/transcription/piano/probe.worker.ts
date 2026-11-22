import { openTranscriptionRuntime } from '../../../src/transcription/modelSession';
import { transcribePitch } from '../../../src/transcription/pitchModel';
import { ROLE_PITCH_OPTIONS } from '../../../src/transcription/analysisOptions';
import { buildAcousticIndex } from '../../../src/transcription/acousticIndex';
import { candidateAcoustics } from '../../../src/transcription/candidateAcoustics';

self.onmessage = async (event: MessageEvent<{ channels: Float32Array<ArrayBuffer>[]; sampleRate: number }>) => {
    try {
        const { channels, sampleRate } = event.data;
        const reader = {
            frames: channels[0]!.length,
            channels: channels.length,
            sampleRate,
            read: async (channel: number, start: number, length: number) =>
                channels[channel]!.slice(start, start + length),
        };
        const signal = new AbortController().signal,
            progress = () => {};
        const acoustic = await buildAcousticIndex(reader, signal, progress);
        const runtime = await openTranscriptionRuntime('wasm', signal);
        const base = ROLE_PITCH_OPTIONS.piano;
        const results = [];
        for (const [name, options] of Object.entries({
            fixed: base,
            sustained: { ...base, minimumFrames: 4, gapFrames: 5 },
            distinct: { ...base, onsetThreshold: 0.5, minimumFrames: 4, gapFrames: 5 },
        })) {
            const transcript = await transcribePitch(
                runtime.ort,
                reader,
                signal,
                progress,
                '/transcription-models',
                options,
            );
            results.push({
                name,
                options,
                inferenceMs: transcript.inferenceMs,
                notes: transcript.notes.map(note => ({
                    ...note,
                    acoustics: candidateAcoustics(acoustic, note.startSeconds, note.endSeconds),
                })),
            });
        }
        self.postMessage({ results });
    } catch (error) {
        self.postMessage({ error: String(error) });
    }
};
