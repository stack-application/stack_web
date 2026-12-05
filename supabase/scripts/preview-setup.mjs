// 링크 미리보기 자동 배포 준비 — GitHub 토큰을 Vault 에 넣음 (다시 실행하면 바꿈)
//   npm run preview:setup
//
// 토큰 만들기: GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token
//   · Resource owner: stack-application · Repository access: Only select repositories → stack_web
//   · Permissions → Repository permissions → Contents: Read and write (배포 요청에 필요한 것은 이것 하나)
// 붙여 넣은 토큰은 화면에 보이지 않고, Vault 에만 저장된다 ('stack_github_dispatch_token').
import postgres from 'postgres';
import { createInterface } from 'node:readline';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL 이 없습니다. supabase/.env 를 확인하세요.');

/** 입력을 화면에 보이지 않게 받기 */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

const token = await askHidden('GitHub 토큰을 붙여 넣고 Enter: ');
if (!/^(github_pat_|ghp_)[A-Za-z0-9_]+$/.test(token)) {
  console.log('토큰 모양이 아니에요 (github_pat_ 로 시작). 저장하지 않았어요.');
  process.exit(1);
}

// 저장 전에 토큰이 이 저장소에 쓸 수 있는지 확인 (배포는 하지 않음)
const res = await fetch('https://api.github.com/repos/stack-application/stack_web', {
  headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'stack-preview' },
});
if (!res.ok) {
  console.log(`토큰으로 저장소를 열지 못했어요 (${res.status}). 저장소 · 권한을 확인해 주세요. 저장하지 않았어요.`);
  process.exit(1);
}
const repo = await res.json();
if (!repo.permissions?.push) {
  console.log('토큰에 쓰기 권한(Contents: Read and write)이 없어요. 저장하지 않았어요.');
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { ssl: 'require', max: 1, onnotice: () => {} });
try {
  await sql`delete from vault.secrets where name = 'stack_github_dispatch_token'`;
  await sql`select vault.create_secret(${token}, 'stack_github_dispatch_token', 'Stack: 링크 미리보기 배포 요청 (GitHub)')`;
  console.log('저장했어요. 이제 Stack · 글이 바뀌면 몇 분 안에 미리보기가 새로 만들어져요.');
} finally {
  await sql.end();
}
