import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
export function separatorFiles(manifest) {
    const files = manifest.separation;
    const stems = ['bass', 'drums', 'other', 'piano', 'vocals'];
    if (
        files.length !== stems.length ||
        !stems.every(stem =>
            files.some(
                asset =>
                    asset.stem === stem &&
                    asset.file === 'spleeter-5stem-' + stem + '-logits-fp16.onnx' &&
                    /^[a-f0-9]{64}$/.test(asset.sha256) &&
                    Number.isSafeInteger(asset.bytes) &&
                    asset.bytes > 0 &&
                    /^https:\/\/api\.github\.com\/repos\/matthewbae\/spleeter-onnx-models\/releases\/assets\/\d+\?download=1$/.test(
                        asset.url,
                    ),
            ),
        )
    )
        throw Error('Invalid Spleeter asset manifest');
    return files;
}
async function verified(file, asset) {
    try {
        if ((await fs.stat(file)).size !== asset.bytes) return false;
        return (
            createHash('sha256')
                .update(await fs.readFile(file))
                .digest('hex') === asset.sha256
        );
    } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
    }
}

// GitHub release binaries don't expose browser CORS headers. Stage the five
// fixed files at build time so renderer workers only read same-origin assets.
export async function preparePianoAssets(directory) {
    const manifest = JSON.parse(await fs.readFile('src/transcription/piano-artifacts.json', 'utf8'));
    await fs.mkdir(directory, { recursive: true });
    for (const asset of separatorFiles(manifest)) {
        const file = path.join(directory, asset.file);
        if (await verified(file, asset)) continue;
        const cached = path.join('artifacts/fixtures/transcription-models', asset.file);
        const temp = file + '.' + randomUUID() + '.partial';
        try {
            if (await verified(cached, asset)) await fs.copyFile(cached, temp);
            else
                await run(
                    process.platform === 'win32' ? 'curl.exe' : 'curl',
                    [
                        '--fail',
                        '--silent',
                        '--show-error',
                        '--location',
                        '--proto',
                        '=https',
                        '--proto-redir',
                        '=https',
                        '--retry',
                        '2',
                        '--max-time',
                        '600',
                        '--header',
                        'Accept: application/octet-stream',
                        '--output',
                        temp,
                        asset.url,
                    ],
                    { windowsHide: true },
                );
            if (!(await verified(temp, asset))) throw Error('钢琴分离模型校验失败 ' + asset.file);
            await fs.rename(temp, file);
        } finally {
            await fs.rm(temp, { force: true });
        }
    }
}
