import { ChevronsUp, DoorOpen, Flag, HandHeart, History, Info, LayoutList, Tags, Trash2, Users, type LucideIcon } from 'lucide-react';
import type { Permission } from '../members/api';

export type SectionId = 'general' | 'boards' | 'members' | 'classes' | 'promotion' | 'join' | 'welcome' | 'reports' | 'audit' | 'delete';

export interface SettingsSection {
  id: SectionId;
  label: string;
  icon: LucideIcon;
  group: string;
  /** 화면 위 설명 */
  desc: string;
  /** 이 중 하나라도 있으면 보임 (소유자 · 운영진은 모두) */
  need: Permission[];
  ownerOnly?: boolean;
  danger?: boolean;
}

/** Stack 설정 메뉴 (위 → 아래 순서 = 전환 방향) */
export const SECTIONS: SettingsSection[] = [
  { id: 'general', label: '기본 정보', icon: Info, group: 'Stack', desc: '배너 · 로고 · 이름 · 주소 · 소개를 바꿀 수 있어요.', need: ['manage_info'] },
  {
    id: 'boards',
    label: '게시판 및 채팅방',
    icon: LayoutList,
    group: 'Stack',
    desc: '그룹을 만들고 그 안에 게시판과 채팅방을 넣어요. 저마다 누가 읽고 쓸 수 있는지 정해요.',
    need: ['manage_boards'],
  },
  {
    id: 'members',
    label: '멤버',
    icon: Users,
    group: '사람',
    desc: 'Stack 에 가입한 사람들을 보고 관리해요.',
    need: ['manage_members', 'manage_classes', 'manage_joins'],
  },
  {
    id: 'classes',
    label: '클래스',
    icon: Tags,
    group: '사람',
    desc: '이름과 색이 있는 클래스를 만들어 멤버에게 주고, 권한을 나눠요.',
    need: ['manage_classes'],
  },
  {
    id: 'promotion',
    label: '자동 등업',
    icon: ChevronsUp,
    group: '사람',
    desc: '가입 기간 · 방문 · 글 · 댓글 조건을 채운 멤버에게 클래스를 저절로 줘요.',
    need: ['manage_classes'],
  },
  { id: 'join', label: '참여', icon: DoorOpen, group: '사람', desc: '누가 어떻게 Stack 에 들어올 수 있는지 정해요.', need: ['manage_joins'] },
  {
    id: 'welcome',
    label: '환영 메시지',
    icon: HandHeart,
    group: '사람',
    desc: '새 멤버에게 보낼 안내를 블록으로 써요. 가입하면 알림이 가고 첫 화면 맨 위에 보여요.',
    need: ['manage_info'],
  },
  {
    id: 'reports',
    label: '신고',
    icon: Flag,
    group: '관리',
    desc: '이 Stack 의 글 · 댓글에 들어온 신고를 확인하고 처리해요.',
    need: ['manage_boards'],
  },
  {
    id: 'audit',
    label: '운영 기록',
    icon: History,
    group: '관리',
    desc: '운영진이 한 일(멤버 관리 · 글 가리기 · 설정 바꾸기)을 누가 언제 했는지 봐요. 1년 동안 남아요.',
    need: ['manage_info', 'manage_joins', 'manage_members', 'manage_classes', 'manage_boards', 'manage_home'],
  },
  {
    id: 'delete',
    label: 'Stack 삭제',
    icon: Trash2,
    group: '관리',
    desc: 'Stack 을 삭제해요. 3일 동안은 취소할 수 있어요.',
    need: [],
    ownerOnly: true,
    danger: true,
  },
];

export const sectionPath = (slug: string, id: SectionId) => (id === 'general' ? `/s/${slug}/settings` : `/s/${slug}/settings/${id}`);
