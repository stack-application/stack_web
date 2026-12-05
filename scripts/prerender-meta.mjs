// 링크 미리보기용 페이지 만들기 (빌드 뒤에 실행: node scripts/prerender-meta.mjs)
//
// 앱은 한 페이지짜리라 어느 주소로 들어와도 같은 index.html 이 뜬다. 메신저 · SNS 가 주소를 읽을 때는
// 스크립트를 돌리지 않으므로, Stack · 글마다 미리보기 정보(제목 · 설명 · 사진)를 넣은 HTML 을 미리 만들어 둔다.
// (덤으로 이 주소들은 404 대신 200 으로 응답)
// - 공개된 것만: 로그인하지 않은 사람 권한으로 읽으므로 비공개 게시판 · 가린 글 · 삭제 예정 Stack 은 빠짐
// - 배포 워크플로가 한 시간마다 다시 만듦 (그 사이 새로 생긴 Stack · 글은 기본 미리보기)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const DIST = 'dist';
const SITE = (process.env.SITE_URL ?? 'https://stack.snode.kr').replace(/\/$/, '');
if (existsSync('.env')) process.loadEnvFile('.env');
const API = process.env.VITE_SUPABASE_URL;
const KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!API || !KEY) throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY 가 필요합니다 (.env)');

const template = readFileSync(join(DIST, 'index.html'), 'utf8');
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** 기본 미리보기(index.html 의 값)를 이 페이지 것으로 바꿈 */
function page({ path, title, description, image, large = true, type = 'website', siteName, published }) {
  let html = template;
  const set = (attr, name, value) => {
    const re = new RegExp(`(<meta ${attr}="${name}" content=")[^"]*(")`);
    if (!re.test(html)) throw new Error(`index.html 에 ${name} 이 없음`);
    html = html.replace(re, `$1${esc(value)}$2`);
  };
  set('name', 'description', description);
  set('property', 'og:type', type);
  set('property', 'og:url', `${SITE}${path}`);
  set('property', 'og:title', title);
  set('property', 'og:description', description);
  set('name', 'twitter:title', title);
  set('name', 'twitter:description', description);
  if (siteName) set('property', 'og:site_name', siteName);
  if (image) {
    set('property', 'og:image', image);
    set('name', 'twitter:image', image);
    // 크기를 모르는 사진: 크기 · 종류 · 설명 줄은 빼고, 작은 카드(정사각 로고) 또는 큰 카드(글 사진)
    html = html.replace(/\s*<meta property="og:image:(type|width|height|alt)" content="[^"]*" \/>/g, '');
    set('name', 'twitter:card', large ? 'summary_large_image' : 'summary');
  }
  if (published) html = html.replace('</head>', `  <meta property="article:published_time" content="${esc(published)}" />\n  </head>`);
  const file = join(DIST, `${path.replace(/^\//, '')}.html`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

async function rest(query) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${API}/rest/v1/${query}`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${from}-${from + 999}`, 'Range-Unit': 'items' },
    });
    if (!res.ok) throw new Error(`${query.split('?')[0]} ${res.status} ${await res.text()}`);
    const chunk = await res.json();
    rows.push(...chunk);
    if (chunk.length < 1000) return rows;
  }
}

// ── 고정 화면 ──
const STATIC = {
  explore: ['Stack 탐색', '인기 · 활발한 · 새로운 Stack 을 둘러보고 마음에 드는 곳에 가입해요.'],
  terms: ['이용약관 · Stack', 'Stack 이용약관'],
  privacy: ['개인정보 처리방침 · Stack', 'Stack 개인정보 처리방침'],
  login: ['로그인 · Stack', '로그인하고 Stack 을 시작해요.'],
  notifications: ['알림 · Stack', null],
  settings: ['설정 · Stack', null],
  new: ['Stack 만들기', '이름 · 주소 · 로고만 정하면 나만의 커뮤니티를 바로 시작해요.'],
};
const baseDesc = template.match(/<meta name="description" content="([^"]*)"/)[1];
for (const [path, [title, desc]] of Object.entries(STATIC)) page({ path: `/${path}`, title, description: desc ?? baseDesc });

// ── Stack ──
const logoUrl = (p) => `${API}/storage/v1/object/public/stack-logos/${p}`;
const bannerUrl = (p) => `${API}/storage/v1/object/public/stack-banners/${p}`;
const stacks = await rest('stacks?select=id,slug,name,description,logo_path,banner_path&deletion_scheduled_for=is.null&order=created_at');
const stats = new Map((await rest('stack_stats?select=stack_id,member_count,post_count')).map((s) => [s.stack_id, s]));
const byId = new Map(stacks.map((s) => [s.id, s]));
for (const s of stacks) {
  const st = stats.get(s.id);
  const counts = st ? `멤버 ${st.member_count.toLocaleString('ko-KR')}명 · 글 ${st.post_count.toLocaleString('ko-KR')}개` : '';
  const about = clip(s.description, 140);
  page({
    path: `/s/${s.slug}`,
    title: s.name,
    description: [about, counts].filter(Boolean).join(' · ') || `${s.name} — Stack 커뮤니티`,
    // 배너가 있으면 큰 카드, 없으면 로고로 작은 카드
    image: s.banner_path ? bannerUrl(s.banner_path) : s.logo_path ? logoUrl(s.logo_path) : undefined,
    large: !!s.banner_path,
  });
}

// ── 글 (공개된 것, 최근 순) ──
const posts = await rest(
  'stack_posts?select=id,stack_id,title,excerpt,thumb_path,created_at,board:stack_boards!board_id(name),author:profiles!author_id(display_name)&order=created_at.desc&limit=5000',
);
let written = 0;
for (const p of posts) {
  const s = byId.get(p.stack_id);
  if (!s) continue;
  const by = [p.board?.name, p.author?.display_name].filter(Boolean).join(' · ');
  const body = clip(p.excerpt, 150);
  page({
    path: `/s/${s.slug}/p/${p.id}`,
    type: 'article',
    siteName: `${s.name} · Stack`,
    title: p.title || '제목 없음',
    description: [by, body].filter(Boolean).join(' — ') || s.name,
    image: p.thumb_path ? `${API}/storage/v1/object/public/post-media/${p.thumb_path}` : s.logo_path ? logoUrl(s.logo_path) : undefined,
    large: !!p.thumb_path,
    published: p.created_at,
  });
  written++;
}
console.log(`미리보기 페이지: 고정 ${Object.keys(STATIC).length} · Stack ${stacks.length} · 글 ${written}`);
