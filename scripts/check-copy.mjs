import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const SRC = join(ROOT, 'apps/web/src');
const HTML = join(ROOT, 'apps/web/index.html');
const FORBIDDEN = /\b(cp|PV|MultiPV|UCI|nodes|seldepth|bestmove)\b/;
const CJK = /[\u4e00-\u9fff]/;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else if (entry.name.endsWith('.ts')) files.push(full);
  }
  return files;
}

function stringLiterals(text) {
  return text.match(/'([^'\\]|\\.)*'|"([^"\\]|\\.)*"|`([^`\\]|\\.)*`/g) ?? [];
}

const hits = [];
const files = await walk(SRC);
files.push(HTML);

for (const file of files) {
  const text = await readFile(file, 'utf8');
  if (file.endsWith('.html')) {
    const visible = text.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ');
    if (CJK.test(visible) && FORBIDDEN.test(visible)) {
      hits.push(`${relative(ROOT, file)}: HTML 可见文案包含引擎术语`);
    }
    continue;
  }

  for (const literal of stringLiterals(text)) {
    // 模板字符串里的 `${...}` 是代码，不是用户可见文案；先剥掉再检查。
    const visible = literal.replace(/\$\{[^}]*\}/g, ' ');
    if (!CJK.test(visible)) continue;
    const match = FORBIDDEN.exec(visible);
    if (match) hits.push(`${relative(ROOT, file)}: ${literal.slice(0, 80)}`);
  }
}

if (hits.length > 0) {
  console.error('[check:copy] 用户可见文案里出现了引擎术语：');
  for (const hit of hits) console.error(`- ${hit}`);
  process.exit(1);
}

console.log(`[check:copy] scanned ${files.length} files, 0 hits`);
