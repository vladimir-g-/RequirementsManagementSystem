import { api } from './modules/api.js';
import { loadConfig as fetchConfig } from './modules/config.js';

const app = document.querySelector('#app');
const state = { user: null, projects: [], requirements: [], groups: [], releases: [], selectedGroupId: '', projectSelectionRequired: false, filters: { projectId: '', search: '', type: [], priority: [], status: [], complexity: [], release: [] }, sort: { key: null, direction: 0 } };
let statuses = [];
let types = [];
let priorities = [];
let complexities = [];
let sortOrders = {};
let filtersDirty = false;
let groupsPanelWidth = null;
let sessionMonitor = null;
let sessionCheckInProgress = false;
const REQUIREMENT_COLUMNS = [
  { label: 'Номер', minWidth: 80, defaultWidth: 126 },
  { label: 'Краткое описание', minWidth: 180, defaultWidth: 280 },
  { label: 'Группа', minWidth: 90, defaultWidth: 150 },
  { label: 'Тип', minWidth: 70, defaultWidth: 130 },
  { label: 'Важность', minWidth: 105, defaultWidth: 120 },
  { label: 'Сложность', minWidth: 110, defaultWidth: 120 },
  { label: 'Статус', minWidth: 110, defaultWidth: 130 },
  { label: 'Релиз', minWidth: 70, defaultWidth: 110 },
  { label: '', minWidth: 88, defaultWidth: 88 }
];
let requirementColumnWidths = REQUIREMENT_COLUMNS.map((column) => column.defaultWidth);

