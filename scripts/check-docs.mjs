import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const README = join(ROOT, 'README.md');
const PKG = join(ROOT, 'package.json');

const errors = [];

let readme = '';
try {
  readme = await readFile(README, 'utf8');
} catch {
  errors.push('README.md 不存在');
}

if (readme) {
  if (!readme.includes('DeepFish v1 的重写版')) {
    errors.push('README 缺少“DeepFish v1 的重写版”声明');
  }
  if (!readme.includes('https://github.com/Btpp123/DeepFish')) {
    errors.push('README 缺少 v1 仓库地址');
  }
  for (const command of ['npm run dev', 'npm run test', 'npm run test:e2e', 'npm run check:secrets']) {
    if (!readme.includes(command)) errors.push(`README 缺少命令：${command}`);
  }
}

const pkg = JSON.parse(await readFile(PKG, 'utf8'));
for (const script of ['dev', 'test', 'test:e2e', 'check:secrets', 'check:copy', 'check:docs']) {
  if (!pkg.scripts?.[script]) errors.push(`package.json 缺少脚本：${script}`);
}

for (const doc of ['docs/需求分析与重构方案.md', 'docs/验收清单.md']) {
  try {
    await access(join(ROOT, doc));
  } catch {
    errors.push(`文档不存在：${doc}`);
  }
}

if (errors.length > 0) {
  console.error('[check:docs] 检查未通过：');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('[check:docs] README、命令表、文档链接一致');
