import { expect } from '@playwright/test';
import { createHash } from 'node:crypto';

// Frozen auxiliary WAVs from the six-second cube-swarm transcription fixture.
const baseline = {
    piano: '2407774a85e341c47e2a990501bef6c722b58a6f622f5d17513c2167c830f82b',
    guitar: 'edf8f65932e578dbaff7d0161c8cd438da913d7ff4f1fed117cd1ca348eaaebc',
};
export async function verifyAlternativeSeparation(page, exportBytes) {
    const select = page.getByLabel('分离模型'),
        panel = page.getByTestId('editor-separation'),
        start = page.getByTestId('editor-separate-start');
    await expect(select).toHaveValue('ft');
    for (const model of ['spleeter', '6s']) {
        await select.selectOption(model);
        await expect(select).toBeEnabled();
        await expect(panel).toHaveAttribute('data-state', 'idle');
        await start.click();
        await expect(select).toBeDisabled();
        await expect.poll(() => panel.getAttribute('data-state'), { timeout: 300000 }).toMatch(/^(ready|error)$/);
        await expect(
            panel,
            (await page.getByTestId('editor-separation-message').allTextContents()).join(' '),
        ).toHaveAttribute('data-state', 'ready');
        const roles = ['drums', 'bass', 'other', 'vocals', ...(model === '6s' ? ['guitar'] : []), 'piano'];
        await expect(panel.locator('.stem-track')).toHaveCount(roles.length);
        for (const role of roles) {
            const data = await exportBytes(model, role);
            expect(data.readUInt16LE(22)).toBe(2);
            expect(data.readUInt32LE(24)).toBe(44100);
            expect(data.length).toBe(44 + 6 * 44100 * 8);
            if ((model === '6s' && role === 'guitar') || (model === 'spleeter' && role === 'piano'))
                expect(createHash('sha256').update(data).digest('hex')).toBe(baseline[role]);
        }
        const mute = page.getByTestId('editor-mute-piano');
        await mute.click();
        await expect(mute).toHaveAttribute('aria-pressed', 'true');
        await page.getByTestId('editor-stem-play').click();
        await expect(page.locator('#music-bar-container')).toHaveAttribute('data-playback-state', 'playing');
        await page.getByTestId('toggle-playback').click();
    }
    for (const model of ['spleeter', '6s']) {
        await select.selectOption(model);
        await expect(page.getByTestId('editor-separation-saved')).toHaveText('已恢复本地结果');
    }
    await start.click();
    await page.getByTestId('editor-separate-cancel').click();
    await expect(panel).toHaveAttribute('data-state', 'cancelled', { timeout: 15000 });
    await expect(panel.locator('.stem-track')).toHaveCount(6);
    await select.selectOption('ft');
    await expect(select).toBeEnabled();
}
