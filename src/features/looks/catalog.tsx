import { Cloud, Coffee, Flame, Gem, Heart, Moon, Music, Rocket, Sparkle, Sparkles, Sprout, Star, Tag, Zap, type LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import { SproutBadge3D } from './icons3d';

/**
 * 상점 물건 · 배지의 모양 (서버는 id · 이름 · 가격만, 모양은 여기서 id 로).
 * 사진 꾸미기(스티커 장식)는 decos.tsx, 닉네임 효과 · 칭호 색은 테마 변수만 (index.css 의 .name-fx · .title-chip)
 */
export const EFFECT_CLASS: Record<string, string> = {
  effect_glow: 'name-fx-glow',
  effect_shine: 'name-fx-shine',
  effect_gold: 'name-fx-gold',
  effect_rainbow: 'name-fx-rainbow',
  effect_mint: 'name-fx-mint',
  effect_coral: 'name-fx-coral',
  effect_accent: 'name-fx-accent',
  effect_ice: 'name-fx-ice',
  effect_wave: 'name-fx-wave',
  effect_sunset: 'name-fx-sunset',
  effect_neon: 'name-fx-neon',
  effect_galaxy: 'name-fx-galaxy',
};

/** 움직이는 닉네임 효과 */
export const ANIMATED_EFFECTS = new Set(['effect_shine', 'effect_gold', 'effect_rainbow', 'effect_ice', 'effect_wave', 'effect_sunset', 'effect_neon', 'effect_galaxy']);

/** 칭호 디자인: 앞 아이콘 + 바탕 (index.css 의 .title-chip.title-*). 판매가 끝난 예전 칭호는 기본으로 */
export const TITLE_LOOK: Record<string, { icon: LucideIcon; className: string }> = {
  title_basic: { icon: Tag, className: 'title-basic' },
  title_leaf: { icon: Sprout, className: 'title-leaf' },
  title_star: { icon: Star, className: 'title-star' },
  title_flame: { icon: Flame, className: 'title-flame title-flow' },
  // 예전 이름은 '왕관' (소유자 표시와 헷갈려 '보석' 으로) — id · 클래스는 그대로
  title_crown: { icon: Gem, className: 'title-crown' },
  title_aurora: { icon: Sparkles, className: 'title-aurora' },
  title_coffee: { icon: Coffee, className: 'title-coffee' },
  title_cloud: { icon: Cloud, className: 'title-cloud' },
  title_moon: { icon: Moon, className: 'title-moon' },
  title_heart: { icon: Heart, className: 'title-heart' },
  title_music: { icon: Music, className: 'title-music' },
  title_bolt: { icon: Zap, className: 'title-bolt title-flow' },
  title_rocket: { icon: Rocket, className: 'title-rocket title-flow' },
  title_galaxy: { icon: Sparkle, className: 'title-galaxy title-flow' },
};
export const titleLook = (id: string) => TITLE_LOOK[id] ?? TITLE_LOOK.title_basic!;

/** 움직이는 칭호 디자인 */
export const ANIMATED_TITLES = new Set([
  'title_flame',
  'title_crown',
  'title_aurora',
  'title_cloud',
  'title_heart',
  'title_music',
  'title_bolt',
  'title_rocket',
  'title_galaxy',
]);

export interface BadgeLook {
  /** 입체 아이콘 (icons3d) */
  icon: ComponentType<{ className?: string }>;
}

export const BADGE_LOOK: Record<string, BadgeLook> = { early_member: { icon: SproutBadge3D } };

/** 배지 이름 · 설명 (화면에서 바로 쓰도록 — 서버 badges 와 같은 값) */
export const BADGE_INFO: Record<string, { name: string; description: string }> = {
  early_member: { name: '초기 멤버', description: 'Stack 이 막 시작했을 때 함께한 사람' },
};
