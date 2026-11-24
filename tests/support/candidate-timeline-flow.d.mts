import type { Page } from '@playwright/test';
export function exerciseCandidateTimeline(page: Page): Promise<void>;
export function exerciseAppliedTimeline(page: Page): Promise<void>;
export function exerciseTimelineTrackChange(page: Page): Promise<void>;
