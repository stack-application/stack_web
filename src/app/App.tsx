import { MotionConfig } from 'motion/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import { Toaster } from '@/components/ui/Toaster';
import { queryClient } from '@/lib/queryClient';
import { spring } from '@/lib/motion';
import { useThemeSync } from '@/theme/useThemeSync';
import { router } from './router';

function ThemeSync() {
  useThemeSync();
  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      {/* reducedMotion="user": OS 에서 동작 줄이기를 켠 사용자는 이동 애니메이션 생략 */}
      <MotionConfig reducedMotion="user" transition={spring.smooth}>
        <ThemeSync />
        <RouterProvider router={router} />
        <Toaster />
      </MotionConfig>
    </QueryClientProvider>
  );
}
