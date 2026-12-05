import { useState } from 'react';
import type { StackIcon } from '@/features/stacks/types';
import { cn } from '@/lib/cn';
import { luminance } from '@/theme/color';

/** Stack 로고: 사진이 있으면 사진, 없으면 이름 첫 글자 + 색 (글자색은 배경 밝기에 맞춤). 크기·모양은 바깥에서 */
export function StackAvatar({ name, icon, className }: { name: string; icon: StackIcon; className?: string }) {
  const [failed, setFailed] = useState(false);
  const light = /^#[0-9a-f]{6}$/i.test(icon.color) && luminance(icon.color) > 0.45;
  return (
    <span
      aria-hidden
      className={cn('relative grid size-full place-items-center overflow-hidden font-semibold select-none', light ? 'text-[#101214]' : 'text-white', className)}
      // 사진이 있으면 배경색을 깔지 않음 (둥근 모서리 가장자리로 첫 글자 색이 비쳐 테두리처럼 보이지 않게)
      style={{ backgroundColor: icon.url && !failed ? undefined : icon.color }}
    >
      {icon.url && !failed ? (
        // 칸 전체에 고정 (감싼 곳의 글자 크기 · 글 사진 스타일과 상관없이 꽉 채움)
        <img src={icon.url} alt="" decoding="async" draggable={false} onError={() => setFailed(true)} className="absolute inset-0 m-0 size-full max-w-none rounded-none object-cover" />
      ) : (
        [...name.trim()][0]?.toUpperCase() ?? 'S'
      )}
    </span>
  );
}
