import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
};

let server: Server;
let url: string;
let version = 1;

// Serves dist/ with a changeable sw.js, to simulate a deploy
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    let file = join('dist', path);
    if (!existsSync(file) || statSync(file).isDirectory()) file = join('dist', 'index.html');
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(path === '/sw.js' ? `${readFileSync(file, 'utf8')}\n//v${version}` : readFileSync(file));
  });
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
  url = `http://localhost:${(server.address() as AddressInfo).port}/`;
});

test.afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const mark = (page: Page) => page.evaluate(() => document.body.setAttribute('data-same-page', ''));
const samePage = (page: Page) => page.locator('body[data-same-page]');

test('a deploy waits for the user and only reloads the tab they update', async ({ context, page }) => {
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const other = await context.newPage();
  await other.goto(url);
  await expect(other.getByTestId('start_drill_button')).toBeVisible();

  await page.bringToFront();
  await page.getByTestId('start_drill_button').click();
  await expect(page.getByTestId('copy_tape_text')).toBeVisible();
  await mark(page);
  await mark(other);

  version++;
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())?.update();
  });
  await page.waitForFunction(async () =>
    Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
  );
  await page.waitForTimeout(1000);

  // Drill is untouched and the banner stays out of the way
  await expect(samePage(page)).toHaveCount(1);
  await expect(page.getByTestId('copy_tape_text')).toBeVisible();
  await expect(page.getByTestId('update_banner')).toHaveCount(0);

  await page.getByTestId('abort_drill_button').click();

  // The banner must not push the end of the Koch tab out of reach
  await expect(page.getByTestId('update_banner')).toBeVisible();
  await page.getByTestId('quick_config_drawer_toggle').click();
  await page.mouse.move(195, 400);
  await page.mouse.wheel(0, 5000);
  await expect(page.getByRole('button', { name: /^Pitch/ })).toBeInViewport({ ratio: 1 });

  await page.getByTestId('update_reload_button').click();
  await expect(samePage(page)).toHaveCount(0);
  await expect(page.getByTestId('start_drill_button')).toBeVisible();
  await expect(page.getByTestId('update_banner')).toHaveCount(0);

  // The other tab was not reloaded, and its own button still works
  await expect(samePage(other)).toHaveCount(1);
  await other.getByTestId('update_reload_button').click();
  await expect(samePage(other)).toHaveCount(0);
});
