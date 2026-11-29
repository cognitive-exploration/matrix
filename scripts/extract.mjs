// 仕様（cognitive-exploration-lab/spec/catalogs）の表から catalog.json を作る。
// 仕様が正本。仕様を変えたら `pnpm sync` で作り直してコミットする。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** Markdown の表の行（| a | b |）をセルの配列にする。区切り行・見出し行は呼び出し側で除く */
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

/** 見出し `heading` の直後から次の同レベル以上の見出しまでの範囲を返す */
function section(md, heading) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => l.trim() === heading);
  if (start < 0) throw new Error(`見出しが見つからない: ${heading}`);
  const level = heading.match(/^#+/)[0].length;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => {
    const m = l.match(/^(#+)\s/);
    return m && m[1].length <= level;
  });
  return end < 0 ? rest : rest.slice(0, end);
}

/** 範囲内の表の本体行（ID で始まる行）を返す */
const rows = (lines, idPattern) =>
  lines.filter((l) => l.startsWith('|')).map(cells).filter((c) => idPattern.test(c[0]));

const strip = (s) => s.replace(/\*\*/g, '').replace(/`/g, '');

export function parseAspects(md) {
  const major = rows(section(md, '## 2. 大分類'), /^S\d\d$/).map(([id, name, summary]) => ({ id, name, summary, subs: [] }));
  const subs = rows(section(md, '## 3. 中分類（88）'), /^S\d\d\.\d\d$/);
  for (const [id, name, examples] of subs) {
    const parent = major.find((a) => a.id === id.slice(0, 3));
    if (!parent) throw new Error(`親のない中分類: ${id}`);
    parent.subs.push({ id, name, examples: strip(examples) });
  }
  return major;
}

export function parseOperations(md) {
  const map = rows(section(md, '### 1.1 暗記用 4×4 マップ（Map B）'), /^\d行目/);
  const groups = map.map((c, i) => ({
    row: i + 1,
    name: c[0].replace(/^\d行目：/, ''),
    ops: c.slice(1).map((x) => x.split(/\s+/)[0]),
  }));
  const ops = rows(section(md, '### 1.2 型シグネチャ・適用条件・自問'), /^C\d\d$/).map(([id, name, question, io, requires]) => {
    const g = groups.find((x) => x.ops.includes(id));
    if (!g) throw new Error(`Map B にない操作: ${id}`);
    return { id, name, question, io, requires, group: g.row, col: g.ops.indexOf(id) + 1, subs: [] };
  });
  for (const [id, name, example] of rows(section(md, md.match(/^### 1\.3 下位パターン（\d+）$/m)?.[0] ?? '### 1.3 下位パターン'), /^C\d\d\.\d\d$/)) {
    const parent = ops.find((o) => o.id === id.slice(0, 3));
    if (!parent) throw new Error(`親のない下位パターン: ${id}`);
    parent.subs.push({ id, name, example: strip(example) });
  }
  return { groups: groups.map(({ row, name }) => ({ row, name })), ops };
}

function main() {
  const specDir = resolve(process.argv[2] ?? resolve(here, '../../cognitive-exploration-lab/spec'));
  const aspectsPath = resolve(specDir, 'catalogs/aspects.md');
  const opsPath = resolve(specDir, 'catalogs/cognitive-operations.md');
  if (!existsSync(aspectsPath)) throw new Error(`仕様が見つからない: ${aspectsPath}`);
  const aspectsMd = readFileSync(aspectsPath, 'utf8');
  const aspects = parseAspects(aspectsMd);
  const { groups, ops } = parseOperations(readFileSync(opsPath, 'utf8'));
  let specCommit = null;
  try {
    specCommit = execSync('git rev-parse --short HEAD', { cwd: specDir }).toString().trim();
  } catch {}
  const version = aspectsMd.match(/v(\d+\.\d+)/)?.[1] ?? null;
  const catalog = { meta: { catalogVersion: version, specCommit }, aspects, groups, operations: ops };
  const out = resolve(here, '../src/data/catalog.json');
  writeFileSync(out, JSON.stringify(catalog, null, 1) + '\n');
  const n = (xs) => xs.reduce((a, x) => a + x.subs.length, 0);
  console.log(`様相 ${aspects.length}（中分類 ${n(aspects)}）・操作 ${ops.length}（下位パターン ${n(ops)}）→ ${out}（spec ${specCommit}）`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
