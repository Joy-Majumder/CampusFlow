import { api } from '../api.js';
import { esc, initials, badge, labelFor, formatDateShort, pluralize } from '../format.js';
import {
  icon, refreshIcons, toast, openModal, closeModal, emptyState, formErrorBox, modalHeader, closeButton,
  showFormError, clearFormError, setBusy,
} from '../ui.js';

const TYPES = [
  ['ALL', 'Everyone'],
  ['STUDENT', 'Students'],
  ['FACULTY', 'Faculty'],
  ['ADMIN', 'Admin'],
  ['MAINTENANCE', 'Maintenance'],
];

let searchQuery = '';
let typeFilter = 'ALL';

function openDepartmentForm(ctx) {
  const dialog = openModal(`
    ${modalHeader('Add department', 'Departments group accounts, facilities and staff duties.')}
    <form id="departmentForm" novalidate>
      <div class="modal-body">
        ${formErrorBox()}
        <div class="form-grid">
          <div class="field field--full">
            <label for="departmentName">Department name</label>
            <input class="input" id="departmentName" name="department_name" maxlength="100" placeholder="For example: Robotics and Automation" required>
          </div>
          <div class="field">
            <label for="departmentCode">Short code</label>
            <input class="input mono" id="departmentCode" name="department_code" maxlength="20" placeholder="ROB" required>
          </div>
          <div class="field">
            <label for="departmentDescription">Description <span class="optional">optional</span></label>
            <input class="input" id="departmentDescription" name="description" maxlength="255" placeholder="What the department covers">
          </div>
        </div>
      </div>
      <div class="modal-foot">
        ${closeButton()}
        <button class="btn btn-primary" id="departmentSubmit" type="submit">Add department</button>
      </div>
    </form>
  `);

  const form = dialog.querySelector('#departmentForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(dialog);
    const name = form.department_name.value.trim();
    const code = form.department_code.value.trim().toUpperCase();
    if (name.length < 3) return showFormError(dialog, 'Enter the department name.');
    if (!/^[A-Z0-9-]{2,20}$/.test(code)) return showFormError(dialog, 'Use 2 to 20 letters, numbers or hyphens for the code.');

    const submit = dialog.querySelector('#departmentSubmit');
    setBusy(submit, true, 'Adding');
    try {
      const result = await api('/departments', {
        method: 'POST',
        body: { department_name: name, department_code: code, description: form.description.value.trim() },
      });
      closeModal();
      toast(result.message || 'Department added');
      await ctx.reload();
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(submit, false);
    }
  });

  setTimeout(() => dialog.querySelector('#departmentName')?.focus(), 30);
}

