import { api } from './api.js';
import { esc, initials, formatDateShort, formatDateLong } from './format.js';
import { icon, refreshIcons, toast, closeModal, setBusy } from './ui.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderSpaces } from './pages/spaces.js';
import { renderBookings } from './pages/bookings.js';
import { renderMaintenance } from './pages/maintenance.js';
import { renderEquipment } from './pages/equipment.js';
import { renderPeople } from './pages/people.js';
import { renderReports } from './pages/reports.js';
import { renderActivity } from './pages/activity.js';

const ALL_ROLES = ['ADMIN', 'FACULTY', 'STUDENT', 'MAINTENANCE'];

const ROUTES = {
  overview: { title: 'Overview', icon: 'layout-dashboard', section: 'Workspace', roles: ALL_ROLES, render: renderDashboard },
  spaces: { title: 'Spaces', icon: 'building-2', section: 'Workspace', roles: ALL_ROLES, render: renderSpaces },
  bookings: { title: 'Bookings', icon: 'calendar-days', section: 'Workspace', roles: ['ADMIN', 'FACULTY', 'STUDENT'], render: renderBookings },
  maintenance: { title: 'Maintenance', icon: 'wrench', section: 'Workspace', roles: ALL_ROLES, render: renderMaintenance },
  equipment: { title: 'Equipment', icon: 'monitor', section: 'Workspace', roles: ['ADMIN', 'MAINTENANCE'], render: renderEquipment },
  people: { title: 'People & departments', icon: 'users', section: 'Database', roles: ['ADMIN'], render: renderPeople },
  reports: { title: 'Reports', icon: 'table-properties', section: 'Database', roles: ['ADMIN'], render: renderReports },
  activity: { title: 'Activity log', icon: 'history', section: 'Database', roles: ['ADMIN'], render: renderActivity },
};

const roleTitle = {
  ADMIN: 'Administrator',
  FACULTY: 'Faculty',
  STUDENT: 'Student',
  MAINTENANCE: 'Maintenance staff',
};

const state = {
  user: null,
  today: '',
  db: null,
  session: { hours: 8 },
  route: 'overview',
};

const elements = {
  app: document.getElementById('app'),
  bootOverlay: document.getElementById('bootOverlay'),
  homeScreen: document.getElementById('homeScreen'),
  authScreen: document.getElementById('authScreen'),
  loginForm: document.getElementById('loginForm'),
  loginEmail: document.getElementById('loginEmail'),
  loginPassword: document.getElementById('loginPassword'),
  loginSubmit: document.getElementById('loginSubmit'),
  loginError: document.getElementById('loginError'),
  togglePassword: document.getElementById('togglePassword'),
  view: document.getElementById('view'),
  nav: document.getElementById('nav'),
  sidebar: document.getElementById('sidebar'),
  scrim: document.getElementById('drawerScrim'),
  menuBtn: document.getElementById('menuBtn'),
  topbarContext: document.getElementById('topbarContext'),
  todayChip: document.getElementById('todayChip'),
  accountBtn: document.getElementById('accountBtn'),
  accountMenu: document.getElementById('accountMenu'),
  accountAvatar: document.getElementById('accountAvatar'),
  accountName: document.getElementById('accountName'),
  accountRole: document.getElementById('accountRole'),
  dbDot: document.getElementById('dbDot'),
  dbState: document.getElementById('dbState'),
  dbMeta: document.getElementById('dbMeta'),
};

const ctx = {
  state,
  cache: {},
  navigate,
  reload: () => renderRoute({ silent: true }),
};

let shellBound = false;

// ---------------------------------------------------------------------------
// Sign-in screen
// ---------------------------------------------------------------------------
function showLoginError(message) {
  const span = elements.loginError.querySelector('span');
  if (span) span.textContent = message;
  elements.loginError.hidden = false;
}

function clearLoginError() {
  elements.loginError.hidden = true;
}

