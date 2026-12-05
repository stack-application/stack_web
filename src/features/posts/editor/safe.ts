/** 링크는 http(s) · 메일만 */
export const isSafeHref = (url: string) => /^(https?:\/\/|mailto:)/i.test(url.trim());

/** 주소 앞에 http(s) 가 없으면 https:// 를 붙임 */
export const withScheme = (v: string) => {
  const t = v.trim();
  return t && !/^[a-z][a-z0-9+.-]*:/i.test(t) ? `https://${t}` : t;
};
