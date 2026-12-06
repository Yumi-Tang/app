/* check.mjs — 发布前自检（零依赖，只用 Node 内置模块）
 * 检查四件事：
 *   1. sw.js 的 SHELL 清单：每项文件真实存在，且 js/ 下每个模块都被登记
 *   2. 版本一致性：package.json / js/core/util.js / sw.js / README.md 必须一致
 *   3. 模块引用：js 内的相对 import 路径必须能解析到真实文件
 *   4. 遗留调试代码：debugger / console.log / TODO / FIXME
 * 用法：npm run check
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warns = [];

const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const fail = msg => errors.push(msg);
const warn = msg => warns.push(msg);

/* ---------- 1. 离线壳清单 ---------- */
function walkJs(dir, out = []) {
  for (const ent of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = dir + '/' + ent.name;
    if (ent.isDirectory()) walkJs(rel, out);
    else if (ent.name.endsWith('.js')) out.push(rel);
  }
  return out;
}

const swText = read('sw.js');
const versionLine = (swText.match(/const VERSION\s*=\s*'([^']+)'/) || [])[1];
if (!versionLine) fail('sw.js 里找不到 const VERSION');

const shellBlock = (swText.match(/const SHELL\s*=\s*\[([\s\S]*?)\]/) || [])[1] || '';
const shell = [...shellBlock.matchAll(/'([^']+)'/g)].map(m => m[1]);
if (!shell.length) fail('sw.js 里找不到 SHELL 清单');

const shellPaths = new Set();
for (const item of shell) {
  const rel = item.replace(/^\.\//, '') || 'index.html';
  shellPaths.add(rel);
  if (!existsSync(join(ROOT, rel))) fail(`SHELL 登记了不存在的文件：${item}`);
}

const allJs = walkJs('js');
for (const rel of allJs) {
  if (!shellPaths.has(rel)) warn(`未登记到离线壳，装到桌面后离线会缺这个模块：${rel}`);
}

/* ---------- 2. 版本一致性 ---------- */
const pkg = JSON.parse(read('package.json'));
const appVersion = (read('js/core/util.js').match(/export const APP_VERSION\s*=\s*'([^']+)'/) || [])[1];
const swVersion = versionLine ? versionLine.replace(/^yumi-v/, '') : '';
const readmeVersion = (read('README.md').match(/^v(\d+\.\d+\.\d+)\s*·\s*\d{4}\.\d{2}/m) || [])[1] || '';

const versions = [
  ['package.json', pkg.version],
  ['js/core/util.js APP_VERSION', appVersion],
  ['sw.js VERSION', swVersion],
  ['README.md 页脚', readmeVersion]
];
if (!appVersion) fail('js/core/util.js 里找不到 APP_VERSION');
if (!readmeVersion) fail('README.md 页脚缺少 v1.x.x · 年.月');
for (const [name, v] of versions) {
  if (v && v !== pkg.version) fail(`版本号不一致：${name} = ${v}，package.json = ${pkg.version}`);
}

/* ---------- 3. 模块引用 ---------- */
for (const rel of allJs) {
  const src = read(rel);
  const specs = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(m => m[1]);
  for (const spec of specs) {
    if (!spec.startsWith('.')) continue;
    const target = join(ROOT, dirname(rel), spec);
    if (!existsSync(target)) fail(`${rel} 引用了不存在的模块：${spec}`);
  }
}

/* ---------- 4. 遗留调试代码 ---------- */
const scanFiles = [...allJs, 'sw.js', 'js/app.js'];
for (const rel of new Set(scanFiles)) {
  const lines = read(rel).split('\n');
  lines.forEach((line, i) => {
    const at = `${rel}:${i + 1}`;
    if (/\bdebugger\b/.test(line)) fail(`${at} 残留 debugger`);
    if (/console\.log\s*\(/.test(line)) warn(`${at} 残留 console.log`);
    if (/\b(TODO|FIXME|XXX)\b/.test(line)) warn(`${at} 残留 ${line.match(/\b(TODO|FIXME|XXX)\b/)[1]}`);
  });
}

/* ---------- 输出 ---------- */
if (warns.length) {
  console.log(`⚠ ${warns.length} 条提示：`);
  warns.forEach(w => console.log('  · ' + w));
}
if (errors.length) {
  console.log(`\n✗ 自检未通过，${errors.length} 个问题：`);
  errors.forEach(e => console.log('  · ' + e));
  process.exit(1);
}
console.log(`\n✓ 自检通过：${allJs.length} 个模块、${shell.length} 项离线壳、版本 v${pkg.version}`);
