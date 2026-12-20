import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { strict as assert } from 'node:assert';

// Tie the screenshot to the public renderer and example rather than a runner's installed fonts.
if (process.env.HOMEPULSE_FIXTURE) throw Error('A README screenshot must use the public example.');
const html = 'dist/homepulse-demo.html';
const fixture=JSON.parse(readFileSync('demo/fixture.json','utf8'));
assert.ok(readFileSync(html,'utf8').includes('const HP_FIXTURE='+JSON.stringify(fixture)+','));
assert.ok(Object.keys(fixture.states).every(key=>key.split('.')[1].startsWith('demo_')));
const png='assets/homepulse.png';
const readme=readFileSync('README.md','utf8');
const digest=()=>createHash('sha256').update(readFileSync(html)).update(readFileSync(png)).digest('hex');
const marker=/<!-- preview-digest: (?:pending|[0-9a-f]{64}) -->/;
assert.match(readme,marker);
assert.ok(readme.includes('src="'+png+'"'));
if(process.argv.includes('--check')){
  assert.ok(readme.includes('<!-- preview-digest: '+digest()+' -->'),'Refresh the card preview with npm run screenshot.');
  console.log('README preview matches this demo and the saved image.');
} else {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    const page=await browser.newPage({viewport:{width:1250,height:1200},deviceScaleFactor:1.5,colorScheme:'dark'});
    await page.goto(pathToFileURL(resolve(html)).href);
    const card=page.locator('homepulse-card');
    const expected=fixture.config.groups.reduce((n,g)=>n+g.items.length,0);
    assert.equal(await card.locator('[data-item]').count(),expected);
    await page.evaluate(()=>document.fonts.ready);
    await card.locator('ha-card').screenshot({path:png,animations:'disabled',omitBackground:true});
    writeFileSync('README.md',readme.replace(marker,'<!-- preview-digest: '+digest()+' -->'));
    console.log('Updated',png);
  } finally {await browser.close();}
}