function esc(value = '') { return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char])); }
function optionList(values, selected) { const selectedValue = typeof selected === 'string' ? selected : selected?.id; return values.map((value) => { const optionValue = typeof value === 'string' ? value : value.id; const label = typeof value === 'string' ? value : value.name; return `<option value="${esc(optionValue)}" ${optionValue === selectedValue ? 'selected' : ''}>${esc(label)}</option>`; }).join(''); }
function multiOptionList(values, selected) { return values.map((value) => `<option value="${esc(value)}" ${selected.includes(value) ? 'selected' : ''}>${esc(value)}</option>`).join(''); }
function multiFilter(key, label, values) {
  const selected = state.filters[key];
  const summary = selected.length ? selected.length === 1 ? filterLabel(values, selected[0]) : `Выбрано: ${selected.length}` : 'Все значения';
  return `<div class="field filter-field"><label>${label}</label><details class="multi-filter"><summary>${esc(summary)}<span aria-hidden="true">⌄</span></summary><div class="multi-filter-menu">${values.length ? values.map((value) => { const optionValue = typeof value === 'string' ? value : value.id; const optionLabel = typeof value === 'string' ? value : value.name; return `<label class="filter-option"><input type="checkbox" data-filter="${key}" value="${esc(optionValue)}" ${selected.includes(optionValue) ? 'checked' : ''}><span>${esc(optionLabel)}</span></label>`; }).join('') : '<span class="filter-empty">Нет значений</span>'}</div></details></div>`;
}
function filterLabel(values, selected) { const value = values.find((item) => (typeof item === 'string' ? item : item.id) === selected); return typeof value === 'string' ? value : value?.name || selected; }
function requirementTypeName(typeId) { return types.find((type) => type.id === typeId)?.name || typeId; }
function referenceName(values, id) { return values.find((item) => item.id === id)?.name || id; }
document.addEventListener('click', (event) => {
  const openFilters = [...document.querySelectorAll('.multi-filter[open]')];
  const clickedInsideOpenFilter = openFilters.some((filter) => filter.contains(event.target));
  const clickedFilterSummary = event.target.closest('.multi-filter summary');
  const userMenu = document.querySelector('.user-menu[open]');
  const clickedInsideUserMenu = userMenu?.contains(event.target);
  if (userMenu && !clickedInsideUserMenu) userMenu.removeAttribute('open');
  if (clickedInsideOpenFilter && !clickedFilterSummary) return;
  openFilters.forEach((filter) => filter.removeAttribute('open'));
  if (filtersDirty) {
    filtersDirty = false;
    refresh();
  }
});
function badge(value) { const cls = value === 'Готово' ? 'done' : value === 'Критическая' || value === 'Высокая' ? 'high' : ''; return `<span class="badge ${cls}">${esc(value)}</span>`; }
function can(action) {
  const user = state.user;
  if (!user) return false;
  if (user.role === 'Администратор') return true;
  const projectId = state.filters.projectId;
  return Boolean(projectId && user.projectPermissions?.[projectId]?.[action]);
}
function sortRequirements() {
  if (!state.sort.key || !state.sort.direction) return;
  const key = state.sort.key;
  state.requirements.sort((first, second) => {
    const firstValue = String(first[key] ?? '');
    const secondValue = String(second[key] ?? '');
    if (sortOrders[key]) {
      const firstIndex = sortOrders[key].indexOf(firstValue);
      const secondIndex = sortOrders[key].indexOf(secondValue);
      const result = (firstIndex < 0 ? sortOrders[key].length : firstIndex) - (secondIndex < 0 ? sortOrders[key].length : secondIndex);
      return result * state.sort.direction;
    }
    const numericResult = Number(firstValue) - Number(secondValue);
    const result = firstValue !== '' && secondValue !== '' && Number.isFinite(numericResult) ? numericResult : firstValue.localeCompare(secondValue, 'ru', { numeric: true, sensitivity: 'base' });
    return result * state.sort.direction;
  });
}
function markdownToHtml(markdown = '') {
  if (!markdown.trim()) return '<p class="muted">Предпросмотр появится здесь</p>';
  const rawHtml = window.marked.parse(markdown, { breaks: true, gfm: true });
  return window.DOMPurify.sanitize(rawHtml);
}
function wrapSelection(textarea, before, after = before) {
  const start = textarea.selectionStart; const end = textarea.selectionEnd; const selected = textarea.value.slice(start, end) || 'текст';
  textarea.setRangeText(`${before}${selected}${after}`, start, end, 'select'); textarea.dispatchEvent(new Event('input'));
}
function stopSessionMonitor() {
  if (sessionMonitor) clearInterval(sessionMonitor);
  sessionMonitor = null;
}
async function checkCurrentSession() {
  if (sessionCheckInProgress || !state.user) return;
  sessionCheckInProgress = true;
  try {
    const result = await api('/api/auth/me');
    if (!result.user) {
      state.user = null;
      stopSessionMonitor();
      renderLogin('Сеанс завершён. Войдите снова.');
    }
  } catch (error) {
    console.error('Не удалось проверить активный сеанс:', error);
  } finally {
    sessionCheckInProgress = false;
  }
}
function startSessionMonitor() {
  stopSessionMonitor();
  sessionMonitor = setInterval(checkCurrentSession, 15000);
}
function renderLogin(error = '', notice = '') {
  stopSessionMonitor();
  document.querySelector('#password-modal')?.remove();
  app.innerHTML = `<main class="auth-shell"><section class="auth-visual"><div class="brand">RMS<span>.</span></div><div><h1>Требования, которым можно доверять.</h1><p>Единое пространство для команд, решений и прозрачного жизненного цикла продукта.</p></div><div class="auth-footer">Requirements Management System · 2026</div></section><section class="auth-panel"><form class="auth-card" id="login-form"><h2>Добро пожаловать</h2><p class="sub">Войдите, чтобы продолжить работу</p><div class="field"><label for="username">Логин</label><input id="username" name="username" autocomplete="username" required value="admin"></div><div class="field"><label for="password">Пароль</label><input id="password" name="password" type="password" autocomplete="current-password" required placeholder="Введите пароль"></div>${notice ? `<p class="success">${esc(notice)}</p>` : ''}${error ? `<p class="error">${esc(error)}</p>` : ''}<button class="primary full">Войти в систему</button></form></section></main>`;
  document.querySelector('#login-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); try { const result = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(form)) }); state.user = result.user; await loadApp(); } catch (loginError) { renderLogin(loginError.message); } });
}
async function loadConfig() {
  const values = await fetchConfig(api);
  statuses = values.statuses;
  types = (await api('/api/requirement-types')).types;
  priorities = values.priorities;
  complexities = values.complexities;
  sortOrders = { type: types.map((type) => type.id), priority: values.priorities.map((item) => item.id).reverse() };
  state.projects = (await api('/api/projects')).projects;
}
async function loadGroups() {
  state.groups = (await api(`/api/groups?projectId=${encodeURIComponent(state.filters.projectId)}`)).groups;
  if (state.selectedGroupId && !state.groups.some((group) => group.id === state.selectedGroupId)) state.selectedGroupId = '';
}
async function loadApp() {
  await loadConfig();
  if (state.projectSelectionRequired) state.filters.projectId = '';
  else if (!state.projects.some((project) => project.id === state.filters.projectId)) state.filters.projectId = state.projects[0]?.id || '';
  if (state.projects.length && state.filters.projectId) {
    await loadGroups();
    await loadRequirements();
  } else {
    state.groups = [];
    state.requirements = [];
    state.releases = [];
    state.selectedGroupId = '';
  }
  renderApp();
  startSessionMonitor();
}
function groupAndDescendantIds(groupId) {
  const descendants = new Set([groupId]);
  const pending = [groupId];
  while (pending.length) {
    const parentId = pending.pop();
    state.groups.forEach((group) => {
      if (group.parentId === parentId && !descendants.has(group.id)) {
        descendants.add(group.id);
        pending.push(group.id);
      }
    });
  }
  return descendants;
}
async function loadRequirements() {
  const params = new URLSearchParams();
  Object.entries(state.filters).forEach(([key, value]) => Array.isArray(value) ? value.forEach((item) => params.append(key, item)) : value && params.set(key, value));
  const result = await api(`/api/requirements?${params}`);
  const groupIds = state.selectedGroupId ? groupAndDescendantIds(state.selectedGroupId) : null;
  state.requirements = groupIds ? result.requirements.filter((item) => groupIds.has(item.groupId)) : result.requirements;
  state.releases = result.releases || state.releases;
  sortRequirements();
}
function userMenu() {
  const adminMenu = state.user.role === 'Администратор' ? '<div class="user-submenu"><button type="button" class="user-submenu-toggle" id="admin-menu-toggle" aria-expanded="false" aria-controls="admin-submenu">Администрирование<span class="submenu-chevron" aria-hidden="true">›</span></button><div class="user-submenu-list" id="admin-submenu" hidden><button type="button" id="users-link">Пользователи и права</button><button type="button" id="projects-link">Проекты</button><button type="button" id="prefixes-link">Префиксы требований</button><button type="button" id="requirement-types-link">Типы требований</button><button type="button" id="link-types-link">Типы связей</button></div></div>' : '';
  return `<details class="user-menu"><summary><span class="avatar">${esc((state.user.name || 'A')[0])}</span><span>${esc(state.user.name)}</span><span class="menu-chevron" aria-hidden="true">⌄</span></summary><div class="user-menu-list"><button type="button" id="profile-link">Профиль</button>${adminMenu}<button type="button" id="logout">Выйти</button></div></details>`;
}
function projectPicker() {
  if (!state.projects.length) return '';
  const placeholder = state.filters.projectId ? '' : '<option value="" selected>Выберите проект</option>';
  return `<div class="topbar-project field"><label for="project">Активный проект</label><select id="project">${placeholder}${state.projects.map((item) => `<option value="${item.id}" ${item.id === state.filters.projectId ? 'selected' : ''}>${esc(item.code)} · ${esc(item.name)}</option>`).join('')}</select></div>`;
}
function bindUserMenu() {
  const userMenuElement = document.querySelector('.user-menu');
  const adminMenu = document.querySelector('.user-submenu');
  const adminToggle = document.querySelector('#admin-menu-toggle');
  const adminSubmenu = document.querySelector('#admin-submenu');
  const setAdminMenuOpen = (open) => {
    if (!adminMenu || !adminToggle || !adminSubmenu) return;
    adminMenu.classList.toggle('open', open);
    adminToggle.setAttribute('aria-expanded', String(open));
    adminSubmenu.hidden = !open;
  };
  if (adminMenu && adminToggle) {
    adminMenu.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'touch') setAdminMenuOpen(true);
    });
    adminMenu.addEventListener('pointerleave', () => {
      if (!adminMenu.contains(document.activeElement)) setAdminMenuOpen(false);
    });
    adminMenu.addEventListener('focusin', (event) => {
      if (event.target !== adminToggle) setAdminMenuOpen(true);
    });
    adminMenu.addEventListener('focusout', (event) => {
      if (!adminMenu.contains(event.relatedTarget) && !adminMenu.matches(':hover')) setAdminMenuOpen(false);
    });
    adminToggle.addEventListener('click', () => setAdminMenuOpen(true));
    adminMenu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        setAdminMenuOpen(false);
        adminToggle.focus();
      } else if (event.target === adminToggle && event.key === 'ArrowRight') {
        event.preventDefault();
        setAdminMenuOpen(true);
        adminSubmenu.querySelector('button')?.focus();
      }
    });
    userMenuElement.addEventListener('toggle', () => {
      if (!userMenuElement.open) setAdminMenuOpen(false);
    });
  }
  document.querySelector('#profile-link').onclick = () => renderProfile();
  document.querySelector('#users-link')?.addEventListener('click', () => renderUsers());
  document.querySelector('#projects-link')?.addEventListener('click', () => renderProjectSettings());
  document.querySelector('#prefixes-link')?.addEventListener('click', () => renderPrefixSettings());
  document.querySelector('#requirement-types-link')?.addEventListener('click', () => renderRequirementTypeSettings());
  document.querySelector('#link-types-link')?.addEventListener('click', () => renderRequirementLinkTypes());
  document.querySelector('#logout').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }); state.user = null; renderLogin(); };
}
function bindProjectPicker() {
  const picker = document.querySelector('#project');
  if (!picker) return;
  picker.onchange = async (event) => {
    const projectId = event.target.value;
    if (!projectId) return;
    state.filters.projectId = projectId;
    state.projectSelectionRequired = false;
    state.selectedGroupId = '';
    await loadGroups();
    await refresh();
  };
}
function bindPrefixProjectPicker() {
  const picker = document.querySelector('#project');
  if (!picker) return;
  picker.onchange = async (event) => { if (!event.target.value) return; state.filters.projectId = event.target.value; state.projectSelectionRequired = false; await renderPrefixSettings(); };
}
function renderProfile(message = '') {
  app.innerHTML = `<div class="shell"><header class="topbar"><div class="topbar-start"><div class="brand">RMS<span>.</span></div>${projectPicker()}</div>${userMenu()}</header><main class="content profile-content"><div class="profile-heading"><div><p class="eyebrow">Личная информация</p><h1>Профиль пользователя</h1></div><button class="clear" id="back-to-requirements">К требованиям</button></div>${message ? `<p class="error profile-message" role="alert">${esc(message)}</p>` : ''}<section class="profile-card"><div class="profile-avatar">${esc((state.user.name || 'A')[0])}</div><div class="profile-details"><div><span class="profile-label">Имя</span><strong>${esc(state.user.name)}</strong></div><div><span class="profile-label">Логин</span><strong>${esc(state.user.username)}</strong></div><div><span class="profile-label">Роль</span><strong>${esc(state.user.role)}</strong></div><div><span class="profile-label">Идентификатор</span><strong>${esc(state.user.id)}</strong></div><div class="profile-actions"><button class="clear" id="change-password">Изменить пароль</button></div></div></section></main></div>`;
  bindUserMenu();
  bindProjectPicker();
  document.querySelector('#back-to-requirements').onclick = () => renderApp();
  document.querySelector('#change-password').onclick = () => openPasswordModal();
}
function openPasswordModal() {
  const modal = document.createElement('div');
  const trigger = document.querySelector('#change-password');
  modal.className = 'modal-backdrop';
  modal.id = 'password-modal';
  modal.innerHTML = `<section class="modal password-modal" role="dialog" aria-modal="true" aria-labelledby="password-modal-title"><div class="modal-header"><div><p class="eyebrow">Безопасность</p><h2 id="password-modal-title">Изменить пароль</h2></div><button type="button" class="close" id="password-close" aria-label="Закрыть">×</button></div><form id="password-form"><div class="field"><label for="new-password">Новый пароль</label><input id="new-password" name="newPassword" type="password" autocomplete="new-password" required></div><div class="field"><label for="confirm-password">Повторите новый пароль</label><input id="confirm-password" name="confirmPassword" type="password" autocomplete="new-password" required></div><p class="error" id="password-error" role="alert"></p><div class="modal-actions"><button type="button" class="cancel" id="password-cancel">Отмена</button><button class="primary" id="password-submit">Сохранить</button></div></form></section>`;
  document.body.append(modal);
  const form = modal.querySelector('#password-form');
  const close = () => { modal.remove(); trigger?.focus(); };
  modal.querySelector('#password-close').onclick = close;
  modal.querySelector('#password-cancel').onclick = close;
  modal.addEventListener('click', (event) => { if (event.target === modal) close(); });
  modal.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
  modal.querySelector('#new-password').focus();
  form.onsubmit = async (event) => {
    event.preventDefault();
    const submit = modal.querySelector('#password-submit');
    const errorElement = modal.querySelector('#password-error');
    submit.disabled = true;
    errorElement.textContent = '';
    try {
      const body = Object.fromEntries(new FormData(form));
      const result = await api('/api/auth/password', { method: 'POST', body: JSON.stringify(body) });
      const notice = result.failedSessionCount
        ? `Пароль изменён. Не удалось завершить активные сеансы (${result.failedSessionCount}); доступ в них остаётся активным.`
        : 'Пароль изменён. Войдите снова с новым паролем.';
      modal.remove();
      if (result.currentSessionTerminated) {
        state.user = null;
        renderLogin('', notice);
      } else {
        renderProfile(notice);
      }
    } catch (error) {
      errorElement.textContent = error.message;
      submit.disabled = false;
    }
  };
}
function renderAccessDenied(message = 'У вашей учетной записи нет права просматривать требования.') {
  app.innerHTML = `<div class="shell"><header class="topbar"><div class="topbar-start"><div class="brand">RMS<span>.</span></div>${projectPicker()}</div>${userMenu()}</header><main class="content"><section class="access-denied"><p class="eyebrow">Доступ ограничен</p><h1>Недостаточно прав</h1><p>${esc(message)}</p></section></main></div>`;
  bindUserMenu(); bindProjectPicker();
}
function renderNoProjects() {
  const isAdmin = state.user.role === 'Администратор';
  const message = isAdmin
    ? 'В системе пока не настроено ни одного проекта.'
    : 'У вашей учётной записи нет доступа ни к одному проекту. Обратитесь к администратору, чтобы он назначил проект.';
  app.innerHTML = `<div class="shell"><header class="topbar"><div class="topbar-start"><div class="brand">RMS<span>.</span></div></div>${userMenu()}</header><main class="content"><section class="access-denied"><p class="eyebrow">Доступ к проектам</p><h1>${isAdmin ? 'Проекты не настроены' : 'Нет доступных проектов'}</h1><p>${esc(message)}</p></section></main></div>`;
  bindUserMenu();
}
function renderNoActiveProject() {
  app.innerHTML = `<div class="shell"><header class="topbar"><div class="topbar-start"><div class="brand">RMS<span>.</span></div>${projectPicker()}</div>${userMenu()}</header><main class="content"><section class="access-denied"><p class="eyebrow">Активный проект</p><h1>Проект не выбран</h1><p>Выберите проект в списке «Активный проект», чтобы просмотреть его требования и группы.</p></section></main></div>`;
  bindUserMenu();
  bindProjectPicker();
}
function loadRequirementColumnWidths() {
  const userId = state.user?.id || state.user?.username || 'guest';
  const storedWidths = localStorage.getItem(`requirement-column-widths:${userId}`);
  if (!storedWidths) {
    requirementColumnWidths = REQUIREMENT_COLUMNS.map((column) => column.defaultWidth);
    return;
  }

  try {
    const widths = JSON.parse(storedWidths);
    requirementColumnWidths = REQUIREMENT_COLUMNS.map((column, index) => {
      const width = widths[index];
      return Number.isFinite(width) ? Math.max(column.minWidth, Math.min(800, width)) : column.defaultWidth;
    });
  } catch {
    requirementColumnWidths = REQUIREMENT_COLUMNS.map((column) => column.defaultWidth);
  }
}
function updateRequirementTableWidth() {
  const table = document.querySelector('.requirements-layout .table-wrap .requirements-table');
  if (!table) return;
  table.style.width = `${Math.max(920, requirementColumnWidths.reduce((total, width) => total + width, 0))}px`;
  table.querySelectorAll('col').forEach((column, index) => {
    column.style.width = `${requirementColumnWidths[index]}px`;
  });
}
function saveRequirementColumnWidths() {
  const userId = state.user?.id || state.user?.username || 'guest';
  localStorage.setItem(`requirement-column-widths:${userId}`, JSON.stringify(requirementColumnWidths));
}
function initRequirementTable() {
  loadRequirementColumnWidths();
  const table = document.querySelector('.requirements-layout .table-wrap table');
  if (!table) return;
  table.classList.add('requirements-table');
  table.id = 'requirements-table';
  const colgroup = document.createElement('colgroup');
  REQUIREMENT_COLUMNS.forEach(() => colgroup.append(document.createElement('col')));
  table.insertBefore(colgroup, table.firstChild);
  updateRequirementTableWidth();
}
function initColumnResizers() {
  const table = document.querySelector('.requirements-layout .table-wrap .requirements-table');
  if (!table) return;

  let widthsAdjusted = false;
  table.querySelectorAll('thead th').forEach((header, index) => {
    const column = REQUIREMENT_COLUMNS[index];
    if (!column) return;
    header.classList.add('column-resizable');
    const resizer = document.createElement('button');
    resizer.type = 'button';
    resizer.className = 'column-resizer';
    resizer.setAttribute('role', 'separator');
    resizer.setAttribute('aria-orientation', 'vertical');
    resizer.title = `Изменить ширину столбца «${column.label || 'Действия'}»`;
    resizer.setAttribute('aria-label', `Ширина столбца «${column.label || 'Действия'}»`);
    header.append(resizer);
    const headerStyle = getComputedStyle(header);
    const horizontalSpace = (property) => Number.parseFloat(headerStyle[property]) || 0;
    const contentWidth = [...header.children]
      .filter((child) => child !== resizer)
      .reduce((width, child) => {
        const style = getComputedStyle(child);
        return width + child.getBoundingClientRect().width + (Number.parseFloat(style.marginLeft) || 0) + (Number.parseFloat(style.marginRight) || 0);
      }, 0);
    const minWidth = Math.max(
      column.minWidth,
      Math.ceil(
        contentWidth +
        horizontalSpace('paddingLeft') +
        Math.max(horizontalSpace('paddingRight'), resizer.getBoundingClientRect().width) +
        horizontalSpace('borderLeftWidth') +
        horizontalSpace('borderRightWidth')
      )
    );
    resizer.setAttribute('aria-valuemin', String(minWidth));
    resizer.setAttribute('aria-valuemax', '800');
    if (requirementColumnWidths[index] < minWidth) {
      requirementColumnWidths[index] = minWidth;
      widthsAdjusted = true;
    }
    resizer.setAttribute('aria-valuenow', String(requirementColumnWidths[index]));

    let startX = 0;
    let startWidth = 0;
    let isResizing = false;
    const setWidth = (width) => {
      requirementColumnWidths[index] = Math.max(minWidth, Math.min(800, width));
      resizer.setAttribute('aria-valuenow', String(requirementColumnWidths[index]));
      updateRequirementTableWidth();
    };
    resizer.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      isResizing = true;
      startX = event.clientX;
      startWidth = requirementColumnWidths[index];
      resizer.classList.add('dragging');
      resizer.setPointerCapture(event.pointerId);
    });
    resizer.addEventListener('pointermove', (event) => {
      if (isResizing) setWidth(startWidth + event.clientX - startX);
    });
    const finishResize = () => {
      if (!isResizing) return;
      isResizing = false;
      resizer.classList.remove('dragging');
      saveRequirementColumnWidths();
    };
    resizer.addEventListener('pointerup', finishResize);
    resizer.addEventListener('pointercancel', finishResize);
    resizer.addEventListener('click', (event) => event.stopPropagation());
    resizer.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 50 : 10;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        event.stopPropagation();
        const width = event.key === 'Home' ? minWidth : event.key === 'End' ? 800 : requirementColumnWidths[index] + (event.key === 'ArrowRight' ? step : -step);
        setWidth(width);
        saveRequirementColumnWidths();
      }
    });
  });
  updateRequirementTableWidth();
  if (widthsAdjusted) saveRequirementColumnWidths();
}
const USER_PERMISSION_SHORT = { create: 'Создание', read: 'Просмотр', update: 'Изменение', delete: 'Удаление' };
function userPermissionSummary(user) {
  if (user.role === 'Администратор') return 'Полный доступ';
  if (!user.projectIds?.length) return 'Проекты не назначены';
  return `<div class="user-rights-list">${user.projectIds.map((projectId) => {
    const project = state.projects.find((candidate) => candidate.id === projectId);
    const rights = Object.entries(user.projectPermissions?.[projectId] || {})
      .filter(([, enabled]) => enabled)
      .map(([name]) => USER_PERMISSION_SHORT[name])
      .join(', ');
    return `<div><span class="user-rights-project">${esc(project?.code || projectId)}</span>${rights ? esc(rights) : '<span class="muted">нет прав</span>'}</div>`;
  }).join('')}</div>`;
}
async function renderUsers() {
  const result = await api('/api/users');
  app.innerHTML = `<div class="shell"><header class="topbar"><div class="topbar-start"><div class="brand">RMS<span>.</span></div>${projectPicker()}</div>${userMenu()}</header><main class="content"><div class="profile-heading"><div><p class="eyebrow">Администрирование</p><h1>Пользователи и права</h1></div><div class="heading-actions"><button class="clear" id="back-to-requirements">← К требованиям</button><button class="primary" id="add-user">+ Новый пользователь</button></div></div><div class="table-wrap"><table class="users-table"><thead><tr><th>Имя</th><th>Логин</th><th>Роль</th><th>Проекты</th><th>Права</th><th></th></tr></thead><tbody>${result.users.map((item) => `<tr><td class="description">${esc(item.name)}</td><td>${esc(item.username)}</td><td><span class="badge">${esc(item.role)}</span></td><td>${item.role === 'Администратор' ? 'Все проекты' : item.projectIds.map((id) => esc(state.projects.find((project) => project.id === id)?.code || id)).join(', ') || 'Не назначены'}</td><td>${userPermissionSummary(item)}</td><td><div class="actions"><button class="icon-button user-edit" data-id="${item.id}" title="Редактировать">✎</button><button class="icon-button delete user-delete" data-id="${item.id}" title="Удалить">×</button></div></td></tr>`).join('')}</tbody></table></div></main></div>`;
  bindUserMenu(); bindProjectPicker();
  document.querySelector('#back-to-requirements').onclick = () => renderApp();
  document.querySelector('#add-user').onclick = () => openUserModal();
  document.querySelectorAll('.user-edit').forEach((button) => { button.onclick = () => openUserModal(result.users.find((item) => item.id === button.dataset.id)); });
  document.querySelectorAll('.user-delete').forEach((button) => { button.onclick = () => deleteUser(button.dataset.id); });
}
async function renderProjectSettings() {
  await loadConfig();
  const projects = state.projects;
  app.innerHTML = `<div class="shell"><header class="topbar"><div class="topbar-start"><div class="brand">RMS<span>.</span></div>${projectPicker()}</div>${userMenu()}</header><main class="content"><div class="profile-heading"><div><p class="eyebrow">Администрирование</p><h1>Проекты</h1><p class="page-note">Код проекта используется как префикс номеров требований, если для пары «проект — тип» не настроен отдельный префикс.</p></div><div class="heading-actions"><button class="clear" id="back-to-requirements">← К требованиям</button><button class="primary" id="add-project">+ Новый проект</button></div></div><div class="table-wrap"><table class="projects-table"><thead><tr><th>Название</th><th>Код</th><th></th></tr></thead><tbody>${projects.length ? projects.map((item) => `<tr><td class="description">${esc(item.name)}</td><td>${esc(item.code)}</td><td><div class="actions"><button class="icon-button project-edit" data-id="${esc(item.id)}" title="Редактировать проект">✎</button><button class="icon-button delete project-delete" data-id="${esc(item.id)}" title="Удалить проект">×</button></div></td></tr>`).join('') : '<tr><td colspan="3" class="empty">Проекты не настроены</td></tr>'}</tbody></table></div><p class="error" id="projects-error" role="alert"></p></main></div>`;
  bindUserMenu(); bindProjectPicker();
  document.querySelector('#back-to-requirements').onclick = () => renderApp();
  document.querySelector('#add-project').onclick = () => openProjectModal();
  document.querySelectorAll('.project-edit').forEach((button) => {
    button.onclick = () => openProjectModal(projects.find((item) => item.id === button.dataset.id));
  });
  document.querySelectorAll('.project-delete').forEach((button) => {
    button.onclick = () => deleteProject(button.dataset.id);
  });
}
function openProjectModal(item = null) {
  document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" id="project-modal"><form class="modal compact-modal" id="project-form"><div class="modal-header"><div><p class="eyebrow">${item ? 'Редактирование' : 'Новый проект'}</p>${item ? '' : '<h2>Создать проект</h2>'}</div><button type="button" class="close" id="project-close" aria-label="Закрыть">×</button></div><div class="field"><label for="project-name">Название *</label><input id="project-name" name="name" required maxlength="200" value="${esc(item?.name || '')}"></div><div class="field"><label for="project-code">Код *</label><input id="project-code" name="code" required maxlength="20" value="${esc(item?.code || '')}" placeholder="Например, ANL"><p class="field-hint">До 20 символов: буквы, цифры, «_» или «-». Код можно изменить, только пока в проекте нет требований и групп.</p></div><p class="error" id="project-form-error" role="alert"></p><div class="modal-actions"><button type="button" class="cancel" id="project-cancel">Отмена</button><button class="primary">${item ? 'Сохранить изменения' : 'Создать проект'}</button></div></form></div>`);
  const modal = document.querySelector('#project-modal');
  const close = () => modal.remove();
  document.querySelector('#project-close').onclick = close;
  document.querySelector('#project-cancel').onclick = close;
  document.querySelector('#project-form').onsubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { name: form.get('name'), code: form.get('code') };
    try {
      await api(item ? `/api/projects/${item.id}` : '/api/projects', { method: item ? 'PUT' : 'POST', body: JSON.stringify(body) });
      close();
      await renderProjectSettings();
    } catch (error) {
      document.querySelector('#project-form-error').textContent = error.message;
    }
  };
}
async function deleteProject(id) {
  const project = state.projects.find((item) => item.id === id);
  if (!confirm(`Удалить проект «${project?.name || ''}»? Удалить можно только проект без требований и групп.`)) return;
  try {
    await api(`/api/projects/${id}`, { method: 'DELETE' });
    const wasActive = state.filters.projectId === id;
    await loadConfig();
    if (wasActive) {
      state.filters.projectId = '';
      state.projectSelectionRequired = true;
      state.selectedGroupId = '';
      state.groups = [];
      state.requirements = [];
      state.releases = [];
      renderApp();
      return;
    }
    await renderProjectSettings();
  } catch (error) {
    document.querySelector('#projects-error').textContent = error.message;
  }
}
async function renderRequirementTypeSettings() {
  const result = await api('/api/requirement-types');
  types = result.types;
  sortOrders = { ...sortOrders, type: types.map((type) => type.id) };
  app.innerHTML = `<div class="shell"><header class="topbar"><div class="topbar-start"><div class="brand">RMS<span>.</span></div>${projectPicker()}</div>${userMenu()}</header><main class="content"><div class="profile-heading"><div><p class="eyebrow">Администрирование</p><h1>Типы требований</h1><p class="page-note">Тип, который используется хотя бы одним требованием, нельзя удалить; его название изменить можно.</p></div><div class="heading-actions"><button class="clear" id="back-to-requirements">← К требованиям</button><button class="primary" id="add-requirement-type">+ Новый тип</button></div></div><div class="table-wrap"><table class="requirement-types-table"><thead><tr><th>Название</th><th></th></tr></thead><tbody>${types.length ? types.map((item) => `<tr><td class="description">${esc(item.name)}</td><td><div class="actions"><button class="icon-button requirement-type-edit" data-id="${esc(item.id)}" title="Редактировать тип">✎</button><button class="icon-button delete requirement-type-delete" data-id="${esc(item.id)}" title="Удалить тип">×</button></div></td></tr>`).join('') : '<tr><td colspan="2" class="empty">Типы требований не настроены</td></tr>'}</tbody></table></div><p class="error" id="requirement-types-error" role="alert"></p></main></div>`;
  bindUserMenu(); bindProjectPicker();
  document.querySelector('#back-to-requirements').onclick = () => renderApp();
  document.querySelector('#add-requirement-type').onclick = () => openRequirementTypeModal();
  document.querySelectorAll('.requirement-type-edit').forEach((button) => {
    button.onclick = () => openRequirementTypeModal(types.find((item) => item.id === button.dataset.id));
  });
  document.querySelectorAll('.requirement-type-delete').forEach((button) => {
    button.onclick = () => deleteRequirementType(button.dataset.id);
  });
}
function openRequirementTypeModal(item = null) {
  document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" id="requirement-type-modal"><form class="modal compact-modal" id="requirement-type-form"><div class="modal-header"><div><p class="eyebrow">${item ? 'Редактирование' : 'Новый тип'}</p>${item ? '' : '<h2>Создать тип требования</h2>'}</div><button type="button" class="close" id="requirement-type-close" aria-label="Закрыть">×</button></div><div class="field"><label for="requirement-type-name">Название *</label><input id="requirement-type-name" name="name" required maxlength="50" value="${esc(item?.name || '')}"><p class="field-hint">До 50 символов; название уникально без учёта регистра.</p></div><p class="error" id="requirement-type-form-error" role="alert"></p><div class="modal-actions"><button type="button" class="cancel" id="requirement-type-cancel">Отмена</button><button class="primary">${item ? 'Сохранить изменения' : 'Создать тип'}</button></div></form></div>`);
  const modal = document.querySelector('#requirement-type-modal');
  const close = () => modal.remove();
  document.querySelector('#requirement-type-close').onclick = close;
  document.querySelector('#requirement-type-cancel').onclick = close;
  document.querySelector('#requirement-type-form').onsubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { name: form.get('name') };
    try {
      await api(item ? `/api/requirement-types/${item.id}` : '/api/requirement-types', { method: item ? 'PUT' : 'POST', body: JSON.stringify(body) });
      close();
      await renderRequirementTypeSettings();
    } catch (error) {
      document.querySelector('#requirement-type-form-error').textContent = error.message;
    }
  };
}
async function deleteRequirementType(id) {
  const type = types.find((item) => item.id === id);
  if (!confirm(`Удалить тип требования «${type?.name || ''}»? Удалить можно только тип, не используемый требованиями.`)) return;
  try {
    await api(`/api/requirement-types/${id}`, { method: 'DELETE' });
    await renderRequirementTypeSettings();
  } catch (error) {
    document.querySelector('#requirement-types-error').textContent = error.message;
  }
}
async function renderPrefixSettings() {
  const result = await api('/api/requirement-prefixes');
  const projectPrefixes = result.prefixes.filter((item) => item.projectId === state.filters.projectId);
  app.innerHTML = `<div class="shell"><header class="topbar"><div class="topbar-start"><div class="brand">RMS<span>.</span></div>${projectPicker()}</div>${userMenu()}</header><main class="content"><div class="profile-heading"><div><p class="eyebrow">Администрирование</p><h1>Префиксы требований</h1><p class="page-note">Номер формируется автоматически по проекту и типу требования.</p></div><div class="heading-actions"><button class="clear" id="back-to-requirements">← К требованиям</button><button class="primary" id="save-prefixes">Сохранить изменения</button></div></div><div class="table-wrap"><table class="prefixes-table"><thead><tr><th>Тип требования</th><th>Префикс</th><th>Пример номера</th></tr></thead><tbody>${projectPrefixes.map((item) => `<tr><td>${esc(requirementTypeName(item.type))}</td><td><input class="prefix-input" data-project-id="${esc(item.projectId)}" data-type="${esc(item.type)}" value="${esc(item.prefix)}" maxlength="20"></td><td class="prefix-example">${esc(item.prefix)}-001</td></tr>`).join('')}</tbody></table></div><p class="error" id="prefix-error"></p></main></div>`;
  bindUserMenu(); bindPrefixProjectPicker();
  document.querySelector('#back-to-requirements').onclick = () => renderApp();
  document.querySelectorAll('.prefix-input').forEach((input) => { input.oninput = () => { input.closest('tr').querySelector('.prefix-example').textContent = `${input.value || 'REQ'}-001`; }; });
  document.querySelector('#save-prefixes').onclick = async () => {
    const editedPrefixes = new Map([...document.querySelectorAll('.prefix-input')].map((input) => [`${input.dataset.projectId}:${input.dataset.type}`, input.value.trim()]));
    const prefixes = result.prefixes.map((item) => ({ ...item, prefix: editedPrefixes.get(`${item.projectId}:${item.type}`) ?? item.prefix }));
    try { await api('/api/requirement-prefixes', { method: 'PUT', body: JSON.stringify({ prefixes }) }); await renderPrefixSettings(); } catch (error) { document.querySelector('#prefix-error').textContent = error.message; }
  };
}
async function renderRequirementLinkTypes() {
  const result = await api('/api/requirement-link-types');
  app.innerHTML = `<div class="shell"><header class="topbar"><div class="topbar-start"><div class="brand">RMS<span>.</span></div>${projectPicker()}</div>${userMenu()}</header><main class="content profile-content"><div class="profile-heading"><div><p class="eyebrow">Администрирование</p><h1>Типы связей</h1><p class="page-note">Единый каталог для всех проектов. Удаление типа удалит все связи этого типа.</p></div><div class="heading-actions"><button class="clear" id="back-to-requirements">← К требованиям</button><button class="primary" id="add-link-type">+ Новый тип</button></div></div><div class="table-wrap"><table class="link-types-table"><thead><tr><th>Название</th><th>Направленность</th><th></th></tr></thead><tbody>${result.types.length ? result.types.map((item) => `<tr><td>${esc(item.name)}</td><td>${item.directed ? 'Направленная' : 'Симметричная'}</td><td><div class="actions"><button class="icon-button link-type-edit" data-id="${esc(item.id)}" title="Редактировать тип">✎</button><button class="icon-button delete link-type-delete" data-id="${esc(item.id)}" title="Удалить тип">×</button></div></td></tr>`).join('') : '<tr><td colspan="3" class="empty">Типы связей не настроены</td></tr>'}</tbody></table></div><p class="error" id="link-types-error" role="alert"></p></main></div>`;
  bindUserMenu();
  document.querySelector('#back-to-requirements').onclick = () => renderApp();
  document.querySelector('#add-link-type').onclick = () => openRequirementLinkTypeModal();
  document.querySelectorAll('.link-type-edit').forEach((button) => {
    button.onclick = () => openRequirementLinkTypeModal(result.types.find((item) => item.id === button.dataset.id));
  });
  document.querySelectorAll('.link-type-delete').forEach((button) => {
    button.onclick = async () => {
      const type = result.types.find((item) => item.id === button.dataset.id);
      if (!confirm(`Удалить тип «${type.name}» и все связи этого типа во всех проектах? Требования сохранятся.`)) return;
      try {
        const deletion = await api(`/api/requirement-link-types/${type.id}`, { method: 'DELETE' });
        await renderRequirementLinkTypes();
        if (deletion.removedLinks) alert(`Тип удалён. Также удалено связей: ${deletion.removedLinks}.`);
      } catch (error) {
        document.querySelector('#link-types-error').textContent = error.message;
      }
    };
  });
}
function openRequirementLinkTypeModal(item = null) {
  document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" id="link-type-modal"><form class="modal link-type-modal" id="link-type-form"><div class="modal-header"><div><p class="eyebrow">${item ? 'Редактирование' : 'Новый тип'}</p><h2>${item ? 'Изменить тип связи' : 'Создать тип связи'}</h2></div><button type="button" class="close" id="link-type-close" aria-label="Закрыть">×</button></div><div class="field"><label for="link-type-name">Название *</label><input id="link-type-name" name="name" required value="${esc(item?.name || '')}"></div><div class="field"><label for="link-type-direction">Направленность</label><select id="link-type-direction" name="directed"><option value="true" ${item?.directed !== false ? 'selected' : ''}>Направленная</option><option value="false" ${item?.directed === false ? 'selected' : ''}>Симметричная</option></select></div><p class="error" id="link-type-form-error" role="alert"></p><div class="modal-actions"><button type="button" class="cancel" id="link-type-cancel">Отмена</button><button class="primary">${item ? 'Сохранить' : 'Создать тип'}</button></div></form></div>`);
  const modal = document.querySelector('#link-type-modal');
  const close = () => modal.remove();
  document.querySelector('#link-type-close').onclick = close;
  document.querySelector('#link-type-cancel').onclick = close;
  document.querySelector('#link-type-form').onsubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { name: form.get('name'), directed: form.get('directed') === 'true' };
    try {
      await api(item ? `/api/requirement-link-types/${item.id}` : '/api/requirement-link-types', {
        method: item ? 'PUT' : 'POST',
        body: JSON.stringify(body)
      });
      close();
      await renderRequirementLinkTypes();
    } catch (error) {
      document.querySelector('#link-type-form-error').textContent = error.message;
    }
  };
}
function legacyOpenUserModal(item = null) {
  const permissionLabels = { create: 'Создание требований', read: 'Просмотр требований', update: 'Изменение требований', delete: 'Удаление требований' };
  document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" id="modal"><form class="modal" id="requirement-form"><div class="modal-header"><div><p class="eyebrow">${item ? 'Редактирование' : 'Новая запись'}</p><h2>${item ? 'Изменить требование' : 'Добавить требование'}</h2></div><button type="button" class="close" id="close">×</button></div><div class="form-grid"><div class="field"><label>Номер</label><input name="number" value="${esc(item?.number || 'Будет назначен автоматически')}" placeholder="Будет назначен автоматически" readonly></div><div class="field"><label>Краткое описание *</label><input name="description" required value="${esc(item?.description || '')}"></div><div class="field wide"><label>Детальное описание</label><div class="markdown-editor"><div class="markdown-toolbar"><button type="button" data-mark="bold" title="Жирный">B</button><button type="button" data-mark="italic" title="Курсив"><i>I</i></button><button type="button" data-mark="heading" title="Заголовок">H</button><button type="button" data-mark="bullet" title="Список">•</button><button type="button" data-mark="number" title="Нумерованный список">1.</button><button type="button" data-mark="code" title="Код">&lt;/&gt;</button><button type="button" id="preview-toggle" title="Предпросмотр">Предпросмотр</button></div><textarea id="details-markdown" name="detailsMarkdown" rows="8" placeholder="Опишите требование подробно в Markdown...">${esc(item?.detailsMarkdown || '')}</textarea><div id="markdown-preview" class="markdown-preview"></div></div></div><div class="field"><label>Тип требования *</label><select name="type" required><option value="">Выберите тип</option>${optionList(types, item?.type)}</select></div><div class="field"><label>Важность *</label><select name="priority" required><option value="">Выберите важность</option>${optionList(priorities, item?.priority)}</select></div><div class="field"><label>Сложность</label><select name="complexity"><option value="">Не указана</option>${optionList(complexities, item?.complexity)}</select></div><div class="field"><label>Статус *</label><select name="status" required>${optionList(statuses, item?.status || statuses[0])}</select></div><div class="field"><label>Номер релиза</label><input name="release" value="${esc(item?.release || '')}" placeholder="Например, 2.1"></div></div><p class="error" id="form-error"></p><div class="modal-actions"><button type="button" class="cancel" id="cancel">Отмена</button><button class="primary">${item ? 'Сохранить изменения' : 'Создать требование'}</button></div></form></div>`);
  const modal = document.querySelector('#user-modal'); const close = () => modal.remove(); document.querySelector('#user-close').onclick = close; document.querySelector('#user-cancel').onclick = close;
  const role = document.querySelector('#user-role'); const accessSections = document.querySelectorAll('.user-access-section'); const updateAccessVisibility = () => accessSections.forEach((section) => { section.hidden = role.value === 'Администратор'; }); role.onchange = updateAccessVisibility; updateAccessVisibility();
  document.querySelector('#user-form').onsubmit = async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const body = { name: form.get('name'), username: form.get('username'), role: form.get('role'), password: form.get('password'), projectIds: form.getAll('projectIds'), permissions: Object.fromEntries(Object.keys(permissionLabels).map((key) => [key, form.has(`permission-${key}`)])) }; try { await api(item ? `/api/users/${item.id}` : '/api/users', { method: item ? 'PUT' : 'POST', body: JSON.stringify(body) }); close(); await renderUsers(); } catch (error) { document.querySelector('#user-form-error').textContent = error.message; } };
}
function openUserModal(item = null) {
  const permissionLabels = { create: 'Создание требований', read: 'Просмотр требований', update: 'Изменение требований', delete: 'Удаление требований' };
  const permissionKeys = Object.keys(permissionLabels);
  const emptyPermissions = () => Object.fromEntries(permissionKeys.map((key) => [key, false]));
  const itemProjectIds = item?.projectIds || [];
  const projectRights = new Map(state.projects.map((project) => {
    const source = item?.projectPermissions?.[project.id];
    return [project.id, Object.fromEntries(permissionKeys.map((key) => [key, Boolean(source?.[key])]))];
  }));
  const accessRows = state.projects.map((project) => {
    const hasAccess = itemProjectIds.includes(project.id);
    const permissions = projectRights.get(project.id) || emptyPermissions();
    return `<tr class="access-row${hasAccess ? '' : ' access-row-off'}" data-project-id="${esc(project.id)}"><td class="access-project"><strong>${esc(project.code)}</strong><span>${esc(project.name)}</span></td><td class="access-cell access-toggle-cell"><input type="checkbox" name="projectIds" value="${esc(project.id)}" data-access aria-label="Доступ к проекту ${esc(project.name)}" ${hasAccess ? 'checked' : ''}></td>${permissionKeys.map((key) => `<td class="access-cell"><input type="checkbox" data-permission="${key}" aria-label="${permissionLabels[key]} в проекте ${esc(project.name)}" ${permissions[key] ? 'checked' : ''} ${hasAccess ? '' : 'disabled'}></td>`).join('')}</tr>`;
  }).join('');
  document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" id="user-modal"><form class="modal user-modal" id="user-form"><div class="modal-header"><div><p class="eyebrow">${item ? 'Редактирование' : 'Новая запись'}</p><h2>${item ? 'Изменить пользователя' : 'Добавить пользователя'}</h2></div><button type="button" class="close" id="user-close">×</button></div><div class="form-grid"><div class="field"><label>Имя *</label><input name="name" required value="${esc(item?.name || '')}"></div><div class="field"><label>Логин *</label><input name="username" required value="${esc(item?.username || '')}"></div><div class="field"><label>Роль *</label><select name="role" id="user-role"><option ${item?.role === 'Администратор' ? 'selected' : ''}>Администратор</option><option ${item?.role !== 'Администратор' ? 'selected' : ''}>Пользователь</option></select></div><div class="field"><label>Пароль ${item ? '' : '*'}</label><input name="password" type="password" ${item ? '' : 'required'}></div><div class="field wide user-access-section"><label>Доступ к проектам и права</label><p class="field-hint">Отметьте доступ к проекту и разрешения на требования в нём. Без доступа права недоступны для изменения.</p><div class="access-matrix-wrap"><table class="access-matrix" id="user-access-matrix"><thead><tr><th rowspan="2">Проект</th><th rowspan="2" class="access-toggle-head">Доступ</th><th colspan="4" class="access-rights-head">Права на требования</th></tr><tr>${permissionKeys.map((key) => `<th>${USER_PERMISSION_SHORT[key]}</th>`).join('')}</tr></thead><tbody>${accessRows || '<tr><td colspan="6" class="empty">Проекты не настроены</td></tr>'}</tbody></table></div></div></div><p class="error" id="user-form-error"></p><div class="modal-actions"><button type="button" class="cancel" id="user-cancel">Отмена</button><button class="primary">${item ? 'Сохранить изменения' : 'Создать пользователя'}</button></div></form></div>`);
  const modal = document.querySelector('#user-modal');
  const close = () => modal.remove();
  document.querySelector('#user-close').onclick = close;
  document.querySelector('#user-cancel').onclick = close;
  const role = document.querySelector('#user-role');
  const sections = document.querySelectorAll('.user-access-section');
  const updateVisibility = () => sections.forEach((section) => { section.hidden = role.value === 'Администратор'; });
  role.onchange = updateVisibility;
  updateVisibility();
  const accessMatrix = document.querySelector('#user-access-matrix');
  const updateRowState = (row) => {
    const enabled = row.querySelector('input[data-access]').checked;
    row.classList.toggle('access-row-off', !enabled);
    row.querySelectorAll('input[data-permission]').forEach((input) => { input.disabled = !enabled; });
  };
  accessMatrix.querySelectorAll('tbody tr[data-project-id]').forEach((row) => {
    const projectId = row.dataset.projectId;
    const accessInput = row.querySelector('input[data-access]');
    accessInput.onchange = () => {
      if (accessInput.checked && !projectRights.has(projectId)) projectRights.set(projectId, emptyPermissions());
      updateRowState(row);
    };
    row.querySelectorAll('input[data-permission]').forEach((input) => {
      input.onchange = () => {
        const permissions = projectRights.get(projectId);
        if (permissions) permissions[input.dataset.permission] = input.checked;
      };
    });
    updateRowState(row);
  });
  document.querySelector('#user-form').onsubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const projectIds = form.getAll('projectIds');
    const body = {
      name: form.get('name'),
      username: form.get('username'),
      role: form.get('role'),
      password: form.get('password'),
      projectIds,
      projectPermissions: Object.fromEntries(projectIds.map((projectId) => [projectId, projectRights.get(projectId) || emptyPermissions()]))
    };
    try {
      await api(item ? `/api/users/${item.id}` : '/api/users', { method: item ? 'PUT' : 'POST', body: JSON.stringify(body) });
      close();
      await renderUsers();
    } catch (error) {
      document.querySelector('#user-form-error').textContent = error.message;
    }
  };
}
async function deleteUser(id) { if (!confirm('Удалить пользователя?')) return; try { await api(`/api/users/${id}`, { method: 'DELETE' }); await renderUsers(); } catch (error) { alert(error.message); } }
function groupOptions(selected = '') {
  const children = (parentId = null, level = 0) => state.groups.filter((group) => group.parentId === parentId).map((group) => `<option value="${esc(group.id)}" ${group.id === selected ? 'selected' : ''}>${'— '.repeat(level)}${esc(group.name)}</option>${children(group.id, level + 1)}`).join('');
  return `<option value="">Без группы</option>${children()}`;
}
function groupTree(parentId = null, level = 0) {
  return state.groups.filter((group) => group.parentId === parentId).map((group) => {
    const children = groupTree(group.id, level + 1);
    return `<li><div class="group-row"><button class="group-select ${state.selectedGroupId === group.id ? 'active' : ''}" data-group-id="${esc(group.id)}">${esc(group.name)}</button><span class="group-actions">${can('update') ? `<button class="icon-button group-edit" data-id="${esc(group.id)}" title="Редактировать">✎</button>` : ''}${can('create') ? `<button class="icon-button group-add-child" data-id="${esc(group.id)}" title="Создать дочернюю группу" aria-label="Создать дочернюю группу">+</button>` : ''}${can('delete') ? `<button class="icon-button delete group-delete" data-id="${esc(group.id)}" title="Удалить">×</button>` : ''}</span></div>${children ? `<ul>${children}</ul>` : ''}</li>`;
  }).join('');
}
async function openGroupModal(item = null, parentId = '') {
  const selectedParentId = item?.parentId || parentId;
  const title = item ? 'Изменить группу' : parentId ? 'Создать дочернюю группу' : 'Создать группу';
  document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" id="group-modal"><form class="modal" id="group-form"><div class="modal-header"><div><p class="eyebrow">${item ? 'Редактирование' : 'Новая группа'}</p><h2>${title}</h2></div><button type="button" class="close" id="group-close">×</button></div><div class="field"><label>Название группы *</label><input name="name" required maxlength="200" value="${esc(item?.name || '')}"></div><div class="field"><label>Родительская группа</label><select name="parentId">${groupOptions(selectedParentId)}</select></div><p class="error" id="group-form-error"></p><div class="modal-actions"><button type="button" class="cancel" id="group-cancel">Отмена</button><button class="primary">${item ? 'Сохранить' : 'Создать группу'}</button></div></form></div>`);
  const modal = document.querySelector('#group-modal'); const close = () => modal.remove();
  document.querySelector('#group-close').onclick = close; document.querySelector('#group-cancel').onclick = close;
  document.querySelector('#group-form').onsubmit = async (event) => {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    try { await api(item ? `/api/groups/${item.id}` : '/api/groups', { method: item ? 'PUT' : 'POST', body: JSON.stringify({ name: form.get('name'), parentId: form.get('parentId') || null, projectId: state.filters.projectId }) }); close(); await loadGroups(); renderApp(); }
    catch (error) { document.querySelector('#group-form-error').textContent = error.message; }
  };
}
async function deleteGroup(id) {

  const group = state.groups.find((item) => item.id === id);
  if (!confirm(`Удалить группу «${group?.name || ''}»? Удалить можно только группу без требований.`)) return;
  try { await api(`/api/groups/${id}`, { method: 'DELETE' }); state.selectedGroupId = ''; await loadGroups(); await refresh(); } catch (error) { alert(`Не удалось удалить группу: ${error instanceof Error ? error.message : String(error)}`); }
}
function initSplitter() {
  const splitter = document.getElementById('splitter');
  const layout = splitter?.parentElement;
  const groupsPanel = layout?.querySelector('.groups-panel');
  if (!splitter || !layout || !groupsPanel) return;
  if (groupsPanelWidth !== null) layout.style.setProperty('--groups-width', `${groupsPanelWidth}px`);

  let isResizing = false;
  let startX = 0;
  let startWidth = 0;
  const MIN_WIDTH = 180;
  const MAX_RATIO = 0.6;

  function onMouseDown(e) {
    isResizing = true;
    splitter.classList.add('dragging');
    startX = e.clientX;
    startWidth = groupsPanel.offsetWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    e.preventDefault();
  }

  function onMouseMove(e) {
    if (!isResizing) return;
    const delta = e.clientX - startX;
    const maxWidth = layout.offsetWidth * MAX_RATIO;
    let newWidth = Math.max(MIN_WIDTH, Math.min(maxWidth, startWidth + delta));
    groupsPanelWidth = newWidth;
    layout.style.setProperty('--groups-width', `${groupsPanelWidth}px`);
  }

  function onMouseUp() {
    if (isResizing) {
      isResizing = false;
      splitter.classList.remove('dragging');
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
  }

  splitter.addEventListener('mousedown', onMouseDown);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);
}