function showAuth(message = '') {
  state.user = null;
  closeModal();
  if (elements.bootOverlay) elements.bootOverlay.hidden = true;
  if (elements.homeScreen) elements.homeScreen.hidden = true;
  if (elements.app) elements.app.hidden = true;
  elements.authScreen.hidden = false;
  elements.loginPassword.value = '';
  elements.loginPassword.type = 'password';
  elements.togglePassword.textContent = 'Show password';
  elements.togglePassword.setAttribute('aria-pressed', 'false');
  if (message) showLoginError(message);
  else if (!message) clearLoginError();
  if (window.location.hash !== '#/signin') history.replaceState(null, '', '#/signin');
  window.scrollTo(0, 0);
  refreshIcons();
  document.title = 'Sign in · CampusFlow';
  setTimeout(() => elements.loginEmail.focus(), 30);
}

function showApp() {
  elements.bootOverlay.hidden = true;
  if (elements.homeScreen) elements.homeScreen.hidden = true;
  elements.authScreen.hidden = true;
  elements.app.hidden = false;
}

// ---------------------------------------------------------------------------
// Public home page
// ---------------------------------------------------------------------------
let homeOverviewToken = 0;

async function loadHomeOverview() {
  if (!elements.homeScreen) return;
  const token = ++homeOverviewToken;
  const liveText = document.getElementById('heroLiveText');
  const liveDot = document.getElementById('heroLiveDot');
  const boardDate = document.getElementById('boardDate');
  const boardLiveDot = document.getElementById('boardLiveDot');
  const boardLiveText = document.getElementById('boardLiveText');

  try {
    const response = await fetch('/api/public/overview', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Overview unavailable');
    const data = await response.json();
    if (token !== homeOverviewToken || elements.homeScreen.hidden) return;

    elements.homeScreen.querySelectorAll('[data-stat]').forEach((node) => {
      const value = data.stats?.[node.dataset.stat];
      if (value !== undefined && value !== null) node.textContent = Number(value).toLocaleString('en-US');
    });
    if (liveText) liveText.textContent = `Live database · ${data.db.database} · PostgreSQL ${data.db.version}`;
    liveDot?.classList.remove('live-dot--idle', 'is-down');
    boardLiveDot?.classList.remove('live-dot--idle', 'is-down');
    if (boardLiveText) boardLiveText.textContent = 'Live';
    if (boardDate && data.today) boardDate.textContent = formatDateLong(data.today);
  } catch {
    if (token !== homeOverviewToken || elements.homeScreen.hidden) return;
    if (liveText) liveText.textContent = 'The campus register is not reachable right now';
    liveDot?.classList.remove('live-dot--idle');
    liveDot?.classList.add('is-down');
    boardLiveDot?.classList.remove('live-dot--idle');
    boardLiveDot?.classList.add('is-down');
    if (boardLiveText) boardLiveText.textContent = 'Offline';
  }
}

function showHome() {
  state.user = null;
  closeModal();
  if (elements.bootOverlay) elements.bootOverlay.hidden = true;
  if (elements.authScreen) elements.authScreen.hidden = true;
  if (elements.app) elements.app.hidden = true;
  if (elements.homeScreen) elements.homeScreen.hidden = false;
  window.scrollTo(0, 0);
  refreshIcons();
  document.title = 'CampusFlow · UIU campus operations';
  loadHomeOverview();
}

function bindAuthEvents() {
  elements.loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearLoginError();
    const email = elements.loginEmail.value.trim().toLowerCase();
    const password = elements.loginPassword.value;
    if (!email || !password) {
      showLoginError('Enter your email and password.');
      return;
    }
    setBusy(elements.loginSubmit, true, 'Signing in');
    try {
      await api('/auth/login', { method: 'POST', body: { email, password } });
      elements.loginPassword.value = '';
      await bootApp({ freshLogin: true });
    } catch (error) {
      showLoginError(error.message || 'Sign-in failed. Try again.');
    } finally {
      setBusy(elements.loginSubmit, false);
    }
  });

  elements.togglePassword.addEventListener('click', () => {
    const showing = elements.loginPassword.type === 'text';
    elements.loginPassword.type = showing ? 'password' : 'text';
    elements.togglePassword.textContent = showing ? 'Show password' : 'Hide password';
    elements.togglePassword.setAttribute('aria-pressed', String(!showing));
    elements.loginPassword.focus();
  });

  document.querySelectorAll('.demo-account').forEach((button) => {
    button.addEventListener('click', () => {
      elements.loginEmail.value = button.dataset.email || '';
      elements.loginPassword.value = button.dataset.password || '';
      clearLoginError();
      elements.loginPassword.type = 'password';
      elements.togglePassword.textContent = 'Show password';
      elements.togglePassword.setAttribute('aria-pressed', 'false');
      elements.loginSubmit.focus();
    });
  });

  window.addEventListener('campusflow:unauthorized', () => {
    // The first /bootstrap probe returns 401 for guests, which shows the public
    // home page; only notify when a signed-in session actually expires.
    if (!state.user || elements.authScreen.hidden === false) return;
    showAuth('Your session has ended. Sign in again.');
  });

  // Guests move between the public home page and the sign-in screen by hash.
  window.addEventListener('hashchange', () => {
    if (state.user) return;
    if (window.location.hash === '#/signin') showAuth();
    else if (elements.homeScreen?.hidden) showHome();
  });
}

