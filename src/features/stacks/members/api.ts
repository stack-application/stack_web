import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useUserId } from '@/features/auth/session';
import { avatarPublicUrl } from '@/features/auth/useMe';
import { live } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';
import type { JoinAnswer, JoinQuestion, StackRole } from '../types';

// ── 권한 ──────────────────────────────────────────────────────────────────
export type Permission = 'manage_info' | 'manage_home' | 'manage_boards' | 'manage_joins' | 'manage_members' | 'manage_classes';

export const PERMISSIONS: { key: Permission; label: string; desc: string }[] = [
  { key: 'manage_info', label: '기본 정보 바꾸기', desc: '로고 · 이름 · 주소' },
  { key: 'manage_home', label: '홈 꾸미기', desc: '홈 화면 글 · 사진 · 배너 · 새 글 · 버튼' },
  { key: 'manage_boards', label: '게시판 관리', desc: '그룹 · 게시판 만들기 · 바꾸기 · 읽기/쓰기 권한' },
  { key: 'manage_joins', label: '참여 관리', desc: '가입 방식 · 가입 신청 승인 · 초대 링크' },
  { key: 'manage_members', label: '멤버 관리', desc: '내보내기 · 차단 (나보다 낮은 멤버만)' },
  { key: 'manage_classes', label: '클래스 관리', desc: '만들기 · 바꾸기 · 멤버에게 주기 (내 클래스보다 낮은 것만)' },
];

export const ROLE_NAME: Record<StackRole, string> = { owner: '소유자', admin: '운영진', member: '멤버' };

// ── 오류 ──────────────────────────────────────────────────────────────────
const MESSAGES: Record<string, string> = {
  not_authenticated: '로그인이 필요해요.',
  account_inactive: '지금은 할 수 없어요.',
  forbidden: '권한이 없어요.',
  rank_too_low: '나보다 높거나 같은 클래스 · 멤버는 바꿀 수 없어요.',
  permission_too_high: '내가 가진 권한만 줄 수 있어요.',
  stack_pending_deletion: '삭제 예정인 Stack 이에요.',
  banned: '이 Stack 에서 차단되어 가입할 수 없어요.',
  join_closed: '지금은 가입을 받지 않아요.',
  invite_only: '초대 링크로만 가입할 수 있어요.',
  invite_invalid: '쓸 수 없는 초대 링크예요. 만료됐거나 횟수를 다 썼어요.',
  answer_required: '꼭 답해야 하는 질문이 있어요.',
  invalid_answer: '답을 확인해 주세요.',
  invalid_question: '가입 질문을 확인해 주세요. (제목 1~100자, 고르기는 선택지 2~10개 · 겹치지 않게)',
  join_limit: '가입할 수 있는 Stack 수를 넘었어요.',
  owner_cannot_leave: '소유자는 Stack 을 나갈 수 없어요.',
  member_not_found: '멤버를 찾을 수 없어요.',
  request_not_found: '이미 처리된 신청이에요.',
  invalid_class: '클래스 이름 · 색을 확인해 주세요.',
  duplicate_class: '같은 이름의 클래스가 있어요.',
  class_limit: '클래스는 30개까지 만들 수 있어요.',
  invalid_promotion: '등업 조건을 확인해 주세요. (0 이상의 정수)',
  duplicate_promotion: '한 클래스에는 등업 규칙을 하나만 둘 수 있어요.',
  invite_limit: '쓸 수 있는 초대 링크는 50개까지예요.',
  invalid_board: '게시판 이름 · 주소를 확인해 주세요.',
  invalid_group: '그룹 이름을 확인해 주세요.',
  duplicate_board_slug: '같은 주소의 게시판이 있어요.',
  board_limit: '게시판은 100개까지 만들 수 있어요.',
  group_limit: '그룹은 20개까지 만들 수 있어요.',
  invalid_reason: '사유는 200자까지 쓸 수 있어요.',
};
export const friendly = (e: { message: string }) => new Error(MESSAGES[e.message] ?? '처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw friendly(error);
  return data as T;
}

