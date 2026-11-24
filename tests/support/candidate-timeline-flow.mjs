import { expect } from '@playwright/test';

export async function exerciseCandidateTimeline(page) {
    const timeline = page.getByRole('region', { name: '候选时间预览' });
    const slider = timeline.getByRole('slider'),
        scroll = timeline.locator('.timeline-scroll'),
        input = timeline.getByRole('spinbutton');
    const time = async () => Number(await slider.getAttribute('aria-valuenow'));
    const anchor = async () => {
        const surface = await slider.boundingBox(),
            line = await timeline.locator('.candidate-cursor').boundingBox();
        expect(Math.abs(line.x - surface.x - 0.15 * surface.width)).toBeLessThan(1);
    };
    await slider.scrollIntoViewIfNeeded();
    await expect.poll(() => scroll.evaluate(e => e.scrollHeight - e.clientHeight)).toBeGreaterThan(0);
    const before = await time(),
        span = Number(await input.inputValue());
    await scroll.hover();
    await page.mouse.wheel(0, 960);
    await expect.poll(() => scroll.evaluate(e => e.scrollHeight - e.clientHeight - e.scrollTop)).toBeLessThan(2);
    const last = timeline.locator('.row-labels span').last();
    await expect(last).toBeInViewport();
    const label = await last.boundingBox(),
        canvas = await slider.locator('canvas').boundingBox();
    expect(Math.abs(label.y + label.height - canvas.y - canvas.height)).toBeLessThan(1);
    expect(canvas.height).toBeLessThanOrEqual(label.height * 13);
    expect(await time()).toBe(before);
    expect(Number(await input.inputValue())).toBe(span);
    await anchor();
    const bottom = await scroll.evaluate(e => e.scrollTop);
    await page.keyboard.down('Shift');
    try {
        await page.mouse.wheel(0, -100);
    } finally {
        await page.keyboard.up('Shift');
    }
    await expect.poll(async () => Number(await input.inputValue())).toBeLessThan(span);
    expect(await scroll.evaluate(e => e.scrollTop)).toBe(bottom);
    expect(await time()).toBe(before);
    await input.fill('2');
    await input.press('Enter');
    const point = async ratio => {
        const rect = await slider.boundingBox(),
            v = await scroll.boundingBox();
        return { x: rect.x + ratio * rect.width, y: v.y + v.height / 2, width: rect.width };
    };
    await slider.focus();
    for (let i = 0; i < 7; i++) await slider.press('ArrowLeft');
    await expect.poll(time).toBe(0);
    await anchor();
    let p = await point(0.65);
    await page.mouse.click(p.x, p.y);
    await expect.poll(time).toBeCloseTo(1, 1);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x - 0.25 * p.width, p.y, { steps: 5 });
    await page.mouse.up();
    await expect.poll(time).toBeCloseTo(1.5, 1);
    await anchor();
    const size = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 900 });
    await anchor();
    for (let i = 0; i < 7; i++) await slider.press('ArrowRight');
    await expect.poll(time).toBe(Number(await slider.getAttribute('aria-valuemax')));
    await anchor();
    await page.setViewportSize(size);
    await slider.press('ArrowLeft');
    await slider.press('ArrowLeft');
    await page.getByTestId('toggle-playback').click();
    await expect(page.locator('#music-bar-container')).toHaveAttribute('data-playback-state', 'playing');
    await slider.scrollIntoViewIfNeeded();
    p = await point(0.5);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 0.1 * p.width, p.y);
    await page.mouse.up();
    await anchor();
    await expect(page.locator('#music-bar-container')).toHaveAttribute('data-playback-state', 'playing');
    await page.getByTestId('toggle-playback').click();
}

export async function exerciseAppliedTimeline(page) {
    const timeline = page.getByRole('region', { name: '候选时间预览' });
    const slider = timeline.getByRole('slider');
    const bar = page.locator('#music-bar-container');
    for (const [button, source] of [
        [page.getByRole('button', { name: '试听 FT 分轨', exact: true }), 'ft'],
        [page.getByTestId('transcription-listen-piano'), 'auxiliary'],
    ]) {
        await button.click();
        await expect(bar).toHaveAttribute('data-audition-source', source);
        await expect(bar).toHaveAttribute('data-playback-state', 'playing');
        await page.getByTestId('toggle-playback').click();
        await slider.scrollIntoViewIfNeeded();
        const view = await timeline.locator('.timeline-scroll').boundingBox();
        const rect = await slider.boundingBox();
        const seconds = Number(await slider.getAttribute('aria-valuenow'));
        const duration = Number(await slider.getAttribute('aria-valuemax'));
        const span = Number(await timeline.getByRole('spinbutton').inputValue());
        const ratio = seconds >= duration / 2 ? 0.05 : 0.65;
        const target = Math.max(0, Math.min(duration, seconds + (ratio - 0.15) * span));
        await page.mouse.click(rect.x + ratio * rect.width, view.y + view.height / 2);
        await expect.poll(async () => Number(await slider.getAttribute('aria-valuenow'))).toBeCloseTo(target, 1);
        await expect(bar).toHaveAttribute('data-playback-state', 'paused');
        await expect(bar).toHaveAttribute('data-audition-source', source);
    }
    await page.getByRole('button', { name: '返回原曲', exact: true }).filter({ visible: true }).click();
    await expect(bar).toHaveAttribute('data-audition-source', 'original');
}

/** The Editor asks before replacing its single draft slot. Callers restore their saved project afterwards. */
export async function exerciseTimelineTrackChange(page) {
    const timeline = page.getByRole('region', { name: '候选时间预览' });
    const slider = timeline.getByRole('slider');
    const bar = page.locator('#music-bar-container');
    await slider.scrollIntoViewIfNeeded();
    const view = await timeline.locator('.timeline-scroll').boundingBox();
    const rect = await slider.boundingBox();
    const x = rect.x + rect.width / 2,
        y = view.y + view.height / 2;
    const original = await bar.getAttribute('data-current-track-id');
    await page.mouse.move(x, y);
    await page.mouse.down();
    let paused;
    try {
        await page.mouse.move(x - 10, y);
        await page.getByTestId('toggle-queue').press('Enter');
        await page.getByTestId('queue-item').nth(1).press('Enter');
        await page.getByTestId('editor-track-change-confirm').press('Enter');
        await expect(bar).not.toHaveAttribute('data-current-track-id', original);
        await expect(bar).toHaveAttribute('data-playback-state', 'playing');
        await page.getByTestId('toggle-playback').press('Enter');
        await expect(bar).toHaveAttribute('data-playback-state', 'paused');
        paused = await bar.getAttribute('data-current-time');
        await page.mouse.move(rect.x, y);
    } finally {
        await page.mouse.up();
    }
    await expect(bar).toHaveAttribute('data-current-time', paused);
    await page.getByTestId('queue-item').first().dispatchEvent('click');
    await page.getByTestId('editor-track-change-confirm').click();
    await expect(bar).toHaveAttribute('data-current-track-id', original);
    await expect(bar).toHaveAttribute('data-playback-state', 'playing');
    await page.getByTestId('toggle-playback').click();
    await page.getByTestId('toggle-queue').click();
}
