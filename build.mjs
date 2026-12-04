// 단일 HTML 파일로 묶기: node build.mjs → dist/minu-jump.html
// CSS, JS, 얼굴 사진(base64)을 모두 한 파일에 넣어서 서버 없이도 열 수 있게 한다.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');

const stripModule = (src) => src
  .replace(/^import .*?;\s*$/gm, '')
  .replace(/^export (const|function|class|async function) /gm, '$1 ');

// 얼굴 사진 → data URI
const faceData = {};
for (const key of ['idle', 'jump', 'fall']) {
  const p = join(root, 'assets/minu/faces', `${key}.jpg`);
  if (existsSync(p)) faceData[key] = 'data:image/jpeg;base64,' + readFileSync(p).toString('base64');
}
// 전신 스프라이트(PNG)가 있으면 같이 넣기
const spriteData = {};
for (const key of ['idle', 'jump', 'fall']) {
  const p = join(root, 'assets/minu', `${key}.png`);
  if (existsSync(p)) spriteData[key] = 'data:image/png;base64,' + readFileSync(p).toString('base64');
}

let minu = stripModule(read('js/minu.js'))
  .replace('loadImg(MINU_FACES.basePath + f.file)', '(FACE_DATA[key] ? loadImg(FACE_DATA[key]) : Promise.resolve(null))')
  .replace('loadImg(MINU_SPRITE.basePath + file)', '(SPRITE_DATA[key] ? loadImg(SPRITE_DATA[key]) : Promise.resolve(null))');

const js = [
  `const FACE_DATA = ${JSON.stringify(faceData)};`,
  `const SPRITE_DATA = ${JSON.stringify(spriteData)};`,
  stripModule(read('js/background.js')),
  minu,
  stripModule(read('js/sound.js')),
  stripModule(read('js/game.js')),
].join('\n');

const html = read('index.html')
  .replace('<link rel="stylesheet" href="css/style.css" />', `<style>\n${read('css/style.css')}\n</style>`)
  .replace('<script type="module" src="js/game.js"></script>', () => `<script type="module">\n${js}\n</script>`);

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/minu-jump.html'), html);
writeFileSync(join(root, 'dist/_check.js'), js);
console.log('dist/minu-jump.html', (html.length / 1024).toFixed(0) + 'KB');