async function logout() {
  closeAccountMenu();
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch {
    // Clear the screen even if the session row was already gone.
  }
  elements.loginEmail.value = '';
  if (elements.view) elements.view.innerHTML = '';
  showAuth();
  toast('Signed out', 'info');
}

// ---------------------------------------------------------------------------
// Shell and routing
// ---------------------------------------------------------------------------
function routeFromHash() {
  const key = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return key && ROUTES[key] ? key : 'overview';
}

function navigate(path) {
  const target = `#/${String(path).replace(/^#\/?/, '')}`;
  if (window.location.hash === target) renderRoute();
  else window.location.hash = target;
}

function routesForRole(role) {
  return Object.entries(ROUTES).filter(([, route]) => route.roles.includes(role));
}

function renderNav() {
  const entries = routesForRole(state.user.user_type);
  const sections = ['Workspace', 'Database'];
  elements.nav.innerHTML = sections.map((section) => {
    const items = entries.filter(([, route]) => route.section === section);
    if (items.length === 0) return '';
    return `
      <div class="nav-label">${section}</div>
      ${items.map(([key, route]) => `
        <a class="nav-item${key === state.route ? ' is-active' : ''}" href="#/${key}" data-route="${key}">
          ${icon(route.icon)}
          <span>${esc(route.title)}</span>
        </a>`).join('')}`;
  }).join('');
  refreshIcons();
}

function updateActiveNav() {
  elements.nav.querySelectorAll('.nav-item').forEach((link) => {
    link.classList.toggle('is-active', link.dataset.route === state.route);
  });
}

function applyIdentity() {
  const user = state.user;
  elements.accountAvatar.textContent = initials(user.full_name);
  elements.accountAvatar.className = `avatar${user.user_type === 'ADMIN' ? ' avatar--dark' : ''}`;
  elements.accountName.textContent = user.full_name;
  elements.accountRole.textContent = `${roleTitle[user.user_type] || user.user_type} · ${user.department_code}`;
  elements.todayChip.textContent = state.today ? formatDateShort(state.today) : '';
  elements.todayChip.title = state.today ? `Database date: ${state.today}` : '';
  renderAccountMenu();
}

function renderAccountMenu() {
  const user = state.user;
  elements.accountMenu.innerHTML = `
    <div class="identity-menu-head">
      <strong>${esc(user.full_name)}</strong>
      <p>${esc(user.email)}<br>${esc(roleTitle[user.user_type] || user.user_type)} · ${esc(user.department_name)}</p>
    </div>
    <button class="identity-option" type="button" role="menuitem" id="logoutBtn">
      <span class="avatar">${icon('log-out')}</span>
      <span class="identity-option-copy">
        <strong>Sign out</strong>
        <small>End this session on this browser</small>
      </span>
    </button>
    <div class="identity-menu-foot">Signed in with an HttpOnly session cookie. Sessions expire after ${esc(state.session?.hours || 8)} hours.</div>`;
  refreshIcons();
}

function setDbCard(ok, db = null) {
  elements.dbDot.classList.toggle('is-down', !ok);
  elements.dbState.textContent = ok ? 'Live' : 'Offline';
  elements.dbMeta.textContent = ok && db
    ? `${db.database} · PostgreSQL ${db.version}`
    : 'Check DATABASE_URL and setup';
}

function closeDrawer() {
  elements.sidebar.classList.remove('is-open');
  elements.scrim.classList.remove('is-open');
  elements.menuBtn.setAttribute('aria-expanded', 'false');
  document.body.style.overflow = '';
}

