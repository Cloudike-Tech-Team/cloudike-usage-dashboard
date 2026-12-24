// 서버(환경) 목록. 주소의 ?server= 값으로 고르며, 없거나 모르는 값이면 공공(gov)이다.
export const SERVERS = { gov: { label: '공공' }, private: { label: '민간' } };
export const DEFAULT_SERVER = 'gov';

export function serverFromSearch(search) {
  const v = new URLSearchParams(search || '').get('server');
  return Object.hasOwn(SERVERS, v) ? v : DEFAULT_SERVER;
}

export function serverHref(server, view) {
  return `${server === DEFAULT_SERVER ? './' : `?server=${server}`}${view ? `#${view}` : ''}`;
}