export const avatarOf = (r: { avatar_path: string | null; avatar_url: string | null }) => (r.avatar_path ? avatarPublicUrl(r.avatar_path) : r.avatar_url);

// ── 내 상태 ───────────────────────────────────────────────────────────────
export interface MyStatus {
  role: StackRole | null;
  permissions: Permission[];
  /** 위계 (소유자 1000002 · 운영진 1000001 · 멤버는 최고 클래스 위치) */
  rank: number | null;
  requested: boolean;
  banned: boolean;
}

export const statusKey = (stackId: string, uid: string | null) => ['stack-status', stackId, uid] as const;

/** 이 Stack 에서 나 (로그인 안 했으면 null) */
export function useMyStatus(stackId: string | undefined) {
  const uid = useUserId();
  return useQuery({
    queryKey: statusKey(stackId ?? '', uid),
    enabled: !!stackId && !!uid,
    staleTime: 30_000,
    queryFn: () => rpc<MyStatus | null>('my_stack_status', { p_stack: stackId }),
  });
}

/** 권한 하나 있는지 (불러오기 전·로그인 안 함 = false) */
export function useCan(stackId: string | undefined) {
  const { data } = useMyStatus(stackId);
  return (p: Permission) => !!data?.permissions.includes(p);
}

/** 내 소속 · 클래스 · 가입 신청 변경을 바로 반영 */
export function useMyStatusRealtime(stackId: string | undefined) {
  const uid = useUserId();
  const qc = useQueryClient();
  useEffect(() => {
    if (!stackId || !uid) return;
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: ['stack-status', stackId] });
      void qc.invalidateQueries({ queryKey: ['stacks'] });
    };
    const filter = `user_id=eq.${uid}`;
    return live(
      `stack-status:${stackId}:${uid}`,
      (ch) =>
        ch
          .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_member_classes', filter }, refresh)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_join_requests', filter }, refresh)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_classes', filter: `stack_id=eq.${stackId}` }, () => {
            refresh();
            void qc.invalidateQueries({ queryKey: ['stack-classes', stackId] });
          }),
      () => {
        refresh();
        void qc.invalidateQueries({ queryKey: ['stack-classes', stackId] });
      },
    );
  }, [stackId, uid, qc]);
}

// ── 클래스 ────────────────────────────────────────────────────────────────
export interface StackClass {
  id: string;
  name: string;
  color: string;
  position: number;
  permissions: Permission[];
  hoist: boolean;
}

export const classesKey = (stackId: string) => ['stack-classes', stackId] as const;

export function useClasses(stackId: string | undefined) {
  return useQuery({
    queryKey: classesKey(stackId ?? ''),
    enabled: !!stackId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stack_classes')
        .select('id, name, color, position, permissions, hoist')
        .eq('stack_id', stackId!)
        .order('position', { ascending: false })
        .returns<StackClass[]>();
      if (error) throw new Error('클래스를 불러오지 못했어요.');
      return data;
    },
  });
}

/** 클래스 목록 저장 (위 → 아래 순서) */
export const saveClasses = (stackId: string, classes: Pick<StackClass, 'id' | 'name' | 'color' | 'permissions' | 'hoist'>[]) =>
  rpc<void>('save_stack_classes', { p_stack: stackId, p_classes: classes });

// ── 멤버 ──────────────────────────────────────────────────────────────────
export interface Member {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  role: StackRole;
  joinedAt: string;
  /** 높은 클래스 순 */
  classes: string[];
}

type MemberRow = {
  user_id: string;
  handle: string;
  display_name: string;
  avatar_path: string | null;
  avatar_url: string | null;
  role: StackRole;
  joined_at: string;
  classes: string[];
};

export const membersKey = (stackId: string) => ['stack-members', stackId] as const;

