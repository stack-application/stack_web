/** http(s) 주소만 통과 (javascript: 같은 위험한 주소는 막음). 아니면 null */
export const safeUrl = (url: string | null | undefined): string | null => {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
};
