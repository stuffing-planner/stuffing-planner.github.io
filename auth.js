/* ==========================================================================
   AUTH.JS — User Access Control & View Navigation (v5 — Incognito Safe)
   ========================================================================== */

const DEFAULT_USERS = [
  {
    "username": "useruser1",
    "password": "username1",
    "role": "admin"
  }
];

(function initAuthModule() {
  "use strict";

  const EXTRA_USERS_KEY = "export_suite_extra_users_v1";
  const REMOVED_USERS_KEY = "export_suite_removed_users_v1";
  const SESSION_KEY = "export_suite_active_session_v1";

  let memorySession = null;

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
    } catch (e) {}
  }

  function getRemovedUsers() {
    try {
      const raw = localStorage.getItem(REMOVED_USERS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveRemovedUsers(list) {
    try {
      localStorage.setItem(REMOVED_USERS_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  function getAllUsers() {
    const removedSet = new Set(getRemovedUsers().map((u) => String(u).toLowerCase()));
    const merged = [];

    DEFAULT_USERS.forEach((u) => {
      if (u.username.toLowerCase() !== "useruser1" && removedSet.has(u.username.toLowerCase())) {
        return;
      }
      merged.push({
        username: u.username,
        password: u.password,
        role: u.role || "user",
        source: "auth.js"
      });
    });

    getExtraUsers().forEach((u) => {
      if (u.username.toLowerCase() !== "useruser1" && removedSet.has(u.username.toLowerCase())) {
        return;
      }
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
    if (memorySession) return memorySession;
    try {
      const s = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
      if (s) {
        memorySession = JSON.parse(s);
        return memorySession;
      }
    } catch (e) {}
    return null;
  }

  function setSession(user, remember) {
    memorySession = { username: user.username, role: user.role };
    const payload = JSON.stringify(memorySession);
    try {
      sessionStorage.setItem(SESSION_KEY, payload);
    } catch (e) {}
    try {
      if (remember) {
        localStorage.setItem(SESSION_KEY, payload);
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (e) {}
  }

  function clearSession() {
    memorySession = null;
    try {
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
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
    if (window.Planner3D && typeof window.Planner3D.onOpen === "function") {
      window.Planner3D.onOpen();
    }
  }

  window.AppNav = {
    showCalculatorView,
    showPlanner3DView,
    showToast: showToastMsg
  };

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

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
              ? '<span style="color:#94a3b8;font-size:0.75rem;">Primary Admin</span>'
              : `<button type="button" class="btn btn-danger-outline btn-sm" data-del-user="${escapeHtml(u.username)}">Remove</button>`}
          </td>
        </tr>
      `;
    }).join("");
  }

  function buildUpdatedAuthJsText() {
    const allUsers = getAllUsers().map(({ username, password, role }) => ({
      username,
      password,
      role
    }));
    return [
      "/* ==========================================================================",
      "   AUTH.JS — User Access Control & View Navigation",
      "   Generated from Admin Panel — Replace auth.js in your GitHub repository.",
      "   ========================================================================== */",
      "",
      "const DEFAULT_USERS = " + JSON.stringify(allUsers, null, 2) + ";",
      "",
      "(" + initAuthModule.toString() + ")();"
    ].join("\n");
  }

  function attemptLogin() {
    const uname = (el("loginUsername").value || "").trim();
    const pass = el("loginPassword").value || "";
    const remember = el("rememberMe").checked;

    const match = getAllUsers().find(
      (u) => u.username.toLowerCase() === uname.toLowerCase() && (u.password === pass || u.password === pass.trim())
    );

    if (!match) {
      el("loginError").textContent = "Invalid username or password.";
      el("loginError").style.display = "block";
      return;
    }

    el("loginError").style.display = "none";
    setSession(match, remember);
    showCalculatorView();
    showToastMsg(`Welcome, ${match.username}!`);
  }

  function bindEvents() {
    el("togglePwdBtn").addEventListener("click", () => {
      const inp = el("loginPassword");
      inp.type = inp.type === "password" ? "text" : "password";
    });

    el("loginForm").addEventListener("submit", (e) => {
      e.preventDefault();
      attemptLogin();
    });

    const signInBtn = el("btnSignIn");
    if (signInBtn) {
      signInBtn.addEventListener("click", (e) => {
        e.preventDefault();
        attemptLogin();
      });
    }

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

    el("closeUsersModal").addEventListener("click", () => {
      el("usersModal").classList.remove("open");
    });

    el("addUserForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const username = el("newUserName").value.trim();
      const password = el("newUserPass").value.trim();
      const role = el("newUserRole").value;
      if (!username || !password) return;

      const removed = getRemovedUsers().filter((u) => u.toLowerCase() !== username.toLowerCase());
      saveRemovedUsers(removed);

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
      if (target === "useruser1") return;

      const extras = getExtraUsers().filter((u) => u.username.toLowerCase() !== target);
      saveExtraUsers(extras);

      const removed = getRemovedUsers();
      if (!removed.includes(target)) {
        removed.push(target);
        saveRemovedUsers(removed);
      }

      renderUsersTable();
      showToastMsg("User removed (Download auth.js to sync on GitHub)");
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
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }
})();
