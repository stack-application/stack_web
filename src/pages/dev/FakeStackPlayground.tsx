import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { POST_MEDIA_PREFIX } from '@/features/posts/api';
import type { Session } from '@supabase/supabase-js';
import { useAuth } from '@/features/auth/session';
import { meKey } from '@/features/auth/useMe';
import type { StackSummary } from '@/features/stacks/types';
import { myStatsKey } from '@/features/widgets/profile/profileConfig';
import { PRIVACY_VERSION, TERMS_VERSION } from '@/legal/documents';

/**
 * 개발 전용: 로그인 없이 운영진 화면 보기. 캐시에 가짜 Stack(내가 만든 것)을 넣고 그 설정으로 이동.
 * ?pending=1 이면 삭제 예정 상태, ?to=경로 로 이동. 서버에는 아무것도 쓰지 않는다.
 */
export function FakeStackPlayground() {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  useState(() => {
    const fake: StackSummary = {
      id: '00000000-0000-0000-0000-00000000dev1',
      slug: 'demo',
      name: '데모 Stack',
      description: '달콤한 디저트 이야기를 나눠요',
      icon: { color: '#83A1F3' },
      logoPath: null,
    bannerPath: null,
    bannerUrl: null,
      unread: 0,
      mentions: 0,
      role: 'owner',
      joinMode: 'open',
      joinQuestions: [
        { id: 'q-1', type: 'short', title: '닉네임을 알려 주세요', description: '', required: true, options: [] },
        { id: 'q-2', type: 'single', title: '어디서 알게 됐나요?', description: '', required: false, options: ['검색', '친구 추천', '기타'] },
        { id: 'q-3', type: 'agree', title: 'Stack 규칙에 동의해요', description: '규칙을 어기면 내보낼 수 있어요.', required: true, options: [] },
      ],
      deletionScheduledFor: params.get('pending') ? new Date(Date.now() + 2.6 * 86400e3).toISOString() : null,
    };
    qc.setQueryDefaults(['stacks'], { staleTime: Infinity });
    qc.setQueryData(['stacks', 'mine', null], [fake]);
    // ?me=1 : 가짜 로그인 (화면 확인용 — 서버 요청은 로그인 없이 나가므로 실패함)
    if (params.get('me')) {
      const uid = '00000000-0000-0000-0000-00000000dev2';
      qc.setQueryDefaults(['me'], { staleTime: Infinity });
      qc.setQueryDefaults(['stack-my-stats'], { staleTime: Infinity });
      qc.setQueryData(meKey(uid), {
        id: uid,
        handle: 'macaron_lover',
        displayName: '마카롱',
        avatarUrl: null,
        avatarPath: null,
        googleAvatarUrl: null,
        createdAt: '2023-09-09T00:00:00Z',
        deletionScheduledFor: null,
        termsVersion: TERMS_VERSION,
        privacyVersion: PRIVACY_VERSION,
        agreedAt: '2023-09-09T00:00:00Z',
      });
      qc.setQueryData(['stacks', 'mine', uid], [fake]);
      qc.setQueryData(myStatsKey(fake.id, uid), { role: 'owner', joinedAt: '2023-09-09T00:00:00Z', visits: 2189, posts: 19, comments: 47, likes: 2 });
      // 멤버 · 클래스 · 참여 화면용
      for (const k of ['stack-status', 'stack-classes', 'stack-members', 'stack-join-requests', 'stack-bans', 'stack-invites'])
        qc.setQueryDefaults([k], { staleTime: Infinity });
      // ?role=member : 일반 멤버로 보기 (등업 조건 창 등)
      qc.setQueryData(['stack-status', fake.id, uid], {
        role: params.get('role') === 'member' ? 'member' : 'owner',
        permissions: ['manage_boards', 'manage_classes', 'manage_home', 'manage_info', 'manage_joins', 'manage_members'],
        rank: 1000002,
        requested: false,
        banned: false,
      });
      const cls = [
        { id: 'c1', name: '스태프', color: '#E88381', position: 3, permissions: ['manage_members', 'manage_joins'], hoist: true },
        { id: 'c2', name: '디자이너', color: '#B69CF0', position: 2, permissions: [], hoist: true },
        { id: 'c3', name: '새싹', color: '#6ECF9A', position: 1, permissions: [], hoist: false },
      ];
      qc.setQueryData(['stack-classes', fake.id], cls);
      // 상점: 내 포인트 · 가진 물건 (화면 확인용)
      for (const k of ['wallet', 'my-items']) qc.setQueryDefaults([k], { staleTime: Infinity });
      qc.setQueryData(['wallet', uid], { balance: 2480, earned: 3100, streak: 6, lastCheckIn: null });
      qc.setQueryData(['my-items', uid], {
        owned: new Set(['frame_glow', 'effect_shine', 'title_star']),
        equipped: { frame: 'frame_glow', effect: 'effect_shine', title: 'title_star' },
        titleText: '새벽 수다러',
      });
      // 자동 등업: 새싹(가입하면 바로) → 디자이너(조건) · 등업 조건 창의 내 진행
      qc.setQueryDefaults(['stack-promotions'], { staleTime: Infinity });
      qc.setQueryDefaults(['promotion-progress'], { staleTime: Infinity });
      qc.setQueryData(['stack-promotions', fake.id], [
        { classId: 'c3', minDays: 0, minVisits: 0, minPosts: 0, minComments: 0, replaceLower: true },
        { classId: 'c2', minDays: 7, minVisits: 5, minPosts: 3, minComments: 10, replaceLower: true },
      ]);
      qc.setQueryData(['promotion-progress', fake.id, uid], {
        joinedAt: new Date(Date.now() - 4 * 864e5).toISOString(),
        visits: 5,
        posts: 1,
        comments: 6,
        done: ['c3'],
      });
      const person = (n: number, name: string) => ({
        userId: `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`,
        handle: `user${n}`,
        displayName: name,
        avatarUrl: null,
      });
      qc.setQueryData(['stack-members', fake.id, '', null], {
        total: 6,
        items: [
          { ...person(0, '마카롱'), userId: uid, handle: 'macaron_lover', role: 'owner', joinedAt: '2023-09-09T00:00:00Z', classes: [] },
          { ...person(1, '라떼'), role: 'admin', joinedAt: '2023-10-01T00:00:00Z', classes: ['c2'] },
          { ...person(2, '모카'), role: 'member', joinedAt: '2023-11-02T00:00:00Z', classes: ['c1', 'c3'] },
          { ...person(3, '바닐라'), role: 'member', joinedAt: '2024-01-12T00:00:00Z', classes: ['c2'] },
          { ...person(4, '쿠키'), role: 'member', joinedAt: '2024-03-03T00:00:00Z', classes: ['c3'] },
          { ...person(5, '초코'), role: 'member', joinedAt: '2024-05-20T00:00:00Z', classes: [] },
        ],
      });
      qc.setQueryData(
        ['stack-join-requests', fake.id],
        [
          {
            ...person(6, '딸기'),
            createdAt: '2024-06-01T00:00:00Z',
            answers: [
              { id: 'q-1', type: 'short', title: '닉네임을 알려 주세요', value: '딸기우유' },
              { id: 'q-4', type: 'long', title: '가입하려는 이유', value: '친구가 추천해 줘서 왔어요!\n같이 그림 그리고 싶어요.' },
              { id: 'q-2', type: 'single', title: '어디서 알게 됐나요?', value: '친구 추천' },
              { id: 'q-5', type: 'multi', title: '관심 있는 것', value: ['그림', '음악'] },
              { id: 'q-3', type: 'agree', title: 'Stack 규칙에 동의해요', value: true },
            ],
          },
        ],
      );
      qc.setQueryData(['stack-bans', fake.id], [{ ...person(7, '스팸봇'), createdAt: '2024-05-01T00:00:00Z', reason: '광고 도배', bannedByName: '마카롱' }]);
      qc.setQueryData(
        ['stack-invites', fake.id],
        [
          {
            code: 'Ab3dEf7h',
            expiresAt: new Date(Date.now() + 5 * 86400e3).toISOString(),
            maxUses: 10,
            uses: 3,
            revoked: false,
            createdAt: new Date().toISOString(),
          },
        ],
      );
      qc.setQueryDefaults(['stack-boards'], { staleTime: Infinity });
      qc.setQueryDefaults(['board-can-write'], { staleTime: Infinity });
      const board = (id: string, groupId: string | null, slug: string, name: string, icon: string, extra = {}) => ({
        id,
        kind: 'posts',
        groupId,
        slug,
        name,
        description: null,
        icon,
        layout: 'list',
        readAccess: 'everyone',
        writeAccess: 'members',
        readClasses: [],
        writeClasses: [],
        prefixes: [],
        prefixRequired: false,
        ...extra,
      });
      const boards = [
        board('b1', 'g1', 'notice', '공지사항', 'megaphone', { writeAccess: 'managers', description: '운영진이 알려 드려요' }),
        board('b2', 'g2', 'free', '자유게시판', 'message-square', {
          description: '아무 이야기나 편하게',
          prefixes: [
            { id: '11111111-1111-4111-8111-111111111111', name: '질문', icon: 'circle-help', color: 'blue' },
            { id: '22222222-2222-4222-8222-222222222222', name: '후기', icon: '🍰', color: 'pink' },
            { id: '33333333-3333-4333-8333-333333333333', name: '잡담', icon: '', color: 'gray' },
          ],
        }),
        board('b3', 'g2', 'gallery', '사진첩', 'image', { layout: 'gallery' }),
        board('b4', 'g2', 'staff', '스태프 방', 'coffee', { readAccess: 'classes', readClasses: ['c1'], writeAccess: 'classes', writeClasses: ['c1'] }),
        board('b5', null, 'hello', '가입 인사', 'hand', { description: '새로 오신 분들 인사 나눠요', layout: 'feed' }),
        board('b6', 'g2', 'chat', '수다방', 'messages-square', { kind: 'chat', readAccess: 'members', description: '멤버끼리 편하게 이야기해요' }),
      ];
      qc.setQueryData(['stack-boards', fake.id, uid], {
        groups: [
          { id: 'g1', name: '공지' },
          { id: 'g2', name: '커뮤니티' },
        ],
        boards,
      });
      // 글쓰기 화면: 쓸 수 있는 게시판 (가짜라 저장 · 올리기는 실패)
      qc.setQueryData(['writable-boards', fake.id, uid, boards.map((b) => b.id).join(',')], boards);
      qc.setQueryData(['board-can-write', 'b2', uid], true);
      // 채팅방 (b6): 가짜 대화
      qc.setQueryData(['board-can-write', 'b6', uid], true);
      qc.setQueryDefaults(['stack-chat'], { staleTime: Infinity });
      const who = (id: string, name: string) => ({ id, name, handle: id, avatarUrl: null });
      const chat = (id: string, a: ReturnType<typeof who>, body: string, mins: number, extra = {}) => ({
        id,
        boardId: 'b6',
        author: a,
        body,
        content: null,
        replyTo: null,
        createdAt: new Date(Date.now() - mins * 60e3).toISOString(),
        deleted: false,
        ...extra,
      });
      const meP = who(uid, '마카롱');
      const ddal = who('u-ddal', '딸기');
      const choco = who('u-choco', '초코');
      qc.setQueryData(['stack-chat', 'b6'], {
        pages: [
          [
            chat('m7', meP, '좋아요! 그럼 토요일에 봐요', 2, { replyTo: 'm5' }),
            chat('m6', choco, '저도 갈래요 🙌', 4),
            chat('m5', ddal, '이번 주말에 디저트 카페 같이 가실 분?', 6),
            chat('m4', ddal, '', 9, { deleted: true }),
            chat('m3', choco, '오늘 구운 마카롱 진짜 잘 나왔어요', 70),
            chat('m2', choco, '꼬끄가 하나도 안 갈라졌어요', 69),
            chat('m1', meP, '안녕하세요 다들!', 60 * 26),
          ],
        ],
        pageParams: [null],
      });
      // 1:1 메시지 (/messages/jaehyung): 답장 · 반응 · 고친 · 지운 말풍선 모양 확인용
      qc.setQueryDefaults(['messages'], { staleTime: Infinity });
      const jh = { id: 'u-jh', handle: 'jaehyung', name: '전재형', avatarUrl: null };
      qc.setQueryData(['messages', 'peer', uid, 'jaehyung'], { person: jh, conversationId: 'conv1', blocked: false });
      const dm = (id: string, from: string, body: string, mins: number, extra = {}) => ({
        id, conversationId: 'conv1', senderId: from, body, content: null, createdAt: new Date(Date.now() - mins * 60e3).toISOString(),
        reactions: {}, replyTo: null, editedAt: null, deleted: false, ...extra,
      });
      qc.setQueryData(['messages', 'thread', 'conv1'], {
        pages: [[
          // 이어서 보낸 말풍선 (맨 아래만 꼬리 모서리)
          dm('d8', uid, '게시판 및 채팅방', 0.2),
          dm('d7', uid, '그게 나음', 0.4),
          dm('d6', uid, '그렇게 해 그럼', 0.6),
          dm('d5', jh.id, '좋아요 그럼 내일 봬요', 1, { replyTo: 'd4' }),
          dm('d4', uid, '안녕하슈', 2, { replyTo: 'd3', reactions: { '🫠': [jh.id] } }),
          dm('d3', jh.id, '하유', 4),
          dm('d2', uid, '', 6, { deleted: true, body: '지워진 메시지' }),
          dm('d1', jh.id, '오늘 시간 돼요?', 30, { editedAt: new Date().toISOString() }),
        ]],
        pageParams: [null],
      });
      // 이름 옆 배지 (역할 · 클래스)
      qc.setQueryDefaults(['stack-chat-people'], { staleTime: Infinity });
      qc.setQueryData(
        ['stack-chat-people', fake.id, [uid, 'u-ddal', 'u-choco'].sort().join(',')],
        new Map([
          [uid, { role: 'owner', classes: [] }],
          ['u-ddal', { role: 'admin', classes: ['c1'] }],
          ['u-choco', { role: 'member', classes: ['c2', 'c3'] }],
        ]),
      );
      useAuth.setState({ session: { user: { id: uid } } as Session, ready: true });
      // 알림 · 신고 · 운영자 (화면 확인용)
      const ago = (m: number) => new Date(Date.now() - m * 60e3).toISOString();
      const stackRef = { slug: 'demo', name: fake.name, icon: fake.icon };
      qc.setQueryData(['site-admin', uid], true);
      qc.setQueryData(['notifications', 'unread', uid], 2);
      qc.setQueryData(['notifications', 'list', uid], {
        pages: [[
          { id: 'n1', kind: 'comment', excerpt: '와 색감 진짜 예뻐요!', createdAt: ago(5), read: false, postId: 'p3', commentId: null, postTitle: '오늘 만든 마카롱 자랑해요', actor: { name: '현지', avatarUrl: null }, stack: stackRef },
          { id: 'n2', kind: 'report', excerpt: '스팸 · 광고 · 글', createdAt: ago(30), read: false, postId: 'p3', commentId: null, postTitle: '오늘 만든 마카롱 자랑해요', actor: null, stack: stackRef },
          { id: 'n3', kind: 'join_approved', excerpt: '', createdAt: ago(600), read: true, postId: null, commentId: null, postTitle: null, actor: null, stack: stackRef },
        ]],
        pageParams: [0],
      });
      const group = {
        targetType: 'post', targetId: 'p3', stack: { id: fake.id, slug: 'demo', name: fake.name }, count: 2, last: ago(30),
        reasons: ['spam', 'abuse'],
        items: [
          { id: 'r1', reason: 'spam', detail: '같은 광고를 계속 올려요', createdAt: ago(30), reporter: '현지' },
          { id: 'r2', reason: 'abuse', detail: '', createdAt: ago(90), reporter: '빵순이' },
        ],
        snapshot: { title: '오늘 만든 마카롱 자랑해요', excerpt: '처음으로 마카롱을 구워 봤어요. 꼬끄가 갈라지지 않아서 너무 뿌듯해요!', author_id: 'u1', author_name: '마카롱', post_id: 'p3' },
        action: null, handledAt: null, state: { exists: true, hidden: false },
      };
      qc.setQueryData(['reports', fake.id, 'open', uid], [group]);
      qc.setQueryData(['reports', 'site', 'open', uid], [group, { ...group, targetType: 'stack', targetId: fake.id, count: 1, reasons: ['illegal'], items: [group.items[0]], snapshot: { title: fake.name, excerpt: '', author_id: 'u1', author_name: '마카롱' } }]);
      qc.setQueryData(['suspensions'], [{ userId: 'u9', name: '광고봇', handle: 'adbot', until: new Date(Date.now() + 7 * 864e5).toISOString(), reason: '광고 도배' }]);
    }
    qc.setQueryData(['stacks', 'detail', 'demo'], fake);
    // Stack 정보 블록 (화면 확인용)
    qc.setQueryData(['stack-counts', fake.id], { members: 128, posts: 342, lastPostAt: new Date(Date.now() - 2 * 3600e3).toISOString() });
    qc.setQueryData(['stack-details', fake.id], {
      created_at: new Date(Date.now() - 45 * 864e5).toISOString(),
      owner: { id: 'u1', display_name: '마카롱', avatar_url: null, avatar_path: null },
    });
    // 글 목록 (전체 글): 가짜 글 몇 개
    const me = params.get('me') ? (useAuth.getState().session?.user.id ?? null) : null;
    const post = (n: number, title: string, extra: Record<string, unknown> = {}) => ({
      id: `p${n}`,
      number: n,
      boardId: 'b2',
      prefixId: null as string | null,
      thumbUrl: null as string | null,
      title,
      excerpt: '',
      hasImage: false,
      notice: false,
      views: n * 7,
      likes: n % 3,
      comments: n % 4,
      createdAt: new Date(Date.now() - n * 3600e3).toISOString(),
      author: { id: 'u1', handle: 'macaron_lover', displayName: '마카롱', avatarUrl: null },
      ...extra,
    });
    qc.setQueryData(['stack-posts', fake.id, 'all', '', me], {
      pages: [
        [
          post(3, '오늘 만든 마카롱 자랑해요', { hasImage: true, prefixId: '22222222-2222-4222-8222-222222222222' }),
          post(2, '디저트 맛집 추천 받아요', { prefixId: '11111111-1111-4111-8111-111111111111' }),
          post(1, '가입 인사 드려요'),
        ],
      ],
      pageParams: [0],
    });
    // 자유게시판 · 말머리로 거른 목록
    const freePosts = [
      post(3, '오늘 만든 마카롱 자랑해요', { hasImage: true, prefixId: '22222222-2222-4222-8222-222222222222' }),
      post(2, '디저트 맛집 추천 받아요', { prefixId: '11111111-1111-4111-8111-111111111111' }),
    ];
    qc.setQueryData(['stack-posts', fake.id, 'b2', '', me], { pages: [freePosts], pageParams: [0] });
    // 공지 (자유게시판 · 전체 글 맨 위)
    const notice = post(9, '자유게시판 이용 규칙', { notice: true, excerpt: '서로 존중해 주세요.' });
    qc.setQueryData(['stack-posts', fake.id, 'notices', 'b2', me], [notice]);
    qc.setQueryData(['stack-posts', fake.id, 'notices', 'all', me], [notice]);
    // 사진첩(갤러리) · 가입 인사(피드)
    const sun = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/post-media/1aa52f96-7e5b-4b0e-b1be-063e2828ef27/2f95bdcf-03ce-4618-b264-0e377473a5c6/df9f78cb-6076-480b-b066-e09e49055111.webp`;
    qc.setQueryData(['stack-posts', fake.id, 'b3', '', me], {
      pages: [[
        post(8, '해바라기 밭 다녀왔어요', { boardId: 'b3', hasImage: true, thumbUrl: sun, comments: 4 }),
        post(7, '오늘의 마카롱', { boardId: 'b3', hasImage: true, thumbUrl: sun }),
        post(6, '사진 없는 글', { boardId: 'b3' }),
        post(5, '여름 하늘', { boardId: 'b3', hasImage: true, thumbUrl: sun, comments: 1 }),
      ]],
      pageParams: [0],
    });
    // 공지도 게시판 보기 형태(갤러리 · 피드)대로 보이는지
    qc.setQueryData(['stack-posts', fake.id, 'notices', 'b3', me], [post(10, '사진첩 올리는 방법', { boardId: 'b3', notice: true, hasImage: true, thumbUrl: sun })]);
    qc.setQueryData(['stack-posts', fake.id, 'b5', '', me], {
      pages: [[
        post(4, '안녕하세요 새로 왔어요!', { boardId: 'b5', excerpt: '디저트 좋아하는 대학생이에요. 마카롱 만드는 법 배우고 싶어서 가입했어요. 잘 부탁드려요!', hasImage: true, thumbUrl: sun }),
        post(1, '가입 인사 드려요', { boardId: 'b5', excerpt: '반가워요. 앞으로 자주 올게요.' }),
      ]],
      pageParams: [0],
    });
    qc.setQueryData(['stack-posts', fake.id, 'notices', 'b5', me], [post(11, '가입 인사는 이렇게 남겨 주세요', { boardId: 'b5', notice: true, excerpt: '어떻게 알고 오셨는지, 좋아하는 디저트를 적어 주세요.' })]);
    for (const id of ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'])
      qc.setQueryData(['stack-posts', fake.id, 'b2', '', me, id], { pages: [freePosts.filter((p) => p.prefixId === id)], pageParams: [0] });
    // 글 보기 (p3) · 댓글 (답글 줄기 포함)
    const para = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
    qc.setQueryData(['stack-post', 'p3', me], {
      ...post(3, '오늘 만든 마카롱 자랑해요', { hasImage: false, prefixId: '22222222-2222-4222-8222-222222222222' }),
      stackId: fake.id,
      content: para('처음으로 마카롱을 구워 봤어요. 꼬끄가 갈라지지 않아서 너무 뿌듯해요!'),
      editedAt: null,
      author: { id: me ?? 'u1', handle: 'macaron_lover', displayName: '마카롱', avatarUrl: null },
    });
    const person = (id: string, displayName: string) => ({ id, handle: id, displayName, avatarUrl: null });
    const cmt = (id: string, author: ReturnType<typeof person>, text: string, mins: number, extra: Record<string, unknown> = {}) => ({
      id,
      postId: 'p3',
      parentId: null,
      replyToUser: null,
      author,
      content: para(text),
      hasImage: false,
      deleted: false,
      replyCount: 0,
      likeCount: 0,
      liked: false,
      createdAt: new Date(Date.now() - mins * 60e3).toISOString(),
      editedAt: null,
      ...extra,
    });
    const a = person('u2', '현지'),
      b = person('u3', '디저트러버'),
      c = person('u4', '빵순이');
    qc.setQueryData(
      ['post-comments', 'p3', me],
      [
        {
          root: cmt('c1', a, '와 색감 진짜 예뻐요! 레시피 공유해 주실 수 있나요?', 90, { replyCount: 3 }),
          replies: [
            cmt('c2', person(me ?? 'u1', '마카롱'), '감사해요! 다음 글에 정리해서 올릴게요', 80, { parentId: 'c1' }),
            cmt('c3', b, '저도 궁금해요 꼭 올려 주세요', 60, { parentId: 'c1' }),
            cmt('c4', c, '머랭 단계가 제일 어렵더라고요', 30, { parentId: 'c1', replyToUser: { id: 'u3', displayName: '디저트러버' } }),
          ],
        },
        { root: cmt('c5', b, '꼬끄 표면이 매끈하네요. 몇 도에서 구우셨어요?', 20, { likeCount: 4 }), replies: [] },
      ],
    );
    // 홈: ?home=1 이면 꾸며진 홈 (아니면 없음)
    qc.setQueryData(
      ['stack-home', fake.id],
      params.get('home')
        ? {
            updatedAt: new Date().toISOString(),
            content: {
              type: 'doc',
              content: [
                {
                  type: 'banner',
                  attrs: {
                    ratio: '3',
                    // 가짜 주소 (사진은 안 보이지만 넘김 확인용)
                    slides: [1, 2, 3].map((k) => ({ src: `${POST_MEDIA_PREFIX}demo/banner-${k}.webp`, href: '' })),
                  },
                },
                { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: '마카롱에 오신 걸 환영해요' }] },
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: '디저트를 좋아하는 사람들이 모여 이야기를 나눠요. 처음 오셨다면 가입 인사부터 남겨 주세요.' }],
                },
                { type: 'linkButton', attrs: { label: '가입 인사 쓰러 가기', href: 'https://example.com', look: 'accent', align: 'left' } },
                { type: 'stackInfo', attrs: { show: 'desc,stats,owner,join,activity,button' } },
                { type: 'recentPosts', attrs: { board: 'all', count: 5 } },
              ],
            },
          }
        : null,
    );
    return true;
  });
  return <Navigate to={params.get('to') ?? '/s/demo/settings'} replace />;
}
