// 눌러 보는 화면을 한 파일로 묶는다: npm run demo  ->  demo/dist/index.html
// 론ERP 화면은 옆 폴더의 loanerp 저장소에서 읽는다(LOANERP_DIR 로 바꿀 수 있음).
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const erp = resolve(process.env.LOANERP_DIR ?? resolve(here, '../../../loanerp'), 'src/main/resources/static');
const read = (p) => readFile(p, 'utf8');
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('론ERP 화면이 바뀌었습니다. build.mjs 를 고치세요: ' + a); return s.replaceAll(a, b); };

let js = await read(erp + '/assets/js/planb-requests.js');
js = swap(js, "document.addEventListener('DOMContentLoaded', guard(async () => {", 'queueMicrotask(guard(async () => {');
js = swap(js, 'window.addEventListener(', 'bus.addEventListener(');
js = swap(js, 'window.Notification', 'false');
const page = {
  name: 'erp-page',
  setup(b) {
    b.onResolve({ filter: /^erp-page$/ }, () => ({ path: 'erp-page', namespace: 'erp' }));
    b.onLoad({ filter: /.*/, namespace: 'erp' }, () => ({ contents: `export function SCRIPT_MOUNT({ fetch, API_BASE_URL, escHtml, bus }) {\n${js}\n}`, loader: 'js' }));
  },
};
const out = await build({ entryPoints: [here + '/main.js'], bundle: true, format: 'esm', target: 'es2022', minify: true, write: false, plugins: [page], legalComments: 'none', charset: 'utf8' });

const html = await read(erp + '/pages/contract/planb_requests.html');
const inner = html.match(/<div class="content-wrapper">([\s\S]*?)<\/div>\s*<script/)[1];
const erpCss = await read(erp + '/assets/css/contract/planb_requests.css');
const font = async (f) => 'data:font/woff2;base64,' + (await readFile(resolve(here, '../public/fonts/' + f))).toString('base64');
let css = await read(resolve(here, '../public/app.css'));
for (const f of ['r.woff2', 'b.woff2']) css = css.replace(`fonts/${f}`, await font(f));
// 론ERP 규칙이 중개 화면에 번지지 않게 #e 안으로 가둔다.
const scoped = `@scope (#e) { ${erpCss} }`;

const shell = (await read(here + '/shell.html')).replace('/*APP*/', () => css).replace('/*ERP*/', () => scoped).replace('<!--ERP-->', () => inner).replace('/*JS*/', () => out.outputFiles[0].text.replaceAll('</script', '<\\/script'));
await mkdir(here + '/dist', { recursive: true });
await writeFile(here + '/dist/index.html', shell);
console.log('demo/dist/index.html', Math.round(shell.length / 1024) + 'KB');
