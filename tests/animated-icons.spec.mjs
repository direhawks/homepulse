import {test, expect} from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openPanel} from './tree.mjs';

// Two alternating solid frames, looping every 460 ms.
const gif={name:'pulse.gif',mimeType:'image/gif',buffer:Buffer.from(
  'R0lGODlhAQABAPAAAIfe7AAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQAFwAAACwAAAAAAQABAAACAkQBACH5BAAXAAAALAAAAAABAAEAgGYzmQAAAAICRAEAOw==','base64')};
const svg={name:'dial.svg',mimeType:'image/svg+xml',buffer:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
    <path d="M10 12V2h4v10z" fill="#87deec">
      <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="1s" repeatCount="indefinite"/>
    </path>
  </svg>`)};

async function upload(input,file,image) {
  const accept=(await input.getAttribute('accept')).split(',');
  expect(accept).toEqual(expect.arrayContaining(['image/jpeg','image/png','image/gif','image/svg+xml','image/webp']));
  await input.setInputFiles(file);
  const prefix=file===gif ? /^data:image\/gif;base64,/ : /^data:image\/svg\+xml;base64,/;
  await expect(image).toHaveAttribute('src',prefix);
  return image.getAttribute('src');
}

test('Invalid and scripted images leave the existing icon in place, including in YAML rules',async({page})=>{
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  await page.locator('#edit').click();
  await openPanel(page,'item','icon');
  const editor=page.locator('homepulse-card-editor'), file=editor.locator('#file');
  const image=page.locator('homepulse-card [data-item="1:0"] .icon img');
  const original=await upload(file,svg,image);
  const unsafe=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>void 0</script></svg>');
  await file.setInputFiles({...svg,buffer:unsafe});
  await expect(editor.locator('#status')).toContainText('kunne ikke læses');
  await expect(image).toHaveAttribute('src',original);
  await file.setInputFiles({...gif,buffer:Buffer.alloc(4*1024*1024+1)});
  await expect(editor.locator('#status')).toContainText('4 MB');
  await file.setInputFiles({...gif,buffer:Buffer.from('bad')});
  await expect(editor.locator('#status')).toContainText('kunne ikke læses');
  await page.locator('homepulse-card').evaluate((c,source)=>{
    const config=structuredClone(c.cfg);
    config.groups[1].items[0].style={state_colors:[{state:'on',icon_source:source}]};
    c.setConfig(config);
  },'data:image/svg+xml;base64,'+unsafe.toString('base64'));
  await expect(image).toHaveAttribute('src',original);
});

test('A large JPEG upload keeps detail up to the configured icon size and preserves its proportions',async({page})=>{
  await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
  const jpeg=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=480;
    canvas.height=240;
    return canvas.toDataURL('image/jpeg').split(',')[1];
  });
  await page.locator('#edit').click();
  await openPanel(page,'group','sizes');
  await page.locator('[name="style.icon_size"]').fill('180');
  await openPanel(page,'item','icon');
  await page.locator('homepulse-card-editor #file').setInputFiles({
    name:'icon.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpeg,'base64')
  });
  const img=page.locator('homepulse-card [data-item="1:0"] .icon img');
  await expect(img).toBeVisible();
  expect(await img.evaluate(el=>[el.naturalWidth,el.naturalHeight])).toEqual([180,90]);
});

async function expectMotion(image) {
  await image.evaluate(el=>el.decode());
  const first=await image.screenshot();
  // Sample the rendered icon, not just its URL or the first decoded frame.
  await expect.poll(async()=>!(await image.screenshot()).equals(first),{intervals:[50,90,130]}).toBe(true);
}

for (const [kind,value,base,override] of [
  ['state_colors','on',gif,svg],
  ['thresholds','30',svg,gif]
]) {
  test(`Animated ${base.name} and its ${kind} override survive YAML, reload and reset`,async({page})=>{
    await page.goto(pathToFileURL(resolve('dist/homepulse-demo.html')).href);
    await page.locator('#edit').click();
    const editor=page.locator('homepulse-card-editor');
    const button=page.locator('homepulse-card [data-item="1:0"]');
    const image=button.locator('.icon img');
    await openPanel(page,'item','icon');
    const original=await upload(editor.locator('#file'),base,image);
    await openPanel(page,'item','rules');
    const panel=editor.locator(`homepulse-colors [data-kind="${kind}"]`);
    const row=panel.locator(`[data-rule="${value}"]`);
    await panel.locator('summary').click();
    if (kind==='thresholds') {
      await panel.locator('[data-new]').fill(value);
      await panel.locator('[data-new]').press('Enter');
    }
    const saved=await upload(row.locator('[type=file]'),override,image);
    await expect(row.locator('.preview img')).toHaveAttribute('src',saved);
    await page.locator('#config').click();
    await page.locator('#apply').click();
    await page.reload();
    await expect(image).toHaveAttribute('src',saved);
    await expectMotion(image);
    await button.click();
    await expect(image).toHaveAttribute('src',original);
    await button.click();
    await expect(image).toHaveAttribute('src',saved);
    await page.locator('#edit').click();
    await openPanel(page,'item','rules');
    await panel.locator('summary').click();
    await row.locator('[data-reset-icon]').click();
    await expect(image).toHaveAttribute('src',original);
    await openPanel(page,'item','icon');
    await editor.locator('[data-cmd="clear-icon"]').click();
    await expect(button.locator('.icon ha-icon')).toBeVisible();
  });
}
