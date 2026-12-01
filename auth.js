/* ==========================================================================
   AUTH.JS — User Access Control & View Navigation
   Tip: You can edit DEFAULT_USERS directly on GitHub OR manage users inside
   the app (Admin login -> Manage Users -> Download Updated auth.js).
   ========================================================================== */

const DEFAULT_USERS = [
  { username: "useruser1", password: "username1", role: "admin" }
];

(function () {
  "use strict";

  const EXTRA_USERS_KEY = "export_suite_extra_users_v1";
  const SESSION_KEY = "export_suite_active_session_v1";

  const el = (id) => document.getElementById(id);

  function getExtraUsers() {
    try {
      const raw = localStorage.getItem(EXTRA_USERS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveExtraUsers(list) {
    try {
      localStorage.setItem(EXTRA_USERS_KEY, JSON.stringify(list));
    } catch (e) { /* Ignore storage error */ }
  }

  function getAllUsers() {
    const merged = DEFAULT_USERS.map((u) => ({
      username: u.username,
      password: u.password,
      role: u.role || "user",
      source: "auth.js"
    }));

    getExtraUsers().forEach((u) => {
      const idx = merged.findIndex((m) => m.username.toLowerCase() === u.username.toLowerCase());
      if (idx >= 0) {
        merged[idx] = { ...u, source: "Browser" };
      } else {
        merged.push({ ...u, source: "Browser" });
      }
    });
    return merged;
  }

  function getSession() {
    try {
      const s = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
      return s ? JSON.parse(s) : null;
    } catch (e) {
      return null;
    }
  }

  function setSession(user, remember) {
    const payload = JSON.stringify({ username: user.username, role: user.role });
    sessionStorage.setItem(SESSION_KEY, payload);
    if (remember) {
      localStorage.setItem(SESSION_KEY, payload);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  }

  function showToastMsg(msg) {
    const toast = el("toast");
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(showToastMsg._t);
    showToastMsg._t = setTimeout(() => toast.classList.remove("show"), 2300);
  }

  /* ------------------------------------------------------------------------
     VIEW SWITCHING (Login <-> Calculator <-> 3D Planner)
     ------------------------------------------------------------------------ */
  function showLoginView() {
    el("loginView").style.display = "flex";
    el("calculatorView").style.display = "none";
    el("planner3dView").style.display = "none";
  }

  function showCalculatorView() {
    const session = getSession();
    if (!session) return showLoginView();
    el("loginView").style.display = "none";
    el("planner3dView").style.display = "none";
    el("calculatorView").style.display = "block";
    el("btnManageUsers").style.display = session.role === "admin" ? "inline-flex" : "none";
  }

  function showPlanner3DView() {
    const session = getSession();
    if (!session) return showLoginView();
    el("loginView").style.display = "none";
    el("calculatorView").style.display = "none";
    el("planner3dView").style.display = "flex";
    if (window.Planner3D && typeof window.Planner3D.onOpen === "function") {
      window.Planner3D.onOpen();
    }
  }

  window.AppNav = {
    showCalculatorView,
    showPlanner3DView,
    showToast: showToastMsg
  };

  /* ------------------------------------------------------------------------
     ADMIN USER MANAGEMENT MODAL
     ------------------------------------------------------------------------ */
  function renderUsersTable() {
    const tbody = el("usersTableBody");
    const users = getAllUsers();
    tbody.innerHTML = users.map((u) => {
      const isPrimary = u.username.toLowerCase() === "useruser1";
      return `
        <tr>
          <td><strong>${escapeHtml(u.username)}</strong></td>
          <td><code>${escapeHtml(u.password)}</code></td>
          <td><span class="badge ${u.role === "admin" ? "badge-green" : "badge-blue"}">${u.role.toUpperCase()}</span></td>
          <td>${u.source}</td>
          <td>
            ${isPrimary
              ? '<span style="color:#64748b;font-size:0.75rem;">Primary Admin</span>'
              : `<button type="button" class="btn btn-danger-outline btn-sm" data-del-user="${escapeHtml(u.username)}">Remove</button>`}
          </td>
        </tr>
      `;
    }).join("");
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function buildUpdatedAuthJsText() {
    const allUsers = getAllUsers().map(({ username, password, role }) => ({
      username,
      password,
      role
    }));
    const usersLiteral = JSON.stringify(allUsers, null, 2);
    return `/* ==========================================================================
   AUTH.JS — User Access Control & View Navigation
   Generated from Admin Panel — Replace auth.js in your GitHub repository.
   ========================================================================== */

const DEFAULT_USERS = ${usersLiteral};
` + authJsTailSource;
  }

  // Keep the static runtime portion clean for export
  const authJsTailSource = `
(function () {
  "use strict";
  const EXTRA_USERS_KEY = "export_suite_extra_users_v1";
  const SESSION_KEY = "export_suite_active_session_v1";
  const el = (id) => document.getElementById(id);

  function getExtraUsers() {
    try { return JSON.parse(localStorage.getItem(EXTRA_USERS_KEY) || "[]"); } catch (e) { return []; }
  }
  function saveExtraUsers(list) {
    try { localStorage.setItem(EXTRA_USERS_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function getAllUsers() {
    const merged = DEFAULT_USERS.map((u) => ({ username: u.username, password: u.password, role: u.role || "user", source: "auth.js" }));
    getExtraUsers().forEach((u) => {
      const idx = merged.findIndex((m) => m.username.toLowerCase() === u.username.toLowerCase());
      if (idx >= 0) merged[idx] = { ...u, source: "Browser" };
      else merged.push({ ...u, source: "Browser" });
    });
    return merged;
  }
  function getSession() {
    try {
      const s = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
      return s ? JSON.parse(s) : null;
    } catch (e) { return null; }
  }
  function setSession(user, remember) {
    const payload = JSON.stringify({ username: user.username, role: user.role });
    sessionStorage.setItem(SESSION_KEY, payload);
    if (remember) localStorage.setItem(SESSION_KEY, payload);
    else localStorage.removeItem(SESSION_KEY);
  }
  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  }
  function showToastMsg(msg) {
    const toast = el("toast");
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(showToastMsg._t);
    showToastMsg._t = setTimeout(() => toast.classList.remove("show"), 2300);
  }
  function showLoginView() {
    el("loginView").style.display = "flex";
    el("calculatorView").style.display = "none";
    el("planner3dView").style.display = "none";
  }
  function showCalculatorView() {
    const session = getSession();
    if (!session) return showLoginView();
    el("loginView").style.display = "none";
    el("planner3dView").style.display = "none";
    el("calculatorView").style.display = "block";
    el("btnManageUsers").style.display = session.role === "admin" ? "inline-flex" : "none";
  }
  function showPlanner3DView() {
    const session = getSession();
    if (!session) return showLoginView();
    el("loginView").style.display = "none";
    el("calculatorView").style.display = "none";
    el("planner3dView").style.display = "flex";
    if (window.Planner3D && typeof window.Planner3D.onOpen === "function") window.Planner3D.onOpen();
  }
  window.AppNav = { showCalculatorView, showPlanner3DView, showToast: showToastMsg };

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function renderUsersTable() {
    const tbody = el("usersTableBody");
    tbody.innerHTML = getAllUsers().map((u) => {
      const isPrimary = u.username.toLowerCase() === "useruser1";
      return \`<tr><td><strong>\${escapeHtml(u.username)}</strong></td><td><code>\${escapeHtml(u.password)}</code></td><td><span class="badge \${u.role === "admin" ? "badge-green" : "badge-blue"}">\${u.role.toUpperCase()}</span></td><td>\${u.source}</td><td>\${isPrimary ? '<span style="color:#64748b;font-size:0.75rem;">Primary Admin</span>' : \`<button type="button" class="btn btn-danger-outline btn-sm" data-del-user="\${escapeHtml(u.username)}">Remove</button>\`}</td></tr>\`;
    }).join("");
  }

  document.addEventListener("DOMContentLoaded", () => {
    el("togglePwdBtn").addEventListener("click", () => {
      const inp = el("loginPassword");
      inp.type = inp.type === "password" ? "text" : "password";
    });
    el("loginForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const uname = el("loginUsername").value.trim();
      const pass = el("loginPassword").value;
      const remember = el("rememberMe").checked;
      const match = getAllUsers().find((u) => u.username.toLowerCase() === uname.toLowerCase() && u.password === pass);
      if (!match) {
        el("loginError").style.display = "block";
        return;
      }
      el("loginError").style.display = "none";
      setSession(match, remember);
      showCalculatorView();
      showToastMsg("Welcome, " + match.username + "!");
    });
    const doLogout = () => {
      clearSession();
      el("loginPassword").value = "";
      showLoginView();
      showToastMsg("Signed out");
    };
    el("btnLogoutCalc").addEventListener("click", doLogout);
    el("btnLogout3D").addEventListener("click", doLogout);
    el("btnOpen3DPlanner").addEventListener("click", showPlanner3DView);
    el("btnBackToCalc").addEventListener("click", showCalculatorView);

    el("btnManageUsers").addEventListener("click", () => {
      renderUsersTable();
      el("usersModal").classList.add("open");
    });
    el("closeUsersModal").addEventListener("click", () => el("usersModal").classList.remove("open"));
    el("addUserForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const username = el("newUserName").value.trim();
      const password = el("newUserPass").value.trim();
      const role = el("newUserRole").value;
      if (!username || !password) return;
      const extras = getExtraUsers().filter((u) => u.username.toLowerCase() !== username.toLowerCase());
      extras.push({ username, password, role });
      saveExtraUsers(extras);
      el("newUserName").value = "";
      el("newUserPass").value = "";
      renderUsersTable();
      showToastMsg("User '" + username + "' added!");
    });
    el("usersTableBody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-del-user]");
      if (!btn) return;
      const target = btn.getAttribute("data-del-user").toLowerCase();
      const extras = getExtraUsers().filter((u) => u.username.toLowerCase() !== target);
      saveExtraUsers(extras);
      renderUsersTable();
      showToastMsg("Removed from browser list (Download auth.js if saved in repo)");
    });
    el("btnDownloadAuthJs").addEventListener("click", () => {
      const allUsers = getAllUsers().map(({ username, password, role }) => ({ username, password, role }));
      const code = "const DEFAULT_USERS = " + JSON.stringify(allUsers, null, 2) + ";\n" + authJsTailSource;
      const blob = new Blob([code], { type: "application/javascript;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "auth.js";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToastMsg("Downloaded updated auth.js for GitHub!");
    });
    el("btnCopyAuthJs").addEventListener("click", () => {
      const allUsers = getAllUsers().map(({ username, password, role }) => ({ username, password, role }));
      const code = "const DEFAULT_USERS = " + JSON.stringify(allUsers, null, 2) + ";\n" + authJsTailSource;
      navigator.clipboard?.writeText(code).then(() => showToastMsg("Copied auth.js code!"));
    });
    if (getSession()) showCalculatorView();
    else showLoginView();
  });
})();
`;

  /* ------------------------------------------------------------------------
     INITIALIZE LOGIN & ADMIN EVENTS
     ------------------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", () => {
    el("togglePwdBtn").addEventListener("click", () => {
      const inp = el("loginPassword");
      inp.type = inp.type === "password" ? "text" : "password";
    });

    el("loginForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const uname = el("loginUsername").value.trim();
      const pass = el("loginPassword").value;
      const remember = el("rememberMe").checked;

      const match = getAllUsers().find(
        (u) => u.username.toLowerCase() === uname.toLowerCase() && u.password === pass
      );

      if (!match) {
        el("loginError").style.display = "block";
        return;
      }

      el("loginError").style.display = "none";
      setSession(match, remember);
      showCalculatorView();
      showToastMsg(`Welcome, ${match.username}!`);
    });

    const doLogout = () => {
      clearSession();
      el("loginPassword").value = "";
      showLoginView();
      showToastMsg("Signed out");
    };

    el("btnLogoutCalc").addEventListener("click", doLogout);
    el("btnLogout3D").addEventListener("click", doLogout);
    el("btnOpen3DPlanner").addEventListener("click", showPlanner3DView);
    el("btnBackToCalc").addEventListener("click", showCalculatorView);

    // Admin Manage Users Modal
    el("btnManageUsers").addEventListener("click", () => {
      renderUsersTable();
      el("usersModal").classList.add("open");
    });

    el("closeUsersModal").addEventListener("click", () => {
      el("usersModal").classList.remove("open");
    });

    el("addUserForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const username = el("newUserName").value.trim();
      const password = el("newUserPass").value.trim();
      const role = el("newUserRole").value;
      if (!username || !password) return;

      const extras = getExtraUsers().filter((u) => u.username.toLowerCase() !== username.toLowerCase());
      extras.push({ username, password, role });
      saveExtraUsers(extras);

      el("newUserName").value = "";
      el("newUserPass").value = "";
      renderUsersTable();
      showToastMsg(`User "${username}" added!`);
    });

    el("usersTableBody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-del-user]");
      if (!btn) return;
      const target = btn.getAttribute("data-del-user").toLowerCase();
      const extras = getExtraUsers().filter((u) => u.username.toLowerCase() !== target);
      saveExtraUsers(extras);
      renderUsersTable();
      showToastMsg("User removed (Download auth.js if saved in GitHub)");
    });

    el("btnDownloadAuthJs").addEventListener("click", () => {
      const content = buildUpdatedAuthJsText();
      const blob = new Blob([content], { type: "application/javascript;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "auth.js";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToastMsg("Downloaded updated auth.js for GitHub!");
    });

    el("btnCopyAuthJs").addEventListener("click", () => {
      const content = buildUpdatedAuthJsText();
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(content).then(() => showToastMsg("Copied auth.js code!"));
      } else {
        const ta = document.createElement("textarea");
        ta.value = content;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        showToastMsg("Copied auth.js code!");
      }
    });

    if (getSession()) {
      showCalculatorView();
    } else {
      showLoginView();
    }
  });
})();
