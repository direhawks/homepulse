import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { build } from 'esbuild';
import mdi from '@mdi/js';

const read = path => readFileSync(path,'utf8');
const {version} = JSON.parse(read('package.json'));
mkdirSync('dist',{recursive:true});
const card = `/* HomePulse ${version} */
(() => {
'use strict';
const HP_CSS=${JSON.stringify(read('src/card.css'))};
${['core','color-editor','editor','card'].map(file=>read('src/'+file+'.js')).join('\n')}
})();`;
new Script(card);
writeFileSync('dist/homepulse-card.js',card);
if (process.argv.includes('--card-only')) process.exit(0);

// Only the offline demo gets icons, YAML, mock states and services.
const fixture = JSON.parse(read(process.env.HOMEPULSE_FIXTURE || 'demo/fixture.json'));
const template = read('demo/index.html');
const simulator = read('demo/simulator.js');
const names = new Set([
  ...[card,template,simulator,JSON.stringify(fixture),read('demo/showcase.json')].flatMap(source=>
    Array.from(source.matchAll(/mdi:([a-z0-9-]+)/g), match=>match[1])),
  ...'lightbulb lamp floor-lamp sofa bed ceiling-light television desk alarm-light lock desktop-classic power-socket-eu server printer-3d fan fridge cctv cloud-check home tree weather-night shower-head power light-switch door wifi wifi-off speaker water coffee coffee-maker lightning-bolt curtain-blinds music lightbulb-group-outline car garage grass flower outdoor-lamp air-conditioner account fireplace power-plug power-standby water-percent thermometer led-strip desk-lamp home-automation'.split(' ')
]);
const paths = {};
for (const name of names) {
  const prop='mdi'+name.replace(/(^|-)([a-z0-9])/g,(_,p,c)=>c.toUpperCase());
  if (mdi[prop]) paths['mdi:'+name]=mdi[prop];
}
const yaml=await build({stdin:{contents:"export {parse,stringify} from 'yaml'",resolveDir:process.cwd()},
  globalName:'YAML',bundle:true,write:false,platform:'browser',minify:true,format:'iife',target:'es2022'});
const js = [yaml.outputFiles[0].text,card,`const HP_FIXTURE=${JSON.stringify(fixture)}, HP_ICONS=${JSON.stringify(paths)};`,simulator].join('\n');
new Script(js);
const license = [read('node_modules/yaml/LICENSE'),read('node_modules/@mdi/js/LICENSE'),read('demo/Apache-2.0.txt')].join('\n');
const demo = template.replace('<!--LICENSES-->',()=>`<!--${license.replaceAll('--','- -')}-->`)
  .replace('<!--DEMO-->',()=>`<script>${js.replace(/<\/script/gi,'<\\/script')}</script>`);
writeFileSync('dist/homepulse-demo.html',demo);
