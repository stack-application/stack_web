import { useState } from 'react';
import { ImageCropDialog, type CropResult } from '@/components/image/ImageCropDialog';

/** 개발 전용: 사진 자르기 확인용 (배포 빌드에는 포함되지 않음) */
export function CropPlayground() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [mode, setMode] = useState<'avatar' | 'free'>('avatar');

  const make = async (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#83A1F3');
    g.addColorStop(1, '#E88381');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.round(Math.min(w, h) / 6)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${w}×${h}`, w / 2, h / 2);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    setFile(new File([blob], 'test.png', { type: 'image/png' }));
  };

  return (
    <div className="flex flex-col gap-3 p-8">
      <div className="flex gap-2">
        <button
          data-test="land"
          className="rounded border px-3 py-1"
          onClick={() => {
            setMode('avatar');
            void make(1600, 900);
          }}
        >
          가로 (원형)
        </button>
        <button
          data-test="port"
          className="rounded border px-3 py-1"
          onClick={() => {
            setMode('avatar');
            void make(800, 1400);
          }}
        >
          세로 (원형)
        </button>
        <button
          data-test="free"
          className="rounded border px-3 py-1"
          onClick={() => {
            setMode('free');
            void make(1200, 800);
          }}
        >
          자유 비율
        </button>
      </div>
      {result && <img data-test="result" src={result} className="size-40 rounded border" />}
      <ImageCropDialog
        open={!!file}
        file={file}
        onClose={() => setFile(null)}
        onApply={async (r: CropResult) => {
          setResult(URL.createObjectURL(r.blob));
          (window as unknown as { __crop: object }).__crop = { type: r.type, w: r.width, h: r.height, size: r.blob.size };
          setFile(null);
        }}
        options={
          mode === 'avatar'
            ? { title: '프로필 사진', shape: 'circle', aspect: 1, outputWidth: 512 }
            : {
                // 사진 올리기 설정 예시
                title: '사진 자르기',
                shape: 'rect',
                aspect: null,
                outputWidth: 4096,
                outputMaxWidth: 4096,
                quality: 0.92,
                aspectPresets: [
                  { label: '자유', value: null },
                  { label: '1:1', value: 1 },
                  { label: '4:3', value: 4 / 3 },
                  { label: '16:9', value: 16 / 9 },
                  { label: '3:4', value: 3 / 4 },
                  { label: '9:16', value: 9 / 16 },
                ],
              }
        }
      />
    </div>
  );
}
