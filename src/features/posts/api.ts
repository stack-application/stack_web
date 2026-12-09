import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { useEffect } from 'react';
import { loadImageFile } from '@/components/image/loadImage';
import { useUserId } from '@/features/auth/session';
import { useBoards } from '@/features/stacks/boards/api';
import { avatarOf } from '@/features/stacks/members/api';
import { env } from '@/lib/env';
import { live } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';

/** 글 목록 한 줄 */
export interface PostListItem {
  id: string;
  number: number;
  boardId: string;
  /** 고른 말머리 (게시판의 말머리 목록에서 찾음) */
  prefixId: string | null;
  title: string;
  excerpt: string;
  hasImage: boolean;
  /** 대표 사진 (글의 첫 사진, 갤러리 보기) */
  thumbUrl: string | null;
  notice: boolean;
  views: number;
  likes: number;
  comments: number;
  createdAt: string;
  author: { id: string; handle: string; displayName: string; avatarUrl: string | null };
}
export interface Post extends PostListItem {
  stackId: string;
  content: JSONContent;
  editedAt: string | null;
  /** 내가 좋아요를 눌렀는지 (로그인했을 때만) */
  liked: boolean;
  /** 운영진이 가린 글 (작성자 · 운영진만 볼 수 있음) */
  hiddenAt: string | null;
}

export const LIST_COLUMNS =
  'id, number, board_id, prefix_id, title, excerpt, has_image, thumb_path, notice, view_count, like_count, comment_count, created_at, author:profiles!author_id(id, handle, display_name, avatar_url, avatar_path)';

export type Row = {
  id: string;
  number: number;
  board_id: string;
  prefix_id: string | null;
  title: string;
  excerpt: string;
  has_image: boolean;
  thumb_path: string | null;
  notice: boolean;
  view_count: number;
  like_count: number;
  comment_count: number;
  created_at: string;
  author: { id: string; handle: string; display_name: string; avatar_url: string | null; avatar_path: string | null } | null;
};
export const toItem = (r: Row): PostListItem => ({
  id: r.id,
  number: r.number,
  boardId: r.board_id,
  prefixId: r.prefix_id,
  title: r.title,
  excerpt: r.excerpt,
  hasImage: r.has_image,
  thumbUrl: r.thumb_path ? `${env.supabaseUrl}/storage/v1/object/public/post-media/${r.thumb_path}` : null,
  notice: r.notice,
  views: r.view_count,
  likes: r.like_count,
  comments: r.comment_count,
  createdAt: r.created_at,
  author: r.author
    ? { id: r.author.id, handle: r.author.handle, displayName: r.author.display_name, avatarUrl: avatarOf(r.author) }
    : { id: '', handle: '', displayName: '(탈퇴한 사용자)', avatarUrl: null },
});

/** 목록 대상: 게시판 id · 기본 항목 */
export type PostsTarget = string; // 'all' | 'popular' | 'mine' | 'commented' | 게시판 id
const PAGE = 20;
export const postsKey = (stackId: string) => ['stack-posts', stackId] as const;

