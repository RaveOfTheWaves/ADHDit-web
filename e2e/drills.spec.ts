import { expect, type Page, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

declare global {
  interface Window {
    playedTexts: string[];
    keyerReady: boolean;
  }
}

/** Records what each audio schedule plays. Lesson 1 only contains K and M. */
async function openApp(page: Page) {
  await page.addInitScript(() => {
    window.playedTexts = [];
    window.keyerReady = false;
    const original = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (this: MessagePort, ...args: unknown[]) {
      const msg = args[0] as {
        type?: string;
        segments?: { kind: string; durationMs: number; groupIndex: number; charIndexInGroup: number }[];
      };
      if (msg?.type === 'startLiveKeyer') window.keyerReady = true;
      if (msg?.type === 'playSchedule' && msg.segments) {
        const codes = new Map<string, string>();
        for (const s of msg.segments) {
          if (s.kind !== 'tone') continue;
          const key = `${s.groupIndex}_${s.charIndexInGroup}`;
          codes.set(key, (codes.get(key) ?? '') + (s.durationMs > 100 ? '-' : '.'));
        }
        window.playedTexts.push([...codes.values()].map((c) => (c === '--' ? 'M' : 'K')).join(''));
      }
      return Reflect.apply(original, this, args);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.getByTestId('start_drill_button')).toBeVisible();
}

async function startEcho(page: Page) {
  await page.getByTestId('mode_instant_echo').click();
  await page.getByTestId('start_drill_button').click();
}

/** Waits for the nth prompt (1-based) and returns its character. */
async function prompt(page: Page, n: number): Promise<string> {
  await page.waitForFunction((count) => window.playedTexts.length >= count, n);
  return page.evaluate((i) => window.playedTexts[i], n - 1);
}

const press = (page: Page, key: string) =>
  page.getByTestId(`copy_key_${key}`).dispatchEvent('pointerdown');

function latestSession(page: Page) {
  return page.evaluate(
    () => JSON.parse(localStorage.getItem('adhdit_v1_sessions') ?? '[]')[0],
  );
}

test('Instant Echo keeps going when Replay is pressed during feedback', async ({ page }) => {
  await openApp(page);
  await startEcho(page);
  const sent = await prompt(page, 1);
  await press(page, sent === 'K' ? 'M' : 'K');
  await expect(page.getByText(/YOU TAPPED/)).toBeVisible();
  await press(page, 'replay');
  await expect(page.getByText(/Char 2\//)).toBeVisible();
});

test('On-Air bursts keep going when Replay is pressed during feedback', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('tab_on_air').click();
  await page.getByTestId('onair_start_burst_button').click();
  await page.getByTestId('dx_burst_verify_button').click();
  await expect(page.getByText(/CHECK COPY/)).toBeVisible();
  await press(page, 'replay');
  await expect(page.getByText(/Burst 2\//)).toBeVisible();
});

test('elapsed time keeps counting after an answer', async ({ page }) => {
  await openApp(page);
  await startEcho(page);
  await press(page, await prompt(page, 1));
  await prompt(page, 2);
  await page.waitForTimeout(3200);
  await page.getByTestId('finish_grade_button').click();
  await expect(page.getByTestId('review_accuracy_text')).toBeVisible();
  expect((await latestSession(page)).durationSec).toBeGreaterThanOrEqual(3);
});

test('finishing early does not count unplayed characters as misses', async ({ page }) => {
  await openApp(page);
  await startEcho(page);
  const sent = await prompt(page, 1);
  await press(page, sent);
  await expect(page.getByText(/LOCKED IN/)).toBeVisible();
  await page.getByTestId('finish_grade_button').click();
  await expect(page.getByTestId('review_accuracy_text')).toContainText('100');
  await page.reload();
  await page.getByTestId('tab_stats').click();
  await expect(page.getByTestId(`mastery_tile_${sent}`)).toContainText('100%');
  await expect(page.getByTestId('stats_drill_weakest_button')).toHaveCount(0);
});

test('keyer stops sending when the window loses focus', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('tab_on_air').click();
  await page.getByRole('button', { name: 'Keyer' }).click();
  await expect(page.getByTestId('keyer_mode_iambic')).toBeVisible();
  const decoded = page.getByTestId('keyer_decoded_text');
  const idle = await decoded.innerText();
  await page.waitForFunction(() => window.keyerReady);
  await page.keyboard.down('z');
  await expect(page.getByText(/^·{3,}$/)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  // A held dit never pauses long enough to decode, so new text proves the keyer went idle
  await expect(decoded).not.toHaveText(idle);
});

test('Replay in the same frame as Check does not freeze a burst', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('tab_on_air').click();
  await page.getByTestId('onair_start_burst_button').click();
  await expect(page.getByTestId('dx_burst_verify_button')).toBeVisible();
  await page.evaluate(() => {
    const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    byId('dx_burst_verify_button')?.click();
    byId('copy_key_replay')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  });
  await expect(page.getByText(/Burst 2\//)).toBeVisible();
});

test('straight key sends one element when several focus-loss events arrive', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('tab_on_air').click();
  await page.getByRole('button', { name: 'Keyer' }).click();
  await page.waitForFunction(() => window.keyerReady);
  await page.getByTestId('keyer_mode_straight_key').click();
  await page.keyboard.down('Space');
  await expect(page.getByText('KEY DOWN · TRANSMITTING')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true });
    window.dispatchEvent(new Event('blur'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  // One dit or one dah, depending on how long the press lasted
  await expect(page.getByTestId('keyer_decoded_text')).toHaveText(/^[ET]$/);
});
