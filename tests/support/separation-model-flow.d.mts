import type { Page } from '@playwright/test';
export function verifyAlternativeSeparation(
    page: Page,
    exportBytes: (model: string, role: string) => Promise<Buffer>,
): Promise<void>;
