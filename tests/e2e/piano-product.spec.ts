import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from '../processing/persistentFixture';
import { chooseFiles, installFilePickerStub } from '../support/file-picker';
import { openEditorWorkspace } from '../support/editor-workspaces';
import type { TranscriptionRecord } from '../../src/transcription/resultRepository';
import { FT_MODELS } from '../../src/processing/modelManifest';
import { startSystemSampler } from '../processing/systemSampler';

const corpus = process.env.PIANO_CORPUS;
const piano = JSON.parse(readFileSync('src/transcription/piano-artifacts.json', 'utf8')) as Record<
    'separation' | 'transcription',
    { file: string; sha256: string }[]
>;
const manifest: { models: { file: string; sha256: string }[] } = JSON.parse(
    readFileSync('src/transcription/model-artifacts.json', 'utf8'),
);
const songs: { split: string; song: string; files: Record<string, string> }[] = corpus
    ? JSON.parse(readFileSync(path.join(corpus, 'manifest.json'), 'utf8')).songs
    : [];

async function awaitAnalysis(page: Page, workspace: string, message: string, timeout = 600000) {
    const panel = page.getByTestId(workspace);
    await expect(panel).toHaveAttribute('data-state', /^(ready|partial|error|cancelled)$/, { timeout });
    expect(await panel.getAttribute('data-state'), (await page.getByTestId(message).allTextContents()).join(' ')).toBe(
        'ready',
    );
}

for (const song of songs) {
    test(`piano product ${song.split} ${song.song}`, async ({ page }, info) => {
        test.setTimeout(song.split === 'performance' ? 2400000 : 1200000);
        const directory = path.resolve(
            'artifacts/evals/piano/product',
            process.env.PIANO_RUN ?? 'onnx-final',
            info.project.name,
            song.song,
        );
        await fs.mkdir(directory, { recursive: true });
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        await installFilePickerStub(page);
        await page.goto('/');
        await page.evaluate(
            async assets => {
                const url = '/src/processing/storage.ts';
                const { databasePut } = await import(url);
                for (const asset of assets) {
                    const response = await fetch(asset.path);
                    if (!response.ok) throw Error(`Missing model ${asset.path}`);
                    await databasePut('models', asset.sha256, await response.blob(), new AbortController().signal);
                }
            },
            [
                ...FT_MODELS.map(m => ({ path: '/p1-models/' + m.file, sha256: m.sha256 })),
                ...manifest.models.map(m => ({ path: '/transcription-models/' + m.file, sha256: m.sha256 })),
                ...piano.separation.map(m => ({
                    path: '/processing-runtime/transcription/spleeter/' + m.file,
                    sha256: m.sha256,
                })),
                ...piano.transcription.map(m => ({ path: '/transcription-models/' + m.file, sha256: m.sha256 })),
            ],
        );
        await chooseFiles(page, [path.resolve(corpus!, song.split, song.song, 'mix.wav')]);
        await page.getByTestId('header-editor-link').click();
        await expect(page.getByTestId('editor-ready')).toBeVisible({ timeout: 30000 });
        await page.getByTestId('toggle-playback').click();
        await openEditorWorkspace(page, 'separation');
        await page.getByTestId('editor-separate-start').click();
        await awaitAnalysis(
            page,
            'editor-separation',
            'editor-separation-message',
            song.split === 'performance' ? 1800000 : 600000,
        );
        await openEditorWorkspace(page, 'transcription');
        if (song.split === 'performance') {
            for (const label of ['鼓', '低音', '人声', '吉他', '其他音色'])
                await page
                    .getByRole('checkbox', { name: new RegExp('^' + label + ' (ADT_STR|Basic Pitch)') })
                    .uncheck();
        }
        const stop = await startSystemSampler();
        const started = Date.now();
        try {
            await page.getByTestId('transcription-start').click();
            await awaitAnalysis(page, 'editor-transcription', 'transcription-message');
        } finally {
            const elapsedMs = Date.now() - started;
            await fs.writeFile(
                path.join(directory, 'performance.json'),
                JSON.stringify({ elapsedMs, memory: await stop() }),
            );
        }
        const snapshot = await page.evaluate(async () => {
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
                const r = indexedDB.open('editor-transcriptions', 1);
                r.onsuccess = () => resolve(r.result);
                r.onerror = () => reject(r.error);
            });
            try {
                const records = await new Promise<TranscriptionRecord[]>((resolve, reject) => {
                    const r = db.transaction('results').objectStore('results').getAll();
                    r.onsuccess = () => resolve(r.result);
                    r.onerror = () => reject(r.error);
                });
                if (records.length !== 1) throw Error('Expected isolated song');
                const record = records[0]!;
                const reviewUrl = '/src/transcription/candidateReview.ts';
                const { deriveCandidateReview } = await import(reviewUrl);
                return {
                    record,
                    review: deriveCandidateReview(record.bundle.result, record.review, record.thresholds),
                };
            } finally {
                db.close();
            }
        });
        const result = snapshot.record.bundle.result;
        expect(result.identity.contentHash).toBe(song.files['mix.wav']);
        await fs.writeFile(path.join(directory, 'snapshot.json'), JSON.stringify(snapshot));
        for (const [stem, job] of [
            ['other', result.identity.ftResultId],
            ['piano', result.auxiliaryDirectory!],
        ]) {
            const bytes = await page.evaluate(
                async ([name, id]) => {
                    const root = await navigator.storage.getDirectory();
                    const dir = await (await root.getDirectoryHandle('processing-p1')).getDirectoryHandle(id!);
                    const file = await (await dir.getFileHandle(name + '.wav')).getFile();
                    const pcm = new Uint8Array(await file.arrayBuffer());
                    let binary = '';
                    for (let i = 0; i < pcm.length; i += 32768)
                        binary += String.fromCharCode(...pcm.subarray(i, i + 32768));
                    return btoa(binary);
                },
                [stem, job],
            );
            await fs.writeFile(path.join(directory, stem + '.wav'), Buffer.from(bytes, 'base64'));
        }
        if (snapshot.review.markers.length) {
            await page.getByTestId('transcription-apply').click();
            await expect(page.getByTestId('transcription-apply')).toBeDisabled();
        }
        const project = await page.evaluate(async () => {
            const url = '/src/editor/editorDraftRepository.ts';
            const { EditorDraftRepository } = await import(url);
            const repo = new EditorDraftRepository();
            try {
                return (await repo.restore()).project;
            } finally {
                repo.close();
            }
        });
        expect(project.track.contentHash).toBe(song.files['mix.wav']);
        expect(project.lanes.flatMap((lane: { events: unknown[] }) => lane.events)).toHaveLength(
            snapshot.review.markers.length,
        );
        await fs.writeFile(path.join(directory, 'mix.audiosurf-editor.json'), JSON.stringify(project, null, 2));
        expect(errors).toEqual([]);
    });
}
