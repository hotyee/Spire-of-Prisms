import { expect, test, type Page } from '@playwright/test';

const SEED = 42;

async function openSpireRun(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  await page.goto(`/?testMode=1&seed=${SEED}&renderer=canvas2d`);
  await page.waitForFunction(() => typeof window.__GAME_DRIVER__ === 'object');
  await page.evaluate(() => document.fonts.ready);
  await page.locator('#btn-title-spire').click();
  await expect(page.locator('#spire-map-overlay')).toBeVisible();
  return errors;
}

async function chooseExpansionFlow(page: Page): Promise<void> {
  await page.evaluate(() => window.__GAME_DRIVER__!.triggerSpireBossClearForTest());
  const cards = page.locator('[data-expansion]');
  await expect(cards).toHaveCount(3);
  // every card shows a shape preview SVG and the legend is visible
  await expect(page.locator('.spire-expansion-btn .spire-shape-preview')).toHaveCount(3);
  await expect(page.locator('.expansion-legend-dots')).toBeVisible();
  // cards must be fully inside the viewport (usable on every layout)
  const vp = page.viewportSize()!;
  for (let i = 0; i < 3; i++) {
    const box = (await cards.nth(i).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  }
  const before = await page.evaluate(() => window.__GAME_DRIVER__!.getStateHash());
  await cards.nth(0).scrollIntoViewIfNeeded();
  await cards.nth(0).click();
  await expect(page.locator('[data-expansion]')).toHaveCount(0);
  await expect(page.locator('[data-spire-node]:not([disabled])').first()).toBeVisible();
  const after = await page.evaluate(() => window.__GAME_DRIVER__!.getStateHash());
  expect(after).not.toBe(before);
  await expect(page.locator('#expansion-banner')).toContainText('星盤擴張');
}

test.describe('Spire M5-E4 expansion choice E2E', () => {
  test('Desktop 1280x720: 3 shape-preview cards, choose one, board expands, banner shows shape name', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const errors = await openSpireRun(page);
    await chooseExpansionFlow(page);
    expect(errors).toEqual([]);
  });

  test('Mobile portrait 390x844: shape-preview cards remain usable and selectable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = await openSpireRun(page);
    await chooseExpansionFlow(page);
    expect(errors).toEqual([]);
  });
});