function openUserForm(ctx) {
  const departments = ctx.cache.people?.departments || [];
  const dialog = openModal(`
    ${modalHeader('Add user', 'Create an account. The user signs in with this email and initial password.')}
    <form id="userForm" novalidate>
      <div class="modal-body">
        ${formErrorBox()}
        <div class="form-grid">
          <div class="field field--full">
            <label for="userFullName">Full name</label>
            <input class="input" id="userFullName" name="full_name" maxlength="120" placeholder="Full name as it should appear on records" required>
          </div>
          <div class="field">
            <label for="userEmail">Email</label>
            <input class="input" id="userEmail" name="email" type="email" maxlength="120" placeholder="name@uiu.ac.bd" required>
          </div>
          <div class="field">
            <label for="userPhone">Phone <span class="optional">optional</span></label>
            <input class="input" id="userPhone" name="phone" maxlength="20" placeholder="+8801XXXXXXXXX">
          </div>
          <div class="field">
            <label for="userDepartment">Department</label>
            <select class="select" id="userDepartment" name="department_id">
              <option value="">Unassigned</option>
              ${departments.map((dept) => `<option value="${dept.department_id}">${esc(dept.department_name)} · ${esc(dept.department_code)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="userType">Role</label>
            <select class="select" id="userType" name="user_type">
              ${['STUDENT', 'FACULTY', 'ADMIN', 'MAINTENANCE'].map((type) => `<option value="${type}">${esc(labelFor('userType', type))}</option>`).join('')}
            </select>
          </div>
          <div class="field field--full">
            <label for="userPassword">Initial password</label>
            <input class="input" id="userPassword" name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" placeholder="At least 8 characters" required>
            <p class="field-hint">Use at least 8 characters with one letter and one number. The password is stored only as an Argon2id hash.</p>
          </div>
          <div class="field">
            <label for="userStatus">Account status</label>
            <select class="select" id="userStatus" name="account_status">
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>
        </div>
      </div>
      <div class="modal-foot">
        ${closeButton()}
        <button class="btn btn-primary" id="userSubmit" type="submit">Add user</button>
      </div>
    </form>
  `);

  const form = dialog.querySelector('#userForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormError(dialog);
    const fullName = form.full_name.value.trim();
    const email = form.email.value.trim().toLowerCase();
    const password = form.password.value;
    if (fullName.length < 3) return showFormError(dialog, 'Enter the full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showFormError(dialog, 'Enter a valid email address.');
    if (password.length < 8) return showFormError(dialog, 'The initial password must have at least 8 characters.');
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return showFormError(dialog, 'The initial password must include at least one letter and one number.');

    const submit = dialog.querySelector('#userSubmit');
    setBusy(submit, true, 'Adding');
    try {
      const result = await api('/users', {
        method: 'POST',
        body: {
          full_name: fullName,
          email,
          phone: form.phone.value.trim(),
          department_id: form.department_id.value || null,
          user_type: form.user_type.value,
          account_status: form.account_status.value,
          password,
        },
      });
      closeModal();
      toast(result.message || 'User added');
      await ctx.reload();
    } catch (error) {
      showFormError(dialog, error.message);
      setBusy(submit, false);
    }
  });

  dialog.querySelector('#userFullName')?.focus();
}

export async function renderPeople(root, ctx) {
  const data = await api('/people');
  ctx.cache.people = data;
  const users = data.users;
  const departments = data.departments;
  const me = ctx.state.user;
  if (!TYPES.some(([key]) => key === typeFilter)) typeFilter = 'ALL';

  const activeCount = users.filter((user) => user.account_status === 'ACTIVE').length;
  const countFor = (key) => key === 'ALL' ? users.length : users.filter((user) => user.user_type === key).length;

  const matches = (user) => {
    if (typeFilter !== 'ALL' && user.user_type !== typeFilter) return false;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    return [
      user.full_name, user.email, user.phone, user.department_name, user.department_code,
      labelFor('userType', user.user_type), labelFor('user', user.account_status),
    ].some((value) => String(value || '').toLowerCase().includes(query));
  };

  root.innerHTML = `
    <div class="page-head">
      <div class="page-head-copy">
        <h1 class="page-title">People &amp; departments</h1>
        <p class="page-subtitle">Accounts, roles and academic departments behind CampusFlow access.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary" type="button" id="addDepartmentBtn">${icon('plus')}<span>Add department</span></button>
        <button class="btn btn-primary" type="button" id="addUserBtn">${icon('plus')}<span>Add user</span></button>
      </div>
    </div>

    <div class="people-layout">
      <aside class="panel department-panel" aria-label="Departments">
        <div class="panel-head">
          <div>
            <h2>Departments</h2>
            <p>${esc(pluralize(departments.length, 'department'))}</p>
          </div>
        </div>
        <div class="department-list" style="margin-top:12px">
          ${departments.map((dept) => `
            <div class="department-row">
              <span class="code-tag">${esc(dept.department_code)}</span>
              <span class="department-name" title="${esc(dept.department_name)}">${esc(dept.department_name)}</span>
              <span class="department-meta">${esc(pluralize(dept.user_count, 'member'))} · ${esc(pluralize(dept.facility_count, 'facility'))}</span>
            </div>`).join('')}
        </div>
      </aside>

      <section class="panel users-panel" aria-label="User accounts">
        <div class="panel-head">
          <div>
            <h2>User accounts</h2>
            <p>${esc(pluralize(users.length, 'account'))} · ${esc(activeCount)} active</p>
          </div>
        </div>
        <div class="filter-toolbar users-toolbar">
          <div class="filter-tabs" role="tablist" aria-label="Filter users by role">
            ${TYPES.map(([key, label]) => `
              <button class="filter-tab${typeFilter === key ? ' is-active' : ''}" type="button" role="tab"
                      aria-selected="${typeFilter === key}" data-type-filter="${key}">
                ${esc(label)} <span class="count">${countFor(key)}</span>
              </button>`).join('')}
          </div>
          <div class="filter-tools">
            <label class="search-box">
              <span class="sr-only">Search users</span>
              ${icon('search')}
              <input class="input" id="userSearch" type="search" placeholder="Search name, email or department" value="${esc(searchQuery)}">
            </label>
          </div>
        </div>
        <div class="table-wrap" id="usersTableWrap" aria-live="polite"></div>
      </section>
    </div>
  `;

  const wrap = root.querySelector('#usersTableWrap');

  function paintTable() {
    const visible = users.filter(matches);
    if (visible.length === 0) {
      wrap.innerHTML = emptyState({
        iconName: 'users',
        title: 'No accounts match these filters',
        text: 'Try another role or clear the search.',
      });
      refreshIcons();
      return;
    }
    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Account</th>
            <th>Role</th>
            <th>Status</th>
            <th>Bookings</th>
            <th class="cell-actions"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          ${visible.map((user) => {
            const isSelf = user.user_id === me.user_id;
            const nextStatus = user.account_status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
            const actionLabel = user.account_status === 'ACTIVE' ? 'Deactivate' : 'Activate';
            return `
              <tr>
                <td>
                  <div class="user-cell">
                    <span class="avatar${user.user_type === 'ADMIN' ? ' avatar--dark' : ''}">${esc(initials(user.full_name))}</span>
                    <div class="user-copy">
                      <div class="user-name">${esc(user.full_name)}</div>
                      <div class="user-email">${esc(user.email)}</div>
                      <div class="user-dept">${esc(user.department_code)} · ${esc(user.department_name)}</div>
                    </div>
                  </div>
                </td>
                <td>${badge('userType', user.user_type)}</td>
                <td>${badge('user', user.account_status)}</td>
                <td><span class="mono">${esc(user.booking_count)}</span></td>
                <td class="cell-actions">
                  ${isSelf
                    ? '<span class="muted" style="font-size:12px">You</span>'
                    : `<button class="btn btn-ghost btn-sm" type="button" data-user-id="${user.user_id}" data-next-status="${nextStatus}">${actionLabel}</button>`}
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;
    refreshIcons();
    wrap.querySelectorAll('[data-user-id]').forEach((button) => {
      button.addEventListener('click', async () => {
        const userId = Number(button.dataset.userId);
        setBusy(button, true, 'Saving');
        try {
          const result = await api(`/users/${userId}/status`, {
            method: 'PATCH',
            body: { account_status: button.dataset.nextStatus },
          });
          toast(result.message || 'Account status updated');
          await ctx.reload();
        } catch (error) {
          toast(error.message, 'error');
          setBusy(button, false);
        }
      });
    });
  }

  root.querySelectorAll('[data-type-filter]').forEach((tab) => {
    tab.addEventListener('click', () => {
      typeFilter = tab.dataset.typeFilter;
      root.querySelectorAll('[data-type-filter]').forEach((item) => {
        const selected = item.dataset.typeFilter === typeFilter;
        item.classList.toggle('is-active', selected);
        item.setAttribute('aria-selected', String(selected));
      });
      paintTable();
    });
  });
  root.querySelector('#userSearch').addEventListener('input', (event) => {
    searchQuery = event.target.value;
    paintTable();
  });
  root.querySelector('#addDepartmentBtn').addEventListener('click', () => openDepartmentForm(ctx));
  root.querySelector('#addUserBtn').addEventListener('click', () => openUserForm(ctx));

  paintTable();
}
