import { makeDb } from './db.js';
import { toast, mapDbError } from './ui.js';
import { SERVERS, serverFromSearch, serverHref } from './lib/servers.js';
import { createPager } from './pager.js';
import * as dashboard from './views/dashboard.js';
import * as anomalies from './views/anomalies.js';
import * as weekly from './views/weekly.js';
import * as companies from './views/companies.js';
import * as importView from './views/import.js';

const VIEWS = { dashboard, weekly, anomalies, companies, import: importView };
const cfg = window.USAGE_CONFIG || {};
const $ = (id) => document.getElementById(id);

// 공공/민간은 주소(?server=private)로 나뉜 별도 페이지다. 전환하면 새로 불러오므로 화면 상태가 섞이지 않는다.
const server = serverFromSearch(location.search);
const TITLE = `기업 사용량 대시보드 · ${SERVERS[server].label}`;
document.title = TITLE;
document.querySelectorAll('.app-title').forEach((h) => { h.textContent = TITLE; });
const serverLinks = [...document.querySelectorAll('#server-nav a')];
const syncServerLinks = (view) => serverLinks.forEach((a) => {
  a.classList.toggle('active', a.dataset.server === server);
  a.href = serverHref(a.dataset.server, view);
});
syncServerLinks('');

if (!window.supabase || !cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes('YOUR-PROJECT')) {
  $('config-error').hidden = false;
} else {
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  const db = makeDb(sb, server);
  let user = null;
  let current = null;
  let companyCache = null;
  const pager = createPager({ host: $('app-view'), getCurrent: () => current, navigate });

  const ctx = {
    db,
    server,
    toast,
    get user() { return user; },
    navigate,
    pager,
    async companies(force = false) {
      if (companyCache && !force) return companyCache;
      const { data, error } = await db.listCompanies();
      if (error) { toast(mapDbError(error), 'error'); return companyCache || []; }
      companyCache = data;
      return data;
    },
    invalidateCompanies() { companyCache = null; },
  };

  function navigate(name) {
    if (!VIEWS[name]) name = 'dashboard';
    current = name;
    location.hash = name;
    syncServerLinks(name);
    document.querySelectorAll('#nav .tab').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    const root = $('view-root');
    const host = document.createElement('div');
    root.replaceChildren(host);
    pager.set(null); // 화면별 처리기는 mount에서 다시 등록
    VIEWS[name].mount(host, ctx);
  }

  function renderAuth(session) {
    const nextUser = session?.user || null;
    $('login-view').hidden = !!session;
    $('app-view').hidden = !session;
    if ((nextUser?.id || null) === (user?.id || null) && current) return;
    user = nextUser;
    if (user) {
      $('user-email').textContent = user.email || '';
      navigate(location.hash.replace('#', '') || 'dashboard');
    } else {
      current = null;
      companyCache = null;
      $('login-form').reset();
      $('view-root').replaceChildren();
    }
  }

  $('nav').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-view]');
    if (btn) navigate(btn.dataset.view);
  });
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('login-error');
    err.hidden = true;
    const btn = e.submitter || e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $('login-email').value.trim(), password: $('login-password').value });
    btn.disabled = false;
    if (!error) $('login-form').reset();
    if (error) { err.textContent = '이메일 또는 비밀번호가 올바르지 않습니다.'; err.hidden = false; }
  });
  $('logout-btn').addEventListener('click', () => sb.auth.signOut());

  const { data: { session } } = await sb.auth.getSession();
  renderAuth(session);
  sb.auth.onAuthStateChange((_event, s) => renderAuth(s));
}