function toggleDrawer(open) {
  const next = open ?? !elements.sidebar.classList.contains('is-open');
  elements.sidebar.classList.toggle('is-open', next);
  elements.scrim.classList.toggle('is-open', next);
  elements.menuBtn.setAttribute('aria-expanded', String(next));
  document.body.style.overflow = next ? 'hidden' : '';
}

function closeAccountMenu() {
  elements.accountMenu.hidden = true;
  elements.accountBtn.setAttribute('aria-expanded', 'false');
}

function bindShellEvents() {
  if (shellBound) return;
  shellBound = true;

  elements.menuBtn.addEventListener('click', () => toggleDrawer());
  elements.scrim.addEventListener('click', closeDrawer);
  elements.nav.addEventListener('click', (event) => {
    if (event.target.closest('.nav-item')) closeDrawer();
  });
  elements.accountBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    const willOpen = elements.accountMenu.hidden;
    elements.accountMenu.hidden = !willOpen;
    elements.accountBtn.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) renderAccountMenu();
  });
  elements.accountMenu.addEventListener('click', (event) => {
    if (event.target.closest('#logoutBtn')) logout();
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.identity-wrap')) closeAccountMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeAccountMenu();
      if (elements.sidebar.classList.contains('is-open')) closeDrawer();
    }
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 960) closeDrawer();
  });
  window.addEventListener('hashchange', () => {
    closeModal();
    closeAccountMenu();
    renderRoute();
  });
}

function applyBoot(data) {
  state.user = data.currentUser;
  state.today = data.today;
  state.db = data.db;
  state.session = data.session || { hours: 8 };
  setDbCard(true, data.db);
  applyIdentity();
  renderNav();
}

async function bootApp({ freshLogin = false } = {}) {
  const data = await api('/bootstrap');
  showApp();
  applyBoot(data);
  bindShellEvents();
  if (freshLogin) {
    history.replaceState(null, '', '#/overview');
    state.route = 'overview';
    await renderRoute();
  } else {
    await renderRoute();
  }
}

function errorView(title, message) {
  return `
    <div class="view-error">
      <div class="empty-icon">${icon('circle-alert')}</div>
      <h2>${esc(title)}</h2>
      <p>${esc(message)}</p>
      <button class="btn btn-secondary" type="button" id="retryView">${icon('refresh-cw')}<span>Try again</span></button>
    </div>`;
}

async function renderRoute({ silent = false } = {}) {
  if (!state.user) return;
  const key = routeFromHash();
  let route = ROUTES[key];

  if (!route.roles.includes(state.user.user_type)) {
    state.route = 'overview';
    history.replaceState(null, '', '#/overview');
    route = ROUTES.overview;
  }

  state.route = Object.keys(ROUTES).find((name) => ROUTES[name] === route);
  ctx.cache = {};
  updateActiveNav();
  closeDrawer();
  elements.topbarContext.textContent = `${route.section} / ${route.title}`;
  document.title = `${route.title} · CampusFlow`;

  if (!silent) {
    elements.view.innerHTML = `<div class="boot-state" role="status">${icon('loader-circle', 'spin')}<span>Loading ${esc(route.title.toLowerCase())}</span></div>`;
    refreshIcons();
  }

  try {
    await route.render(elements.view, ctx);
    if (!state.user) return;
    elements.view.classList.remove('is-entering');
    void elements.view.offsetWidth;
    elements.view.classList.add('is-entering');
    refreshIcons();
  } catch (error) {
    if (!state.user) return;
    if (error.status === 401) {
      showAuth('Your session has ended. Sign in again.');
      return;
    }
    elements.view.innerHTML = errorView('This page could not load', error.message || 'The server returned an unexpected error.');
    refreshIcons();
    document.getElementById('retryView')?.addEventListener('click', () => renderRoute());
  }
}

async function init() {
  refreshIcons();
  bindAuthEvents();
  try {
    await bootApp({ freshLogin: false });
  } catch (error) {
    if (error.status === 403) {
      await api('/auth/logout', { method: 'POST' }).catch(() => {});
      showAuth(error.message);
    } else if (error.status === 401 && window.location.hash === '#/signin') {
      showAuth();
    } else {
      showHome();
    }
  }
}

init();