function bindGroups() {
  document.querySelector('#all-groups').onclick = async () => { state.selectedGroupId = ''; await loadRequirements(); renderApp(); };
  document.querySelector('#add-group')?.addEventListener('click', () => openGroupModal());
  document.querySelectorAll('.group-select').forEach((button) => { button.onclick = async () => { state.selectedGroupId = button.dataset.groupId; await loadRequirements(); renderApp(); }; });
  document.querySelectorAll('.group-edit').forEach((button) => { button.onclick = () => openGroupModal(state.groups.find((group) => group.id === button.dataset.id)); });
  document.querySelectorAll('.group-add-child').forEach((button) => { button.onclick = () => openGroupModal(null, button.dataset.id); });
  document.querySelectorAll('.group-delete').forEach((button) => { button.onclick = () => deleteGroup(button.dataset.id); });
  initSplitter();
}
function renderApp() {
  if (!state.projects.length) { renderNoProjects(); return; }
  if (state.projectSelectionRequired || !state.filters.projectId) { renderNoActiveProject(); return; }
  app.innerHTML = `<div class="shell"><header class="topbar"><div class="topbar-start"><div class="brand">RMS<span>.</span></div>${projectPicker()}</div>${userMenu()}</header><main class="content"><div class="heading"><div><h1>Требования</h1><p class="page-note">Группируйте требования в иерархию без ограничения вложенности.</p></div></div><div class="toolbar"><div class="field project-field"><label for="search">Поиск</label><input id="search" placeholder="Краткое или подробное описание" value="${esc(state.filters.search)}"></div>${multiFilter('type', 'Тип', types)}${multiFilter('priority', 'Важность', priorities)}${multiFilter('complexity', 'Сложность', complexities)}${multiFilter('status', 'Статус', statuses)}${multiFilter('release', 'Релиз', state.releases)}<button class="clear" id="clear">Сбросить</button>${can('create') ? '<button class="primary" id="add">+ Новое требование</button>' : ''}</div><div class="requirements-layout"><aside class="groups-panel"><div class="groups-heading"><strong>Группы</strong><div class="groups-heading-actions">${can('create') ? '<button class="link-button" id="add-group">+ Новая группа</button>' : ''}<button class="link-button" id="all-groups">Все</button></div></div><ul class="group-tree">${groupTree()}</ul>${!state.groups.length ? '<p class="muted">Групп пока нет</p>' : ''}</aside><div class="splitter" id="splitter"></div><div class="table-wrap"><table><thead><tr><th>Номер</th><th>Краткое описание</th><th>Группа</th><th>Тип</th><th>Важность</th><th>Сложность</th><th>Статус</th><th>Релиз</th><th></th></tr></thead><tbody>${state.requirements.length ? state.requirements.map((item) => `<tr><td>${can('read') ? `<button class="requirement-number ${can('update') ? 'edit' : 'view'}" data-id="${esc(item.id)}" title="${can('update') ? 'Редактировать требование' : 'Просмотреть требование'}">${esc(item.number)}</button>` : esc(item.number)}</td><td class="description">${esc(item.description)}</td><td>${esc(state.groups.find((group) => group.id === item.groupId)?.name || 'Без группы')}</td><td>${esc(requirementTypeName(item.type))}</td><td>${badge(referenceName(priorities, item.priority))}</td><td>${badge(item.complexity ? referenceName(complexities, item.complexity) : '')}</td><td>${badge(referenceName(statuses, item.status))}</td><td>${esc(item.release)}</td><td><div class="actions">${can('update') ? `<button class="icon-button edit" data-id="${esc(item.id)}" title="Редактировать">✎</button>` : ''}${can('delete') ? `<button class="icon-button delete-requirement" data-id="${esc(item.id)}" title="Удалить">×</button>` : ''}</div></td></tr>`).join('') : `<tr><td colspan="9" class="empty">В выбранной области нет требований</td></tr>`}</tbody></table></div></div></main></div>`;
  initRequirementTable();
  bindUserMenu();
  bindProjectPicker();
  bindGroups();
  document.querySelectorAll('[data-filter]').forEach((checkbox) => {
    checkbox.onchange = async (event) => {
      const key = event.target.dataset.filter;
      state.filters[key] = [...document.querySelectorAll(`[data-filter="${key}"]:checked`)].map((option) => option.value);
      filtersDirty = true;
    };
  });
  document.querySelector('#search').oninput = debounce(async (event) => { state.filters.search = event.target.value; await refresh(); }, 250);
  document.querySelector('#clear').onclick = async () => { filtersDirty = false; state.filters.search = ''; state.filters.type = []; state.filters.priority = []; state.filters.status = []; state.filters.complexity = []; state.filters.release = []; await refresh(); };
  document.querySelector('#add')?.addEventListener('click', () => openModal());
  document.querySelectorAll('.edit, .view').forEach((button) => { button.onclick = () => openModal(state.requirements.find((item) => item.id === button.dataset.id)); });
  document.querySelectorAll('.delete-requirement').forEach((button) => { button.onclick = () => deleteRequirement(button.dataset.id); });
  const sortKeys = ['number', 'description', 'type', 'priority', 'complexity', 'status', 'release'];
  document.querySelectorAll('th').forEach((header, index) => {
    const key = sortKeys[index];
    if (!key) return;
    header.classList.add('sortable');
    header.title = 'Сортировать';
    const label = header.textContent;
    header.innerHTML = `<span>${label}</span><span class="sort-icon" aria-hidden="true">${state.sort.key === key && state.sort.direction === 1 ? '↑' : state.sort.key === key && state.sort.direction === -1 ? '↓' : '⇅'}</span>`;
    header.onclick = () => {
      state.sort.direction = state.sort.key === key ? (state.sort.direction === 1 ? -1 : state.sort.direction === -1 ? 0 : 1) : 1;
      state.sort.key = state.sort.direction ? key : null;
      sortRequirements();
      renderApp();
    };
  });
  initColumnResizers();
}
async function refresh() { await loadRequirements(); renderApp(); }
function debounce(callback, delay) { let timer; return (...args) => { clearTimeout(timer); timer = setTimeout(() => callback(...args), delay); }; }
function requirementLinksMarkup(item, links, linkTypes, manageLinks) {
  const rows = links.map((link) => {
    const other = link.requirementAId === item.id ? link.requirementB : link.requirementA;
    const type = link.type;
    const relationship = type?.directed
      ? `<span class="related-link-direction">A (${esc(link.requirementA?.number || '—')}) → B (${esc(link.requirementB?.number || '—')})</span>`
      : '';
    const numberCell = other?.id
      ? `<button type="button" class="requirement-number related-requirement-number" data-id="${esc(other.id)}" title="Открыть карточку связанного требования">${esc(other.number)}</button>`
      : esc(other?.number || 'Требование недоступно');
    return `<tr><td>${numberCell}</td><td>${esc(other?.description || '')}</td><td><span>${esc(type?.name || 'Тип удалён')}</span>${relationship}</td><td>${manageLinks ? `<button type="button" class="icon-button delete related-link-delete" data-link-id="${esc(link.id)}" title="Удалить связь" aria-label="Удалить связь">×</button>` : ''}</td></tr>`;
  }).join('');
  const creationControls = manageLinks
    ? `<div class="related-link-create"><div class="field"><label for="related-requirement-search">Требование</label><input id="related-requirement-search" autocomplete="off" placeholder="Найти по номеру или описанию"><div id="link-search-results" class="link-search-results" role="listbox"></div></div><div class="field"><label for="related-link-type">Тип связи</label><select id="related-link-type">${linkTypes.length ? optionList(linkTypes, linkTypes[0].id) : '<option value="">Типы связей не настроены</option>'}</select></div><button type="button" class="primary" id="add-related-link" disabled>Добавить связь</button></div>`
    : '';
  return `<h3 id="related-requirements-title">Связи</h3>${creationControls}<p class="error related-link-error" id="related-link-error" role="alert"></p><div class="related-requirements-table-wrap"><table class="related-requirements-table"><colgroup><col class="related-number-column"><col><col class="related-type-column"><col class="related-action-column"></colgroup><thead><tr><th>Номер</th><th>Краткое описание</th><th>Тип связи</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="related-requirements-empty">Связанные требования не добавлены</td></tr>'}</tbody></table></div>`;
}
function newRequirementLinksMarkup(links, linkTypes, canSelect) {
  const rows = links.map((link, index) => {
    const type = linkTypes.find((item) => item.id === link.typeId);
    const direction = type?.directed
      ? '<span class="related-link-direction">A (новое требование) → B</span>'
      : '';
    return `<tr><td>${esc(link.number)}</td><td>${esc(link.description)}</td><td><span>${esc(type?.name || 'Тип удалён')}</span>${direction}</td><td><button type="button" class="icon-button delete draft-related-link-remove" data-index="${index}" title="Убрать связь" aria-label="Убрать связь">×</button></td></tr>`;
  }).join('');
  const creationControls = canSelect
    ? `<div class="related-link-create"><div class="field"><label for="related-requirement-search">Требование</label><input id="related-requirement-search" autocomplete="off" placeholder="Найти по номеру или описанию"><div id="link-search-results" class="link-search-results" role="listbox"></div></div><div class="field"><label for="related-link-type">Тип связи</label><select id="related-link-type" ${linkTypes.length ? '' : 'disabled'}>${linkTypes.length ? optionList(linkTypes, linkTypes[0].id) : '<option value="">Типы связей не настроены</option>'}</select></div><button type="button" class="primary" id="add-related-link" disabled>Добавить связь</button></div>`
    : '';
  return `<h3 id="related-requirements-title">Связанные требования</h3>${creationControls}<p class="error related-link-error" id="related-link-error" role="alert"></p><div class="related-requirements-table-wrap"><table class="related-requirements-table"><colgroup><col class="related-number-column"><col><col class="related-type-column"><col class="related-action-column"></colgroup><thead><tr><th>Номер</th><th>Краткое описание</th><th>Тип связи</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="related-requirements-empty">Связанные требования не добавлены</td></tr>'}</tbody></table></div>`;
}
function bindNewRequirementLinks(projectId) {
  const section = document.querySelector('#related-requirements');
  const canSelect = can('read');
  let links = [];
  let linkTypes = [];
  let selectedRequirement = null;
  let searchSequence = 0;
  let loadError = '';
  const render = () => {
    section.innerHTML = newRequirementLinksMarkup(links, linkTypes, canSelect);
    const error = section.querySelector('#related-link-error');
    error.textContent = loadError;
    if (!canSelect || !linkTypes.length) return;
    const searchInput = section.querySelector('#related-requirement-search');
    const addButton = section.querySelector('#add-related-link');
    const typeSelect = section.querySelector('#related-link-type');
    const searchResults = section.querySelector('#link-search-results');
    const refreshAddButton = () => { addButton.disabled = !selectedRequirement || !typeSelect.value; };
    const search = debounce(async () => {
      const query = searchInput.value.trim();
      const sequence = ++searchSequence;
      selectedRequirement = null;
      refreshAddButton();
      searchResults.innerHTML = '';
      if (!query) return;
      try {
        const params = new URLSearchParams({ projectId, search: query });
        const result = await api(`/api/requirements/search?${params}`);
        if (sequence !== searchSequence || searchInput.value.trim() !== query) return;
        const selectedIds = new Set(links.map((link) => link.requirementId));
        const results = result.requirements.filter((requirement) => !selectedIds.has(requirement.id));
        searchResults.innerHTML = results.length
          ? results.map((requirement) => `<button type="button" class="link-search-result" role="option" data-id="${esc(requirement.id)}">${esc(requirement.number)} — ${esc(requirement.description)}</button>`).join('')
          : '<span class="muted">Подходящих требований не найдено</span>';
        searchResults.querySelectorAll('.link-search-result').forEach((button) => {
          button.onclick = () => {
            selectedRequirement = result.requirements.find((requirement) => requirement.id === button.dataset.id);
            searchInput.value = selectedRequirement ? `${selectedRequirement.number} — ${selectedRequirement.description}` : '';
            searchResults.innerHTML = '';
            refreshAddButton();
          };
        });
      } catch (requestError) {
        if (sequence === searchSequence) error.textContent = requestError.message;
      }
    }, 250);
    searchInput.oninput = () => { error.textContent = ''; search(); };
    typeSelect.onchange = refreshAddButton;
    addButton.onclick = () => {
      if (!selectedRequirement || !typeSelect.value) return;
      links.push({
        requirementId: selectedRequirement.id,
        number: selectedRequirement.number,
        description: selectedRequirement.description,
        typeId: typeSelect.value
      });
      searchSequence++;
      selectedRequirement = null;
      render();
    };
    section.querySelectorAll('.draft-related-link-remove').forEach((button) => {
      button.onclick = () => {
        links.splice(Number(button.dataset.index), 1);
        render();
      };
    });
  };
  render();
  if (canSelect) {
    api(`/api/requirement-link-options?projectId=${encodeURIComponent(projectId)}`)
      .then((result) => { linkTypes = result.types; loadError = ''; render(); })
      .catch((error) => { loadError = error.message; render(); });
  }
  return () => links.map(({ requirementId, typeId }) => ({ requirementId, typeId }));
}
async function bindRequirementLinks(item, initialLinks, confirmNavigation = () => true) {
  if (!item) return;
  const section = document.querySelector('#related-requirements');
  const manageLinks = can('update');
  let links = Array.isArray(initialLinks) ? initialLinks : null;
  let linkTypes = [];
  let selectedRequirement = null;
  let searchSequence = 0;
  let message = '';
  const showMessage = (text) => {
    message = text;
    const error = section.querySelector('#related-link-error');
    if (error) error.textContent = message;
  };
  const navigate = async (targetId) => {
    if (!targetId || targetId === item.id) return;
    if (!confirmNavigation()) return;
    let target;
    try {
      target = await api(`/api/requirements/${targetId}`);
    } catch (error) {
      if (error.status === 404) {
        await load(true);
        showMessage(error.message);
        try { await refresh(); } catch (refreshError) { console.error('Не удалось обновить список требований:', refreshError); }
        return;
      }
      if (error.status === 403) {
        document.querySelector('#modal')?.remove();
        try { await refresh(); } catch (refreshError) { console.error('Не удалось обновить список требований:', refreshError); }
        showModalMessage(error.message);
        return;
      }
      showMessage(error.message);
      return;
    }
    document.querySelector('#modal')?.remove();
    await openModal(target.requirement, target.links);
  };
  const render = () => {
    section.innerHTML = requirementLinksMarkup(item, links, linkTypes, manageLinks);
    section.querySelectorAll('.related-requirement-number').forEach((button) => {
      button.onclick = () => navigate(button.dataset.id);
    });
    const errorElement = section.querySelector('#related-link-error');
    if (errorElement) errorElement.textContent = message;
    if (!manageLinks) return;
    const searchInput = document.querySelector('#related-requirement-search');
    const addButton = document.querySelector('#add-related-link');
    const typeSelect = document.querySelector('#related-link-type');
    const searchResults = document.querySelector('#link-search-results');
    const error = errorElement;
    const refreshAddButton = () => { addButton.disabled = !selectedRequirement || !typeSelect.value; };
    const search = debounce(async () => {
      const query = searchInput.value.trim();
      const sequence = ++searchSequence;
      selectedRequirement = null;
      refreshAddButton();
      searchResults.innerHTML = '';
      if (!query) return;
      try {
        const params = new URLSearchParams({ projectId: item.projectId, excludeId: item.id, search: query });
        const result = await api(`/api/requirements/search?${params}`);
        if (sequence !== searchSequence || searchInput.value.trim() !== query) return;
        const alreadyLinked = new Set(links.flatMap((link) => [link.requirementAId, link.requirementBId]));
        const results = result.requirements.filter((requirement) => !alreadyLinked.has(requirement.id));
        searchResults.innerHTML = results.length
          ? results.map((requirement) => `<button type="button" class="link-search-result" role="option" data-id="${esc(requirement.id)}">${esc(requirement.number)} — ${esc(requirement.description)}</button>`).join('')
          : '<span class="muted">Подходящих требований не найдено</span>';
        searchResults.querySelectorAll('.link-search-result').forEach((button) => {
          button.onclick = () => {
            selectedRequirement = result.requirements.find((requirement) => requirement.id === button.dataset.id);
            searchInput.value = selectedRequirement ? `${selectedRequirement.number} — ${selectedRequirement.description}` : '';
            searchResults.innerHTML = '';
            refreshAddButton();
          };
        });
      } catch (requestError) {
        if (sequence === searchSequence) showMessage(requestError.message);
      }
    }, 250);
    searchInput.oninput = () => { message = ''; error.textContent = ''; search(); };
    typeSelect.onchange = refreshAddButton;
    addButton.onclick = async () => {
      if (!selectedRequirement || !typeSelect.value) return;
      addButton.disabled = true;
      try {
        await api('/api/requirement-links', {
          method: 'POST',
          body: JSON.stringify({ requirementAId: item.id, requirementBId: selectedRequirement.id, typeId: typeSelect.value })
        });
        selectedRequirement = null;
        searchInput.value = '';
        searchResults.innerHTML = '';
        message = '';
        await load(true);
      } catch (requestError) {
        showMessage(requestError.message);
        refreshAddButton();
      }
    };
    section.querySelectorAll('.related-link-delete').forEach((button) => {
      button.onclick = async () => {
        if (!confirm('Удалить связь между требованиями?')) return;
        try {
          await api(`/api/requirement-links/${button.dataset.linkId}`, { method: 'DELETE' });
          message = '';
          await load(true);
        } catch (requestError) {
          showMessage(requestError.message);
        }
      };
    });
  };
  const load = async (reloadLinks = false) => {
    try {
      const linkRequest = reloadLinks || !links ? api(`/api/requirements/${item.id}/links`) : null;
      const typeRequest = manageLinks ? api(`/api/requirements/${item.id}/link-options`) : null;
      const [linkResult, typeResult] = await Promise.all([linkRequest, typeRequest]);
      if (linkResult) links = linkResult.links;
      linkTypes = typeResult?.types || [];
      render();
    } catch (error) {
      section.innerHTML = `<h3 id="related-requirements-title">Связи</h3><p class="error" role="alert">${esc(error.message)}</p>`;
    }
  };
  await load();
}
function showModalMessage(message) {
  document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" id="modal"><div class="modal"><div class="modal-header"><div><p class="eyebrow">Карточка требования</p></div><button type="button" class="close" id="close" aria-label="Закрыть">×</button></div><p class="error" role="alert">${esc(message)}</p><div class="modal-actions"><button type="button" class="cancel" id="cancel">Закрыть</button></div></div></div>`);
  const modal = document.querySelector('#modal');
  const close = () => modal.remove();
  document.querySelector('#close').onclick = close;
  document.querySelector('#cancel').onclick = close;
}
async function openModal(item = null, prefetchedLinks = undefined) {
  let initialLinks = prefetchedLinks;
  if (item && prefetchedLinks === undefined) {
    try {
      const result = await api(`/api/requirements/${item.id}`);
      item = result.requirement;
      initialLinks = result.links;
    } catch (error) {
      if (error.status === 404 || error.status === 403) await refresh();
      showModalMessage(error.message);
      return;
    }
  }
  const readOnly = Boolean(item && !can('update'));
  document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop" id="modal"><form class="modal" id="requirement-form">
    <div class="modal-header"><div><p class="eyebrow">${readOnly ? 'Просмотр' : item ? 'Редактирование' : 'Новая запись'}</p><h2>${readOnly ? 'Карточка требования' : item ? 'Изменить требование' : 'Добавить требование'}</h2></div><button type="button" class="close" id="close" aria-label="Закрыть">×</button></div>
    <div class="requirement-top-fields">
      <div class="field"><label>Номер</label><input name="number" value="${esc(item?.number || '')}" placeholder="Автоматически"></div>
      <div class="field"><label>Краткое описание *</label><input name="description" required value="${esc(item?.description || '')}"></div>
    </div>
    <div class="requirement-card-content">
      <div class="requirement-description-column">
        <div class="field"><label>Подробное описание</label><div class="markdown-editor"><div class="markdown-toolbar"><button type="button" data-mark="bold" title="Жирный">B</button><button type="button" data-mark="italic" title="Курсив"><i>I</i></button><button type="button" data-mark="heading" title="Заголовок">H</button><button type="button" data-mark="bullet" title="Список">•</button><button type="button" data-mark="number" title="Нумерованный список">1.</button><button type="button" data-mark="code" title="Код">&lt;/&gt;</button><button type="button" id="preview-toggle" title="Предпросмотр">Предпросмотр</button></div><textarea id="details-markdown" name="detailsMarkdown" rows="8" placeholder="Опишите требование подробно в Markdown...">${esc(item?.detailsMarkdown || '')}</textarea><div id="markdown-preview" class="markdown-preview"></div></div></div>
        <section id="related-requirements" class="related-requirements" aria-labelledby="related-requirements-title">
          <h3 id="related-requirements-title">Связанные требования</h3>
          <div class="related-requirements-table-wrap"><table class="related-requirements-table"><colgroup><col class="related-number-column"><col><col class="related-type-column"><col class="related-action-column"></colgroup><thead><tr><th>Номер</th><th>Краткое описание</th><th>Тип связи</th><th></th></tr></thead><tbody><tr><td colspan="4" class="related-requirements-empty">Связанные требования не добавлены</td></tr></tbody></table></div>
        </section>
      </div>
      <div class="requirement-meta">
        <div class="field"><label>Тип требования *</label><select name="type" required><option value="">Выберите тип</option>${optionList(types, item?.type)}</select></div>
        <div class="field"><label>Важность *</label><select name="priority" required><option value="">Выберите важность</option>${optionList(priorities, item?.priority)}</select></div>
        <div class="field"><label>Сложность</label><select name="complexity"><option value="">Не указана</option>${optionList(complexities, item?.complexity)}</select></div>
        <div class="field"><label>Статус *</label><select name="status" required>${optionList(statuses, item?.status || statuses[0]?.id)}</select></div>
        <div class="field"><label>Номер релиза</label><input name="release" value="${esc(item?.release || '')}" placeholder="Например, 2.1"></div>
        <div class="field"><label>Группа</label><select name="groupId">${groupOptions(item?.groupId || state.selectedGroupId)}</select></div>
      </div>
    </div>
    <p class="error" id="form-error"></p><div class="modal-actions"><button type="button" class="cancel" id="cancel">${readOnly ? 'Закрыть' : 'Отмена'}</button>${readOnly ? '' : `<button class="primary">${item ? 'Сохранить изменения' : 'Создать требование'}</button>`}</div>
  </form></div>`);
  document.querySelector('#requirement-form .modal-header h2').remove();
  const modal = document.querySelector('#modal'); const close = () => modal.remove(); document.querySelector('#close').onclick = close; document.querySelector('#cancel').onclick = close; document.querySelector('input[name="number"]').readOnly = true;
  if (readOnly) document.querySelectorAll('#requirement-form input, #requirement-form select, #requirement-form textarea, #requirement-form button:not(#close):not(#cancel)').forEach((control) => { control.disabled = true; });
  const requirementForm = document.querySelector('#requirement-form');
  const initialFormState = new URLSearchParams(new FormData(requirementForm)).toString();
  const confirmNavigation = () => {
    const currentFormState = new URLSearchParams(new FormData(requirementForm)).toString();
    if (readOnly || currentFormState === initialFormState) return true;
    return confirm('В текущей карточке есть несохранённые изменения. При переходе к карточке связанного требования они будут потеряны. Продолжить?');
  };
  const editor = document.querySelector('#details-markdown'); const preview = document.querySelector('#markdown-preview'); const updatePreview = () => { preview.innerHTML = markdownToHtml(editor.value); };
  const previewToggle = document.querySelector('#preview-toggle');
  const modeSwitch = document.createElement('div');
  modeSwitch.className = 'mode-switch';
  modeSwitch.setAttribute('role', 'tablist');
  modeSwitch.setAttribute('aria-label', 'Режим описания');
  modeSwitch.innerHTML = '<button type="button" class="mode-switch-button" data-mode="markdown" role="tab">Markdown</button><button type="button" class="mode-switch-button" data-mode="preview" role="tab">Предпросмотр</button>';
  previewToggle.replaceWith(modeSwitch);
  const modeButtons = [...modeSwitch.querySelectorAll('[data-mode]')];
  const setPreviewMode = (isPreviewVisible) => {
    preview.classList.toggle('visible', isPreviewVisible);
    editor.classList.toggle('hidden', isPreviewVisible);
    modeButtons.forEach((button) => {
      const active = button.dataset.mode === (isPreviewVisible ? 'preview' : 'markdown');
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
  };
  editor.oninput = updatePreview;
  updatePreview();
  setPreviewMode(true);
  document.querySelectorAll('[data-mark]').forEach((button) => { button.onclick = () => { const marks = { bold: ['**', '**'], italic: ['_', '_'], heading: ['## ', ''], bullet: ['- ', ''], number: ['1. ', ''], code: ['`', '`'] }; wrapSelection(editor, ...marks[button.dataset.mark]); editor.focus(); }; });
  modeButtons.forEach((button) => {
    button.onmousedown = (event) => event.preventDefault();
    button.onclick = () => {
      const isPreviewVisible = button.dataset.mode === 'preview';
      setPreviewMode(isPreviewVisible);
      if (!isPreviewVisible) editor.focus();
    };
  });
  const getDraftLinks = item ? () => [] : bindNewRequirementLinks(state.filters.projectId);
  document.querySelector('#requirement-form').onsubmit = async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    body.projectId = item?.projectId || state.filters.projectId;
    if (item) body.version = item.version;
    else body.links = getDraftLinks();
    const errorElement = document.querySelector('#form-error');
    try {
      const result = await api(item ? `/api/requirements/${item.id}` : '/api/requirements', {
        method: item ? 'PUT' : 'POST',
        body: JSON.stringify(body)
      });
      if (!result.requirement || (item && result.requirement.id !== item.id)) throw new Error('Сервер не подтвердил сохранение требования');
      close();
      try {
        await refresh();
      } catch (error) {
        alert(`Требование сохранено, но список не удалось обновить: ${error.message}`);
      }
    } catch (error) {
      if (error.status === 404) {
        close();
        try {
          await refresh();
        } catch (refreshError) {
          console.error('Не удалось обновить список требований:', refreshError);
        }
        showModalMessage(error.message);
        return;
      }
      errorElement.textContent = error.message;
    }
  };
  if (item) bindRequirementLinks(item, initialLinks, confirmNavigation);
}
async function deleteRequirement(id) { if (!confirm('Удалить это требование?')) return; await api(`/api/requirements/${id}`, { method: 'DELETE' }); await refresh(); }

(async () => { try { const result = await api('/api/auth/me'); if (result.user) { state.user = result.user; await loadApp(); } else renderLogin(); } catch (error) { if (error.status === 403) renderAccessDenied(error.message); else renderLogin('Сервер недоступен'); } })();