/** 글 목록 (내려가면 이어서 PAGE 개씩). 검색어는 제목 · 요약에서. prefix: 게시판 안에서 이 말머리 글만 */
export function usePosts(stackId: string, target: PostsTarget | null, query: string, prefix: string | null = null, keepNotices = false) {
  const uid = useUserId();
  return useInfiniteQuery({
    queryKey: [...postsKey(stackId), target, query.trim(), uid, ...(prefix ? [prefix] : []), ...(keepNotices ? ['with-notices'] : [])],
    enabled: !!target,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: (last: PostListItem[], pages) => (last.length < PAGE ? undefined : pages.length * PAGE),
    queryFn: async ({ pageParam }) => {
      if ((target === 'mine' || target === 'commented') && !uid) return [];
      let q = supabase.from('stack_posts').select(LIST_COLUMNS).eq('stack_id', stackId);
      if (target === 'mine') q = q.eq('author_id', uid!);
      else if (target === 'commented') {
        // 내가 댓글을 단 글 (최근 것부터 500개까지)
        const { data: mine, error: e } = await supabase
          .from('stack_comments')
          .select('post_id')
          .eq('stack_id', stackId)
          .eq('author_id', uid!)
          .order('created_at', { ascending: false })
          .limit(500)
          .returns<{ post_id: string }[]>();
        if (e) throw new Error('글을 불러오지 못했어요.');
        const ids = [...new Set(mine.map((m) => m.post_id))];
        if (!ids.length) return [];
        q = q.in('id', ids);
      } else if (target !== 'all' && target !== 'popular') {
        q = q.eq('board_id', target!);
        if (prefix) q = q.eq('prefix_id', prefix);
      }
      // 공지는 맨 위에 따로 고정 (useNotices) → 일반 목록에서는 뺌. 검색 · 말머리로 거를 때는 그대로 둠
      // keepNotices: 공지를 따로 고정해 보여 주지 않는 곳(홈의 새 글 블록 등)은 공지도 그대로
      if (pinsNotices(target) && !query.trim() && !prefix && !keepNotices) q = q.eq('notice', false);
      const text = query
        .trim()
        .replace(/[%_,()\\]/g, ' ')
        .trim();
      // 제목 · 본문 전체 (body_text: 글 내용의 글자만, 서버 트리거가 채움)
      if (text) q = q.or(`title.ilike.%${text}%,body_text.ilike.%${text}%`);
      q =
        target === 'popular'
          ? q.order('like_count', { ascending: false }).order('view_count', { ascending: false }).order('created_at', { ascending: false })
          : q.order('created_at', { ascending: false });
      const { data, error } = await q.range(pageParam, pageParam + PAGE - 1).returns<Row[]>();
      if (error) throw new Error('글을 불러오지 못했어요.');
      return data.map(toItem);
    },
  });
}

/**
 * 맨 위에 고정할 공지 (게시판 하나 · 전체 글). 다른 목록(인기 · 내 글 등)에는 없음.
 * 일반 목록에서는 공지를 빼고 보여 줌 (두 번 나오지 않게) — usePosts 의 target 이 게시판 · 'all' 일 때
 */
export function useNotices(stackId: string, target: PostsTarget | null) {
  const uid = useUserId();
  const pinned = !!target && (target === 'all' || !['popular', 'mine', 'commented'].includes(target));
  return useQuery({
    queryKey: [...postsKey(stackId), 'notices', target, uid],
    enabled: pinned,
    staleTime: 30_000,
    queryFn: async () => {
      let q = supabase.from('stack_posts').select(LIST_COLUMNS).eq('stack_id', stackId).eq('notice', true);
      if (target !== 'all') q = q.eq('board_id', target!);
      const { data, error } = await q.order('created_at', { ascending: false }).limit(10).returns<Row[]>();
      if (error) throw new Error('공지를 불러오지 못했어요.');
      return data.map(toItem);
    },
  });
}
export const pinsNotices = (target: PostsTarget | null) => !!target && !['popular', 'mine', 'commented'].includes(target);

/** 새 글 · 고친 글 · 지운 글을 바로 (보는 사람 모두) */
export function usePostsRealtime(stackId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!stackId) return;
    const refresh = (p: { new: Record<string, unknown>; old: Record<string, unknown> }) => {
      void qc.invalidateQueries({ queryKey: postsKey(stackId) });
      const id = (p.new?.id ?? p.old?.id) as string | undefined;
      if (id) void qc.invalidateQueries({ queryKey: postKey(id) });
    };
    return live(
      `posts:${stackId}`,
      (ch) =>
        ch
          .on('postgres_changes', { event: '*', schema: 'public', table: 'stack_posts', filter: `stack_id=eq.${stackId}` }, refresh),
      () => {
        void qc.invalidateQueries({ queryKey: postsKey(stackId) });
        void qc.invalidateQueries({ queryKey: ['stack-post'] });
      },
    );
  }, [stackId, qc]);
}

