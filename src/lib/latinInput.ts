import { useState, type ChangeEvent, type CompositionEvent } from 'react';

/**
 * 영문만 받는 칸 (주소 등).
 * 한글 조합 중에는 손대지 않고 그대로 두었다가, 조합이 끝나면 한 번에 정리
 * (조합 중에 값을 바꾸면 이미 쳐 둔 글자까지 지워짐). 한글은 정리할 때 빠짐.
 * clean: 허용 글자만 남기는 함수
 */
export function useLatinInput(value: string, onChange: (v: string) => void, clean: (v: string) => string) {
  const [composing, setComposing] = useState<string | null>(null);
  const commit = (raw: string) => {
    setComposing(null);
    onChange(clean(raw));
  };
  return {
    value: composing ?? value,
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      if ((e.nativeEvent as InputEvent).isComposing) {
        // 보이는 칸은 쳐 둔 그대로 두고, 값은 정리해서 바로 알림
        // (휴대폰 키보드는 영문도 단어 단위로 조합해서, 기다리면 칸을 떠날 때까지 값이 비어 '다음'을 못 누름)
        setComposing(e.target.value);
        onChange(clean(e.target.value));
      } else commit(e.target.value);
    },
    onCompositionStart: (e: CompositionEvent<HTMLInputElement>) => setComposing(e.currentTarget.value),
    onCompositionEnd: (e: CompositionEvent<HTMLInputElement>) => commit(e.currentTarget.value),
  };
}

/** Stack 주소: 소문자 · 숫자 · 하이픈, 32자까지 */
export const cleanSlug = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 32);