export function useMembers(stackId: string, query: string, classId: string | null, enabled = true) {
  return useQuery({
    queryKey: [...membersKey(stackId), query, classId],
    enabled,
    staleTime: 15_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const r = await rpc<{ total: number; items: MemberRow[] }>('list_stack_members', {
        p_stack: stackId,
        p_query: query || null,
        p_class: classId,
        p_limit: 100,
        p_offset: 0,
      });
      return {
        total: r.total,
        items: r.items.map((m): Member => ({
          userId: m.user_id,
          handle: m.handle,
          displayName: m.display_name,
          avatarUrl: avatarOf(m),
          role: m.role,
          joinedAt: m.joined_at,
          classes: m.classes,
        })),
      };
    },
  });
}

export interface PersonRow {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
}
export interface JoinRequest extends PersonRow {
  answers: JoinAnswer[];
}
export interface Ban extends PersonRow {
  reason: string | null;
  bannedByName: string | null;
}

type PersonRaw = { user_id: string; handle: string; display_name: string; avatar_path: string | null; avatar_url: string | null; created_at: string };
const person = (r: PersonRaw): PersonRow => ({
  userId: r.user_id,
  handle: r.handle,
  displayName: r.display_name,
  avatarUrl: avatarOf(r),
  createdAt: r.created_at,
});

export const requestsKey = (stackId: string) => ['stack-join-requests', stackId] as const;
export function useJoinRequests(stackId: string, enabled: boolean) {
  return useQuery({
    queryKey: requestsKey(stackId),
    enabled,
    staleTime: 15_000,
    queryFn: async () =>
      (await rpc<(PersonRaw & { answers: JoinAnswer[] | null })[]>('list_join_requests', { p_stack: stackId })).map((r): JoinRequest => ({
        ...person(r),
        answers: r.answers ?? [],
      })),
  });
}

export const bansKey = (stackId: string) => ['stack-bans', stackId] as const;
export function useBans(stackId: string, enabled: boolean) {
  return useQuery({
    queryKey: bansKey(stackId),
    enabled,
    staleTime: 15_000,
    queryFn: async () =>
      (await rpc<(PersonRaw & { reason: string | null; banned_by_name: string | null })[]>('list_stack_bans', { p_stack: stackId })).map((r): Ban => ({
        ...person(r),
        reason: r.reason,
        bannedByName: r.banned_by_name,
      })),
  });
}

// ── 초대 ──────────────────────────────────────────────────────────────────
export interface Invite {
  code: string;
  expiresAt: string | null;
  maxUses: number | null;
  uses: number;
  revoked: boolean;
  createdAt: string;
}

export const invitesKey = (stackId: string) => ['stack-invites', stackId] as const;
export function useInvites(stackId: string, enabled: boolean) {
  return useQuery({
    queryKey: invitesKey(stackId),
    enabled,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stack_invites')
        .select('code, expires_at, max_uses, uses, revoked, created_at')
        .eq('stack_id', stackId)
        .order('created_at', { ascending: false })
        .limit(100)
        .returns<{ code: string; expires_at: string | null; max_uses: number | null; uses: number; revoked: boolean; created_at: string }[]>();
      if (error) throw new Error('초대 링크를 불러오지 못했어요.');
      return data.map((r): Invite => ({
        code: r.code,
        expiresAt: r.expires_at,
        maxUses: r.max_uses,
        uses: r.uses,
        revoked: r.revoked,
        createdAt: r.created_at,
      }));
    },
  });
}

/** 초대가 지금 쓸 수 있는지 */
export const inviteState = (i: Invite): 'ok' | 'revoked' | 'expired' | 'used_up' =>
  i.revoked ? 'revoked' : i.expiresAt && new Date(i.expiresAt) <= new Date() ? 'expired' : i.maxUses !== null && i.uses >= i.maxUses ? 'used_up' : 'ok';

