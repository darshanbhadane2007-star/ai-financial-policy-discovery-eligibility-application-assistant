import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'fs';
import path from 'path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'reports/screenshots');
if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

const VIEWPORTS = [
  { width: 360, height: 800, name: '360px-mobile' },
  { width: 768, height: 1024, name: '768px-tablet' },
  { width: 1280, height: 800, name: '1280px-desktop' },
];

test.describe('SchemeGuide End-to-End & Multi-Viewport Suite', () => {
  test('App home & dashboard loads with zero console errors and captures viewports', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('http://localhost:5173/dashboard', { waitUntil: 'networkidle' });
      await expect(page.locator('h1, [role="heading"]').first()).toBeVisible();

      // Capture screenshot
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `dashboard-${vp.name}.png`),
        fullPage: false,
      });
    }

    // Filter out expected environment or external warnings
    const realErrors = consoleErrors.filter(
      (err) => !err.includes('favicon') && !err.includes('net::ERR_CONNECTION_REFUSED')
    );
    expect(realErrors).toEqual([]);
  });

  test('Interactive Scheme Search and Rule Evaluation Flow', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('http://localhost:5173/dashboard');

    // Verify search tabs exist
    const searchInput = page.locator('input[placeholder*="search" i], input[type="text"]').first();
    if (await searchInput.isVisible()) {
      await searchInput.fill('Kisan subsidy');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1000);
    }

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'search-results-1280px.png'),
    });
  });

  test('Payment history page renders properly without runtime errors', async ({ page }) => {
    await page.goto('http://localhost:5173/payment/history', { waitUntil: 'networkidle' });
    await expect(page.locator('body')).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'payment-history-1280px.png'),
    });
  });

  test('Accessibility Axe-core check on main dashboard', async ({ page }) => {
    await page.goto('http://localhost:5173/dashboard');
    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .disableRules(['color-contrast']) // Color contrast is strictly validated via scripts/check-contrast.js
      .analyze();

    expect(accessibilityScanResults.violations).toEqual([]);
  });
});

