import { env } from '@/lib/env';
import { supabase } from '@/lib/supabase';

/**
 * 파일 블록 (글 · 댓글 · 메시지에 첨부)
 * - 글 · 댓글: post-files "<stack>/<uid>/<uuid>.<확장자>", 메시지: message-files "<uid>/<uuid>.<확장자>"
 * - 25MB · 아래 확장자만 (저장소 정책도 같은 목록). 종류는 이름의 확장자로 정해서 올림 (브라우저가 주는 종류는 들쭉날쭉)
 * - 원래 이름은 블록 속성에만. 내려받을 때 ?download=이름 으로 그 이름이 됨
 */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  rtf: 'application/rtf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  hwp: 'application/octet-stream',
  hwpx: 'application/octet-stream',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  epub: 'application/epub+zip',
  zip: 'application/zip',
  '7z': 'application/x-7z-compressed',
  rar: 'application/vnd.rar',
  gz: 'application/gzip',
  tar: 'application/x-tar',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

/** 파일 고르기 창에 보일 것 (jpeg 도 jpg 로 받음) */
export const FILE_ACCEPT = [...Object.keys(TYPES), 'jpeg'].map((e) => `.${e}`).join(',');

/** 이름의 확장자 (소문자, jpeg → jpg). 올릴 수 없는 것은 null */
export function fileExt(name: string): string | null {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  if (!m) return null;
  const e = m[1]!.toLowerCase() === 'jpeg' ? 'jpg' : m[1]!.toLowerCase();
  return e in TYPES ? e : null;
}

export const isImageFile = (f: File) => /^image\/(png|jpeg|gif|webp|avif)$/.test(f.type);

export const POST_FILES_PREFIX = `${env.supabaseUrl}/storage/v1/object/public/post-files/`;
export const MESSAGE_FILES_PREFIX = `${env.supabaseUrl}/storage/v1/object/public/message-files/`;
/** 내용에 넣을 수 있는 파일 주소 (우리 저장소 것만) */
export const isFileUrl = (src: unknown): src is string =>
  typeof src === 'string' && (src.startsWith(POST_FILES_PREFIX) || src.startsWith(MESSAGE_FILES_PREFIX)) && !/[?#]/.test(src);

export interface FileAttrs {
  src: string;
  name: string;
  size: number;
}

/** 블록에 남길 이름: 줄바꿈 · 제어 문자 빼고 120자까지 */
export const cleanFileName = (name: string) =>
  name
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 120) || '파일';

function check(file: File): string {
  const ext = fileExt(file.name);
  if (!ext) throw new Error(`올릴 수 없는 종류예요: ${file.name}`);
  if (file.size > MAX_FILE_BYTES) throw new Error(`25MB 보다 큰 파일은 올릴 수 없어요: ${file.name}`);
  return ext;
}

async function put(bucket: 'post-files' | 'message-files', folder: string, file: File, prefix: string, denied: string): Promise<FileAttrs> {
  const ext = check(file);
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: TYPES[ext], cacheControl: '31536000' });
  if (error) throw new Error(denied);
  return { src: prefix + path, name: cleanFileName(file.name), size: file.size };
}

/** 글 · 댓글 파일 (이 Stack 멤버가 자기 폴더에) */
export const uploadPostFile = (stackId: string, uid: string, file: File) =>
  put('post-files', `${stackId}/${uid}`, file, POST_FILES_PREFIX, '파일을 올리지 못했어요. 이 Stack 멤버만 파일을 올릴 수 있어요.');

/** 메시지 파일 (내 폴더에) */
export const uploadMessageFile = (uid: string, file: File) => put('message-files', uid, file, MESSAGE_FILES_PREFIX, '파일을 올리지 못했어요. 잠시 후 다시 시도해 주세요.');

/** 1.2MB · 340KB */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)}KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)}MB`;
}

/** 내려받기 주소: 원래 이름으로 저장되게 */
export const downloadHref = (a: FileAttrs) => `${a.src}?download=${encodeURIComponent(a.name)}`;