export const inviteUrl = (slug: string, code: string) => `${window.location.origin}${import.meta.env.BASE_URL}s/${slug}/invite/${code}`;

// ── 동작 ──────────────────────────────────────────────────────────────────
/** answers: { 질문 id: 값 } */
export const joinStack = (stackId: string, answers?: Record<string, unknown> | null, invite?: string | null) =>
  rpc<'joined' | 'requested' | 'member'>('join_stack', { p_stack: stackId, p_answers: answers ?? null, p_invite: invite ?? null });
export const cancelJoinRequest = (stackId: string) => rpc<void>('cancel_join_request', { p_stack: stackId });
export const leaveStack = (stackId: string) => rpc<void>('leave_stack', { p_stack: stackId });
export const updateJoinSettings = (stackId: string, mode: JoinMode, questions: JoinQuestion[]) =>
  rpc<void>('update_join_settings', {
    p_stack: stackId,
    p_mode: mode,
    p_questions: questions.map((q) => ({
      ...q,
      title: q.title.trim(),
      description: q.description.trim(),
      options: q.type === 'single' || q.type === 'multi' ? q.options.map((o) => o.trim()) : [],
    })),
  });
export const reviewJoinRequest = (stackId: string, userId: string, approve: boolean) =>
  rpc<void>('review_join_request', { p_stack: stackId, p_user: userId, p_approve: approve });
export const createInvite = (stackId: string, hours: number | null, maxUses: number | null) =>
  rpc<string>('create_stack_invite', { p_stack: stackId, p_expires_hours: hours, p_max_uses: maxUses });
export const revokeInvite = (stackId: string, code: string) => rpc<void>('revoke_stack_invite', { p_stack: stackId, p_code: code });
export const kickMember = (stackId: string, userId: string, ban: boolean, reason: string | null) =>
  rpc<void>('kick_member', { p_stack: stackId, p_user: userId, p_ban: ban, p_reason: reason });
export const banUser = (stackId: string, userId: string, reason: string | null) =>
  rpc<void>('ban_user', { p_stack: stackId, p_user: userId, p_reason: reason });
export const unbanUser = (stackId: string, userId: string) => rpc<void>('unban_user', { p_stack: stackId, p_user: userId });
export const setMemberAdmin = (stackId: string, userId: string, admin: boolean) =>
  rpc<void>('set_member_admin', { p_stack: stackId, p_user: userId, p_admin: admin });
export const setMemberClasses = (stackId: string, userId: string, classIds: string[]) =>
  rpc<void>('set_member_classes', { p_stack: stackId, p_user: userId, p_class_ids: classIds });

export type JoinMode = 'open' | 'approval' | 'invite' | 'closed';

export interface InvitePreview {
  stackId: string;
  slug: string;
  name: string;
  logoPath: string | null;
  logoColor: string;
  status: 'ok' | 'closed' | 'revoked' | 'expired' | 'used_up';
}
export async function getInvite(code: string): Promise<InvitePreview | null> {
  const { data, error } = await supabase.rpc('get_stack_invite', { p_code: code });
  if (error) throw new Error('초대 링크를 확인하지 못했어요.');
  if (!data) return null;
  const d = data as { stack_id: string; slug: string; name: string; logo_path: string | null; logo_color: string; status: InvitePreview['status'] };
  return { stackId: d.stack_id, slug: d.slug, name: d.name, logoPath: d.logo_path, logoColor: d.logo_color, status: d.status };
}

/** 멤버 관련 화면 새로고침 */
export function refreshMembers(qc: ReturnType<typeof useQueryClient>, stackId: string) {
  void qc.invalidateQueries({ queryKey: membersKey(stackId) });
  void qc.invalidateQueries({ queryKey: requestsKey(stackId) });
  void qc.invalidateQueries({ queryKey: bansKey(stackId) });
  void qc.invalidateQueries({ queryKey: ['stack-status', stackId] });
}
