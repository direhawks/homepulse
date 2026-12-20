// Exercise the same navigation as the Home Assistant visual editor.
const editor = page => page.locator('homepulse-card-editor');

export async function toTree(page) {
  const root = editor(page);
  const back = root.locator('[data-go="prev"]');
  if (await back.count()) await back.click();
  const home = root.locator('[data-go="home"]');
  if (await home.count()) await home.click();
}

export async function openPanel(page, scope, key, g = 1, i = 0) {
  await toTree(page);
  const root = editor(page);
  if (scope === 'item') {
    const branch = root.locator(`[data-go="fold"][data-g="${g}"]`);
    if (await branch.getAttribute('aria-expanded') !== 'true') await branch.click();
    await root.locator(`[data-go="item"][data-g="${g}"][data-i="${i}"]`).click();
  } else {
    await root.locator(scope === 'global' ? '[data-go="global"]' : `[data-go="group"][data-g="${g}"]`).click();
  }
  await root.locator(`[data-go="slice"][data-part="${key}"]`).click();
}