export const postKey = (id: string) => ['stack-post', id] as const;
/** 글 하나 (읽을 수 없으면 null) */
export function usePost(id: string | undefined) {
  const uid = useUserId();
  return useQuery({
    queryKey: [...postKey(id ?? ''), uid],
    enabled: !!id,
    staleTime: 30_000,
    queryFn: async (): Promise<Post | null> => {
      // 내 좋아요: 정책상 내 것만 보이므로 붙여서 한 번에
      const { data, error } = await supabase
        .from('stack_posts')
        .select(`${LIST_COLUMNS}, stack_id, content, edited_at, hidden_at${uid ? ', my_like:stack_post_likes(user_id)' : ''}`)
        .eq('id', id!)
        .maybeSingle<Row & { stack_id: string; content: JSONContent; edited_at: string | null; hidden_at: string | null; my_like?: { user_id: string }[] }>();
      if (error) throw new Error('글을 불러오지 못했어요.');
      if (!data) return null;
      return { ...toItem(data), stackId: data.stack_id, content: data.content, editedAt: data.edited_at, liked: !!data.my_like?.length, hiddenAt: data.hidden_at };
    },
  });
}

/** 들어오면 조회수 하나 (같은 탭에서 같은 글은 한 번만) */
export function useRecordView(postId: string | undefined) {
  useEffect(() => {
    if (!postId) return;
    const key = `post:view:${postId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      /* 저장 공간이 없으면 그냥 셈 */
    }
    // 요청은 결과를 받을 때(then) 나가므로 then 까지 불러야 함. 실패하면 다음에 들어올 때 다시 셈
    void supabase.rpc('record_post_view', { p_post: postId }).then(({ error }) => {
      if (error)
        try {
          sessionStorage.removeItem(key);
        } catch {
          /* 무시 */
        }
    });
  }, [postId]);
}

// ── 임시 저장 ─────────────────────────────────────────────────────────────
export interface Draft {
  boardId: string | null;
  prefixId: string | null;
  title: string;
  content: JSONContent;
  updatedAt: string;
}
/** 내 임시 저장 (새 글: postId 없음 / 고치는 글: postId) */
export function useDraft(stackId: string, postId: string | null) {
  const uid = useUserId();
  return useQuery({
    queryKey: ['post-draft', stackId, postId, uid],
    enabled: !!uid,
    staleTime: 0,
    gcTime: 0,
    retry: 1,
    queryFn: async (): Promise<Draft | null> => {
      let q = supabase.from('stack_post_drafts').select('board_id, prefix_id, title, content, updated_at').eq('stack_id', stackId).eq('user_id', uid!);
      q = postId ? q.eq('post_id', postId) : q.is('post_id', null);
      const { data, error } = await q.maybeSingle<{ board_id: string | null; prefix_id: string | null; title: string; content: JSONContent; updated_at: string }>();
      if (error) throw new Error('임시 저장을 불러오지 못했어요.');
      return data ? { boardId: data.board_id, prefixId: data.prefix_id, title: data.title, content: data.content, updatedAt: data.updated_at } : null;
    },
  });
}

const MESSAGES: Record<string, string> = {
  forbidden: '권한이 없어요.',
  not_member: '멤버만 글을 쓸 수 있어요.',
  cannot_write: '이 게시판에는 글을 쓸 수 없어요.',
  invalid_title: '제목을 1~150자로 써 주세요.',
  invalid_post: '글 내용을 확인해 주세요.',
  stack_pending_deletion: '삭제 예정인 Stack 이에요.',
  post_not_found: '이미 지워진 글이에요.',
  invalid_prefix: '이 게시판에 없는 말머리예요. 다시 골라 주세요.',
  prefix_required: '이 게시판은 말머리를 골라야 올릴 수 있어요.',
};
const friendly = (e: { message: string }) => new Error(MESSAGES[e.message] ?? '처리하지 못했어요. 잠시 후 다시 시도해 주세요.');

export async function saveDraft(stackId: string, postId: string | null, boardId: string | null, title: string, content: JSONContent, prefixId: string | null) {
  const { data, error } = await supabase.rpc('save_post_draft', {
    p_stack: stackId,
    p_post: postId,
    p_board: boardId,
    p_title: title,
    p_content: content,
    p_prefix: prefixId,
  });
  if (error) throw friendly(error);
  return data as string;
}
export async function discardDraft(stackId: string, postId: string | null) {
  const { error } = await supabase.rpc('discard_post_draft', { p_stack: stackId, p_post: postId });
  if (error) throw friendly(error);
}

export async function publishPost(input: {
  stackId: string;
  boardId: string;
  title: string;
  content: JSONContent;
  excerpt: string;
  hasImage: boolean;
  postId?: string | null;
  prefixId?: string | null;
}) {
  const { data, error } = await supabase.rpc('publish_post', {
    p_stack: input.stackId,
    p_board: input.boardId,
    p_title: input.title,
    p_content: input.content,
    p_excerpt: input.excerpt,
    p_has_image: input.hasImage,
    p_post: input.postId ?? null,
    p_prefix: input.prefixId ?? null,
  });
  if (error) throw friendly(error);
  return data as { id: string; number: number };
}

/** 좋아요 누르기 / 취소 → 서버의 지금 값 */
export async function togglePostLike(id: string) {
  const { data, error } = await supabase.rpc('toggle_post_like', { p_post: id });
  if (error) throw new Error(error.message === 'not_member' ? '멤버만 좋아요를 누를 수 있어요.' : (MESSAGES[error.message] ?? '좋아요를 누르지 못했어요.'));
  return data as { liked: boolean; count: number };
}

/** 공지로 고정 / 해제 (게시판 관리 권한) */
export async function setPostNotice(id: string, notice: boolean) {
  const { error } = await supabase.rpc('set_post_notice', { p_post: id, p_notice: notice });
  if (error) throw friendly(error);
}

export async function deletePost(id: string) {
  const { error } = await supabase.rpc('delete_post', { p_post: id });
  if (error) throw friendly(error);
}

/** 지운 · 고친 글을 목록 캐시에서 바로 빼기 / 새로고침 */
export function dropFromLists(qc: ReturnType<typeof useQueryClient>, stackId: string, id: string) {
  qc.setQueriesData<InfiniteData<PostListItem[]>>({ queryKey: postsKey(stackId) }, (d) =>
    d ? { ...d, pages: d.pages.map((p) => p.filter((x) => x.id !== id)) } : d,
  );
}

// ── 글 사진 ───────────────────────────────────────────────────────────────
export const POST_MEDIA_PREFIX = `${env.supabaseUrl}/storage/v1/object/public/post-media/`;
/** 메시지 사진 (보낸 사람 폴더) */
export const MESSAGE_MEDIA_PREFIX = `${env.supabaseUrl}/storage/v1/object/public/message-media/`;
/** 내용에 넣을 수 있는 사진 주소 (우리 저장소 것만: 글 · 댓글 사진, 메시지 사진) */
export const isPostMediaUrl = (src: unknown): src is string =>
  typeof src === 'string' && (src.startsWith(POST_MEDIA_PREFIX) || src.startsWith(MESSAGE_MEDIA_PREFIX));

/** 원본 사진 주소 (보여 줄 사진과 함께 올려 둔 것 — 크게 보기의 '원본 내려받기') */
export const isOriginalImageUrl = (src: unknown): src is string => isPostMediaUrl(src) && !/[?#]/.test(src);

/** 올린 사진: 보여 줄 사진 주소 · 크기 + 원본 주소 (GIF 는 보여 줄 사진이 곧 원본이라 없음) */
export interface UploadedImage {
  src: string;
  width: number;
  height: number;
  original?: string;
}

/** 원본으로 올릴 수 있는 종류 → 확장자 */
const ORIGINAL_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

/** 올릴 사진 만들기: GIF 는 움직임을 살리려고 그대로, 나머지는 긴 변 2400px 이하 webp(안 되면 jpg). converted = 원본과 다름 */
export async function prepareImage(
  file: File,
): Promise<{ blob: Blob; ext: string; type: string; width: number; height: number; converted: boolean }> {
  const { img, url } = await loadImageFile(file);
  try {
    let blob: Blob = file;
    let ext = 'gif';
    let type = file.type;
    let width = img.naturalWidth;
    let height = img.naturalHeight;
    if (file.type !== 'image/gif') {
      const scale = Math.min(1, 2400 / Math.max(width, height));
      width = Math.round(width * scale);
      height = Math.round(height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d')!.drawImage(img, 0, 0, width, height);
      const webp = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.88));
      if (webp && webp.type === 'image/webp') {
        blob = webp;
        ext = 'webp';
        type = 'image/webp';
      } else {
        const jpg = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
        if (!jpg) throw new Error('사진을 처리하지 못했어요.');
        blob = jpg;
        ext = 'jpg';
        type = 'image/jpeg';
      }
    }
    return { blob, ext, type, width, height, converted: blob !== file };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 보여 줄 사진과 원본을 같은 폴더에 함께 올림 → 주소.
 * 원본은 올렸던 파일 그대로 (화질 · 크기 그대로). 원본을 못 올려도(너무 큼 등) 사진은 올라가고, 내려받기는 보여 줄 사진으로
 */
async function uploadWithOriginal(
  bucket: 'post-media' | 'message-media',
  prefix: string,
  dir: string,
  file: File,
  failMessage: string,
): Promise<UploadedImage> {
  const { blob, ext, type, width, height, converted } = await prepareImage(file);
  const store = supabase.storage.from(bucket);
  const path = `${dir}/${crypto.randomUUID()}.${ext}`;
  const origExt = converted ? ORIGINAL_EXT[file.type] : undefined;
  const origPath = origExt ? `${dir}/${crypto.randomUUID()}.${origExt}` : null;
  const [shown, orig] = await Promise.all([
    store.upload(path, blob, { contentType: type, cacheControl: '31536000' }),
    origPath ? store.upload(origPath, file, { contentType: file.type, cacheControl: '31536000' }) : null,
  ]);
  if (shown.error) {
    // 보여 줄 사진을 못 올렸으면 원본도 남기지 않음
    if (origPath && orig && !orig.error) void store.remove([origPath]);
    throw new Error(failMessage);
  }
  return { src: prefix + path, width, height, ...(origPath && orig && !orig.error ? { original: prefix + origPath } : {}) };
}

/** 메시지 사진 올리기 → 주소 (내 폴더) */
export function uploadMessageImage(uid: string, file: File): Promise<UploadedImage> {
  return uploadWithOriginal('message-media', MESSAGE_MEDIA_PREFIX, uid, file, '사진을 올리지 못했어요. 10MB 이하 사진인지 확인해 주세요.');
}

/** 사진 올리기 → 주소. GIF 는 움직임을 살리려고 그대로, 나머지는 긴 변 2400px 이하 webp + 원본 */
export function uploadPostImage(stackId: string, uid: string, file: File): Promise<UploadedImage> {
  return uploadWithOriginal('post-media', POST_MEDIA_PREFIX, `${stackId}/${uid}`, file, '사진을 올리지 못했어요. 이 Stack 멤버만 사진을 올릴 수 있어요.');
}

/** 내가 글을 쓸 수 있는 게시판 (순서대로) */
export function useWritableBoards(stackId: string | undefined) {
  const uid = useUserId();
  const { data } = useBoards(stackId);
  const ids = data?.boards.filter((b) => b.kind === 'posts').map((b) => b.id) ?? [];
  return useQuery({
    queryKey: ['writable-boards', stackId, uid, ids.join(',')],
    enabled: !!stackId && !!uid && !!data,
    staleTime: 30_000,
    queryFn: async () => {
      const ok = await Promise.all(
        ids.map(async (id) => {
          const { data: can, error } = await supabase.rpc('can_write_board', { p_board: id });
          return !error && !!can;
        }),
      );
      const posts = data!.boards.filter((b) => b.kind === 'posts');
      return posts.filter((_, i) => ok[i]);
    },
  });
}

/** 이미 자른 사진(Blob) 올리기 → 주소 (배너 등) */
export async function uploadPostBlob(stackId: string, uid: string, blob: Blob) {
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/gif' ? 'gif' : 'jpg';
  const path = `${stackId}/${uid}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('post-media').upload(path, blob, { contentType: blob.type || 'image/jpeg', cacheControl: '31536000' });
  if (error) throw new Error('사진을 올리지 못했어요. 이 Stack 멤버만 사진을 올릴 수 있어요.');
  return POST_MEDIA_PREFIX + path;
}
