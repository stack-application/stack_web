import { useParams } from 'react-router';
import { useStack } from '@/features/stacks/queries';
import { NotFoundPage } from './NotFoundPage';

/**
 * Stack 화면. 사이트 빌더처럼 위젯을 배치하는 레이아웃이 들어올 자리 — 지금은 비워 둔다.
 */
export function StackPage() {
  const { stackSlug } = useParams();
  const { data: stack, isPending } = useStack(stackSlug);
  if (isPending) return null;
  if (!stack) return <NotFoundPage />;
  return <div className="min-h-full" />;
}
