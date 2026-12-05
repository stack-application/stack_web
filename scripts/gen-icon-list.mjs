// 이름으로 쓰는 아이콘(게시판 아이콘 등) 준비. dev · build 전에 자동으로 실행된다 (생성 파일은 git 에 넣지 않음).
//   · src/features/icons/lucideNames.json — 아이콘 고르기 목록 [정식 이름, 별칭 …]
//   · public/icons/lucide/<이름>.json      — 아이콘 모양 (화면은 쓰는 아이콘 파일만 받아서 그림)
//   · public/icons/emoji-ko.json           — 이모지 고르기 목록 (한국어 이름 · 검색어)
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const esm = new URL('node_modules/lucide-react/dist/esm/', root);
const src = readFileSync(new URL('dynamicIconImports.mjs', esm), 'utf8');

const byFile = new Map();
for (const [, name, file] of src.matchAll(/"([a-z0-9-]+)": \(\) => import\('\.\/icons\/([a-z0-9-]+)\.mjs'\)/g)) {
  if (!byFile.has(file)) byFile.set(file, []);
  byFile.get(file).push(name);
}

const out = new URL('public/icons/lucide/', root);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const [file, names] of byFile) {
  const mod = await import(new URL(`icons/${file}.mjs`, esm).href);
  const node = JSON.stringify(mod.__iconData.node.map(([tag, attrs]) => [tag, Object.fromEntries(Object.entries(attrs).filter(([k]) => k !== 'key'))]));
  for (const n of new Set([file, ...names])) writeFileSync(new URL(`${n}.json`, out), node);
}

const list = [...byFile]
  .map(([file, names]) => [file, ...names.filter((n) => n !== file)])
  .sort((a, b) => a[0].localeCompare(b[0]))
  .map((x) => (x.length === 1 ? x[0] : x));
writeFileSync(new URL('src/features/icons/lucideNames.json', root), JSON.stringify(list) + '\n');
console.log(`아이콘 ${list.length}개 준비`);

// 이모지 (한국어 이름 · 검색어): public/icons/emoji-ko.json — [이모지, 이름, 검색어, 묶음] (피부색 변형 · 구성 요소 제외)
const emoji = JSON.parse(readFileSync(new URL('node_modules/emojibase-data/ko/compact.json', root), 'utf8'))
  .filter((e) => e.group !== undefined && e.group !== 2)
  .sort((a, b) => a.order - b.order)
  .map((e) => [e.unicode, e.label, (e.tags ?? []).join(' '), e.group]);
writeFileSync(new URL('public/icons/emoji-ko.json', root), JSON.stringify(emoji));
console.log(`이모지 ${emoji.length}개 준비`);
