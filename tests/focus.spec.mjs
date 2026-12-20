import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const alarm = page => page.locator('homepulse-card [data-item="0:1"]');
const slider = page => page.locator('homepulse-card [data-light="1:0"]');
test.use({ reducedMotion: 'reduce' });
test.beforeEach(async ({page}) => {
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
});

// Inspect the surrounding tile too. A focus-within ring can survive a control's outline reset.
const edges = control => control.evaluate(el => [el, el.closest('.tile')].map(node => {
  const css = getComputedStyle(node);
  return [css.outlineStyle, css.boxShadow, css.borderTopColor];
}));

test('Clicking a button and dragging a light keep the ordinary tile edges throughout', async ({page}) => {
  const button = alarm(page), range = slider(page);
  await button.hover();
  const buttonEdges = await edges(button);
  await button.click();
  await expect(page.locator('#last')).toContainText('Alarm slået til');
  expect(await edges(button)).toEqual(buttonEdges);

  await range.hover();
  const rangeEdges = await edges(range);
  const {x,y,width,height} = await range.boundingBox();
  await page.mouse.down();
  const start = await range.inputValue();
  await page.mouse.move(x + width * .85, y + height / 2, {steps: 4});
  expect(Number(await range.inputValue())).toBeGreaterThan(Number(start));
  expect(await edges(range)).toEqual(rangeEdges);
  await page.mouse.up();
  expect(await edges(range)).toEqual(rangeEdges);
});

test('Tab navigation still visibly marks the light button and slider', async ({page}) => {
  await page.locator('homepulse-card [data-group="1"]').focus();
  for (const control of [page.locator('homepulse-card [data-item="1:0"]'), slider(page)]) {
    await page.keyboard.press('Tab');
    await expect(control).toBeFocused();
    await expect(control).not.toHaveCSS('outline-style','none');
    await expect(control).not.toHaveCSS('outline-color','rgb(132, 201, 255)');
  }
});

test.describe('Touch controls', () => {
  test.use({ hasTouch: true });
  test('Taps leave no ring and suppress the browser tap highlight', async ({page}) => {
    for (const control of [alarm(page), slider(page)]) {
      const before = await edges(control);
      await control.tap();
      expect(await edges(control)).toEqual(before);
      await expect(control).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
    }
  });
});
