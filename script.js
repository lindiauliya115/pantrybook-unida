const authMessage = document.querySelector("#authMessage");
const portalMessage = document.querySelector("#portalMessage");

function mountSharedRoleSidebar() {
  const sidebar = document.querySelector(".dashboard-sidebar");
  const body = document.body;
  if (!sidebar || !body) return;
  const admin = [...body.classList].some((name) => name.startsWith("admin-")) || body.classList.contains("admin-page");
  const studentItems = [
    ["/dashboard", "Dashboard", '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>'],
    ["/booking/new", "Pemesanan Pantry", '<path d="M5 4.5h14v15H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>'],
    ["/bookings", "Pemesanan Saya", '<path d="M6 4h12a2 2 0 0 1 2 2v14l-3-2-3 2-3-2-3 2-3 2V6a2 2 0 0 1 2-2Z"/><path d="M8 9h8M8 13h5"/>'],
  ];
  const adminItems = [
    ["/admin", "Dashboard", '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>'],
    ["/admin/bookings", "Kelola Pemesanan", '<path d="M5 4.5h14v15H5z"/><path d="M8 8h8M8 12h8"/>'],
    ["/admin/keys", "Pengelolaan Kunci", '<circle cx="8" cy="14" r="4"/><path d="M11 11 19 3m-4 4 3 3m-6-1 3 3"/>'],
    ["/admin/finance", "Keuangan Pantry", '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16m-11 5h4"/>'],
    ["/admin/schedule", "Jadwal dan Lokasi Pantry", '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>'],
    ["/admin/reports", "Laporan", '<path d="M5 4h14v16H5z"/><path d="M8 15v-3m4 3V8m4 7v-5"/>'],
    ["/admin/operasional", "Ringkasan Operasional", '<rect x="4" y="5" width="16" height="14"/><path d="M8 9h8M8 13h8m-8 3h5"/>'],
  ];
  const link = ([href, label, icon]) => `<a class="dashboard-nav__link" href="${href}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${label}</span></a>`;
  const profileIcon = '<circle cx="12" cy="8" r="3.2"/><path d="M5 20a7 7 0 0 1 14 0"/>';
  const account = admin
    ? `<div class="dashboard-account" id="account-profile"><span class="dashboard-account__avatar" data-profile-initials data-admin-initials aria-hidden="true">AD</span><img class="dashboard-account__photo" data-admin-sidebar-photo alt="" hidden/><span class="dashboard-account__identity"><strong data-sidebar-account-name>Admin</strong><small data-sidebar-account-role>Admin</small><small class="dashboard-account__email" data-sidebar-account-email></small></span><button class="dashboard-account__logout" id="logoutButton" type="button" aria-label="Keluar" title="Keluar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h5M14 8l4 4-4 4m4-4H9"/></svg></button></div>`
    : `<div class="dashboard-account" id="account-profile"><span class="dashboard-account__avatar" data-profile-initials aria-hidden="true">AR</span><img class="dashboard-account__photo" data-sidebar-profile-photo alt="" hidden/><span class="dashboard-account__identity"><strong data-profile-name>Memuat profil...</strong><small data-profile-role>Mahasiswa</small><small class="dashboard-account__email" data-profile-email></small></span><button class="dashboard-account__logout" id="logoutButton" type="button" aria-label="Keluar" title="Keluar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h5M14 8l4 4-4 4m4-4H9"/></svg></button></div>`;
  sidebar.setAttribute("aria-label", admin ? "Navigasi Admin PantryBook" : "Navigasi PantryBook Mahasiswa");
  sidebar.dataset.sharedSidebarRole = admin ? "admin" : "student";
  const bottomItems = admin
    ? `<a class="dashboard-nav__link" href="/admin/profile"><svg viewBox="0 0 24 24" aria-hidden="true">${profileIcon}</svg><span>Profil Saya</span></a>`
    : `<a class="dashboard-nav__link" href="/profile"><svg viewBox="0 0 24 24" aria-hidden="true">${profileIcon}</svg><span>Profil Saya</span></a>`;
    sidebar.innerHTML = `<a class="dashboard-brand" href="${admin ? "/admin" : "/dashboard"}"><img class="dashboard-brand__mark" src="/assets/unida-building-square.jpg" alt="" /><span class="dashboard-brand__copy"><strong>PantryBook UNIDA</strong><small>${admin ? "Admin Tataboga Kampus" : "Kampus Mantingan"}</small></span></a><nav class="dashboard-nav" aria-label="Menu ${admin ? "admin" : "utama"}">${(admin ? adminItems : studentItems).map(link).join("")}</nav><div class="dashboard-sidebar__bottom">${bottomItems}${account}</div>`;

  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  let exactActiveMatched = false;
  sidebar.querySelectorAll(".dashboard-nav__link[href]").forEach((item) => {
    const href = item.getAttribute("href");
    if (!href || href.includes("#")) return;
    const exactMatch = path === href;
    const active = (exactMatch && !exactActiveMatched) || (!exactMatch && admin && href !== "/admin" && path.startsWith(`${href}/`));
    if (exactMatch) exactActiveMatched = true;
    item.classList.toggle("is-active", active);
    if (active) item.setAttribute("aria-current", "page");
  });

  fetch(admin ? "/api/admin/profile" : "/api/profile", { credentials: "same-origin" })
    .then(async (response) => { if (!response.ok) throw new Error("Profil tidak tersedia"); return response.json(); })
    .then(({ profile }) => {
      const name = admin ? profile.name : profile.full_name;
      const initials = (name || profile.email || "PB").trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      const nameNode = sidebar.querySelector("[data-sidebar-account-name], [data-profile-name]");
      if (nameNode) nameNode.textContent = name || profile.email;
      const roleNode = sidebar.querySelector("[data-sidebar-account-role], [data-profile-role]");
      if (roleNode) roleNode.textContent = admin ? "Admin Tataboga" : "Mahasiswa";
      const emailNode = sidebar.querySelector("[data-sidebar-account-email], [data-profile-email]");
      if (emailNode) emailNode.textContent = profile.email || "";
      sidebar.querySelectorAll("[data-profile-initials], [data-admin-initials]").forEach((node) => { node.textContent = initials; });
      const photo = sidebar.querySelector(admin ? "[data-admin-sidebar-photo]" : "[data-sidebar-profile-photo]");
      if (photo && profile.profile_photo_url) { photo.src = profile.profile_photo_url; photo.hidden = false; sidebar.querySelector(".dashboard-account__avatar").hidden = true; }
    })
    .catch(() => {});
}

mountSharedRoleSidebar();

function mountSharedDashboardHeader() {
  const layout = document.querySelector(".dashboard-layout");
  const sidebar = layout?.querySelector(".dashboard-sidebar");
  const header = layout?.querySelector(".dashboard-main > header");
  if (!layout || !sidebar || !header) return;

  const admin = sidebar.dataset.sharedSidebarRole === "admin";
  const sourceTools = header.querySelector(".dashboard-topbar__tools, .admin-profile-topbar__right, .admin-control-topbar__tools");
  const notification = sourceTools?.querySelector("[data-notifications-trigger]");
  const help = sourceTools?.querySelector('a[href="#house-rules"]');
  const search = sourceTools?.querySelector(".admin-control-search");
  const balance = sourceTools?.querySelector(".admin-control-topbar__balance");
  const account = header.querySelector(".admin-profile-topbar__user");
  const toggle = document.createElement("button");
  toggle.className = "dashboard-mobile-toggle";
  toggle.type = "button";
  toggle.setAttribute("aria-label", "Buka menu navigasi");
  toggle.setAttribute("aria-controls", "pantrybook-navigation");
  toggle.setAttribute("aria-expanded", "false");
  toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';

  sidebar.id = "pantrybook-navigation";
  sidebar.inert = true;
  sidebar.setAttribute("aria-hidden", "true");
  const brand = document.createElement("a");
  brand.className = "dashboard-header-brand";
  brand.href = admin ? "/admin" : "/dashboard";
  brand.innerHTML = `<img src="/assets/unida-building-square.jpg" alt="" /><span><strong>PantryBook UNIDA</strong><small>${admin ? "Admin Tataboga" : "Mahasiswa"}</small></span>`;

  const identity = document.createElement("div");
  identity.className = "dashboard-header-identity";
  identity.append(toggle, brand);
  const context = document.createElement("div");
  context.className = "dashboard-header-context";
  context.innerHTML = `<strong>Kampus Putri Mantingan</strong><small>${admin ? "Admin Tataboga" : "Mahasiswa"}</small>`;

  const tools = document.createElement("div");
  tools.className = "dashboard-header-tools";
  if (search) tools.classList.add("has-search");
  [search, balance, notification, help].forEach((item) => { if (item) tools.append(item); });
  if (admin && account) {
    const profileLink = document.createElement("a");
    profileLink.className = "dashboard-header-account";
    profileLink.href = "/admin/profile";
    profileLink.setAttribute("aria-label", "Profil admin");
    profileLink.append(account);
    tools.append(profileLink);
  } else {
    const profileLink = document.createElement("a");
    profileLink.className = "dashboard-icon-button dashboard-header-profile";
    profileLink.href = admin ? "/admin/profile" : "/profile";
    profileLink.setAttribute("aria-label", "Profil saya");
    profileLink.title = "Profil saya";
    profileLink.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.2"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>';
    tools.append(profileLink);
  }
  header.replaceChildren(identity, context, tools);
  header.classList.add("dashboard-topbar--shared");

  const backdrop = document.createElement("div");
  backdrop.className = "dashboard-sidebar-backdrop";
  backdrop.setAttribute("aria-hidden", "true");
  layout.append(backdrop);

  const storageKey = "pantrybook-sidebar-open";
  const closeMenu = () => {
    layout.classList.remove("is-sidebar-open");
    document.body.classList.remove("dashboard-menu-open");
    sidebar.inert = true;
    sidebar.setAttribute("aria-hidden", "true");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Buka menu navigasi");
    window.localStorage.setItem(storageKey, "false");
  };
  const openMenu = () => {
    layout.classList.add("is-sidebar-open");
    document.body.classList.add("dashboard-menu-open");
    sidebar.inert = false;
    sidebar.setAttribute("aria-hidden", "false");
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", "Tutup menu navigasi");
    window.localStorage.setItem(storageKey, "true");
  };

  toggle.addEventListener("click", () => {
    if (layout.classList.contains("is-sidebar-open")) closeMenu();
    else openMenu();
  });
  if (window.localStorage.getItem(storageKey) === "true") openMenu();
}

mountSharedDashboardHeader();

function readJsonSafe(response, fallbackError = "Terjadi kesalahan saat memproses permintaan.") {
  return response.text().then((text) => {
    if (!text) return response.ok ? {} : { error: fallbackError };
    try {
      return JSON.parse(text);
    } catch {
      return response.ok ? {} : { error: text.length < 220 ? text : fallbackError };
    }
  });
}

function showConfirmModal({
  title = "Konfirmasi Hapus",
  message = "Apakah Anda yakin ingin menghapus data ini? Data yang sudah dihapus tidak dapat dikembalikan.",
  detail = "",
  confirmText = "Ya, Hapus",
  cancelText = "Batal",
  danger = true,
} = {}) {
  return new Promise((resolve) => {
    let dialog = document.querySelector("#pbConfirmDialog");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "pbConfirmDialog";
      dialog.className = "profile-dialog pb-confirm-dialog";
      dialog.setAttribute("aria-modal", "true");
      dialog.innerHTML = `
        <form method="dialog" class="pb-confirm-dialog__form">
          <div class="profile-dialog__head">
            <div><small>Konfirmasi</small><h2 data-confirm-title></h2></div>
            <button type="button" data-confirm-cancel aria-label="Tutup">×</button>
          </div>
          <p class="pb-confirm-dialog__message" data-confirm-message></p>
          <p class="pb-confirm-dialog__detail" data-confirm-detail hidden></p>
          <div class="profile-dialog__actions">
            <button type="button" class="profile-button" data-confirm-cancel></button>
            <button type="button" class="profile-button" data-confirm-accept></button>
          </div>
        </form>`;
      document.body.append(dialog);
    }
    const titleEl = dialog.querySelector("[data-confirm-title]");
    const msgEl = dialog.querySelector("[data-confirm-message]");
    const detailEl = dialog.querySelector("[data-confirm-detail]");
    const acceptBtn = dialog.querySelector("[data-confirm-accept]");
    const cancelBtns = [...dialog.querySelectorAll("[data-confirm-cancel]")];

    titleEl.textContent = title;
    msgEl.textContent = message;
    if (detail) {
      detailEl.textContent = detail;
      detailEl.hidden = false;
    } else {
      detailEl.textContent = "";
      detailEl.hidden = true;
    }
    acceptBtn.textContent = confirmText;
    acceptBtn.className = danger
      ? "profile-button admin-booking-action--reject"
      : "profile-button profile-button--brown";
    cancelBtns.forEach((btn) => { if (btn.textContent !== "×") btn.textContent = cancelText; });

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (dialog.open) dialog.close();
      resolve(value);
    };
    const onAccept = () => finish(true);
    const onCancel = () => finish(false);
    const onClose = () => finish(false);
    const cleanup = () => {
      acceptBtn.removeEventListener("click", onAccept);
      cancelBtns.forEach((btn) => btn.removeEventListener("click", onCancel));
      dialog.removeEventListener("close", onClose);
    };
    acceptBtn.addEventListener("click", onAccept);
    cancelBtns.forEach((btn) => btn.addEventListener("click", onCancel));
    dialog.addEventListener("close", onClose);
    if (typeof dialog.showModal === "function") dialog.showModal();
    else finish(window.confirm(detail ? `${title}\n${message}\n${detail}` : `${title}\n${message}`));
  });
}

const authErrors = {
  access_denied: "Proses masuk dibatalkan. Silakan coba kembali jika ingin melanjutkan.",
  account_not_verified: "Akun Google harus memiliki alamat email terverifikasi.",
  password_login_failed: "Email atau password salah, atau akun belum dapat digunakan.",
  account_unregistered: "Akun Google Anda belum terdaftar di PantryBook UNIDA.",
  auth_failed: "Login tidak berhasil. Silakan coba kembali.",
  logout_partial: "Anda sudah keluar dari aplikasi, tetapi Supabase belum mengakhiri sesi provider.",
};

const loginError = new URLSearchParams(window.location.search).get("error");
if (authMessage && loginError) {
  authMessage.textContent = authErrors[loginError] || authErrors.auth_failed;
  authMessage.hidden = false;
  window.history.replaceState({}, "", "/");
}

const manualLoginForm = document.querySelector("#manualLoginForm");
if (manualLoginForm) {
  const emailInput = document.querySelector("#loginEmail");
  const fullNameInput = document.querySelector("#loginFullName");
  const registerNameField = document.querySelector("#registerNameField");
  const passwordInput = document.querySelector("#loginPassword");
  const submitButton = document.querySelector("#manualLoginSubmit");
  const toggleButton = document.querySelector("#toggleLoginPassword");
  const googleButton = document.querySelector("#googleLogin");
  const submitLabel = submitButton.querySelector(".login-submit__label");
  const spinner = submitButton.querySelector(".login-spinner");
  const authHeading = document.querySelector("#authHeading");
  const authSubtitle = document.querySelector("#authSubtitle");
  const authSwitch = document.querySelector("#authSwitch");
  const authNote = document.querySelector("#authNote");
  const googleLoginLabel = document.querySelector("#googleLoginLabel");
  const registerMode = window.location.pathname === "/daftar";
  if (registerMode) {
    authHeading.textContent = "Buat Akun PantryBook";
    authSubtitle.textContent = "Daftar dengan email aktif dan buat password PantryBook.";
    submitLabel.textContent = "Daftar";
    passwordInput.autocomplete = "new-password";
    passwordInput.minLength = 8;
    registerNameField.hidden = false;
    fullNameInput.required = true;
    authNote.textContent = "Gunakan email aktif. Verifikasi email mungkin diperlukan sebelum masuk.";
    googleLoginLabel.textContent = "Lanjutkan dengan Google";
    authSwitch.innerHTML = 'Sudah punya akun? <a href="/">Masuk</a>';
  } else {
    registerNameField.hidden = true;
    authNote.textContent = "Masuk dengan email dan password yang sudah terdaftar.";
    authSwitch.innerHTML = 'Belum punya akun? <a href="/daftar">Buat akun baru</a>';
  }

  toggleButton.addEventListener("click", () => {
    const showing = passwordInput.type === "password";
    passwordInput.type = showing ? "text" : "password";
    toggleButton.setAttribute("aria-pressed", String(showing));
    toggleButton.setAttribute("aria-label", showing ? "Sembunyikan password" : "Tampilkan password");
  });

  manualLoginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    authMessage.hidden = true;
    authMessage.classList.remove("is-success");
    emailInput.value = emailInput.value.trim();
    fullNameInput.value = fullNameInput.value.trim();
    if (!emailInput.checkValidity() || !emailInput.value || (registerMode && !fullNameInput.checkValidity()) || !passwordInput.value || (registerMode && passwordInput.value.length < 8)) {
      if (!passwordInput.value) passwordInput.setCustomValidity("Masukkan password.");
      else if (registerMode && passwordInput.value.length < 8) passwordInput.setCustomValidity("Gunakan minimal 8 karakter untuk password baru.");
      manualLoginForm.reportValidity();
      return;
    }
    passwordInput.setCustomValidity("");
    submitButton.disabled = true;
    googleButton.setAttribute("aria-disabled", "true");
    submitLabel.textContent = "Memeriksa akun…";
    spinner.hidden = false;
    try {
      const response = await fetch("/auth/password", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email: emailInput.value, password: passwordInput.value, full_name: registerMode ? fullNameInput.value : undefined, action: registerMode ? "register" : "login" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || (registerMode ? "Pendaftaran gagal." : authErrors.password_login_failed));
      if (registerMode && !result.redirectTo) {
        authMessage.textContent = result.message || "Pendaftaran berhasil. Periksa email untuk verifikasi.";
        authMessage.classList.add("is-success");
        authMessage.hidden = false;
        passwordInput.value = "";
        return;
      }
      if (!["/admin", "/dashboard"].includes(result.redirectTo)) throw new Error("Arah tujuan login tidak valid.");
      passwordInput.value = "";
      window.location.replace(result.redirectTo);
    } catch (error) {
      passwordInput.value = "";
      authMessage.textContent = error.message || (registerMode ? "Pendaftaran gagal." : authErrors.password_login_failed);
      authMessage.classList.remove("is-success");
      authMessage.hidden = false;
      passwordInput.focus();
    } finally {
      submitButton.disabled = false;
      googleButton.removeAttribute("aria-disabled");
      submitLabel.textContent = registerMode ? "Daftar" : "Masuk";
      spinner.hidden = true;
    }
  });
  passwordInput.addEventListener("input", () => passwordInput.setCustomValidity(""));
}

async function loadProfile() {
  const portalName = document.querySelector("#userName");
  const portalEmail = document.querySelector("#userEmail");
  const dashboardNames = document.querySelectorAll("[data-profile-name]");
  const dashboardGreeting = document.querySelector("[data-profile-greeting]");
  const dashboardRoles = document.querySelectorAll("[data-profile-role], [data-profile-role-short]");
  const dashboardInitials = document.querySelector("[data-profile-initials]");
  const bookingName = document.querySelector("[data-booking-profile-name]");
  if (!portalName && !portalEmail && !dashboardNames.length && !dashboardGreeting && !bookingName) return;

  try {
    const response = await fetch("/api/me", { credentials: "same-origin" });
    if (response.status === 401) {
      window.location.replace("/");
      return;
    }
    if (!response.ok) throw new Error("Unable to load account profile");

    const { user } = await response.json();
    if (portalName) portalName.textContent = `Halo, ${user.name}`;
    if (portalEmail) portalEmail.textContent = `${user.email} · ${user.role}`;
    if (bookingName) bookingName.value = user.name;
    dashboardNames.forEach((element) => { element.textContent = user.name; });
    if (dashboardGreeting) dashboardGreeting.textContent = user.name.split(/\s+/)[0];
    dashboardRoles.forEach((element) => {
      element.textContent = element.matches("[data-profile-role-short]")
        ? `${user.role === "admin" ? "Admin" : "Mahasiswa"} S1`
        : user.role === "admin" ? "Admin" : "Mahasiswa";
    });
    if (dashboardInitials) {
      dashboardInitials.textContent = user.name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase();
    }
  } catch {
    if (portalName) portalName.textContent = "Profil akun tidak dapat dimuat.";
    if (bookingName) bookingName.value = "";
    dashboardNames.forEach((element) => { element.textContent = "Profil tidak tersedia"; });
    if (dashboardGreeting) dashboardGreeting.textContent = "Mahasiswa";
  }
}

loadProfile();

function initializeRoleNavigation() {
  const sidebar = document.querySelector(".dashboard-sidebar");
  const layout = document.querySelector(".dashboard-layout");
  if (!sidebar || !layout) return;
  sidebar.id = sidebar.id || "sharedRoleSidebar";

  document.querySelectorAll(".dashboard-nav__link[href]").forEach((link) => {
    const href = link.getAttribute("href") || "";
    if (href === "/dashboard#active-booking") link.setAttribute("href", "/bookings");
    if (href === "/dashboard#account-profile") link.setAttribute("href", "/profile");
  });

  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  let exactActiveMatched = false;
  document.querySelectorAll(".dashboard-nav__link").forEach((link) => {
    const href = (link.getAttribute("href") || "").replace(/\/+$/, "");
    let active = false;
    if (href.includes("#")) {
      active = false;
    } else if (href.startsWith("/admin")) {
      active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
    } else if (href.startsWith("/")) {
      active = pathname === href && !exactActiveMatched;
    }
    if (active && pathname === href) exactActiveMatched = true;
    link.classList.toggle("is-active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  if (!document.querySelector(".dashboard-mobile-toggle")) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "dashboard-mobile-toggle";
    toggle.setAttribute("aria-label", "Buka atau tutup menu navigasi");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", sidebar.id);
    toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
    const toggleHost = document.querySelector(".dashboard-topbar, .admin-profile-topbar, .admin-control-topbar")
      || layout.querySelector(".dashboard-main");
    toggleHost?.prepend(toggle);

    const backdrop = document.createElement("button");
    backdrop.type = "button";
    backdrop.className = "dashboard-sidebar-backdrop";
    backdrop.setAttribute("aria-label", "Tutup menu navigasi");
    layout.append(backdrop);

    const setOpen = (open) => {
      layout.classList.toggle("is-sidebar-open", open);
      toggle.setAttribute("aria-expanded", String(open));
    };
    toggle.addEventListener("click", () => setOpen(!layout.classList.contains("is-sidebar-open")));
    backdrop.addEventListener("click", () => setOpen(false));
    sidebar.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => setOpen(false)));
  }
}

initializeRoleNavigation();

const dashboardDate = document.querySelector("[data-dashboard-date]");
if (dashboardDate) {
  dashboardDate.textContent = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    timeZone: "Asia/Jakarta",
    weekday: "long",
    year: "numeric",
  }).format(new Date());
}

document.querySelectorAll(".dashboard-nav a[href^='#']").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelectorAll(".dashboard-nav .dashboard-nav__link").forEach((item) => {
      item.classList.remove("is-active");
      item.removeAttribute("aria-current");
    });
    link.classList.add("is-active");
    link.setAttribute("aria-current", "location");
  });
});

const connectionStatus = document.querySelector("[data-connection-status]");
if (connectionStatus) {
  fetch("/healthz", { credentials: "same-origin" })
    .then((response) => {
      const label = connectionStatus.querySelector("[data-connection-label]");
      if (!response.ok) throw new Error("System health check failed");
      if (label) label.textContent = "Koneksi Kampus Aktif";
    })
    .catch(() => {
      connectionStatus.classList.add("is-unavailable");
      const label = connectionStatus.querySelector("[data-connection-label]");
      if (label) label.textContent = "Koneksi terganggu";
    });
}

const calendarDays = document.querySelectorAll("[data-calendar-day]");
if (calendarDays.length) {
  const jakartaToday = () => {
    const values = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
    return `${values.year}-${values.month}-${values.day}`;
  };
  const dateKey = (date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  const dateFromKey = (value) => new Date(`${value}T00:00:00Z`);
  const dateLabel = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const shortWeekday = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", weekday: "short" });
  const numberFormat = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric" });
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const sessionStarts = { morning: "06:00", midday: "12:00", afternoon: "16:00", evening: "18:00" };
  const statusCopy = { available: "Tersedia", one_group: "Hampir penuh", full: "Penuh", unavailable: "Tidak tersedia" };
  const scheduleCache = new Map();
  const todayKey = jakartaToday();
  const todayDate = dateFromKey(todayKey);
  const weekDates = [...calendarDays].map((_button, index) => {
    const date = new Date(todayDate);
    date.setUTCDate(todayDate.getUTCDate() + index);
    return dateKey(date);
  });
  const weekLabel = document.querySelector("[data-calendar-week]");
  const summary = document.querySelector("[data-calendar-summary]");
  const sessionsHost = document.querySelector("[data-calendar-sessions]");
  const pantryGrid = document.querySelector("[data-dashboard-pantry-grid]");
  const selectionDate = { value: todayKey };

  function locationSlug(name) {
    return /uzbek/i.test(name) ? "uzbekistan" : "siti-aminah";
  }

  function sessionHref(date, location, session) {
    const params = new URLSearchParams({ date, location: locationSlug(location.name), time: sessionStarts[session.code] || "06:00", session: session.code });
    return `/booking/new?${params.toString()}`;
  }

  function dayAvailability(day) {
    const locations = day?.locations || [];
    if (!locations.some((location) => location.is_active && location.active_stove_count > 0)) return "unavailable";
    const sessions = locations.flatMap((location) => location.sessions || [])
      .filter((session) => session.remaining > 0 && session.capacity > 0);
    return sessions.length ? (sessions.some((session) => session.remaining > 1) ? "available" : "one_group") : "full";
  }

  function renderSessions(day, date) {
    if (!summary || !sessionsHost) return;
    summary.textContent = `Ketersediaan ${dateLabel.format(new Date(`${date}T00:00:00+07:00`))}`;
    const locations = day?.locations || [];
    if (!locations.length) {
      sessionsHost.innerHTML = '<p class="dashboard-schedule-empty">Jadwal pantry belum tersedia untuk tanggal ini.</p>';
      return;
    }
    sessionsHost.innerHTML = locations.map((location) => {
      const active = Boolean(location.is_active) && Number(location.active_stove_count) > 0;
      const sessions = (location.sessions || []).map((session) => {
        const status = !active || session.status === "unavailable" ? "unavailable" : session.remaining <= 0 ? "full" : session.remaining === 1 ? "one_group" : "available";
        const canBook = (status === "available" || status === "one_group") && date > todayKey;
        const bookingHint = status !== "full" && status !== "unavailable" && date <= todayKey ? "Pemesanan wajib H-1" : "";
        return `<div class="dashboard-schedule-session dashboard-schedule-session--${status}"><div><strong>${escapeHtml(session.label)}</strong><span>${escapeHtml(String(session.start_time).slice(0, 5))}–${escapeHtml(String(session.end_time).slice(0, 5))} WIB</span></div><span class="dashboard-schedule-session__capacity">${Number(location.available_stove_count)}/${Number(location.active_stove_count)} kompor tersedia · ${Number(session.remaining)} dari ${Number(session.capacity)} kelompok tersisa</span><span class="dashboard-schedule-status">${statusCopy[status]}${bookingHint ? ` · ${bookingHint}` : ""}</span>${canBook ? `<a class="dashboard-button dashboard-button--small" href="${sessionHref(date, location, session)}">Pilih Sesi</a>` : ""}</div>`;
      }).join("");
      return `<section class="dashboard-schedule-location"><h3>${escapeHtml(location.name)}</h3>${sessions}</section>`;
    }).join("");
  }

  function renderPantries(day) {
    if (!pantryGrid) return;
    const locations = day?.locations || [];
    if (!locations.length) {
      pantryGrid.innerHTML = '<p class="dashboard-calendar__selection">Data pantry belum tersedia.</p>';
      return;
    }
    pantryGrid.innerHTML = locations.map((location) => {
      const active = Boolean(location.is_active) && Number(location.active_stove_count) > 0;
      const maxRemaining = active ? Math.max(0, ...(location.sessions || []).map((item) => Number(item.remaining) || 0)) : 0;
      const hours = location.sessions?.length
        ? `${String(location.sessions[0].start_time).slice(0, 5)}–${String(location.sessions.at(-1).end_time).slice(0, 5)} WIB`
        : "Belum tersedia";
      const status = !active ? "Tidak tersedia" : maxRemaining === 0 ? "Penuh" : `${maxRemaining} kelompok tersedia`;
      return `<article class="dashboard-panel dashboard-pantry-card"><div class="dashboard-pantry-card__heading"><span class="dashboard-square-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v14H4zM8 9h3v3H8zm5 0h3v3h-3zm-5 5h3v3H8zm5 0h3v3h-3z" /></svg></span><div class="dashboard-pantry-card__title"><h3>${escapeHtml(location.name)}</h3><p>${escapeHtml(location.address || "Lokasi pantry kampus")}</p></div><span class="dashboard-capacity-pill${maxRemaining ? "" : " is-full"}"><i></i>${escapeHtml(status)}</span></div><div class="dashboard-pantry-details"><div><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15h14M7 15l1-5h8l1 5m-8 0v3m6-3v3" /></svg><span><small>Kapasitas kompor</small><strong>${Number(location.active_stove_count)} kompor aktif (maks. ${Number(location.simultaneous_group_capacity)} kelompok)</strong></span></div><div><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg><span><small>Jam Operasional</small><strong>${escapeHtml(hours)}</strong></span></div></div><p class="dashboard-key-location"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>Lokasi pantry: <strong>${escapeHtml(location.address || location.name)}</strong></p><div class="dashboard-pantry-card__footer"><span><i></i>${active ? "Data kapasitas dari jadwal pemesanan" : "Lokasi tidak tersedia"}</span><a class="dashboard-button dashboard-button--small" href="/booking/new?location=${locationSlug(location.name)}">Pilih Sesi Gedung Ini <span aria-hidden="true">→</span></a></div></article>`;
    }).join("");
  }

  function renderWeekButtons() {
    calendarDays.forEach((button, index) => {
      const date = dateFromKey(weekDates[index]);
      const label = button.querySelector("[data-day-label]");
      const number = button.querySelector("[data-day-number]");
      if (label) label.textContent = shortWeekday.format(date).replace(".", "");
      if (number) number.textContent = numberFormat.format(date);
      button.dataset.date = weekDates[index];
      button.classList.toggle("is-today", weekDates[index] === todayKey);
      button.setAttribute("aria-label", dateLabel.format(new Date(`${weekDates[index]}T00:00:00+07:00`)));
      button.setAttribute("aria-pressed", String(weekDates[index] === selectionDate.value));
      const day = scheduleCache.get(weekDates[index]);
      button.classList.toggle("has-availability", Boolean(day && dayAvailability(day) !== "full"));
      button.classList.toggle("is-full", Boolean(day && dayAvailability(day) === "full"));
    });
    if (weekLabel) {
      const start = dateFromKey(weekDates[0]);
      const end = dateFromKey(weekDates.at(-1));
      weekLabel.textContent = `${dateLabel.format(start)} – ${dateLabel.format(end)}`;
    }
  }

  function selectWeekDate(date) {
    selectionDate.value = date;
    calendarDays.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.date === date)));
    const day = scheduleCache.get(date);
    renderSessions(day, date);
    if (date === todayKey) renderPantries(day);
    else if (pantryGrid) pantryGrid.innerHTML = `<p class="dashboard-calendar__selection">Pilih tanggal hari ini untuk melihat ringkasan pantry hari ini.</p>`;
  }

  calendarDays.forEach((button) => button.addEventListener("click", () => selectWeekDate(button.dataset.date)));

  async function loadWeekSchedule() {
    const from = weekDates[0];
    const to = weekDates.at(-1);
    try {
      const response = await fetch(`/api/schedule?from=${from}&to=${to}`, { credentials: "same-origin" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Jadwal pekan ini tidak dapat dimuat.");
      (result.days || []).forEach((day) => scheduleCache.set(day.date, day));
      renderWeekButtons();
      selectWeekDate(selectionDate.value);
    } catch (error) {
      if (summary) summary.textContent = error.message || "Jadwal pekan ini tidak dapat dimuat.";
      if (pantryGrid) pantryGrid.innerHTML = '<p class="dashboard-calendar__selection">Ketersediaan pantry tidak dapat dimuat.</p>';
    }
  }

  const bookingsHost = document.querySelector("[data-next-booking-container]");
  const sessionId = document.querySelector(".dashboard-session-id");
  if (bookingsHost) {
    const statusLabel = { pending: "Menunggu Verifikasi", approved: "Disetujui", rejected: "Ditolak", cancelled: "Dibatalkan", awaiting_sop_review: "Menunggu Verifikasi SOP", sop_correction: "Perlu Perbaikan SOP", awaiting_key_return: "Menunggu Pengembalian Kunci", completed: "Selesai" };
    const keyStatus = (booking) => booking.returned_time ? "Kunci sudah dikembalikan" : booking.handover_time ? "Kunci sedang dipinjam" : booking.allocation_status === "reserved" ? "Kunci siap diambil" : "Kunci belum dialokasikan";
    fetch("/api/bookings", { credentials: "same-origin" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Jadwal pemesanan tidak dapat dimuat.");
      const now = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
      const upcoming = (result.bookings || []).filter((booking) => !["rejected", "cancelled", "completed"].includes(booking.status)
        && (booking.booking_date > todayKey || (booking.booking_date === todayKey && String(booking.start_time).slice(0, 5) >= now)))
        .sort((a, b) => `${a.booking_date}T${a.start_time}`.localeCompare(`${b.booking_date}T${b.start_time}`));
      const booking = upcoming[0];
      if (!booking) {
        if (sessionId) sessionId.textContent = "Belum ada sesi";
        bookingsHost.classList.add("dashboard-booking-empty");
        bookingsHost.innerHTML = `<span class="dashboard-booking-empty__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/></svg></span><div><h3>Tidak ada sesi memasak aktif</h3><p>Anda belum memiliki pemesanan yang akan datang.</p></div><a class="dashboard-button dashboard-button--primary" href="/booking/new">Buat Pemesanan Baru</a>`;
        return;
      }
      if (sessionId) sessionId.textContent = `ID Sesi: ${booking.booking_code}`;
      const date = dateLabel.format(new Date(`${booking.booking_date}T${String(booking.start_time).slice(0, 8)}+07:00`));
      const stoveLabel = booking.stove_number ? `Kompor nomor ${booking.stove_number}${booking.stove_name ? ` (${booking.stove_name})` : ""}` : booking.stove_name || "Kompor belum tercatat";
      bookingsHost.classList.remove("dashboard-booking-empty");
      bookingsHost.classList.add("dashboard-booking-upcoming");
      bookingsHost.innerHTML = `<div class="dashboard-booking-upcoming__main"><span class="dashboard-booking-empty__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/></svg></span><div><h3>${escapeHtml(date)} · ${escapeHtml(String(booking.start_time).slice(0, 5))} WIB</h3><p>${escapeHtml(booking.pantry_name)} · ${escapeHtml(stoveLabel)}</p><p>Status: <strong>${escapeHtml(statusLabel[booking.status] || booking.status)}</strong> · ${escapeHtml(keyStatus(booking))}</p></div></div><a class="dashboard-button dashboard-button--light" href="/bookings?booking=${encodeURIComponent(booking.id)}">Lihat Detail</a>`;
    }).catch((error) => {
      if (sessionId) sessionId.textContent = "Jadwal tidak tersedia";
      bookingsHost.classList.add("dashboard-booking-empty");
      bookingsHost.innerHTML = `<span class="dashboard-booking-empty__icon" aria-hidden="true">!</span><div><h3>Jadwal belum dapat dimuat</h3><p>${escapeHtml(error.message)}</p></div><a class="dashboard-button dashboard-button--light" href="/bookings">Pemesanan Saya</a>`;
    });
  }

  renderWeekButtons();
  loadWeekSchedule();
}

const dashboardNotice = document.querySelector("#dashboardNotice");
if (dashboardNotice) {
  let noticeTimeout;
  document.querySelectorAll("[data-dashboard-notice]").forEach((button) => {
    button.addEventListener("click", () => {
      dashboardNotice.textContent = button.dataset.dashboardNotice;
      dashboardNotice.hidden = false;
      window.clearTimeout(noticeTimeout);
      noticeTimeout = window.setTimeout(() => { dashboardNotice.hidden = true; }, 4500);
    });
  });
}

const notificationButton = document.querySelector("[data-notifications-trigger]");
if (notificationButton) {
  const isAdminNotif = [...document.body.classList].some((name) => name.startsWith("admin-")) || document.body.classList.contains("admin-page");
  const notifBaseUrl = isAdminNotif ? "/api/admin/notifications" : "/api/notifications";
  const notificationWrapper = document.createElement("div");
  notificationWrapper.className = "student-notifications";
  const notificationPanel = document.createElement("section");
  notificationPanel.className = "student-notifications__panel";
  notificationPanel.hidden = true;
  notificationPanel.setAttribute("aria-label", "Panel notifikasi");
  notificationPanel.setAttribute("aria-live", "polite");
  notificationWrapper.append(notificationPanel);
  notificationButton.before(notificationWrapper);
  notificationWrapper.append(notificationButton);

  const notificationBadge = notificationButton.querySelector(".dashboard-notification-dot");

  function resolveNotificationTarget(notification) {
    const type = String(notification.type || "");
    const bookingParam = notification.bookingId ? `?booking=${encodeURIComponent(notification.bookingId)}` : "";
    if (isAdminNotif) {
      if (type === "sop_submitted") return "/admin/bookings#sopReviewHeading";
      if (type === "booking_requested" || type === "booking_approved" || type === "booking_rejected") return "/admin/bookings";
      if (type === "profile_correction_requested" || type === "user_profile_updated" || type === "user_status_changed") return "/admin/operasional";
      if (type.startsWith("key_") || type === "booking_completed") return "/admin/keys";
      return "/admin";
    }
    if (["profile_correction_approved", "profile_correction_rejected", "profile_correction_resolved", "user_profile_updated", "user_status_changed"].includes(type)) {
      return "/profile";
    }
    if (notification.bookingId) return `/bookings${bookingParam}`;
    return "/bookings";
  }

  function showNotificationError(messageText) {
    notificationPanel.replaceChildren();
    const message = document.createElement("p");
    message.className = "student-notifications__empty is-error";
    message.textContent = messageText;
    notificationPanel.append(message);
  }

  function renderNotifications(data) {
    const notifications = Array.isArray(data.notifications) ? data.notifications : [];
    const unreadCount = Number(data.unreadCount) || 0;
    if (notificationBadge) {
      notificationBadge.hidden = unreadCount === 0;
      notificationBadge.textContent = unreadCount > 9 ? "9+" : String(unreadCount);
    }
    notificationButton.setAttribute("aria-label", unreadCount
      ? `Notifikasi, ${unreadCount} belum dibaca`
      : "Notifikasi");

    notificationPanel.replaceChildren();
    const heading = document.createElement("div");
    heading.className = "student-notifications__heading";
    const titleWrap = document.createElement("div");
    titleWrap.className = "student-notifications__title-wrap";
    const title = document.createElement("h2");
    title.textContent = "Notifikasi";
    titleWrap.append(title);
    if (unreadCount > 0) {
      const countPill = document.createElement("span");
      countPill.className = "student-notifications__badge";
      countPill.textContent = `${unreadCount} baru`;
      titleWrap.append(countPill);
    }
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "student-notifications__close";
    closeButton.setAttribute("aria-label", "Tutup notifikasi");
    closeButton.textContent = "×";
    closeButton.addEventListener("click", closeNotifications);
    heading.append(titleWrap, closeButton);
    notificationPanel.append(heading);

    if (notifications.length) {
      const toolbar = document.createElement("div");
      toolbar.className = "student-notifications__toolbar";
      const markAllBtn = document.createElement("button");
      markAllBtn.type = "button";
      markAllBtn.className = "student-notifications__action";
      markAllBtn.textContent = "Tandai semua dibaca";
      markAllBtn.disabled = unreadCount === 0;
      markAllBtn.addEventListener("click", async () => {
        markAllBtn.disabled = true;
        try {
          const response = await fetch(`${notifBaseUrl}/read-all`, { method: "POST", credentials: "same-origin" });
          if (!response.ok) throw new Error("Gagal menandai semua notifikasi.");
          await refreshNotifications(true);
        } catch (error) {
          showNotificationError(error.message);
        }
      });
      const clearAllBtn = document.createElement("button");
      clearAllBtn.type = "button";
      clearAllBtn.className = "student-notifications__action is-danger";
      clearAllBtn.textContent = "Hapus semua";
      clearAllBtn.addEventListener("click", async () => {
        closeNotifications();
        const confirmed = await showConfirmModal({
          title: "Hapus Semua Notifikasi?",
          message: "Apakah Anda yakin ingin menghapus data ini? Data yang sudah dihapus tidak dapat dikembalikan.",
          detail: `Total: ${notifications.length} notifikasi`,
          confirmText: "Ya, Hapus",
          cancelText: "Batal",
          danger: true,
        });
        if (!confirmed) return;
        try {
          const response = await fetch(notifBaseUrl, { method: "DELETE", credentials: "same-origin" });
          const result = await readJsonSafe(response, "Gagal menghapus semua notifikasi.");
          if (!response.ok) throw new Error(result.error || "Gagal menghapus semua notifikasi.");
          await refreshNotifications(true);
        } catch (error) {
          showNotificationError(error.message);
        }
      });
      toolbar.append(markAllBtn, clearAllBtn);
      notificationPanel.append(toolbar);
    }

    if (!notifications.length) {
      const empty = document.createElement("p");
      empty.className = "student-notifications__empty";
      empty.textContent = isAdminNotif
        ? "Belum ada notifikasi aktivitas terbaru."
        : "Belum ada pembaruan status pemesanan.";
      notificationPanel.append(empty);
      return;
    }

    const list = document.createElement("div");
    list.className = "student-notifications__list";
    for (const notification of notifications) {
      const row = document.createElement("div");
      row.className = `student-notifications__row${notification.readAt ? "" : " is-unread"}`;

      const item = document.createElement("button");
      item.type = "button";
      item.className = `student-notifications__item${notification.readAt ? "" : " is-unread"}`;
      const itemTitle = document.createElement("strong");
      itemTitle.textContent = notification.title;
      const itemMessage = document.createElement("span");
      itemMessage.textContent = notification.message;
      const itemDate = document.createElement("small");
      itemDate.textContent = notification.createdAt
        ? `${new Intl.DateTimeFormat("id-ID", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Jakarta",
        }).format(new Date(notification.createdAt))} WIB`
        : "";
      item.append(itemTitle, itemMessage, itemDate);
      item.addEventListener("click", async () => {
        if (!notification.readAt) {
          item.disabled = true;
          try {
            const response = await fetch(`${notifBaseUrl}/${encodeURIComponent(notification.id)}/read`, {
              method: "POST",
              credentials: "same-origin",
            });
            if (!response.ok) throw new Error("Notifikasi tidak dapat ditandai dibaca.");
          } catch (error) {
            item.disabled = false;
            itemMessage.textContent = error.message;
            return;
          }
        }
        const target = resolveNotificationTarget(notification);
        closeNotifications();
        if (target) {
          window.location.href = target;
        } else {
          await refreshNotifications(true);
        }
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "student-notifications__delete";
      deleteBtn.setAttribute("aria-label", `Hapus notifikasi ${notification.title}`);
      deleteBtn.title = "Hapus notifikasi";
      deleteBtn.textContent = "×";
      deleteBtn.addEventListener("click", async (event) => {
        event.stopPropagation();
        deleteBtn.disabled = true;
        try {
          const response = await fetch(`${notifBaseUrl}/${encodeURIComponent(notification.id)}`, {
            method: "DELETE",
            credentials: "same-origin",
          });
          const result = await readJsonSafe(response, "Gagal menghapus notifikasi.");
          if (!response.ok) throw new Error(result.error || "Gagal menghapus notifikasi.");
          await refreshNotifications(true);
        } catch (error) {
          deleteBtn.disabled = false;
          itemMessage.textContent = error.message;
        }
      });

      row.append(item, deleteBtn);
      list.append(row);
    }
    notificationPanel.append(list);
  }

  async function refreshNotifications(showError = false) {
    try {
      const response = await fetch(notifBaseUrl, { credentials: "same-origin" });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || "Notifikasi tidak dapat dimuat.");
      }
      const data = await response.json();
      renderNotifications(data);
    } catch (error) {
      if (showError || !notificationPanel.hidden) {
        showNotificationError(error.message || "Notifikasi tidak dapat dimuat.");
      }
    }
  }

  function closeNotifications() {
    notificationPanel.hidden = true;
    notificationButton.setAttribute("aria-expanded", "false");
  }

  notificationButton.addEventListener("click", async () => {
    const isOpen = !notificationPanel.hidden;
    notificationPanel.hidden = isOpen;
    notificationButton.setAttribute("aria-expanded", String(!isOpen));
    if (!isOpen) await refreshNotifications(true);
  });
  document.addEventListener("click", (event) => {
    if (!notificationWrapper.contains(event.target)) closeNotifications();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeNotifications();
  });

  refreshNotifications();
  window.setInterval(() => refreshNotifications(), 25000);
}

const bookingForm = document.querySelector("#bookingForm");
if (bookingForm) {
  const dateInput = bookingForm.querySelector("[data-booking-date]");
  const calendarDaysContainer = document.querySelector("[data-booking-calendar-days]");
  const monthLabel = document.querySelector("[data-booking-month]");
  const selectedDateLabel = document.querySelector("[data-booking-date-label]");
  const summaryDate = document.querySelector("[data-summary-date]");
  const summaryLocation = document.querySelector("[data-summary-location]");
  const summaryKey = document.querySelector("[data-summary-key]");
  const summaryTime = document.querySelector("[data-summary-time]");
  const summaryStove = document.querySelector("[data-summary-stove]");
  const summaryMembers = document.querySelector("[data-summary-members]");
  const memberCount = bookingForm.querySelector("[data-member-count]");
  const submitNote = document.querySelector("[data-booking-submit-note]");
  const schedulePreviewMessage = bookingForm.querySelector("[data-booking-schedule-message]");
  const schedulePreviewSessions = bookingForm.querySelector("[data-booking-schedule-sessions]");
  const jakartaDateParts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  const jakartaToday = new Date(Number(jakartaDateParts.year), Number(jakartaDateParts.month) - 1, Number(jakartaDateParts.day));
  const tomorrow = new Date(jakartaToday);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const formatBookingDate = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    timeZone: "Asia/Jakarta",
    weekday: "long",
    year: "numeric",
  });
  const formatBookingMonth = new Intl.DateTimeFormat("id-ID", {
    month: "long",
    timeZone: "Asia/Jakarta",
    year: "numeric",
  });
  const toInputDate = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };
  const atStartOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const escapeBookingText = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const pageParams = new URLSearchParams(window.location.search);
  const requestedDateText = pageParams.get("date");
  const requestedDateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(requestedDateText || "");
  const requestedDate = requestedDateParts
    ? new Date(Number(requestedDateParts[1]), Number(requestedDateParts[2]) - 1, Number(requestedDateParts[3]))
    : null;
  const requestedDateIsValid = requestedDate && toInputDate(requestedDate) === requestedDateText;
  let selectedDate = requestedDateIsValid && requestedDate >= tomorrow ? requestedDate : new Date(tomorrow);
  let visibleMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
  let monthSchedule = new Map();
  let loadedScheduleMonth = "";
  let scheduleRequestId = 0;

  function updateSelectedDate(date) {
    selectedDate = new Date(date);
    if (dateInput) dateInput.value = toInputDate(selectedDate);
    const formatted = formatBookingDate.format(selectedDate);
    if (selectedDateLabel) selectedDateLabel.textContent = formatted;
    if (summaryDate) summaryDate.textContent = formatted;
    renderBookingCalendar();
    renderSchedulePreview();
    refreshBookingOptions();
  }

  const locationSlug = (location) => /uzbek/i.test(location.name) ? "uzbekistan" : "siti-aminah";
  const sessionStartTime = { morning: "06:00", midday: "12:00", afternoon: "16:00", evening: "18:00" };
  const sessionStatusLabel = { available: "Tersedia", one_group: "Hampir penuh", full: "Penuh", unavailable: "Tidak tersedia" };

  function scheduleStatus(day) {
    if (!day) return "unavailable";
    const activeLocations = (day?.locations || []).filter((location) => location.is_active && location.active_stove_count > 0);
    if (!activeLocations.length) return "unavailable";
    const sessions = activeLocations.flatMap((location) => location.sessions || []);
    if (!sessions.length) return "unavailable";
    if (sessions.every((session) => session.remaining <= 0)) return "full";
    return sessions.some((session) => session.remaining > 1) ? "available" : "one_group";
  }

  function renderSchedulePreview() {
    if (!schedulePreviewMessage || !schedulePreviewSessions) return;
    const dateKey = toInputDate(selectedDate);
    const day = monthSchedule.get(dateKey);
    if (!day) {
      schedulePreviewMessage.textContent = "Memuat sesi dan kapasitas pantry...";
      schedulePreviewSessions.replaceChildren();
      return;
    }
    schedulePreviewMessage.textContent = `Ketersediaan ${formatBookingDate.format(selectedDate)} · jam operasional berdasarkan sesi pantry.`;
    const locations = day.locations || [];
    if (!locations.length) {
      schedulePreviewSessions.innerHTML = '<p class="booking-schedule-empty">Jadwal pantry tidak tersedia untuk tanggal ini.</p>';
      return;
    }
    schedulePreviewSessions.innerHTML = locations.map((location) => {
      const active = Boolean(location.is_active) && Number(location.active_stove_count) > 0;
      return `<section class="booking-schedule-location"><h4>${escapeBookingText(location.name)}</h4>${(location.sessions || []).map((session) => {
        const status = !active || session.status === "unavailable" ? "unavailable" : session.remaining <= 0 ? "full" : session.remaining === 1 ? "one_group" : "available";
        const canBook = status === "available" || status === "one_group";
        return `<article class="booking-schedule-session booking-schedule-session--${status}"><div><strong>${escapeBookingText(session.label)}</strong><small>${escapeBookingText(String(session.start_time).slice(0, 5))}–${escapeBookingText(String(session.end_time).slice(0, 5))} WIB · ${Number(location.available_stove_count)}/${Number(location.active_stove_count)} kompor tersedia · ${Number(session.remaining)} kelompok tersisa</small></div><span>${sessionStatusLabel[status]}</span>${canBook ? `<button type="button" data-pick-calendar-session data-location="${locationSlug(location)}" data-time="${sessionStartTime[session.code] || "06:00"}">Pilih Sesi</button>` : ""}</article>`;
      }).join("")}</section>`;
    }).join("");
  }

  async function loadMonthAvailability() {
    const monthKey = `${visibleMonth.getFullYear()}-${String(visibleMonth.getMonth() + 1).padStart(2, "0")}`;
    if (monthKey === loadedScheduleMonth) return;
    loadedScheduleMonth = monthKey;
    const requestId = ++scheduleRequestId;
    const from = toInputDate(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1));
    const to = toInputDate(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0));
    try {
      const response = await fetch(`/api/schedule?from=${from}&to=${to}`, { credentials: "same-origin" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Ketersediaan kalender tidak dapat dimuat.");
      if (requestId !== scheduleRequestId) return;
      monthSchedule = new Map((result.days || []).map((day) => [day.date, day]));
      renderBookingCalendar();
      renderSchedulePreview();
    } catch (error) {
      if (requestId !== scheduleRequestId) return;
      loadedScheduleMonth = "";
      if (schedulePreviewMessage) schedulePreviewMessage.textContent = error.message || "Ketersediaan kalender tidak dapat dimuat.";
    }
  }

  function renderBookingCalendar() {
    if (!calendarDaysContainer) return;
    calendarDaysContainer.replaceChildren();
    if (monthLabel) monthLabel.textContent = formatBookingMonth.format(visibleMonth);

    const firstOfMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
    const sundayOffset = firstOfMonth.getDay();
    const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();

    for (let blank = 0; blank < sundayOffset; blank += 1) {
      const emptyCell = document.createElement("span");
      emptyCell.className = "booking-calendar__blank";
      emptyCell.setAttribute("aria-hidden", "true");
      calendarDaysContainer.append(emptyCell);
    }

    for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber += 1) {
      const date = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), dayNumber);
      const isPast = atStartOfDay(date) < tomorrow;
      const isSelected = toInputDate(date) === toInputDate(selectedDate);
      const dayButton = document.createElement("button");
      dayButton.type = "button";
      dayButton.className = "booking-calendar__day";
      dayButton.textContent = String(dayNumber);
      dayButton.disabled = isPast;
      dayButton.setAttribute("aria-label", formatBookingDate.format(date));
      dayButton.setAttribute("aria-pressed", String(isSelected));
      const availability = scheduleStatus(monthSchedule.get(toInputDate(date)));
      const indicator = document.createElement("i");
      indicator.className = `booking-calendar__availability booking-calendar__availability--${availability}`;
      indicator.setAttribute("aria-hidden", "true");
      dayButton.append(indicator);
      dayButton.dataset.availability = availability;
      dayButton.setAttribute("aria-label", `${formatBookingDate.format(date)}; ${sessionStatusLabel[availability] || "Memuat ketersediaan"}`);
      if (isPast) dayButton.classList.add("is-disabled");
      if (isSelected) dayButton.classList.add("is-selected");
      dayButton.addEventListener("click", () => updateSelectedDate(date));
      calendarDaysContainer.append(dayButton);
    }
    void loadMonthAvailability();
  }

  const locationRadios = bookingForm.querySelectorAll("[name='bookingLocation']");
  const agreementCheckbox = document.querySelector("[name='sopAgreement'][form='bookingForm']");
  const confirmButton = document.querySelector(".booking-confirm-button");
  const agreementNote = document.querySelector("[data-booking-agreement-note]");
  function updateAgreementAvailability() {
    const agreed = Boolean(agreementCheckbox?.checked);
    if (confirmButton) confirmButton.disabled = !agreed;
    if (agreementNote) {
      agreementNote.textContent = agreed
        ? "Persetujuan dicentang. Anda dapat mengonfirmasi pemesanan."
        : "Centang persetujuan tata tertib untuk mengaktifkan tombol konfirmasi.";
    }
  }
  agreementCheckbox?.addEventListener("change", updateAgreementAvailability);
  updateAgreementAvailability();

  async function refreshBookingOptions() {
    const dateInput = bookingForm.querySelector("[data-booking-date]");
    const selectedLocation = bookingForm.querySelector("[name='bookingLocation']:checked");
    const selectedLocationCard = selectedLocation?.closest("[data-location-card]");
    const meta = document.querySelector(".booking-stove-heading span");
    if (!dateInput?.value || !selectedLocation) return;

    if (submitNote) submitNote.textContent = "Memeriksa ketersediaan kompor...";
    try {
      const response = await fetch(`/api/booking-options?date=${encodeURIComponent(dateInput.value)}`, { credentials: "same-origin" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Ketersediaan kompor tidak dapat dimuat.");
      const location = (result.locations || []).find((item) => item.slug === selectedLocation.value);
      if (!location) throw new Error("Lokasi pantry belum dikonfigurasi.");

      if (selectedLocationCard) {
        const pill = selectedLocationCard.querySelector(".booking-selection-pill");
        const locationName = selectedLocationCard.querySelector(".booking-location-card__name");
        if (pill) pill.textContent = location.stoves.some((stove) => stove.available) ? "Sesi tersedia" : "Penuh";
        if (locationName) locationName.textContent = location.name;
      }

      const cards = [...bookingForm.querySelectorAll(".booking-stove-card")];
      let availableCount = 0;
      cards.forEach((card) => {
        const radio = card.querySelector("input[name='bookingStove']");
        const stoveNumber = Number(radio?.value);
        const stove = location.stoves.find((item) => item.number === stoveNumber);
        const available = Boolean(stove?.available);
        if (available) availableCount += 1;
        if (radio) radio.disabled = !available;
        const stoveName = card.querySelector(".booking-stove-card__main strong");
        if (stoveName && stove) stoveName.textContent = stove.name || `Kompor nomor ${stove.number}`;
        card.classList.toggle("is-unavailable", !available);
        card.classList.toggle("is-selected", available && radio.checked);
        const status = card.querySelector(".booking-stove-status");
        const small = card.querySelector(".booking-stove-card__main small");
        if (status) status.textContent = available ? "Tersedia" : "Tidak tersedia";
        if (small) small.textContent = available ? "Siap digunakan" : "Sudah dipesan pada tanggal ini";
      });
      if (!bookingForm.querySelector("[name='bookingStove']:checked:not(:disabled)")) {
        const firstAvailable = bookingForm.querySelector("[name='bookingStove']:not(:disabled)");
        if (firstAvailable) firstAvailable.checked = true;
      }
      if (meta) meta.textContent = `${availableCount} dari ${location.stoves.length} kompor tersedia`;
      if (submitNote) submitNote.textContent = "Pilih data pemesanan, lalu konfirmasi.";
      updateBookingTimeAndStove();
    } catch (error) {
      if (submitNote) submitNote.textContent = error.message || "Ketersediaan kompor tidak dapat dimuat.";
    }
  }

  function updateBookingLocation() {
    const selected = bookingForm.querySelector("[name='bookingLocation']:checked");
    if (!selected) return;
    document.querySelectorAll("[data-location-card]").forEach((card) => {
      card.classList.toggle("is-selected", card.querySelector("input").checked);
    });
    if (summaryLocation) summaryLocation.textContent = selected.dataset.label;
    if (summaryKey) summaryKey.textContent = selected.dataset.keyLocation;
  }
  locationRadios.forEach((radio) => radio.addEventListener("change", () => {
    updateBookingLocation();
    refreshBookingOptions();
  }));

  const requestedLocation = new URLSearchParams(window.location.search).get("location");
  if (requestedLocation) {
    const matchingLocation = [...locationRadios].find((radio) => radio.value === requestedLocation);
    if (matchingLocation) matchingLocation.checked = true;
  }
  updateBookingLocation();

  const timeSelect = bookingForm.querySelector("[data-booking-time]");
  const requestedTime = pageParams.get("time");
  if (timeSelect && requestedTime && [...timeSelect.options].some((option) => option.value === requestedTime)) {
    timeSelect.value = requestedTime;
  }
  const stoveRadios = bookingForm.querySelectorAll("[name='bookingStove']");
  function updateBookingTimeAndStove() {
    if (timeSelect && summaryTime) summaryTime.textContent = `Mulai ${timeSelect.value} WIB`;
    const selectedStove = bookingForm.querySelector("[name='bookingStove']:checked");
    if (selectedStove && summaryStove) summaryStove.textContent = selectedStove.value.split(" (")[0];
    document.querySelectorAll(".booking-stove-card").forEach((card) => {
      const radio = card.querySelector("input");
      card.classList.toggle("is-selected", radio.checked);
    });
  }
  if (timeSelect) timeSelect.addEventListener("change", updateBookingTimeAndStove);
  stoveRadios.forEach((radio) => radio.addEventListener("change", updateBookingTimeAndStove));
  updateBookingTimeAndStove();

  function updateMemberCount() {
    if (memberCount.value === "") {
      if (summaryMembers) summaryMembers.textContent = "—";
      return;
    }
    const count = Math.min(20, Math.max(1, Number.parseInt(memberCount.value, 10) || 1));
    memberCount.value = String(count);
    if (summaryMembers) summaryMembers.textContent = String(count);
  }
  if (memberCount) {
    memberCount.addEventListener("input", updateMemberCount);
    document.querySelector("[data-member-decrement]").addEventListener("click", () => {
      memberCount.value = String(Math.max(1, Number(memberCount.value) - 1));
      updateMemberCount();
    });
    document.querySelector("[data-member-increment]").addEventListener("click", () => {
      memberCount.value = String(Math.min(20, Number(memberCount.value) + 1));
      updateMemberCount();
    });
    updateMemberCount();
  }

  document.querySelector("[data-booking-month-prev]").addEventListener("click", () => {
    visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1);
    renderBookingCalendar();
  });
  document.querySelector("[data-booking-month-next]").addEventListener("click", () => {
    visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1);
    renderBookingCalendar();
  });
  document.querySelector("[data-booking-today]")?.addEventListener("click", () => {
    const today = new Date();
    visibleMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    renderBookingCalendar();
    const todayAllowedDate = atStartOfDay(today) >= tomorrow ? today : tomorrow;
    updateSelectedDate(todayAllowedDate);
  });
  schedulePreviewSessions?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-pick-calendar-session]");
    if (!button) return;
    const location = [...locationRadios].find((radio) => radio.value === button.dataset.location);
    if (location) {
      location.checked = true;
      location.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (timeSelect) {
      timeSelect.value = button.dataset.time;
      updateBookingTimeAndStove();
    }
    document.querySelector("#booking-time")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  updateSelectedDate(selectedDate);
  if (pageParams.get("calendar") === "1") {
    window.requestAnimationFrame(() => document.querySelector("#booking-date")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  document.querySelectorAll("[data-wizard-step]").forEach((step) => {
    step.addEventListener("click", () => {
      document.querySelectorAll("[data-wizard-step]").forEach((item) => {
        item.classList.remove("is-current");
        item.removeAttribute("aria-current");
      });
      step.classList.add("is-current");
      step.setAttribute("aria-current", "step");
    });
  });

  bookingForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!agreementCheckbox?.checked) {
      if (submitNote) submitNote.textContent = "Centang persetujuan tata tertib sebelum mengonfirmasi pemesanan.";
      agreementCheckbox?.focus();
      updateAgreementAvailability();
      return;
    }
    if (!bookingForm.reportValidity()) {
      if (submitNote) submitNote.textContent = "Lengkapi data wajib dan persetujuan tata tertib sebelum melanjutkan.";
      return;
    }

    const selectedLocation = bookingForm.querySelector("[name='bookingLocation']:checked");
    const selectedStove = bookingForm.querySelector("[name='bookingStove']:checked");
    const submitButton = bookingForm.ownerDocument.querySelector(".booking-confirm-button");
    const formData = new FormData(bookingForm);
    const body = {
      bookingDate: formData.get("bookingDate"),
      location: selectedLocation?.value,
      stoveNumber: selectedStove?.value,
      startTime: formData.get("bookingTime"),
      groupName: formData.get("groupName"),
      memberCount: formData.get("memberCount"),
      notes: formData.get("bookingNotes"),
      telegramId: formData.get("telegramId"),
      studyProgram: formData.get("studyProgram"),
      faculty: formData.get("faculty"),
      dormRoom: formData.get("dormRoom"),
    };

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Menyimpan pemesanan...";
    }
    if (submitNote) submitNote.textContent = "Menyimpan pemesanan ke database...";

    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Pemesanan gagal disimpan.");
      if (submitNote) {
        submitNote.textContent = `Pemesanan ${result.booking.booking_code} berhasil dibuat dan menunggu verifikasi admin.`;
      }
      window.setTimeout(() => { window.location.replace("/bookings?filter=pending"); }, 900);
    } catch (error) {
      if (submitNote) submitNote.textContent = error.message || "Pemesanan gagal disimpan.";
    } finally {
      if (submitButton) {
        submitButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg> Konfirmasi';
      }
      updateAgreementAvailability();
    }
  });
}

const bookingList = document.querySelector("[data-booking-list]");
if (bookingList) {
  const detailPanel = document.querySelector("[data-booking-detail]");
  const message = document.querySelector("#bookingsMessage");
  let bookings = [];
  const requestedBooking = new URLSearchParams(window.location.search).get("booking");
  let selectedId = requestedBooking && /^[1-9]\d*$/.test(requestedBooking) ? Number(requestedBooking) : null;
  let activeFilter = new URLSearchParams(window.location.search).get("filter") || "all";

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

  const statusLabel = (status, booking = null) => {
    if (status === "approved" && booking?.handover_time && !booking?.returned_time) {
      return "Sedang Memasak";
    }
    return ({
      pending: "Menunggu Verifikasi",
      approved: "Disetujui",
      rejected: "Ditolak",
      cancelled: "Dibatalkan",
      awaiting_sop_review: "SOP Terkirim · Menunggu Kunci",
      sop_correction: "Perlu Perbaikan SOP",
      awaiting_key_return: "Menunggu Pengembalian Kunci",
      completed: "Selesai - Kunci Telah Dikembalikan",
    }[status] || status);
  };

  const formatDate = (value) => value
    ? new Intl.DateTimeFormat("id-ID", { day:"numeric", month:"long", year:"numeric", timeZone:"Asia/Jakarta" }).format(new Date(`${String(value).slice(0, 10)}T00:00:00+07:00`))
    : "Tanggal belum tersedia";

  const formatTime = (value) => String(value || "").slice(0, 5);

  function isUpcoming(booking) {
    const todayParts = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: "Asia/Jakarta",
    }).formatToParts(new Date());
    const today = todayParts
      .filter((part) => part.type !== "literal")
      .reduce((date, part) => ({ ...date, [part.type]: part.value }), {});
    const todayInJakarta = `${today.year}-${today.month}-${today.day}`;
    const bookingDate = String(booking.booking_date || "").slice(0, 10);
    return ["pending", "approved", "awaiting_sop_review", "sop_correction", "awaiting_key_return"].includes(booking.status)
      && bookingDate >= todayInJakarta;
  }

  function matchesFilter(booking) {
    if (activeFilter === "completed") return booking.status === "completed";
    if (activeFilter === "pending") return booking.status === "pending";
    if (activeFilter === "active") return isUpcoming(booking);
    return true;
  }

  function updateCounts() {
    const setCount = (selector, value) => {
      const element = document.querySelector(selector);
      if (element) element.textContent = String(value);
    };
    setCount("[data-count-all]", bookings.length);
    setCount("[data-count-active]", bookings.filter(isUpcoming).length);
    setCount("[data-count-pending]", bookings.filter((item) => item.status === "pending").length);
    setCount("[data-count-completed]", bookings.filter((item) => item.status === "completed").length);
    setCount("[data-booking-count]", bookings.filter(isUpcoming).length);
  }

  function renderList() {
    const visible = bookings.filter(matchesFilter);
    if (!visible.length) {
      bookingList.innerHTML = `<div class="bookings-empty"><strong>Belum ada pemesanan.</strong><br/>Pemesanan Anda akan tampil di sini setelah dibuat dan disetujui.</div>`;
      return;
    }
    bookingList.innerHTML = visible.map((booking) => {
      const sop = Array.isArray(booking.sop_checks) ? booking.sop_checks : [];
      const completed = sop.filter((item) => item.is_completed).length;
      const keyStatus = booking.returned_time
        ? "Selesai - Kunci Telah Dikembalikan"
        : booking.handover_time
          ? "Sedang Dipinjam"
          : (booking.allocation_status === "reserved" ? "Siap Diambil" : "Belum Dialokasikan");
      const badgeModifier = booking.status === "approved" && booking.handover_time && !booking.returned_time
        ? "cooking"
        : booking.status;
      return `
        <article class="booking-card${booking.id === selectedId ? " is-selected" : ""}" data-booking-id="${booking.id}" tabindex="0">
          <div class="booking-card__top">
            <span class="booking-code">${escapeHtml(booking.booking_code)}</span>
            <div class="booking-statuses">
              <span class="booking-badge booking-badge--${escapeHtml(badgeModifier)}">${statusLabel(booking.status, booking)}</span>
              <span class="booking-badge booking-badge--key">Kunci: ${escapeHtml(keyStatus)}</span>
            </div>
          </div>
          <h2>${escapeHtml(booking.pantry_name)} · ${escapeHtml(booking.stove_name)}</h2>
          <p class="booking-card__meta">${escapeHtml(booking.group_name)} · ${booking.group_member_count} anggota<br/>Tanggal: ${formatDate(booking.booking_date)} · Perkiraan ${formatTime(booking.start_time)}–${formatTime(booking.end_time)} WIB</p>
          <div class="booking-card__key">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7.5" cy="12" r="3.5"/><path d="M11 12h9m-3 0v3m-3-3v2"/></svg>
            Kunci: <strong>${escapeHtml(keyStatus)}</strong>
          </div>
          <div class="booking-card__progress">
            <span>Checklist SOP: ${completed}/${sop.length || 0} selesai</span>
            <div class="booking-card__actions">
              ${["pending", "approved"].includes(booking.status) ? `<button type="button" data-cancel="${booking.id}" class="is-danger">Batalkan</button>` : ""}
              ${["cancelled", "rejected"].includes(booking.status) ? `<button type="button" data-delete-student-booking="${booking.id}" data-booking-code="${escapeHtml(booking.booking_code)}" class="is-danger">Hapus</button>` : ""}
              <button type="button" data-detail="${booking.id}">Lihat Detail</button>
            </div>
          </div>
        </article>`;
    }).join("");
  }

  function stageForSortOrder(order) {
    if (order <= 2) return "Sebelum Memasak";
    if (order <= 4) return "Saat Memasak";
    return "Setelah Memasak";
  }

  function renderDetail() {
    const booking = bookings.find((item) => item.id === selectedId);
    if (!booking) {
      detailPanel.innerHTML = `<div class="bookings-empty">Pilih pemesanan untuk melihat detail dan checklist SOP.</div>`;
      return;
    }
    const sop = Array.isArray(booking.sop_checks) ? booking.sop_checks : [];
    const completed = sop.filter((item) => item.is_completed).length;
    const stages = [
      ["Pemesanan Disetujui", "Pemesanan telah disetujui pengelola pantry."],
      ["Pengambilan Kunci Fisik", "Ambil kunci sesuai lokasi dan diverifikasi admin."],
      ["Memasak & Menjaga Kebersihan", "Gunakan kompor dan jaga kebersihan area pantry sesuai jadwal."],
      ["Checklist SOP", "Lengkapi dan kirim checklist kebersihan setelah memasak."],
      ["Pengembalian dan Verifikasi Kunci oleh Admin", "Serahkan kembali kunci fisik untuk diverifikasi admin."],
    ];
    let currentStage = 0;
    if (booking.status === "completed" && booking.returned_time) currentStage = 5;
    else if (booking.status === "completed") currentStage = 5;
    else if (booking.status === "awaiting_key_return" || booking.status === "awaiting_sop_review") currentStage = 4;
    else if (booking.status === "sop_correction") currentStage = 3;
    else if (booking.handover_time) currentStage = 2;
    else if (booking.status === "approved") currentStage = 1;

    const groups = ["Sebelum Memasak", "Saat Memasak", "Setelah Memasak"];
    const sopHtml = groups.map((group) => {
      const items = sop.filter((item) => stageForSortOrder(item.sort_order) === group);
      return `<div class="booking-sop__group"><h4>${group}</h4>${items.map((item) => `
        <label class="booking-sop__item">
          <input type="checkbox" data-sop-id="${item.id}" ${item.is_completed ? "checked" : ""} ${["approved", "sop_correction"].includes(booking.status) ? "" : "disabled"}/>
          <span>${escapeHtml(item.title)}</span>
        </label>`).join("") || '<span class="booking-sop__item">Belum ada poin SOP.</span>'}</div>`;
    }).join("");

    detailPanel.innerHTML = `
      <div class="booking-detail__head"><small>Lembar Reservasi</small><h2>Detail Pemesanan ${escapeHtml(booking.booking_code)}</h2></div>
      <div class="booking-detail__summary">
        <div><span>Lokasi Pantry</span><strong>${escapeHtml(booking.pantry_name)}</strong></div>
        <div><span>Kompor</span><strong>${escapeHtml(booking.stove_name)}</strong></div>
        <div><span>Tanggal &amp; Waktu</span><strong>${formatDate(booking.booking_date)} · ${formatTime(booking.start_time)} WIB</strong></div>
        <div><span>Kelompok</span><strong>${escapeHtml(booking.group_name)} · ${booking.group_member_count} anggota</strong></div>
      </div>
      <div class="booking-key-info">
        <strong>Informasi Pengambilan Kunci</strong>
        <p>Lokasi: ${escapeHtml(booking.address || booking.pantry_name)}</p>
        <p>Status: ${booking.returned_time ? "Selesai - Kunci Telah Dikembalikan" : booking.handover_time ? "Sedang Dipinjam" : (booking.allocation_status === "reserved" ? "Siap Diambil" : "Belum Dialokasikan")}</p>
        ${booking.returned_time ? `<p>Dikembalikan: ${escapeHtml(new Date(booking.returned_time).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }))} WIB</p>` : ""}
        <div class="booking-key-code"><span>Kode kunci</span><strong>${escapeHtml(booking.key_code || "Menunggu alokasi")}</strong></div>
      </div>
      <div class="booking-timeline">
        <h3>Alur Operasional Sesi Memasak</h3>
        <ol>${stages.map((stage, index) => `<li class="${booking.status === "completed" || index < currentStage ? "is-done" : (index === currentStage ? "is-current" : "")}"><span class="booking-timeline__number">${index + 1}</span><span class="booking-timeline__copy"><strong>${stage[0]}</strong><span>${stage[1]}</span></span></li>`).join("")}</ol>
      </div>
      <div class="booking-sop">
        <div class="booking-sop__head"><h3>Checklist SOP Kebersihan Mandiri</h3><span class="booking-sop__progress${["awaiting_key_return", "completed"].includes(booking.status) || booking.sop_review_status === "approved" ? " is-approved" : (booking.status === "awaiting_sop_review" ? " is-pending" : "")}" data-sop-progress>${booking.status === "completed" ? "Selesai - Kunci Telah Dikembalikan" : (booking.status === "awaiting_key_return" || booking.sop_review_status === "approved" ? "SOP Disetujui" : (booking.status === "awaiting_sop_review" ? "Menunggu Verifikasi Kunci Admin" : `${completed}/${sop.length} tercentang`))}</span></div>
        <div class="booking-sop__bar"><i data-sop-progress-bar style="width:${sop.length ? (completed / sop.length * 100) : 0}%"></i></div>
        <div class="booking-sop__groups">${sopHtml}</div>
        ${["approved", "sop_correction"].includes(booking.status) ? `<p class="booking-sop__review-note">${booking.status === "sop_correction" ? `Catatan admin: ${escapeHtml(booking.admin_note || "SOP perlu diperbaiki")}` : (booking.handover_time ? "Centang semua poin setelah selesai memasak, lalu klik Kirim Checklist SOP." : "Checklist dapat diisi dan dikirim setelah kunci diserahkan oleh admin.")}</p><button type="button" class="booking-sop__save" data-save-sop="${booking.id}"${sop.length > 0 && completed === sop.length && booking.handover_time ? "" : " disabled"}>Kirim Checklist SOP</button>` : booking.status === "awaiting_sop_review" ? `<p class="booking-sop__review-note is-pending"><strong>Checklist SOP Telah Dikirim</strong>Checklist dikirim${booking.submitted_at ? ` pada ${escapeHtml(new Date(booking.submitted_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }))} WIB` : ""}. Serahkan kembali kunci fisik kepada admin untuk diverifikasi.</p>` : booking.status === "awaiting_key_return" ? `<p class="booking-sop__review-note is-approved"><strong>SOP Disetujui · Menunggu Verifikasi Pengembalian Kunci</strong>Checklist kebersihan telah disetujui. Serahkan kembali kunci fisik kepada admin untuk menyelesaikan reservasi.${booking.review_note ? `<small>Catatan admin: ${escapeHtml(booking.review_note)}</small>` : ""}${booking.reviewed_at ? `<small>Disetujui pada ${escapeHtml(new Date(booking.reviewed_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }))} WIB</small>` : ""}</p>` : booking.status === "completed" ? `<p class="booking-sop__review-note is-approved"><strong>Selesai - Kunci Telah Dikembalikan</strong>Checklist SOP tersimpan dan pengembalian kunci telah diverifikasi admin.${booking.returned_time ? `<small>Dikembalikan pada ${escapeHtml(new Date(booking.returned_time).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }))} WIB</small>` : ""}${booking.review_note ? `<small>Catatan admin: ${escapeHtml(booking.review_note)}</small>` : ""}</p>` : booking.review_note ? `<p class="booking-sop__review-note">Catatan admin: ${escapeHtml(booking.review_note)}</p>` : ""}
      </div>`;
  }

  function updateSopProgress() {
    const inputs = [...detailPanel.querySelectorAll("[data-sop-id]")];
    const completed = inputs.filter((input) => input.checked).length;
    const progress = detailPanel.querySelector("[data-sop-progress]");
    const progressBar = detailPanel.querySelector("[data-sop-progress-bar]");
    const saveButton = detailPanel.querySelector("[data-save-sop]");
    const booking = bookings.find((item) => item.id === selectedId);

    if (progress && saveButton) progress.textContent = `${completed}/${inputs.length} tercentang`;
    if (progressBar) progressBar.style.width = `${inputs.length ? completed / inputs.length * 100 : 0}%`;
    if (saveButton) saveButton.disabled = inputs.length === 0 || completed !== inputs.length || !booking?.handover_time;
  }

  async function saveSop(bookingId) {
    const inputs = [...detailPanel.querySelectorAll("[data-sop-id]")];
    if (!inputs.length || inputs.some((input) => !input.checked)) {
      if (message) { message.textContent = "Centang seluruh checklist SOP terlebih dahulu."; message.hidden = false; }
      updateSopProgress();
      return;
    }
    const templateIds = inputs.map((input) => Number(input.dataset.sopId));
    const saveButton = detailPanel.querySelector("[data-save-sop]");
    if (!saveButton) return;
    if (!window.confirm("Kirim checklist SOP kebersihan? Setelah dikirim, serahkan kembali kunci fisik kepada admin untuk diverifikasi.")) return;
    saveButton.disabled = true;
    try {
      const response = await fetch(`/api/bookings/${bookingId}/sop`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateIds }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "Checklist gagal disimpan");
      const result = await response.json();
      const booking = bookings.find((item) => item.id === bookingId);
      if (booking) {
        for (const item of booking.sop_checks) item.is_completed = templateIds.includes(item.id);
      }
      if (booking && templateIds.length === (booking.sop_checks?.length || 0) && ["approved", "sop_correction"].includes(booking.status)) {
        const completeResponse = await fetch(`/api/bookings/${bookingId}/complete`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
        });
        const completeResult = await completeResponse.json();
        if (!completeResponse.ok) throw new Error(completeResult.error || "Pengiriman checklist SOP gagal");
        booking.status = completeResult.status || "awaiting_sop_review";
        booking.submitted_at = completeResult.submission?.submitted_at || new Date().toISOString();
      }
      renderList();
      renderDetail();
      if (message) { message.textContent = `Checklist SOP berhasil dikirim (${result.saved}/${booking?.sop_checks?.length || 0}). Silakan serahkan kembali kunci fisik kepada admin.`; message.hidden = false; }
    } catch (error) {
      if (message) { message.textContent = error.message; message.hidden = false; }
    } finally {
      if (saveButton.isConnected) updateSopProgress();
    }
  }

  bookingList.addEventListener("click", async (event) => {
    const deleteStudentBtn = event.target.closest("[data-delete-student-booking]");
    const detailButton = event.target.closest("[data-detail]");
    const cancelButton = event.target.closest("[data-cancel]");
    const card = event.target.closest("[data-booking-id]");
    if (deleteStudentBtn) {
      event.stopPropagation();
      const confirmed = await showConfirmModal({
        title: "Hapus Riwayat Pemesanan?",
        message: "Apakah Anda yakin ingin menghapus data ini? Data yang sudah dihapus tidak dapat dikembalikan.",
        detail: `Pemesanan ${deleteStudentBtn.dataset.bookingCode || `#${deleteStudentBtn.dataset.deleteStudentBooking}`}`,
        confirmText: "Ya, Hapus",
        cancelText: "Batal",
        danger: true,
      });
      if (!confirmed) return;
      deleteStudentBtn.disabled = true;
      try {
        const response = await fetch(`/api/bookings/${encodeURIComponent(deleteStudentBtn.dataset.deleteStudentBooking)}`, {
          method: "DELETE",
          credentials: "same-origin",
        });
        const result = await readJsonSafe(response, "Riwayat pemesanan gagal dihapus.");
        if (!response.ok) throw new Error(result.error || "Riwayat pemesanan gagal dihapus.");
        if (String(selectedId) === String(deleteStudentBtn.dataset.deleteStudentBooking)) selectedId = null;
        await loadBookings();
        if (message) {
          message.textContent = "Riwayat pemesanan berhasil dihapus.";
          message.classList.remove("is-error");
          message.hidden = false;
        }
      } catch (error) {
        deleteStudentBtn.disabled = false;
        if (message) {
          message.textContent = error.message;
          message.classList.add("is-error");
          message.hidden = false;
        }
      }
      return;
    }
    if (cancelButton) {
      event.stopPropagation();
      const confirmed = await showConfirmModal({
        title: "Batalkan Pemesanan?",
        message: "Apakah Anda yakin ingin membatalkan pemesanan ini?",
        confirmText: "Ya, Batalkan",
        cancelText: "Batal",
        danger: true,
      });
      if (!confirmed) return;
      cancelButton.disabled = true;
      try {
        const response = await fetch(`/api/bookings/${cancelButton.dataset.cancel}/cancel`, { method: "POST", credentials: "same-origin" });
        const result = await readJsonSafe(response, "Pemesanan gagal dibatalkan");
        if (!response.ok) throw new Error(result.error || "Pemesanan gagal dibatalkan");
        await loadBookings();
      } catch (error) {
        cancelButton.disabled = false;
        if (message) { message.textContent = error.message; message.hidden = false; }
      }
      return;
    }
    if (detailButton || card) {
      selectedId = Number(detailButton?.dataset.detail || card?.dataset.bookingId);
      renderList();
      renderDetail();
    }
  });

  detailPanel.addEventListener("click", (event) => {
    const saveButton = event.target.closest("[data-save-sop]");
    if (!saveButton) return;
    const bookingId = Number(saveButton.dataset.saveSop);
    saveSop(bookingId);
  });

  detailPanel.addEventListener("change", (event) => {
    if (event.target.matches("[data-sop-id]")) updateSopProgress();
  });

  document.querySelectorAll("[data-filter]").forEach((button) => {
    if (button.dataset.filter === activeFilter) {
      document.querySelectorAll("[data-filter]").forEach((item) => { item.classList.remove("is-active"); item.setAttribute("aria-pressed","false"); });
      button.classList.add("is-active");
      button.setAttribute("aria-pressed","true");
    }
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach((item) => { item.classList.remove("is-active"); item.setAttribute("aria-pressed","false"); });
      button.classList.add("is-active");
      button.setAttribute("aria-pressed","true");
      renderList();
    });
  });

  async function loadBookings() {
    try {
      const response = await fetch("/api/bookings", { credentials:"same-origin" });
      if (response.status === 401) { window.location.replace("/"); return; }
      if (!response.ok) throw new Error("Data pemesanan tidak dapat dimuat.");
      const data = await response.json();
      bookings = data.bookings.map((item) => ({ ...item, id:Number(item.id) }));
      updateCounts();
      if (!bookings.some((booking) => booking.id === selectedId)) selectedId = bookings[0]?.id || null;
      renderList();
      renderDetail();
    } catch (error) {
      bookingList.innerHTML = `<div class="bookings-empty">${escapeHtml(error.message)}</div>`;
      detailPanel.innerHTML = "";
    }
  }

  loadBookings();
}

const profilePage = document.querySelector(".profile-page");
if (profilePage) {
  const profileMessage = document.querySelector("#profileMessage");
  const editDialog = document.querySelector("#profileEditDialog");
  const editForm = document.querySelector("#profileEditForm");
  const fullNameField = document.querySelector("#profileFullNameField");
  const fullNameInput = document.querySelector("#profileFullName");
  const dialogTitle = document.querySelector("[data-profile-dialog-title]");
  const dialogNote = document.querySelector("[data-profile-dialog-note]");
  const dialogSubmit = document.querySelector("[data-profile-dialog-submit]");
  const whatsappInput = document.querySelector("#whatsappNumber");
  let profileHasFullName = true;

  const setText = (selector, value, fallback = "Belum tersedia") => {
    const element = document.querySelector(selector);
    if (element) element.textContent = value || fallback;
  };

  const syncProfileDialogMode = () => {
    if (fullNameField) fullNameField.hidden = profileHasFullName;
    if (fullNameInput) fullNameInput.required = !profileHasFullName;
    if (dialogTitle) dialogTitle.textContent = profileHasFullName ? "Nomor WhatsApp" : "Lengkapi Nama & WhatsApp";
    if (dialogNote) {
      dialogNote.textContent = profileHasFullName
        ? "Nama, NIM, program studi, semester, dan penempatan asrama dikelola oleh pihak kampus."
        : "Nama lengkap hanya dapat diisi sekali saat masih kosong. Setelah tersimpan, perubahan nama dikelola oleh pihak kampus.";
    }
    if (dialogSubmit) dialogSubmit.textContent = profileHasFullName ? "Simpan WhatsApp" : "Simpan Profil";
  };

  async function loadProfilePage() {
    try {
      const response = await fetch("/api/profile", { credentials: "same-origin" });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (!response.ok) throw new Error("Data profil tidak dapat dimuat.");
      const { profile } = await response.json();
      const hasName = Boolean(profile.full_name && profile.full_name.trim());
      profileHasFullName = hasName;
      const name = hasName ? profile.full_name.trim() : (profile.email || "Mahasiswa");
      setText("[data-profile-fullname]", hasName ? name : "");
      setText("[data-profile-name]", name);
      setText("[data-profile-nim]", profile.nim ? `NIM: ${profile.nim}` : "NIM: Belum tersedia");
      setText("[data-profile-nim-full]", profile.nim);
      setText("[data-profile-email]", profile.email);
      setText("[data-profile-whatsapp]", profile.whatsapp_number);
      setText("[data-profile-location]", profile.campus_location || "Kampus Mantingan, Ngawi");
      setText("[data-profile-study]", profile.program_study ? `${profile.program_study} — Semester ${profile.semester || "Belum tersedia"}` : "Belum tersedia");
      setText("[data-profile-faculty]", profile.faculty || "Informasi fakultas belum tersedia");
      setText("[data-profile-dorm]", profile.dormitory_name ? `${profile.dormitory_name}${profile.room_number ? `, Kamar ${profile.room_number}` : ""}` : "Belum tersedia");

      const avatar = document.querySelector("[data-profile-avatar]");
      if (avatar) {
        avatar.textContent = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      }
      const photo = document.querySelector("[data-profile-photo]");
      const sidebarPhoto = document.querySelector("[data-sidebar-profile-photo]");
      const photoUrl = profile.profile_photo_url || profile.profile_photo;
      if (photo) {
        if (photoUrl) {
          photo.src = photoUrl;
          photo.hidden = false;
          if (avatar) avatar.hidden = true;
        } else {
          photo.hidden = true;
          if (avatar) avatar.hidden = false;
        }
      }
      if (sidebarPhoto) {
        if (photoUrl) {
          sidebarPhoto.src = photoUrl;
          sidebarPhoto.hidden = false;
          const sidebarAvatar = document.querySelector(".dashboard-account [data-profile-initials]");
          if (sidebarAvatar) sidebarAvatar.hidden = true;
        } else {
          sidebarPhoto.hidden = true;
          const sidebarAvatar = document.querySelector(".dashboard-account [data-profile-initials]");
          if (sidebarAvatar) sidebarAvatar.hidden = false;
        }
      }
      if (fullNameInput) fullNameInput.value = hasName ? name : "";
      if (whatsappInput) whatsappInput.value = profile.whatsapp_number || "";
      syncProfileDialogMode();
    } catch (error) {
      if (profileMessage) {
        profileMessage.textContent = error.message;
        profileMessage.hidden = false;
      }
    }
  }

  document.querySelectorAll("[data-edit-profile]").forEach((button) => {
    button.addEventListener("click", () => {
      syncProfileDialogMode();
      if (typeof editDialog?.showModal === "function") editDialog.showModal();
    });
  });
  document.querySelectorAll("[data-close-profile]").forEach((button) => {
    button.addEventListener("click", () => editDialog?.close());
  });
  if (editForm) {
    editForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submitButton = editForm.querySelector("[type='submit']");
      const payload = {};
      const nextFullName = fullNameInput?.value.trim() || "";
      const nextWhatsapp = whatsappInput?.value.trim() || "";
      if (!profileHasFullName && nextFullName) payload.full_name = nextFullName;
      if (nextWhatsapp || profileHasFullName) payload.whatsapp_number = nextWhatsapp;
      if (!Object.keys(payload).length) {
        if (profileMessage) {
          profileMessage.textContent = "Masukkan nama lengkap atau nomor WhatsApp terlebih dahulu.";
          profileMessage.hidden = false;
        }
        return;
      }
      submitButton.disabled = true;
      try {
        const response = await fetch("/api/profile", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Data profil gagal disimpan.");
        if (result.profile.full_name) {
          profileHasFullName = true;
          const savedName = result.profile.full_name;
          setText("[data-profile-fullname]", savedName);
          document.querySelectorAll("[data-profile-name]").forEach((el) => { el.textContent = savedName; });
          const initials = savedName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
          const avatar = document.querySelector("[data-profile-avatar]");
          if (avatar) avatar.textContent = initials;
          document.querySelectorAll("[data-profile-initials]").forEach((el) => { el.textContent = initials; });
          syncProfileDialogMode();
        }
        if (result.profile.whatsapp_number) {
          setText("[data-profile-whatsapp]", result.profile.whatsapp_number);
        }
        editDialog?.close();
        if (profileMessage) {
          profileMessage.textContent = payload.full_name && payload.whatsapp_number
            ? "Nama lengkap dan nomor WhatsApp berhasil disimpan."
            : payload.full_name
              ? "Nama lengkap berhasil disimpan."
              : "Nomor WhatsApp berhasil disimpan.";
          profileMessage.hidden = false;
        }
      } catch (error) {
        if (profileMessage) {
          profileMessage.textContent = error.message;
          profileMessage.hidden = false;
        }
      } finally {
        submitButton.disabled = false;
      }
    });
  }

  const photoDialog = document.querySelector("#profilePhotoDialog");
  const photoInput = document.querySelector("#profilePhotoInput");
  const photoForm = document.querySelector("#profilePhotoForm");
  const photoPreview = document.querySelector("[data-photo-preview]");
  const photoPreviewFallback = document.querySelector("[data-photo-preview-fallback]");
  const savePhotoButton = document.querySelector("[data-save-photo]");
  let previewUrl = null;
  let selectedPhoto = null;

  const openPhotoDialog = () => {
    if (typeof photoDialog?.showModal === "function") photoDialog.showModal();
  };
  document.querySelectorAll("[data-open-photo]").forEach((button) => button.addEventListener("click", openPhotoDialog));
  document.querySelectorAll("[data-profile-avatar], [data-profile-photo]").forEach((element) => {
    element.addEventListener("click", openPhotoDialog);
  });
  document.querySelectorAll("[data-close-photo]").forEach((button) => {
    button.addEventListener("click", () => photoDialog?.close());
  });
  document.querySelectorAll("[data-select-photo]").forEach((button) => {
    button.addEventListener("click", () => photoInput?.click());
  });
  if (photoInput) {
    photoInput.addEventListener("change", () => {
      const file = photoInput.files?.[0];
      if (!file) return;
      const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
      if (!allowedTypes.has(file.type)) {
        photoInput.value = "";
        if (profileMessage) {
          profileMessage.textContent = "Format foto harus JPG, JPEG, PNG, atau WEBP.";
          profileMessage.hidden = false;
        }
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        photoInput.value = "";
        if (profileMessage) {
          profileMessage.textContent = "Ukuran foto maksimal 5 MB.";
          profileMessage.hidden = false;
        }
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(file);
      selectedPhoto = file;
      if (photoPreview) {
        photoPreview.src = previewUrl;
        photoPreview.classList.add("is-visible");
      }
      if (photoPreviewFallback) photoPreviewFallback.classList.add("is-hidden");
      if (savePhotoButton) savePhotoButton.disabled = false;
    });
  }
  if (photoDialog) {
    photoDialog.addEventListener("close", () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = null;
      selectedPhoto = null;
      if (photoInput) photoInput.value = "";
      if (savePhotoButton) savePhotoButton.disabled = true;
    });
  }
  if (photoForm) {
    photoForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!selectedPhoto) return;
      if (savePhotoButton) savePhotoButton.disabled = true;
      try {
        const formData = new FormData();
        formData.append("photo", selectedPhoto);
        const response = await fetch("/api/profile/photo", {
          method: "POST",
          credentials: "same-origin",
          body: formData,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Foto profil gagal disimpan.");
        if (result.profile_photo_url) {
          const photo = document.querySelector("[data-profile-photo]");
          const avatar = document.querySelector("[data-profile-avatar]");
          if (photo) {
            photo.src = result.profile_photo_url;
            photo.hidden = false;
          }
          if (avatar) avatar.hidden = true;
          const sidebarPhoto = document.querySelector("[data-sidebar-profile-photo]");
          const sidebarAvatar = document.querySelector(".dashboard-account [data-profile-initials]");
          if (sidebarPhoto) {
            sidebarPhoto.src = result.profile_photo_url;
            sidebarPhoto.hidden = false;
          }
          if (sidebarAvatar) sidebarAvatar.hidden = true;
        }
        photoDialog?.close();
        if (profileMessage) {
          profileMessage.textContent = "Foto profil berhasil disimpan.";
          profileMessage.hidden = false;
        }
      } catch (error) {
        if (profileMessage) {
          profileMessage.textContent = error.message;
          profileMessage.hidden = false;
        }
      } finally {
        if (savePhotoButton) savePhotoButton.disabled = false;
      }
    });
  }

  document.querySelectorAll("[data-request-correction]").forEach((button) => {
    button.addEventListener("click", async () => {
      const requestText = window.prompt("Tuliskan koreksi data akademik atau penempatan asrama yang Anda ajukan:");
      if (!requestText?.trim()) return;
      try {
        const response = await fetch("/api/profile/corrections", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ request_text: requestText }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Pengajuan koreksi gagal dikirim.");
        if (profileMessage) {
          profileMessage.textContent = "Pengajuan koreksi berhasil dikirim kepada admin.";
          profileMessage.hidden = false;
        }
      } catch (error) {
        if (profileMessage) {
          profileMessage.textContent = error.message;
          profileMessage.hidden = false;
        }
      }
    });
  });

  loadProfilePage();
}

const adminPage = document.querySelector(".admin-page");
if (adminPage) {
  const portalMessage = document.querySelector("#portalMessage");
  const userTable = document.querySelector("[data-admin-users]");
  const userSearch = document.querySelector("#adminUserSearch");
  const userCountEl = document.querySelector("#adminUserCount");
  const correctionCountEl = document.querySelector("#adminCorrectionCount");
  const corrections = document.querySelector("[data-admin-corrections]");
  const dialog = document.querySelector("#adminUserDialog");
  const form = document.querySelector("#adminUserForm");
  const formError = document.querySelector("#adminUserFormError");
  const dialogTitle = document.querySelector("#adminUserDialogTitle");
  const formSubmit = document.querySelector("#adminUserSubmit");
  const correctionDialog = document.querySelector("#adminCorrectionDialog");
  const correctionForm = document.querySelector("#adminCorrectionForm");
  const correctionError = document.querySelector("#adminCorrectionError");
  const correctionRejectBtn = document.querySelector("#correctionRejectBtn");
  const correctionResolveBtn = document.querySelector("#correctionResolveBtn");
  const correctionApproveBtn = document.querySelector("#correctionApproveBtn");
  let editingUserId = null;
  let editingCorrection = null;
  let userRecords = [];
  let correctionRecords = [];

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);

  const showPortalMessage = (text, isError = false) => {
    if (!portalMessage) return;
    portalMessage.textContent = text;
    portalMessage.classList.toggle("is-error", isError);
    portalMessage.hidden = !text;
  };

  async function loadOpsAdminIdentity() {
    try {
      const response = await fetch("/api/admin/profile", { credentials: "same-origin" });
      if (response.status === 401) { window.location.replace("/"); return; }
      if (!response.ok) return;
      const { profile } = await response.json();
      const name = profile.name || profile.email || "Admin";
      const initials = name.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
      document.querySelectorAll("[data-admin-top-name]").forEach((el) => { el.textContent = name; });
      document.querySelectorAll("[data-admin-initials]").forEach((el) => { el.textContent = initials; });
    } catch { /* silent identity fallback */ }
  }

  function renderAdminUsers() {
    const query = (userSearch?.value || "").trim().toLowerCase();
    const filtered = query
      ? userRecords.filter((u) => [u.full_name, u.email, u.nim, u.program_study, u.dormitory_name, u.room_number]
        .some((field) => String(field || "").toLowerCase().includes(query)))
      : userRecords;
    if (userCountEl) userCountEl.textContent = String(userRecords.length);
    if (!filtered.length) {
      userTable.innerHTML = `<tr><td class="admin-bookings-empty" colspan="6">${query ? "Tidak ada pengguna yang cocok dengan pencarian." : "Belum ada pengguna terdaftar."}</td></tr>`;
      return;
    }
    userTable.innerHTML = filtered.map((user) => {
      const academic = [
        user.program_study ? `${esc(user.program_study)}${user.semester ? ` (Sem ${esc(user.semester)})` : ""}` : "",
        user.dormitory_name ? `${esc(user.dormitory_name)}${user.room_number ? `, Km ${esc(user.room_number)}` : ""}` : "",
      ].filter(Boolean).join(" · ") || "Belum dilengkapi";
      return `
        <tr>
          <td class="admin-bookings-student-cell"><strong>${esc(user.full_name || "Nama belum diisi")}</strong><small>NIM: ${esc(user.nim || "—")}</small></td>
          <td>${esc(user.email || "—")}</td>
          <td><small>${academic}</small></td>
          <td>${esc(user.role || "mahasiswa")}</td>
          <td><span class="admin-status ${user.status === "inactive" ? "is-inactive" : ""}">${user.status === "active" ? "Aktif" : "Tidak Aktif"}</span></td>
          <td>
            <div class="admin-bookings-actions">
              <button type="button" class="admin-row-action" data-edit-user="${user.id}">Edit Data</button>
              <button type="button" class="admin-row-action" data-toggle-user="${user.id}" data-status="${user.status === "active" ? "inactive" : "active"}">${user.status === "active" ? "Nonaktifkan" : "Aktifkan"}</button>
              <button type="button" class="admin-row-action is-danger" data-delete-user="${user.id}">Hapus</button>
            </div>
          </td>
        </tr>`;
    }).join("");
  }

  async function loadAdminUsers() {
    try {
      const response = await fetch("/api/admin/users", { credentials: "same-origin" });
      if (response.status === 401) { window.location.replace("/"); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Daftar pengguna tidak dapat dimuat.");
      userRecords = Array.isArray(result.users) ? result.users : [];
      renderAdminUsers();
    } catch (error) {
      showPortalMessage(error.message, true);
    }
  }

  async function loadCorrections() {
    try {
      const response = await fetch("/api/admin/corrections", { credentials: "same-origin" });
      if (response.status === 401) { window.location.replace("/"); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Pengajuan koreksi tidak dapat dimuat.");
      correctionRecords = Array.isArray(result.corrections) ? result.corrections : [];
      const pendingCount = correctionRecords.filter((item) => item.status === "pending").length;
      if (correctionCountEl) correctionCountEl.textContent = String(pendingCount);
      const statusText = (status) => ({
        pending: "Menunggu",
        resolved: "Sudah Diperbaiki",
        approved: "Disetujui",
        rejected: "Ditolak",
      }[status] || status);
      corrections.innerHTML = correctionRecords.length
        ? correctionRecords.map((item) => `
          <article class="admin-correction">
            <div class="admin-correction__copy">
              <div class="admin-correction__head">
                <strong>${esc(item.full_name || item.email)}</strong>
                <span class="admin-status ${item.status === "pending" ? "is-pending" : (item.status === "rejected" ? "is-inactive" : "")}">${esc(statusText(item.status))}</span>
              </div>
              <p>${esc(item.request_text)}</p>
              ${item.admin_note ? `<small class="admin-correction__note">Catatan admin: ${esc(item.admin_note)}</small>` : ""}
              <small>${item.created_at ? esc(new Date(item.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })) + " WIB" : ""}</small>
            </div>
            <div class="admin-correction__actions">
              <button type="button" class="admin-row-action is-danger" data-delete-correction="${item.id}">Hapus</button>
            </div>
          </article>`).join("")
        : '<p class="admin-sop-empty">Belum ada pengajuan koreksi.</p>';
    } catch (error) {
      showPortalMessage(error.message, true);
    }
  }

  function openCorrectionModal(item) {
    editingCorrection = item;
    if (!correctionDialog || !correctionForm) return;
    if (correctionError) { correctionError.hidden = true; correctionError.textContent = ""; }
    correctionDialog.querySelector("[data-correction-student]").textContent = item.full_name || "Nama belum diisi";
    correctionDialog.querySelector("[data-correction-email]").textContent = item.email || "";
    correctionDialog.querySelector("[data-correction-text]").textContent = item.request_text || "";
    for (const key of ["full_name", "nim", "program_study", "semester", "faculty", "dormitory_name", "room_number", "whatsapp_number"]) {
      if (correctionForm.elements[key]) correctionForm.elements[key].value = item[key] ?? "";
    }
    correctionForm.elements.admin_note.value = item.admin_note || "";
    const isPending = item.status === "pending";
    correctionForm.querySelectorAll("input, textarea").forEach((el) => { el.disabled = !isPending; });
    if (correctionRejectBtn) correctionRejectBtn.hidden = !isPending;
    if (correctionResolveBtn) correctionResolveBtn.hidden = !isPending;
    if (correctionApproveBtn) correctionApproveBtn.hidden = !isPending;
    correctionDialog.showModal();
  }

  async function submitCorrectionDecision(status) {
    if (!editingCorrection || !correctionForm) return;
    const note = correctionForm.elements.admin_note.value.trim();
    if (status === "rejected" && note.length < 3) {
      if (correctionError) { correctionError.textContent = "Isi alasan penolakan minimal 3 karakter."; correctionError.hidden = false; }
      correctionForm.elements.admin_note.focus();
      return;
    }
    const profile_updates = status === "approved"
      ? Object.fromEntries(["full_name", "nim", "program_study", "semester", "faculty", "dormitory_name", "room_number", "whatsapp_number"]
        .map((key) => [key, correctionForm.elements[key]?.value ?? ""]))
      : undefined;
    const buttons = [correctionApproveBtn, correctionRejectBtn, correctionResolveBtn].filter(Boolean);
    buttons.forEach((b) => { b.disabled = true; });
    if (correctionError) correctionError.hidden = true;
    try {
      const response = await fetch(`/api/admin/corrections/${encodeURIComponent(editingCorrection.id)}/review`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, admin_note: note, profile_updates }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Keputusan koreksi gagal disimpan.");
      correctionDialog.close();
      await Promise.all([loadCorrections(), loadAdminUsers()]);
      showPortalMessage(status === "approved"
        ? "Koreksi profil disetujui dan data mahasiswa berhasil diperbarui."
        : status === "rejected"
          ? "Pengajuan koreksi profil telah ditolak."
          : "Pengajuan koreksi ditandai sudah diperbaiki.");
    } catch (error) {
      if (correctionError) { correctionError.textContent = error.message; correctionError.hidden = false; }
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  }

  correctionForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    submitCorrectionDecision("approved");
  });
  correctionRejectBtn?.addEventListener("click", () => submitCorrectionDecision("rejected"));
  correctionResolveBtn?.addEventListener("click", () => submitCorrectionDecision("resolved"));
  document.querySelectorAll("[data-close-correction]").forEach((btn) => btn.addEventListener("click", () => correctionDialog?.close()));
  document.querySelector("#refreshCorrections")?.addEventListener("click", loadCorrections);

  corrections?.addEventListener("click", async (event) => {
    const delBtn = event.target.closest("[data-delete-correction]");
    if (!delBtn) return;
    const item = correctionRecords.find((c) => String(c.id) === delBtn.dataset.deleteCorrection);
    if (!item) return;
    const confirmed = await showConfirmModal({
      title: "Hapus Pengajuan Koreksi?",
      message: "Apakah Anda yakin ingin menghapus data ini? Data yang sudah dihapus tidak dapat dikembalikan.",
      detail: `${item.full_name || item.email} — ${item.request_text.slice(0, 80)}`,
      confirmText: "Ya, Hapus",
      cancelText: "Batal",
      danger: true,
    });
    if (!confirmed) return;
    delBtn.disabled = true;
    try {
      const response = await fetch(`/api/admin/corrections/${encodeURIComponent(item.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const result = await readJsonSafe(response, "Pengajuan koreksi gagal dihapus.");
      if (!response.ok) throw new Error(result.error || "Pengajuan koreksi gagal dihapus.");
      await loadCorrections();
      showPortalMessage("Pengajuan koreksi berhasil dihapus.");
    } catch (error) {
      delBtn.disabled = false;
      showPortalMessage(error.message, true);
    }
  });

  userSearch?.addEventListener("input", renderAdminUsers);

  document.querySelectorAll("[data-add-user]").forEach((button) => {
    button.addEventListener("click", () => {
      editingUserId = null;
      form?.reset();
      if (formError) { formError.hidden = true; formError.textContent = ""; }
      form?.querySelectorAll(".admin-form-grid > label").forEach((field) => { field.hidden = false; });
      form.elements.email.readOnly = false;
      dialogTitle.textContent = "Tambah Pengguna";
      formSubmit.textContent = "Simpan Pengguna";
      dialog?.showModal();
    });
  });
  document.querySelectorAll("[data-close-admin-user]").forEach((button) => {
    button.addEventListener("click", () => dialog?.close());
  });
  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (formError) { formError.hidden = true; formError.textContent = ""; }
      const rawValues = Object.fromEntries(new FormData(form).entries());
      const payload = { ...rawValues };
      if (editingUserId) {
        const existingUser = userRecords.find((item) => String(item.id) === String(editingUserId));
        if (existingUser?.auth_user_id) delete payload.email;
      }
      formSubmit.disabled = true;
      try {
        const response = await fetch(editingUserId ? `/api/admin/users/${editingUserId}` : "/api/admin/users", {
          method: editingUserId ? "PUT" : "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Pengguna gagal disimpan.");
        const wasEditing = Boolean(editingUserId);
        editingUserId = null;
        dialog?.close();
        form.reset();
        await loadAdminUsers();
        showPortalMessage(wasEditing ? "Data pengguna berhasil diperbarui dan tersimpan di database." : "Pengguna berhasil ditambahkan.");
      } catch (error) {
        if (formError) {
          formError.textContent = error.message;
          formError.hidden = false;
        } else {
          showPortalMessage(error.message, true);
        }
      } finally {
        formSubmit.disabled = false;
      }
    });
  }
  if (userTable) {
    userTable.addEventListener("click", async (event) => {
      const editButton = event.target.closest("[data-edit-user]");
      if (editButton) {
        const user = userRecords.find((item) => String(item.id) === editButton.dataset.editUser);
        if (!user) return;
        editingUserId = user.id;
        form.reset();
        if (formError) { formError.hidden = true; formError.textContent = ""; }
        form.querySelectorAll(".admin-form-grid > label").forEach((field) => { field.hidden = false; });
        for (const [key, value] of Object.entries(user)) {
          if (form.elements[key]) form.elements[key].value = value ?? "";
        }
        form.elements.email.readOnly = Boolean(user.auth_user_id);
        dialogTitle.textContent = "Edit & Lengkapi Data Pengguna";
        formSubmit.textContent = "Simpan Perubahan";
        dialog.showModal();
        return;
      }
      const deleteButton = event.target.closest("[data-delete-user]");
      if (deleteButton) {
        const user = userRecords.find((item) => String(item.id) === deleteButton.dataset.deleteUser);
        if (!user) return;
        const confirmed = await showConfirmModal({
          title: "Hapus Akun Pengguna?",
          message: "Apakah Anda yakin ingin menghapus data ini? Data yang sudah dihapus tidak dapat dikembalikan.",
          detail: `${user.full_name || "Tanpa nama"} (${user.email})`,
          confirmText: "Ya, Hapus",
          cancelText: "Batal",
          danger: true,
        });
        if (!confirmed) return;
        deleteButton.disabled = true;
        try {
          const response = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}`, {
            method: "DELETE",
            credentials: "same-origin",
          });
          const result = await readJsonSafe(response, "Akun gagal dihapus.");
          if (!response.ok) throw new Error(result.error || "Akun gagal dihapus.");
          await loadAdminUsers();
          showPortalMessage(`Akun ${user.email} berhasil dihapus.`);
        } catch (error) {
          deleteButton.disabled = false;
          showPortalMessage(error.message, true);
        }
        return;
      }
      const button = event.target.closest("[data-toggle-user]");
      if (!button) return;
      button.disabled = true;
      try {
        const response = await fetch(`/api/admin/users/${button.dataset.toggleUser}`, {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: button.dataset.status }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Status gagal diperbarui.");
        await loadAdminUsers();
        showPortalMessage(`Status akun berhasil diubah menjadi ${button.dataset.status === "active" ? "Aktif" : "Tidak Aktif"}.`);
      } catch (error) {
        button.disabled = false;
        showPortalMessage(error.message, true);
      }
    });
  }
  loadOpsAdminIdentity();
  loadAdminUsers();
  loadCorrections();
}

const studentPasswordForm = document.querySelector("#studentPasswordForm");
if (studentPasswordForm) {
  const message = document.querySelector("#profileMessage");
  studentPasswordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const passwordInput = studentPasswordForm.elements.password;
    const confirmInput = studentPasswordForm.elements.confirm_password;
    if (passwordInput.value !== confirmInput.value) {
      if (message) {
        message.textContent = "Password baru belum sama.";
        message.hidden = false;
      }
      confirmInput.focus();
      return;
    }
    const submit = studentPasswordForm.querySelector("[type='submit']");
    submit.disabled = true;
    try {
      const response = await fetch("/api/account/password", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: passwordInput.value }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Password gagal disimpan.");
      studentPasswordForm.reset();
      if (message) {
        message.textContent = result.message;
        message.classList.remove("auth-message");
        message.classList.add("account-message-success");
        message.hidden = false;
      }
    } catch (error) {
      if (message) {
        message.textContent = error.message || "Password gagal disimpan.";
        message.classList.remove("account-message-success");
        message.classList.add("auth-message");
        message.hidden = false;
      }
    } finally {
      submit.disabled = false;
    }
  });
}

const adminProfilePage = document.querySelector(".admin-profile-page");
if (adminProfilePage) {
  const message = document.querySelector("#adminProfileMessage");
  const editDialog = document.querySelector("#adminProfileEditDialog");
  const editForm = document.querySelector("#adminProfileEditForm");
  const phoneInput = document.querySelector("#adminWhatsapp");
  const passwordForm = document.querySelector("#adminPasswordForm");
  const photoDialog = document.querySelector("#adminProfilePhotoDialog");
  const photoForm = document.querySelector("#adminProfilePhotoForm");
  const photoInput = document.querySelector("#adminProfilePhotoInput");
  const photoPreview = document.querySelector("[data-admin-photo-preview]");
  const photoFallback = document.querySelector("[data-admin-photo-fallback]");
  const savePhotoButton = document.querySelector("[data-save-admin-photo]");
  let selectedPhoto = null;
  let previewUrl = null;

  const setAdminText = (selector, value, fallback = "Belum diatur") => {
    document.querySelectorAll(selector).forEach((element) => {
      element.textContent = value || fallback;
    });
  };
  const showAdminMessage = (text, isError = false) => {
    if (!message) return;
    message.textContent = text;
    message.classList.toggle("auth-message", isError);
    message.hidden = false;
  };

  if (passwordForm) {
    passwordForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const passwordInput = passwordForm.elements.password;
      const confirmInput = passwordForm.elements.confirm_password;
      if (passwordInput.value !== confirmInput.value) {
        showAdminMessage("Password baru belum sama.", true);
        confirmInput.focus();
        return;
      }
      const submit = passwordForm.querySelector("[type='submit']");
      submit.disabled = true;
      try {
        const response = await fetch("/api/account/password", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: passwordInput.value }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Password gagal disimpan.");
        passwordForm.reset();
        showAdminMessage(result.message);
      } catch (error) {
        showAdminMessage(error.message || "Password gagal disimpan.", true);
      } finally {
        submit.disabled = false;
      }
    });
  }

  async function loadAdminProfile() {
    try {
      const response = await fetch("/api/admin/profile", { credentials: "same-origin" });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (response.status === 403) {
        window.location.replace("/admin");
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Profil admin tidak dapat dimuat.");
      const { profile } = result;
      const initials = (profile.name || profile.email || "AD")
        .split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      setAdminText("[data-admin-name]", profile.name, "Nama belum tersedia");
      setAdminText("[data-admin-top-name]", profile.name, "Admin");
      setAdminText("[data-admin-fullname]", profile.name, "Nama belum tersedia");
      setAdminText("[data-admin-email]", profile.email, "Email belum tersedia");
      setAdminText("[data-admin-role]", "Admin (ditentukan server)");
      setAdminText("[data-admin-whatsapp]", profile.whatsapp_number);
      setAdminText("[data-admin-unit]", profile.unit);
      setAdminText("[data-admin-location]", "Kampus Putri Mantingan");
      document.querySelectorAll("[data-profile-initials], [data-admin-initials], [data-admin-avatar], [data-admin-photo-fallback]").forEach((element) => {
        element.textContent = initials;
      });
      if (phoneInput) phoneInput.value = profile.whatsapp_number || "";
      const photoUrl = profile.profile_photo_url;
      const mainPhoto = document.querySelector("[data-admin-photo]");
      const sidebarPhoto = document.querySelector("[data-admin-sidebar-photo]");
      if (photoUrl) {
        [mainPhoto, sidebarPhoto].forEach((image) => {
          if (image) { image.src = photoUrl; image.hidden = false; }
        });
        document.querySelectorAll("[data-admin-avatar], [data-profile-initials]").forEach((element) => { element.hidden = true; });
      } else {
        [mainPhoto, sidebarPhoto].forEach((image) => { if (image) image.hidden = true; });
        document.querySelectorAll("[data-admin-avatar], [data-profile-initials]").forEach((element) => { element.hidden = false; });
      }
      if (photoFallback) photoFallback.textContent = initials;
    } catch (error) {
      showAdminMessage(error.message, true);
    }
  }

  document.querySelectorAll("[data-open-admin-edit]").forEach((button) => {
    button.addEventListener("click", () => editDialog?.showModal());
  });
  document.querySelectorAll("[data-close-admin-edit]").forEach((button) => {
    button.addEventListener("click", () => editDialog?.close());
  });
  if (editForm) {
    editForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = editForm.querySelector("[type='submit']");
      submit.disabled = true;
      try {
        const response = await fetch("/api/admin/profile", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ whatsapp_number: phoneInput?.value || "" }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Kontak operasional gagal disimpan.");
        setAdminText("[data-admin-whatsapp]", result.profile.whatsapp_number);
        editDialog?.close();
        showAdminMessage("Nomor kontak operasional berhasil diperbarui.");
      } catch (error) {
        showAdminMessage(error.message, true);
      } finally {
        submit.disabled = false;
      }
    });
  }

  document.querySelectorAll("[data-open-admin-photo]").forEach((button) => {
    button.addEventListener("click", () => photoDialog?.showModal());
  });
  document.querySelectorAll("[data-close-admin-photo]").forEach((button) => {
    button.addEventListener("click", () => photoDialog?.close());
  });
  document.querySelectorAll("[data-select-admin-photo]").forEach((button) => {
    button.addEventListener("click", () => photoInput?.click());
  });
  if (photoInput) {
    photoInput.addEventListener("change", () => {
      const file = photoInput.files?.[0];
      if (!file) return;
      if (!new Set(["image/jpeg", "image/png", "image/webp"]).has(file.type)) {
        photoInput.value = "";
        showAdminMessage("Format foto harus JPG, JPEG, PNG, atau WEBP.", true);
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        photoInput.value = "";
        showAdminMessage("Ukuran foto maksimal 5 MB.", true);
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(file);
      selectedPhoto = file;
      photoPreview.src = previewUrl;
      photoPreview.classList.add("is-visible");
      photoFallback.classList.add("is-hidden");
      savePhotoButton.disabled = false;
    });
  }
  if (photoDialog) {
    photoDialog.addEventListener("close", () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = null;
      selectedPhoto = null;
      if (photoInput) photoInput.value = "";
      if (savePhotoButton) savePhotoButton.disabled = true;
    });
  }
  if (photoForm) {
    photoForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!selectedPhoto) return;
      savePhotoButton.disabled = true;
      try {
        const body = new FormData();
        body.append("photo", selectedPhoto);
        const response = await fetch("/api/admin/profile/photo", {
          method: "POST",
          credentials: "same-origin",
          body,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Foto profil gagal disimpan.");
        if (result.profile_photo_url) {
          [document.querySelector("[data-admin-photo]"), document.querySelector("[data-admin-sidebar-photo]")].forEach((image) => {
            if (image) { image.src = result.profile_photo_url; image.hidden = false; }
          });
          document.querySelectorAll("[data-admin-avatar], [data-profile-initials]").forEach((element) => { element.hidden = true; });
        }
        photoDialog?.close();
        showAdminMessage("Foto profil berhasil diperbarui.");
      } catch (error) {
        showAdminMessage(error.message, true);
      } finally {
        savePhotoButton.disabled = !selectedPhoto;
      }
    });
  }

  loadAdminProfile();
}

const adminSchedulePage = document.querySelector(".admin-schedule-page");
if (adminSchedulePage) {
  const locationsContainer = document.querySelector("#scheduleLocations");
  const dateLabel = document.querySelector("#scheduleSelectedDate");
  const locationsTitle = document.querySelector("#scheduleLocationsTitle");
  const message = document.querySelector("#scheduleMessage");
  const statusLabels = {
    available: ["Tersedia", "is-available"],
    one_group: ["Terisi 1 Kelompok", "is-one-group"],
    full: ["Kapasitas Penuh", "is-full"],
  };
  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const initialDateParts = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]));
  let selectedDate = `${initialDateParts.year}-${initialDateParts.month}-${initialDateParts.day}`;

  function formatScheduleDate(date) {
    return new Intl.DateTimeFormat("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date(`${date}T12:00:00+07:00`));
  }

  function makeScheduleElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function renderSchedule(locations) {
    locationsContainer.replaceChildren();
    if (!locations.length) {
      locationsContainer.append(makeScheduleElement(
        "p",
        "admin-schedule-empty",
        "Data pantry Asrama Siti Aminah dan Asrama Uzbekistan belum tersedia di database.",
      ));
      return;
    }

    for (const location of locations) {
      const card = makeScheduleElement("article", "admin-schedule-location-card");
      const head = makeScheduleElement("div", "admin-schedule-location-card__head");
      const titleWrap = document.createElement("div");
      titleWrap.append(
        makeScheduleElement("span", "admin-schedule-location-card__kind", "PANTRY ASRAMA"),
        makeScheduleElement("h3", "", location.name),
      );
      const operation = makeScheduleElement(
        "span",
        `admin-schedule-operational${location.is_active ? "" : " is-closed"}`,
        location.is_active ? "Operasional" : "Tidak beroperasi",
      );
      head.append(titleWrap, operation);
      card.append(head);

      const meta = makeScheduleElement("div", "admin-schedule-location-meta");
      meta.append(
        makeScheduleElement("span", "", "Kompor aktif: "),
        makeScheduleElement("strong", "", String(location.active_stove_count)),
      );
      const capacityDescription = makeScheduleElement(
        "p",
        "admin-schedule-capacity",
        `Kapasitas maksimal ${location.simultaneous_group_capacity} kelompok memasak bersamaan pada lokasi ini.`,
      );
      card.append(meta, capacityDescription);

      if (location.active_stove_count === 0) {
        card.append(makeScheduleElement("p", "admin-schedule-no-stoves", "Tidak ada unit kompor aktif yang tercatat untuk lokasi ini."));
      }

      const tableWrap = makeScheduleElement("div", "admin-schedule-table-wrap");
      const table = makeScheduleElement("table", "admin-schedule-session-table");
      const caption = makeScheduleElement("caption", "", "Daftar sesi memasak pada lokasi ini");
      caption.className = "visually-hidden";
      table.append(caption);
      const thead = document.createElement("thead");
      const headerRow = document.createElement("tr");
      ["Sesi & Jam", "Terisi", "Sisa", "Status"].forEach((label) => {
        headerRow.append(makeScheduleElement("th", "", label));
      });
      thead.append(headerRow);
      const tbody = document.createElement("tbody");

      for (const session of location.sessions) {
        const row = document.createElement("tr");
        const sessionCell = document.createElement("td");
        sessionCell.append(
          makeScheduleElement("span", "admin-schedule-session-name", session.label),
          makeScheduleElement("span", "admin-schedule-session-time", `${session.start_time}–${session.end_time} WIB`),
        );
        const occupiedCell = makeScheduleElement("td", "admin-schedule-occupancy", `${session.occupied} / ${session.capacity}`);
        const remainingCell = makeScheduleElement("td", "", `${session.remaining} kelompok`);
        const statusCell = document.createElement("td");
        const [statusText, statusClass] = statusLabels[session.status] || statusLabels.full;
        statusCell.append(makeScheduleElement("span", `admin-schedule-status ${statusClass}`, statusText));
        row.append(sessionCell, occupiedCell, remainingCell, statusCell);
        tbody.append(row);
      }

      table.append(thead, tbody);
      tableWrap.append(table);
      card.append(tableWrap);
      locationsContainer.append(card);
    }
  }

  async function loadSchedule() {
    dateLabel.textContent = formatScheduleDate(selectedDate);
    locationsTitle.textContent = selectedDate === `${initialDateParts.year}-${initialDateParts.month}-${initialDateParts.day}`
      ? "Daftar Sesi Memasak Hari Ini"
      : "Daftar Sesi Memasak";
    message.hidden = true;
    locationsContainer.replaceChildren(makeScheduleElement("div", "admin-schedule-loading", "Memuat data lokasi dan jadwal..."));
    try {
      const response = await fetch(`/api/admin/schedule?date=${encodeURIComponent(selectedDate)}`, {
        credentials: "same-origin",
      });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (response.status === 403) {
        window.location.replace("/admin");
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Jadwal pantry tidak dapat dimuat.");
      renderSchedule(result.locations);
    } catch (error) {
      locationsContainer.replaceChildren();
      message.textContent = error.message || "Jadwal pantry tidak dapat dimuat.";
      message.hidden = false;
    }
  }

  async function loadScheduleAdmin() {
    try {
      const response = await fetch("/api/admin/profile", { credentials: "same-origin" });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (response.status === 403) {
        window.location.replace("/admin");
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Profil admin tidak dapat dimuat.");
      const name = result.profile.name || "Admin";
      const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      document.querySelectorAll("[data-schedule-admin-name]").forEach((element) => { element.textContent = name; });
      document.querySelectorAll("[data-schedule-initials]").forEach((element) => { element.textContent = initials; });
    } catch (error) {
      message.textContent = error.message || "Profil admin tidak dapat dimuat.";
      message.hidden = false;
    }
  }

  document.querySelector("#schedulePreviousDay")?.addEventListener("click", () => {
    const date = new Date(`${selectedDate}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    selectedDate = date.toISOString().slice(0, 10);
    loadSchedule();
  });
  document.querySelector("#scheduleNextDay")?.addEventListener("click", () => {
    const date = new Date(`${selectedDate}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    selectedDate = date.toISOString().slice(0, 10);
    loadSchedule();
  });

  loadSchedule();
  loadScheduleAdmin();
}

const adminBookingsPage = document.querySelector(".admin-bookings-page");
if (adminBookingsPage) {
  const rowsContainer = document.querySelector("#adminBookingsRows");
  const searchInput = document.querySelector("#bookingSearch");
  const statusFilter = document.querySelector("#bookingStatusFilter");
  const resultCount = document.querySelector("#bookingResultsCount");
  const pageIndicator = document.querySelector("#bookingPageIndicator");
  const previousPageButton = document.querySelector("#bookingPreviousPage");
  const nextPageButton = document.querySelector("#bookingNextPage");
  const message = document.querySelector("#adminBookingsMessage");
  const detailDialog = document.querySelector("#bookingDetailDialog");
  const rejectDialog = document.querySelector("#bookingRejectDialog");
  const rejectForm = document.querySelector("#bookingRejectForm");
  const rejectReasonInput = document.querySelector("#bookingRejectReason");
  const approveButton = document.querySelector("#approveBookingButton");
  const verifyKeyReturnLink = document.querySelector("#verifyKeyReturnLink");
  const rejectButton = document.querySelector("#rejectBookingButton");
  const actionMessage = document.querySelector("#bookingActionMessage");
  const statusLabels = {
    pending: "Menunggu Persetujuan",
    approved: "Disetujui",
    rejected: "Ditolak",
    cancelled: "Dibatalkan",
    awaiting_sop_review: "Menunggu Verifikasi SOP",
    sop_correction: "Perlu Perbaikan SOP",
    awaiting_key_return: "Menunggu Pengembalian Kunci",
    completed: "Selesai",
  };
  const listDateFormatter = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
  let currentPage = 1;
  let totalPages = 1;
  let currentBooking = null;
  let loadSequence = 0;
  let searchTimer;

  function showBookingsMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("is-error", isError);
    message.hidden = false;
  }

  function displayValue(value, fallback = "Belum tersedia") {
    if (value === null || value === undefined || String(value).trim() === "") return fallback;
    return String(value);
  }

  function formatListDate(value) {
    if (!value) return "Belum tersedia";
    const date = new Date(`${String(value).slice(0, 10)}T12:00:00+07:00`);
    return Number.isNaN(date.getTime()) ? "Belum tersedia" : listDateFormatter.format(date);
  }

  const sopReviewList = document.querySelector("#sopReviewList");
  const sopPendingCount = document.querySelector("#sopPendingCount");
  const sopIcons = {
    calendar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    users: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 20a4 4 0 0 0-8 0"/><circle cx="12" cy="9" r="3"/><path d="M21 20a3.5 3.5 0 0 0-3-3.4M3 20a3.5 3.5 0 0 1 3-3.4"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg>',
    cross: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>',
    checkCircle: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.3 2.4 2.4 4.8-5"/></svg>',
  };

  function makeSopMetaItem(iconMarkup, text) {
    const span = document.createElement("span");
    span.className = "admin-sop-meta__item";
    span.innerHTML = iconMarkup;
    span.append(document.createTextNode(text));
    return span;
  }

  function updateSopPendingBadge(count) {
    if (!sopPendingCount) return;
    sopPendingCount.textContent = `${count} Menunggu`;
    sopPendingCount.classList.toggle("is-empty", count === 0);
  }

  async function loadSopReviews() {
    if (!sopReviewList) return;
    try {
      const response = await fetch("/api/admin/sop-reviews", { credentials: "same-origin" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Pengajuan SOP tidak dapat dimuat");
      const reviews = Array.isArray(result.reviews) ? result.reviews : [];
      updateSopPendingBadge(reviews.length);
      if (!reviews.length) {
        sopReviewList.replaceChildren();
        const empty = document.createElement("p");
        empty.className = "admin-sop-empty";
        empty.innerHTML = sopIcons.checkCircle;
        empty.append(document.createTextNode("Tidak ada checklist yang menunggu verifikasi."));
        sopReviewList.append(empty);
        return;
      }
      sopReviewList.replaceChildren();
      for (const item of reviews) {
        const checks = Array.isArray(item.checklist_snapshot) ? item.checklist_snapshot : [];
        const doneCount = checks.filter((entry) => entry.completed).length;
        const card = document.createElement("article");
        card.className = "admin-sop-card";
        card.dataset.sopCard = String(item.id);

        const head = document.createElement("header");
        head.className = "admin-sop-card__head";
        const identity = document.createElement("div");
        identity.className = "admin-sop-card__identity";
        const titleRow = document.createElement("div");
        titleRow.className = "admin-sop-card__title-row";
        const code = document.createElement("span");
        code.className = "admin-sop-code";
        code.textContent = item.booking_code;
        const studentName = document.createElement("h3");
        studentName.className = "admin-sop-student";
        studentName.textContent = item.student_name || "Mahasiswa";
        titleRow.append(code, studentName);

        const meta = document.createElement("div");
        meta.className = "admin-sop-meta";
        const submittedText = item.submitted_at
          ? new Date(item.submitted_at).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })
          : "—";
        meta.append(
          makeSopMetaItem(sopIcons.pin, item.pantry_name || "Pantry"),
          makeSopMetaItem(sopIcons.calendar, formatListDate(item.booking_date)),
          makeSopMetaItem(sopIcons.clock, `${String(item.start_time).slice(0, 5)}–${String(item.end_time).slice(0, 5)} WIB`),
          makeSopMetaItem(sopIcons.users, item.group_name || "Kelompok"),
          makeSopMetaItem(sopIcons.checkCircle, `Dikirim ${submittedText}`),
        );
        identity.append(titleRow, meta);

        const pill = document.createElement("span");
        pill.className = "admin-sop-status-pill";
        pill.textContent = "Menunggu Verifikasi SOP";
        head.append(identity, pill);

        const checklistSection = document.createElement("div");
        checklistSection.className = "admin-sop-checklist";
        const checklistHead = document.createElement("div");
        checklistHead.className = "admin-sop-checklist__head";
        const checklistTitle = document.createElement("h4");
        checklistTitle.textContent = "Checklist Kebersihan Mahasiswa";
        const progress = document.createElement("span");
        progress.className = `admin-sop-progress${doneCount === checks.length && checks.length ? "" : " is-partial"}`;
        progress.textContent = `${doneCount}/${checks.length} Selesai`;
        checklistHead.append(checklistTitle, progress);

        const list = document.createElement("ul");
        list.className = "admin-sop-items";
        for (const checkItem of checks) {
          const li = document.createElement("li");
          li.className = `admin-sop-item${checkItem.completed ? "" : " is-incomplete"}`;
          const icon = document.createElement("span");
          icon.className = "admin-sop-item__icon";
          icon.innerHTML = checkItem.completed ? sopIcons.check : sopIcons.cross;
          const label = document.createElement("span");
          label.textContent = checkItem.title;
          li.append(icon, label);
          list.append(li);
        }
        checklistSection.append(checklistHead, list);

        const review = document.createElement("div");
        review.className = "admin-sop-review";
        const noteWrap = document.createElement("div");
        noteWrap.className = "admin-sop-note-field";
        const noteId = `sopNote-${item.id}`;
        const noteLabel = document.createElement("label");
        noteLabel.htmlFor = noteId;
        noteLabel.textContent = "Catatan Pemeriksaan ";
        const noteOpt = document.createElement("span");
        noteOpt.textContent = "(Opsional)";
        noteLabel.append(noteOpt);
        const note = document.createElement("textarea");
        note.id = noteId;
        note.dataset.sopNote = String(item.id);
        note.maxLength = 500;
        note.rows = 3;
        note.placeholder = "Tambahkan catatan hasil pemeriksaan pantry jika diperlukan (maks. 500 karakter)";
        noteWrap.append(noteLabel, note);

        const actions = document.createElement("div");
        actions.className = "admin-sop-actions";
        const inspected = document.createElement("label");
        inspected.className = "admin-sop-confirm";
        const check = document.createElement("input");
        check.type = "checkbox";
        check.dataset.sopInspected = String(item.id);
        inspected.append(check, document.createTextNode("Saya sudah memeriksa kondisi pantry secara langsung"));

        const approve = document.createElement("button");
        approve.type = "button";
        approve.className = "admin-sop-approve-btn";
        approve.disabled = true;
        approve.dataset.sopDecision = "approved";
        approve.dataset.bookingId = String(item.id);
        approve.innerHTML = sopIcons.check;
        approve.append(document.createTextNode("SOP Disetujui"));

        actions.append(inspected, approve);
        review.append(noteWrap, actions);
        card.append(head, checklistSection, review);
        sopReviewList.append(card);
      }
    } catch (error) {
      updateSopPendingBadge(0);
      sopReviewList.replaceChildren();
      const err = document.createElement("p");
      err.className = "admin-sop-empty is-error";
      err.textContent = error.message;
      sopReviewList.append(err);
    }
  }

  document.querySelector("#refreshSopReviews")?.addEventListener("click", loadSopReviews);
  sopReviewList?.addEventListener("change", (event) => {
    const checkbox = event.target.closest("[data-sop-inspected]");
    if (!checkbox) return;
    const card = checkbox.closest("[data-sop-card]");
    const label = checkbox.closest(".admin-sop-confirm");
    const approveButton = card?.querySelector(`[data-sop-decision="approved"][data-booking-id="${checkbox.dataset.sopInspected}"]`);
    if (label) label.classList.toggle("is-checked", checkbox.checked);
    if (approveButton) approveButton.disabled = !checkbox.checked;
  });
  sopReviewList?.addEventListener("click", async (event) => {
    const button = event.target.closest('[data-sop-decision="approved"]');
    if (!button) return;
    const card = button.closest("[data-sop-card]");
    const bookingId = button.dataset.bookingId;
    const checkbox = card?.querySelector(`[data-sop-inspected="${bookingId}"]`);
    const inspectionConfirmed = Boolean(checkbox?.checked);
    const note = card?.querySelector(`[data-sop-note="${bookingId}"]`)?.value.trim() || "";
    if (!inspectionConfirmed) {
      showBookingsMessage("Centang konfirmasi pemeriksaan kondisi pantry secara langsung terlebih dahulu.", true);
      return;
    }
    button.disabled = true;
    try {
      const response = await fetch(`/api/admin/bookings/${bookingId}/sop-review`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "approved", inspectionConfirmed, note }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Persetujuan SOP gagal disimpan");
      showBookingsMessage("SOP disetujui dan status pemesanan mahasiswa telah diperbarui.");
      await loadSopReviews();
      await loadBookings();
    } catch (error) {
      showBookingsMessage(error.message, true);
      if (checkbox?.checked) button.disabled = false;
    }
  });

  function formatBookingTime(value) {
    if (typeof value !== "string" || !/^\d{2}:\d{2}/.test(value)) return "—";
    return value.slice(0, 5);
  }

  function makeBookingCell(label, className = "") {
    const cell = document.createElement("td");
    cell.dataset.label = label;
    if (className) cell.className = className;
    return cell;
  }

  function setText(element, value, fallback) {
    if (element) element.textContent = displayValue(value, fallback);
  }

  function renderBookingRows(bookings, total) {
    rowsContainer.replaceChildren();
    if (!bookings.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.className = "admin-bookings-empty";
      cell.colSpan = 7;
      cell.textContent = total === 0
        ? "Belum ada pemesanan yang sesuai dengan pencarian atau filter ini."
        : "Tidak ada data pada halaman ini.";
      row.append(cell);
      rowsContainer.append(row);
      return;
    }

    for (const booking of bookings) {
      const row = document.createElement("tr");

      const codeCell = makeBookingCell("Kode Pemesanan", "admin-bookings-code-cell");
      const code = document.createElement("strong");
      code.textContent = displayValue(booking.booking_code);
      codeCell.append(code);

      const studentCell = makeBookingCell("Nama Mahasiswi & NIM", "admin-bookings-student-cell");
      const studentName = document.createElement("strong");
      studentName.textContent = displayValue(booking.student_name);
      const nimAndSemester = document.createElement("small");
      nimAndSemester.textContent = `NIM: ${displayValue(booking.nim)} · Semester ${displayValue(booking.semester)}`;
      studentCell.append(studentName, nimAndSemester);

      const locationCell = makeBookingCell("Lokasi Pantry");
      locationCell.textContent = displayValue(booking.pantry_name);

      const dateCell = makeBookingCell("Tanggal");
      dateCell.textContent = formatListDate(booking.booking_date);

      const sessionCell = makeBookingCell("Sesi Memasak", "admin-bookings-session-cell");
      const sessionName = document.createElement("strong");
      sessionName.textContent = displayValue(booking.session_label);
      const sessionTime = document.createElement("small");
      sessionTime.textContent = `${formatBookingTime(booking.start_time)}–${formatBookingTime(booking.end_time)} WIB`;
      sessionCell.append(sessionName, sessionTime);

      const statusCell = makeBookingCell("Status");
      const badge = document.createElement("span");
      badge.className = `admin-booking-status is-${booking.status}`;
      badge.textContent = statusLabels[booking.status] || "Status tidak diketahui";
      statusCell.append(badge);

      const actionCell = makeBookingCell("Aksi", "admin-bookings-action-cell");
      const actionsWrap = document.createElement("div");
      actionsWrap.className = "admin-bookings-actions";
      if (booking.status === "awaiting_key_return") {
        const keyLink = document.createElement("a");
        keyLink.className = "admin-bookings-key-link";
        keyLink.href = booking.booking_code
          ? `/admin/keys?search=${encodeURIComponent(booking.booking_code)}`
          : "/admin/keys";
        keyLink.textContent = "Verifikasi Kunci";
        actionsWrap.append(keyLink);
      }
      const detailButton = document.createElement("button");
      detailButton.type = "button";
      detailButton.className = "admin-bookings-detail-button";
      detailButton.dataset.bookingId = booking.id;
      detailButton.textContent = "Lihat Detail";
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "admin-bookings-delete-button";
      deleteButton.dataset.deleteBookingId = booking.id;
      deleteButton.dataset.bookingCode = booking.booking_code || "";
      deleteButton.dataset.studentName = booking.student_name || "Mahasiswa";
      deleteButton.textContent = "Hapus";
      actionsWrap.append(detailButton, deleteButton);
      actionCell.append(actionsWrap);

      row.append(codeCell, studentCell, locationCell, dateCell, sessionCell, statusCell, actionCell);
      rowsContainer.append(row);
    }
  }

  async function loadBookings() {
    const sequence = ++loadSequence;
    rowsContainer.replaceChildren();
    const loadingRow = document.createElement("tr");
    const loadingCell = document.createElement("td");
    loadingCell.className = "admin-bookings-loading";
    loadingCell.colSpan = 7;
    loadingCell.textContent = "Memuat pemesanan...";
    loadingRow.append(loadingCell);
    rowsContainer.append(loadingRow);

    const params = new URLSearchParams({
      search: searchInput.value.trim(),
      status: statusFilter.value,
      page: String(currentPage),
      pageSize: "10",
    });
    try {
      const response = await fetch(`/api/admin/bookings?${params}`, { credentials: "same-origin" });
      if (sequence !== loadSequence) return;
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (response.status === 403) {
        window.location.replace("/admin");
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Daftar pemesanan tidak dapat dimuat.");
      const bookings = Array.isArray(result.bookings) ? result.bookings : [];
      const total = Number(result.total) || 0;
      totalPages = Number(result.totalPages) || 0;
      currentPage = Number(result.page) || 1;
      document.querySelector("#pendingBookingCount").textContent = String(result.summary?.pending ?? 0);
      document.querySelector("#approvedBookingCount").textContent = String(result.summary?.approved ?? 0);
      renderBookingRows(bookings, total);
      const firstItem = total ? (currentPage - 1) * Number(result.pageSize) + 1 : 0;
      const lastItem = Math.min(currentPage * Number(result.pageSize), total);
      resultCount.textContent = total
        ? `Menampilkan ${firstItem}–${lastItem} dari ${total} pemesanan`
        : "Tidak ada pemesanan yang sesuai.";
      pageIndicator.textContent = `${currentPage} / ${Math.max(totalPages, 1)}`;
      previousPageButton.disabled = currentPage <= 1;
      nextPageButton.disabled = currentPage >= totalPages || totalPages === 0;
    } catch (error) {
      if (sequence !== loadSequence) return;
      rowsContainer.replaceChildren();
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.className = "admin-bookings-empty is-error";
      cell.colSpan = 7;
      cell.textContent = "Data pemesanan gagal dimuat. Coba muat ulang.";
      row.append(cell);
      rowsContainer.append(row);
      resultCount.textContent = "Data tidak tersedia";
      showBookingsMessage(error.message || "Daftar pemesanan tidak dapat dimuat.", true);
    }
  }

  function renderStatusHistory(history) {
    const container = document.querySelector("#bookingStatusHistory");
    container.replaceChildren();
    if (!Array.isArray(history) || history.length === 0) {
      const empty = document.createElement("li");
      empty.className = "admin-booking-history__empty";
      empty.textContent = "Riwayat status belum tersedia.";
      container.append(empty);
      return;
    }
    for (const entry of history) {
      const item = document.createElement("li");
      const title = document.createElement("strong");
      const oldStatus = entry.old_status ? statusLabels[entry.old_status] || entry.old_status : "Pemesanan dibuat";
      const newStatus = statusLabels[entry.new_status] || displayValue(entry.new_status);
      title.textContent = `${oldStatus} → ${newStatus}`;
      const metadata = document.createElement("small");
      const date = entry.created_at ? new Date(entry.created_at) : null;
      const dateText = date && !Number.isNaN(date.getTime())
        ? new Intl.DateTimeFormat("id-ID", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Jakarta",
        }).format(date)
        : "Waktu tidak tersedia";
      metadata.textContent = `${dateText} · ${displayValue(entry.changed_by_name, "Sistem")}`;
      item.append(title, metadata);
      if (entry.note) {
        const note = document.createElement("p");
        note.textContent = entry.note;
        item.append(note);
      }
      container.append(item);
    }
  }

  async function openBookingDetail(bookingId) {
    message.hidden = true;
    actionMessage.hidden = true;
    try {
      const response = await fetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, {
        credentials: "same-origin",
      });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (response.status === 403) {
        window.location.replace("/admin");
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Detail pemesanan tidak dapat dimuat.");
      const booking = result.booking;
      currentBooking = booking;
      document.querySelector("#bookingDetailTitle").textContent = `Detail Pemesanan ${displayValue(booking.booking_code)}`;
      const detailStatus = document.querySelector("#bookingDetailStatus");
      detailStatus.replaceChildren();
      const badge = document.createElement("span");
      badge.className = `admin-booking-status is-${booking.status}`;
      badge.textContent = statusLabels[booking.status] || "Status tidak diketahui";
      detailStatus.append(badge);

      const detailValues = {
        student_name: booking.student_name,
        nim: booking.nim,
        program_study: booking.program_study,
        semester: booking.semester,
        dormitory_name: booking.dormitory_name,
        room_number: booking.room_number,
        group_name: booking.group_name,
        group_member_count: booking.group_member_count == null ? null : `${booking.group_member_count} orang`,
        pantry_name: booking.pantry_name,
        pantry_address: booking.pantry_address,
        stove_name: booking.stove_name
          ? `${booking.stove_name}${booking.stove_number ? ` · Kompor ${booking.stove_number}` : ""}`
          : null,
        booking_date: formatListDate(booking.booking_date),
        session_label: booking.session_label,
        time_range: `${formatBookingTime(booking.start_time)}–${formatBookingTime(booking.end_time)} WIB`,
      };
      document.querySelectorAll("[data-booking-detail]").forEach((element) => {
        const key = element.dataset.bookingDetail;
        setText(element, detailValues[key], "Belum tersedia");
      });
      const purpose = document.querySelector('[data-booking-detail="purpose"]');
      setText(purpose, booking.purpose, "Tidak ada catatan mahasiswa yang tersimpan.");
      const rejectionNote = document.querySelector("[data-booking-rejection]");
      if (booking.admin_note) {
        rejectionNote.textContent = `Catatan Admin: ${booking.admin_note}`;
        rejectionNote.hidden = false;
      } else {
        rejectionNote.textContent = "";
        rejectionNote.hidden = true;
      }
      renderStatusHistory(booking.status_history);
      const canReview = booking.status === "pending";
      approveButton.hidden = !canReview;
      rejectButton.hidden = !canReview;
      if (verifyKeyReturnLink) {
        const awaitingReturn = booking.status === "awaiting_key_return";
        verifyKeyReturnLink.hidden = !awaitingReturn;
        verifyKeyReturnLink.href = awaitingReturn && booking.booking_code
          ? `/admin/keys?search=${encodeURIComponent(booking.booking_code)}`
          : "/admin/keys";
      }
      detailDialog.showModal();
    } catch (error) {
      showBookingsMessage(error.message || "Detail pemesanan tidak dapat dimuat.", true);
    }
  }

  async function submitBookingDecision(status, reason = "") {
    if (!currentBooking) return;
    actionMessage.hidden = true;
    const actionButtons = [approveButton, rejectButton];
    actionButtons.forEach((button) => { button.disabled = true; });
    try {
      const response = await fetch(`/api/admin/bookings/${encodeURIComponent(currentBooking.id)}/status`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, reason }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Status pemesanan gagal diperbarui.");
      detailDialog.close();
      if (rejectDialog.open) rejectDialog.close();
      showBookingsMessage(status === "approved"
        ? "Pemesanan berhasil disetujui."
        : "Pemesanan berhasil ditolak.");
      await loadBookings();
    } catch (error) {
      if (rejectDialog.open) rejectDialog.close();
      actionMessage.textContent = error.message || "Status pemesanan gagal diperbarui.";
      actionMessage.hidden = false;
    } finally {
      actionButtons.forEach((button) => { button.disabled = false; });
    }
  }

  async function deleteAdminBooking(bookingId, bookingCode, studentName) {
    const confirmed = await showConfirmModal({
      title: "Hapus Pemesanan?",
      message: "Apakah Anda yakin ingin menghapus data ini? Data yang sudah dihapus tidak dapat dikembalikan.",
      detail: `${bookingCode || `#${bookingId}`} · ${studentName || "Mahasiswa"}`,
      confirmText: "Ya, Hapus",
      cancelText: "Batal",
      danger: true,
    });
    if (!confirmed) return;
    try {
      const response = await fetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const result = await readJsonSafe(response, "Pemesanan gagal dihapus.");
      if (!response.ok) throw new Error(result.error || "Pemesanan gagal dihapus.");
      if (detailDialog.open) detailDialog.close();
      showBookingsMessage(`Pemesanan ${bookingCode || result.bookingCode || ""} berhasil dihapus.`);
      await Promise.all([loadBookings(), loadSopReviews()]);
    } catch (error) {
      if (detailDialog.open) {
        actionMessage.textContent = error.message;
        actionMessage.hidden = false;
      } else {
        showBookingsMessage(error.message, true);
      }
    }
  }

  document.querySelector("#deleteBookingButton")?.addEventListener("click", () => {
    if (!currentBooking) return;
    deleteAdminBooking(currentBooking.id, currentBooking.booking_code, currentBooking.student_name);
  });

  rowsContainer.addEventListener("click", (event) => {
    const deleteBtn = event.target.closest("[data-delete-booking-id]");
    if (deleteBtn) {
      deleteAdminBooking(deleteBtn.dataset.deleteBookingId, deleteBtn.dataset.bookingCode, deleteBtn.dataset.studentName);
      return;
    }
    const button = event.target.closest("[data-booking-id]");
    if (button) openBookingDetail(button.dataset.bookingId);
  });
  searchInput.addEventListener("input", () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      currentPage = 1;
      loadBookings();
    }, 250);
  });
  statusFilter.addEventListener("change", () => {
    currentPage = 1;
    loadBookings();
  });
  document.querySelector("#refreshBookings").addEventListener("click", loadBookings);
  previousPageButton.addEventListener("click", () => {
    if (currentPage <= 1) return;
    currentPage -= 1;
    loadBookings();
  });
  nextPageButton.addEventListener("click", () => {
    if (currentPage >= totalPages) return;
    currentPage += 1;
    loadBookings();
  });
  document.querySelectorAll("[data-close-booking-detail]").forEach((button) => {
    button.addEventListener("click", () => detailDialog.close());
  });
  detailDialog.addEventListener("close", () => { currentBooking = null; });
  approveButton.addEventListener("click", () => {
    if (!currentBooking || !window.confirm(`Setujui pemesanan ${currentBooking.booking_code}?`)) return;
    submitBookingDecision("approved");
  });
  rejectButton.addEventListener("click", () => {
    rejectReasonInput.value = "";
    rejectDialog.showModal();
    rejectReasonInput.focus();
  });
  document.querySelectorAll("[data-close-booking-reject]").forEach((button) => {
    button.addEventListener("click", () => rejectDialog.close());
  });
  rejectForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const reason = rejectReasonInput.value.trim();
    if (reason.length < 5 || reason.length > 500) {
      rejectReasonInput.setCustomValidity("Alasan harus terdiri dari 5 sampai 500 karakter.");
      rejectReasonInput.reportValidity();
      return;
    }
    rejectReasonInput.setCustomValidity("");
    if (!window.confirm(`Tolak pemesanan ${currentBooking?.booking_code || ""} dengan alasan tersebut?`)) return;
    submitBookingDecision("rejected", reason);
  });
  rejectReasonInput.addEventListener("input", () => rejectReasonInput.setCustomValidity(""));

  async function loadAdminIdentity() {
    try {
      const response = await fetch("/api/admin/profile", { credentials: "same-origin" });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (response.status === 403) {
        window.location.replace("/admin");
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Identitas admin tidak dapat dimuat.");
      const name = result.profile.name || "Admin";
      const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      document.querySelectorAll("[data-bookings-admin-name]").forEach((element) => { element.textContent = name; });
      document.querySelectorAll("[data-bookings-initials]").forEach((element) => { element.textContent = initials; });
    } catch (error) {
      showBookingsMessage(error.message || "Identitas admin tidak dapat dimuat.", true);
    }
  }

  loadBookings();
  loadSopReviews();
  loadAdminIdentity();
}

const adminFinancePage = document.querySelector(".admin-finance-page");
if (adminFinancePage) {
  const rowsContainer = document.querySelector("#financeTransactionRows");
  const message = document.querySelector("#financeMessage");
  const filterDialog = document.querySelector("#financeFilterDialog");
  const filterForm = document.querySelector("#financeFilterForm");
  const periodSelect = document.querySelector("#financePeriodSelect");
  const dateRange = document.querySelector("#financeDateRange");
  const dateFromInput = document.querySelector("#financeDateFrom");
  const dateToInput = document.querySelector("#financeDateTo");
  const transactionDialog = document.querySelector("#financeTransactionDialog");
  const transactionForm = document.querySelector("#financeTransactionForm");
  const transactionType = document.querySelector("#financeTransactionType");
  const transactionCategory = document.querySelector("#financeTransactionCategory");
  const transactionLocation = document.querySelector("#financeTransactionLocation");
  const transactionError = document.querySelector("#financeTransactionError");
  const confirmDialog = document.querySelector("#financeConfirmDialog");
  const confirmButton = document.querySelector("#confirmFinanceTransaction");
  const pageIndicator = document.querySelector("#financePageIndicator");
  const previousPageButton = document.querySelector("#financePreviousPage");
  const nextPageButton = document.querySelector("#financeNextPage");
  const currencyFormatter = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 2,
  });
  const transactionTypeLabels = { donation: "Pemasukan", expense: "Pengeluaran" };
  let selectedPeriod = { period: "month" };
  let currentPage = 1;
  let totalPages = 1;
  let financeData = null;
  let pendingTransaction = null;
  let loadSequence = 0;

  function showFinanceMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("is-error", isError);
    message.hidden = false;
  }

  function makeFinanceElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function formatFinanceAmount(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? currencyFormatter.format(amount) : "Tidak tersedia";
  }

  function parseFinanceDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T12:00:00+07:00`);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatFinanceDate(value, options = {}) {
    const date = parseFinanceDate(String(value || "").slice(0, 10));
    if (!date) return "Tanggal tidak tersedia";
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
      ...options,
    }).format(date);
  }

  function financePeriodLabel(period) {
    if (period.period === "today") return "Hari Ini";
    if (period.period === "week") return "Minggu Ini";
    if (period.period === "month") return "Bulan Ini";
    return "Periode Terpilih";
  }

  function updateFinanceSummary(data) {
    const label = financePeriodLabel(data.period);
    document.querySelector("#financeCashBalance").textContent = formatFinanceAmount(data.summary.cash_balance);
    document.querySelector("#financePeriodDonations").textContent = formatFinanceAmount(data.summary.period_donations);
    document.querySelector("#financePeriodExpenses").textContent = formatFinanceAmount(data.summary.period_expenses);
    document.querySelector("#financeDonationLabel").textContent = data.period.period === "week"
      ? "Infaq Terkumpul Minggu Ini"
      : `Infaq pada ${label}`;
    document.querySelector("#financeExpenseLabel").textContent = data.period.period === "month"
      ? "Total Pengeluaran Bulan Ini"
      : `Pengeluaran pada ${label}`;
    document.querySelector("#financePeriodCaption").textContent = `Pemasukan sukarela · ${label}`;
    document.querySelector("#financePeriodText").textContent = `${formatFinanceDate(data.period.from)} – ${formatFinanceDate(data.period.to)} · Zona waktu Asia/Jakarta`;
  }

  function renderFinanceTransactions(transactions, total) {
    rowsContainer.replaceChildren();
    if (!transactions.length) {
      const row = document.createElement("tr");
      const cell = makeFinanceElement(
        "td",
        "admin-finance-empty",
        total === 0 ? "Belum ada transaksi yang tercatat pada periode ini." : "Tidak ada data pada halaman ini.",
      );
      cell.colSpan = 4;
      row.append(cell);
      rowsContainer.append(row);
      return;
    }

    for (const transaction of transactions) {
      const row = document.createElement("tr");
      const dateCell = makeFinanceElement("td", "", formatFinanceDate(transaction.transaction_date));
      dateCell.dataset.label = "Tanggal";

      const typeCell = makeFinanceElement("td", "admin-finance-type-cell");
      typeCell.dataset.label = "Jenis Transaksi";
      const badge = makeFinanceElement(
        "span",
        `admin-finance-type-badge is-${transaction.transaction_type}`,
        transaction.category || transactionTypeLabels[transaction.transaction_type] || "Transaksi",
      );
      const typeCaption = makeFinanceElement(
        "small",
        "",
        transactionTypeLabels[transaction.transaction_type] || "Jenis tidak diketahui",
      );
      typeCell.append(badge, typeCaption);

      const descriptionCell = makeFinanceElement("td", "admin-finance-description-cell");
      descriptionCell.dataset.label = "Keterangan";
      descriptionCell.append(
        makeFinanceElement("strong", "", transaction.description || "Keterangan belum diisi"),
        makeFinanceElement("small", "", transaction.pantry_name || "Lokasi pantry tidak dicatat"),
      );

      const amountValue = Number(transaction.amount);
      const amountText = formatFinanceAmount(transaction.amount);
      const isIncome = transaction.transaction_type === "donation";
      const amountCell = makeFinanceElement(
        "td",
        `admin-finance-amount ${isIncome ? "is-income" : "is-expense"}`,
        `${isIncome ? "+" : "−"} ${amountText}`,
      );
      amountCell.dataset.label = "Jumlah";
      if (!Number.isFinite(amountValue)) amountCell.textContent = "Jumlah tidak tersedia";

      row.append(dateCell, typeCell, descriptionCell, amountCell);
      rowsContainer.append(row);
    }
  }

  async function handleFinanceAuthFailure(response) {
    if (response.status === 401) {
      window.location.replace("/");
      return true;
    }
    if (response.status === 403) {
      window.location.replace("/admin");
      return true;
    }
    return false;
  }

  function financeQuery(page = currentPage) {
    const params = new URLSearchParams({ period: selectedPeriod.period, page: String(page) });
    if (selectedPeriod.period === "custom") {
      params.set("from", selectedPeriod.from);
      params.set("to", selectedPeriod.to);
    }
    return params;
  }

  async function loadFinance() {
    const sequence = ++loadSequence;
    const loadingRow = document.createElement("tr");
    const loadingCell = makeFinanceElement("td", "admin-finance-loading", "Memuat transaksi...");
    loadingCell.colSpan = 4;
    loadingRow.append(loadingCell);
    rowsContainer.replaceChildren(loadingRow);
    message.hidden = true;
    try {
      const response = await fetch(`/api/admin/finance?${financeQuery()}`, { credentials: "same-origin" });
      if (sequence !== loadSequence) return false;
      if (await handleFinanceAuthFailure(response)) return false;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Data keuangan tidak dapat dimuat.");
      financeData = result;
      currentPage = Number(result.page) || 1;
      totalPages = Number(result.totalPages) || 0;
      updateFinanceSummary(result);
      renderFinanceTransactions(result.transactions || [], Number(result.total) || 0);
      const total = Number(result.total) || 0;
      const firstItem = total ? (currentPage - 1) * Number(result.pageSize) + 1 : 0;
      const lastItem = Math.min(currentPage * Number(result.pageSize), total);
      document.querySelector("#financeResultsCount").textContent = total
        ? `Menampilkan ${firstItem}–${lastItem} dari ${total} transaksi`
        : "Belum ada transaksi pada periode ini.";
      pageIndicator.textContent = `${currentPage} / ${Math.max(totalPages, 1)}`;
      previousPageButton.disabled = currentPage <= 1;
      nextPageButton.disabled = totalPages === 0 || currentPage >= totalPages;
      populateFinanceLocations(result.locations || []);
      if (transactionForm.elements.transaction_date && !transactionForm.elements.transaction_date.value) {
        transactionForm.elements.transaction_date.value = result.today;
        transactionForm.elements.transaction_date.max = result.today;
      }
      return true;
    } catch (error) {
      if (sequence !== loadSequence) return false;
      rowsContainer.replaceChildren();
      const row = document.createElement("tr");
      const cell = makeFinanceElement("td", "admin-finance-empty is-error", "Data keuangan gagal dimuat. Coba muat ulang.");
      cell.colSpan = 4;
      row.append(cell);
      rowsContainer.append(row);
      document.querySelector("#financeResultsCount").textContent = "Data tidak tersedia";
      showFinanceMessage(error.message || "Data keuangan tidak dapat dimuat.", true);
      return false;
    }
  }

  function populateFinanceLocations(locations) {
    const selected = transactionLocation.value;
    transactionLocation.replaceChildren(makeFinanceElement("option", "", "Tidak ditentukan"));
    transactionLocation.options[0].value = "";
    for (const location of locations) {
      const option = makeFinanceElement("option", "", location.name);
      option.value = String(location.id);
      transactionLocation.append(option);
    }
    if (locations.some((location) => String(location.id) === selected)) transactionLocation.value = selected;
  }

  function populateFinanceCategories() {
    const categories = financeData?.categories?.[transactionType.value] || [];
    transactionCategory.replaceChildren();
    for (const category of categories) {
      transactionCategory.append(makeFinanceElement("option", "", category));
    }
  }

  function updateFinanceDateRangeControls() {
    const custom = periodSelect.value === "custom";
    dateRange.hidden = !custom;
    dateFromInput.required = custom;
    dateToInput.required = custom;
  }

  function currentJakartaDate() {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${values.year}-${values.month}-${values.day}`;
  }

  document.querySelector("#openFinanceFilter").addEventListener("click", () => {
    periodSelect.value = selectedPeriod.period;
    if (selectedPeriod.period === "custom") {
      dateFromInput.value = selectedPeriod.from;
      dateToInput.value = selectedPeriod.to;
    }
    updateFinanceDateRangeControls();
    filterDialog.showModal();
  });
  periodSelect.addEventListener("change", updateFinanceDateRangeControls);
  filterForm.addEventListener("submit", (event) => {
    event.preventDefault();
    selectedPeriod = { period: periodSelect.value };
    if (selectedPeriod.period === "custom") {
      selectedPeriod.from = dateFromInput.value;
      selectedPeriod.to = dateToInput.value;
    }
    currentPage = 1;
    filterDialog.close();
    loadFinance();
  });
  document.querySelectorAll("[data-close-finance-filter]").forEach((button) => {
    button.addEventListener("click", () => filterDialog.close());
  });

  document.querySelector("#openFinanceTransaction").addEventListener("click", () => {
    transactionForm.reset();
    transactionError.hidden = true;
    transactionForm.elements.transaction_date.value = financeData?.today || currentJakartaDate();
    transactionForm.elements.transaction_date.max = financeData?.today || currentJakartaDate();
    populateFinanceCategories();
    transactionDialog.showModal();
  });
  transactionType.addEventListener("change", populateFinanceCategories);
  document.querySelectorAll("[data-close-finance-transaction]").forEach((button) => {
    button.addEventListener("click", () => transactionDialog.close());
  });
  transactionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!transactionForm.reportValidity()) return;
    const formData = new FormData(transactionForm);
    pendingTransaction = Object.fromEntries(formData.entries());
    const amount = formatFinanceAmount(pendingTransaction.amount);
    const typeLabel = transactionTypeLabels[pendingTransaction.transaction_type];
    document.querySelector("#financeConfirmSummary").textContent =
      `${typeLabel} · ${pendingTransaction.category} · ${amount} · ${formatFinanceDate(pendingTransaction.transaction_date)}. ${pendingTransaction.description.trim()}`;
    transactionError.hidden = true;
    confirmDialog.showModal();
  });
  document.querySelectorAll("[data-close-finance-confirm]").forEach((button) => {
    button.addEventListener("click", () => confirmDialog.close());
  });
  confirmDialog.addEventListener("close", () => {
    pendingTransaction = null;
  });

  confirmButton.addEventListener("click", async () => {
    if (!pendingTransaction) return;
    confirmButton.disabled = true;
    transactionForm.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    try {
      const response = await fetch("/api/admin/finance/transactions", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...pendingTransaction,
          pantry_location_id: pendingTransaction.pantry_location_id || null,
        }),
      });
      if (await handleFinanceAuthFailure(response)) return;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Transaksi tidak dapat disimpan.");
      confirmDialog.close();
      transactionDialog.close();
      transactionForm.reset();
      pendingTransaction = null;
      currentPage = 1;
      if (await loadFinance()) {
        showFinanceMessage("Transaksi berhasil dicatat dan aktivitasnya masuk ke log audit.");
      }
    } catch (error) {
      confirmDialog.close();
      transactionError.textContent = error.message || "Transaksi tidak dapat disimpan.";
      transactionError.hidden = false;
    } finally {
      confirmButton.disabled = false;
      transactionForm.querySelectorAll("button").forEach((button) => { button.disabled = false; });
    }
  });

  document.querySelector("#downloadFinanceReport").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const response = await fetch(`/api/admin/finance/export.csv?${financeQuery(1)}`, { credentials: "same-origin" });
      if (await handleFinanceAuthFailure(response)) return;
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Rekap tidak dapat diunduh.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rekap-keuangan-pantry-${financeData.period.from}-${financeData.period.to}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showFinanceMessage("Rekap periode terpilih berhasil diunduh.");
    } catch (error) {
      showFinanceMessage(error.message || "Rekap tidak dapat diunduh.", true);
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector("#refreshFinance").addEventListener("click", loadFinance);
  previousPageButton.addEventListener("click", () => {
    if (currentPage <= 1) return;
    currentPage -= 1;
    loadFinance();
  });
  nextPageButton.addEventListener("click", () => {
    if (currentPage >= totalPages) return;
    currentPage += 1;
    loadFinance();
  });

  async function loadFinanceAdminIdentity() {
    try {
      const response = await fetch("/api/admin/profile", { credentials: "same-origin" });
      if (await handleFinanceAuthFailure(response)) return;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Identitas admin tidak dapat dimuat.");
      const name = result.profile.name || "Admin";
      const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      document.querySelectorAll("[data-finance-admin-name]").forEach((element) => { element.textContent = name; });
      document.querySelectorAll("[data-finance-initials]").forEach((element) => { element.textContent = initials; });
    } catch (error) {
      showFinanceMessage(error.message || "Identitas admin tidak dapat dimuat.", true);
    }
  }

  loadFinance();
  loadFinanceAdminIdentity();
}

const adminReportsPage = document.querySelector(".admin-reports-page");
if (adminReportsPage) {
  const reportMessage = document.querySelector("#adminReportMessage");
  const periodForm = document.querySelector("#adminReportPeriodForm");
  const periodSelect = document.querySelector("#adminReportPeriod");
  const dateRange = document.querySelector("#adminReportDateRange");
  const fromInput = document.querySelector("#adminReportFrom");
  const toInput = document.querySelector("#adminReportTo");
  const downloadButton = document.querySelector("#downloadAdminReport");
  const currencyFormatter = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 2,
  });
  let selectedPeriod = { period: "month" };
  let reportData = null;
  let requestSequence = 0;
  downloadButton.disabled = true;

  function reportElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function reportMoney(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? currencyFormatter.format(amount) : "Tidak tersedia";
  }

  function reportDate(value, options = {}) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return "Tanggal tidak tersedia";
    }
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
      ...options,
    }).format(new Date(`${value}T12:00:00+07:00`));
  }

  function reportTimestamp(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "Waktu tidak tersedia"
      : new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      }).format(date);
  }

  function showReportMessage(text, isError = false) {
    reportMessage.textContent = text;
    reportMessage.classList.toggle("is-error", isError);
    reportMessage.hidden = false;
  }

  function clearReportDisplay(message) {
    document.querySelector("#reportTotalReservations").textContent = "—";
    document.querySelector("#reportSopCompleted").textContent = "—";
    document.querySelector("#reportCancelled").textContent = "—";
    document.querySelector("#reportScheduled").textContent = "—";
    document.querySelector("#reportIncome").textContent = "—";
    document.querySelector("#reportExpenses").textContent = "—";
    document.querySelector("#reportClosingBalance").textContent = "—";
    document.querySelector("#reportGeneratedAt").textContent = "—";
    document.querySelector("#reportSopNote").textContent = message;
    document.querySelector("#reportExcludedNote").textContent = "";
    document.querySelector("#reportLocationDistribution").replaceChildren(
      reportElement("p", "admin-reports-loading", message),
    );
    document.querySelector("#reportLocationTotal").replaceChildren();
    document.querySelector("#reportExpenseAllocation").replaceChildren(
      reportElement("p", "admin-reports-loading", message),
    );
  }

  async function handleReportAuthFailure(response) {
    if (response.status === 401) {
      window.location.replace("/");
      return true;
    }
    if (response.status === 403) {
      window.location.replace("/admin");
      return true;
    }
    return false;
  }

  function reportQuery() {
    const params = new URLSearchParams({ period: selectedPeriod.period });
    if (selectedPeriod.period === "custom") {
      params.set("from", selectedPeriod.from);
      params.set("to", selectedPeriod.to);
    }
    return params;
  }

  function renderLocationDistribution(usage) {
    const container = document.querySelector("#reportLocationDistribution");
    const stackedBar = document.querySelector("#reportLocationTotal");
    container.replaceChildren();
    stackedBar.replaceChildren();

    if (!usage.distribution?.length) {
      container.append(reportElement("p", "admin-reports-empty", "Data lokasi pantry belum tersedia."));
      return;
    }

    for (const [index, location] of usage.distribution.entries()) {
      const row = reportElement("article", "admin-reports-location");
      const summary = reportElement("div", "admin-reports-location__summary");
      const identity = reportElement("span", "admin-reports-location__identity");
      const marker = reportElement("i", `is-color-${index % 4}`);
      marker.setAttribute("aria-hidden", "true");
      const name = reportElement("strong", "", location.pantryName);
      identity.append(marker, name);
      const value = reportElement(
        "span",
        "admin-reports-location__value",
        `${location.reservationCount} sesi · ${location.percentage === null ? "—" : `${location.percentage}%`}`,
      );
      summary.append(identity, value);
      const track = reportElement("span", "admin-reports-location__track");
      const fill = reportElement("span", `is-color-${index % 4}`);
      fill.style.width = `${Math.max(0, Math.min(Number(location.percentage) || 0, 100))}%`;
      track.append(fill);
      row.append(summary, track);
      container.append(row);

      if (usage.totalReservations > 0) {
        const segment = reportElement("span", `is-color-${index % 4}`);
        segment.style.width = `${Math.max(0, Math.min(Number(location.percentage) || 0, 100))}%`;
        segment.setAttribute("aria-label", `${location.pantryName}: ${location.reservationCount} reservasi`);
        stackedBar.append(segment);
      }
    }

    if (!usage.totalReservations) {
      container.append(reportElement("p", "admin-reports-empty", "Belum ada reservasi valid pada periode ini; persentase tidak dihitung."));
    }
  }

  function renderExpenseAllocation(finance) {
    const container = document.querySelector("#reportExpenseAllocation");
    container.replaceChildren();
    if (!finance.expenseCategories?.length) {
      container.append(reportElement("p", "admin-reports-empty", "Belum ada pengeluaran yang tercatat pada periode ini."));
      return;
    }

    for (const [index, category] of finance.expenseCategories.entries()) {
      const row = reportElement("article", "admin-reports-allocation-row");
      const summary = reportElement("div", "admin-reports-allocation-row__summary");
      const identity = reportElement("span", "admin-reports-allocation-row__identity");
      const marker = reportElement("i", `is-color-${index % 4}`);
      marker.setAttribute("aria-hidden", "true");
      identity.append(marker, reportElement("strong", "", category.category));
      const value = reportElement(
        "span",
        "admin-reports-allocation-row__value",
        `${category.percentage === null ? "—" : `${category.percentage}%`} · ${reportMoney(category.amount)}`,
      );
      summary.append(identity, value);
      const track = reportElement("span", "admin-reports-allocation-row__track");
      const fill = reportElement("span", `is-color-${index % 4}`);
      fill.style.width = `${Math.max(0, Math.min(Number(category.percentage) || 0, 100))}%`;
      track.append(fill);
      row.append(summary, track);
      container.append(row);
    }
  }

  function renderReport(report) {
    reportData = report;
    downloadButton.disabled = false;
    const { period, usage, finance } = report;
    document.querySelector("#adminReportPeriodCaption").textContent =
      `${period.label}: ${reportDate(period.from)} – ${reportDate(period.to)} · Zona waktu Asia/Jakarta`;
    document.querySelector("#reportTotalReservations").textContent =
      new Intl.NumberFormat("id-ID").format(usage.totalReservations);
    document.querySelector("#reportSopCompleted").textContent =
      new Intl.NumberFormat("id-ID").format(usage.completedSopSessions);
    document.querySelector("#reportCancelled").textContent =
      new Intl.NumberFormat("id-ID").format(usage.cancelledSessions);
    document.querySelector("#reportScheduled").textContent =
      new Intl.NumberFormat("id-ID").format(usage.scheduledSessions);
    document.querySelector("#reportSopNote").textContent = usage.sopNote;
    document.querySelector("#reportExcludedNote").textContent =
      `${usage.pendingSessions} menunggu persetujuan dan ${usage.rejectedSessions} ditolak; keduanya dikecualikan dari reservasi valid.`;
    document.querySelector("#reportIncome").textContent = reportMoney(finance.periodIncome);
    document.querySelector("#reportExpenses").textContent = reportMoney(finance.periodExpenses);
    document.querySelector("#reportClosingBalance").textContent = reportMoney(finance.closingBalance);
    document.querySelector("#reportBalanceCaption").textContent =
      `Kumulatif sampai ${reportDate(period.to)} · seluruh transaksi tercatat hingga tanggal tersebut`;
    document.querySelector("#reportGeneratedAt").textContent = reportTimestamp(report.generatedAt);
    document.querySelector("#reportVersion").textContent = report.version;
    renderLocationDistribution(usage);
    renderExpenseAllocation(finance);
  }

  async function loadAdminReport() {
    const sequence = ++requestSequence;
    reportData = null;
    downloadButton.disabled = true;
    reportMessage.hidden = true;
    document.querySelector("#adminReportPeriodCaption").textContent = "Memuat periode laporan...";
    clearReportDisplay("Memuat data laporan...");
    try {
      const response = await fetch(`/api/admin/reports?${reportQuery()}`, { credentials: "same-origin" });
      if (sequence !== requestSequence) return false;
      if (await handleReportAuthFailure(response)) return false;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Laporan tidak dapat dimuat.");
      renderReport(result.report);
      return true;
    } catch (error) {
      if (sequence !== requestSequence) return false;
      document.querySelector("#adminReportPeriodCaption").textContent = "Data laporan tidak tersedia.";
      clearReportDisplay("Data laporan tidak dapat dimuat.");
      showReportMessage(error.message || "Laporan tidak dapat dimuat.", true);
      return false;
    }
  }

  async function loadReportAdminIdentity() {
    try {
      const response = await fetch("/api/admin/profile", { credentials: "same-origin" });
      if (await handleReportAuthFailure(response)) return;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Identitas admin tidak dapat dimuat.");
      const name = result.profile.name || "Admin";
      const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      document.querySelectorAll("[data-report-admin-name]").forEach((element) => { element.textContent = name; });
      document.querySelectorAll("[data-report-initials]").forEach((element) => { element.textContent = initials; });
    } catch (error) {
      showReportMessage(error.message || "Identitas admin tidak dapat dimuat.", true);
    }
  }

  periodSelect.addEventListener("change", () => {
    const custom = periodSelect.value === "custom";
    dateRange.hidden = !custom;
    fromInput.required = custom;
    toInput.required = custom;
    if (!custom) {
      selectedPeriod = { period: periodSelect.value };
      loadAdminReport();
    } else {
      reportData = null;
      downloadButton.disabled = true;
      document.querySelector("#adminReportPeriodCaption").textContent =
        "Pilih rentang tanggal khusus lalu tekan Terapkan Periode.";
      clearReportDisplay("Tentukan periode laporan terlebih dahulu.");
    }
  });

  function invalidateCustomReportSelection() {
    if (periodSelect.value !== "custom") return;
    reportMessage.hidden = true;
    reportData = null;
    downloadButton.disabled = true;
    document.querySelector("#adminReportPeriodCaption").textContent =
      "Rentang tanggal berubah; tekan Terapkan Periode untuk memuat ulang laporan.";
    clearReportDisplay("Terapkan rentang tanggal untuk melihat data laporan.");
  }
  fromInput.addEventListener("input", invalidateCustomReportSelection);
  toInput.addEventListener("input", invalidateCustomReportSelection);

  periodForm.addEventListener("submit", (event) => {
    event.preventDefault();
    selectedPeriod = { period: periodSelect.value };
    if (selectedPeriod.period === "custom") {
      selectedPeriod.from = fromInput.value;
      selectedPeriod.to = toInput.value;
      if (!selectedPeriod.from || !selectedPeriod.to || selectedPeriod.from > selectedPeriod.to) {
        showReportMessage("Pilih rentang tanggal yang valid dan pastikan tanggal awal tidak melewati tanggal akhir.", true);
        return;
      }
    }
    loadAdminReport();
  });

  downloadButton.addEventListener("click", async () => {
    if (!reportData) return;
    downloadButton.disabled = true;
    try {
      const response = await fetch(`/api/admin/reports/export.csv?${reportQuery()}`, {
        credentials: "same-origin",
      });
      if (await handleReportAuthFailure(response)) return;
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Laporan tidak dapat diunduh.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `laporan-pantrybook-${reportData.period.from}-${reportData.period.to}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showReportMessage("Laporan periode terpilih berhasil diunduh dalam format CSV.");
    } catch (error) {
      showReportMessage(error.message || "Laporan tidak dapat diunduh.", true);
    } finally {
      downloadButton.disabled = !reportData;
    }
  });

  loadAdminReport();
  loadReportAdminIdentity();
}

const adminKeysPage = document.querySelector(".admin-keys-page");
if (adminKeysPage) {
  const dateFilter = document.querySelector("#keyDateFilter");
  const searchFilter = document.querySelector("#keySearch");
  const locationFilter = document.querySelector("#keyLocationFilter");
  const statusFilter = document.querySelector("#keyStatusFilter");
  const records = document.querySelector("#keyHandoverRows");
  const historyRows = document.querySelector("#keyHistoryRows");
  const inventoryRows = document.querySelector("#keyInventoryRows");
  const inventoryMessage = document.querySelector("#keyInventoryMessage");
  const message = document.querySelector("#keyHandoverMessage");
  const dialog = document.querySelector("#keyActionDialog");
  const confirmButton = document.querySelector("#keyActionConfirm");
  const dialogError = document.querySelector("#keyActionError");
  const numberFormatter = new Intl.NumberFormat("id-ID");
  let currentPage = 1;
  let historyPage = 1;
  let pageSize = 10;
  let keyData = null;
  let currentAction = null;
  let requestSequence = 0;
  let searchTimer = null;

  function keyElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function keyDateLabel(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Tanggal tidak tersedia";
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date(`${value}T12:00:00+07:00`));
  }

  function keyTimestamp(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "Waktu tidak tersedia"
      : new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      }).format(date);
  }

  function keyTime(value) {
    return typeof value === "string" && /^\d{2}:\d{2}/.test(value)
      ? `${value.slice(0, 5)} WIB`
      : "Waktu sesi tidak tersedia";
  }

  function showKeyMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("is-error", isError);
    message.hidden = false;
  }

  async function handleKeyAuthFailure(response) {
    if (response.status === 401) {
      window.location.replace("/");
      return true;
    }
    if (response.status === 403) {
      window.location.replace("/admin");
      return true;
    }
    return false;
  }

  function renderKeyLocations(locations) {
    const selected = locationFilter.value;
    const options = [keyElement("option", "", "Semua lokasi")];
    options[0].value = "all";
    for (const location of locations) {
      const option = keyElement("option", "", location.name);
      option.value = String(location.id);
      options.push(option);
    }
    locationFilter.replaceChildren(...options);
    locationFilter.value = [...locationFilter.options].some((option) => option.value === selected)
      ? selected
      : "all";
    const inventoryLocation = document.querySelector("#keyInventoryLocation");
    const inventorySelected = inventoryLocation.value;
    const inventoryOptions = [keyElement("option", "", "Pilih lokasi")];
    inventoryOptions[0].value = "";
    for (const location of locations) {
      const option = keyElement("option", "", location.name);
      option.value = String(location.id);
      inventoryOptions.push(option);
    }
    inventoryLocation.replaceChildren(...inventoryOptions);
    inventoryLocation.value = [...inventoryLocation.options].some((option) => option.value === inventorySelected)
      ? inventorySelected
      : "";
  }

  function renderKeyInventory(keys) {
    inventoryRows.replaceChildren();
    if (!keys.length) {
      const row = document.createElement("tr");
      const cell = keyElement("td", "admin-keys-empty", "Belum ada inventaris kunci terdaftar. Daftarkan kunci fisik terlebih dahulu.");
      cell.colSpan = 5;
      row.append(cell);
      inventoryRows.append(row);
      return;
    }
    for (const key of keys) {
      const row = document.createElement("tr");
      row.dataset.keyId = String(key.id);
      row.append(keyElement("td", "", key.key_code));
      row.append(keyElement("td", "", key.pantry_name));
      const statusCell = document.createElement("td");
      statusCell.append(keyElement("span", `admin-keys-status ${key.effective_status === "available" ? "is-returned" : "is-borrowed"}`, key.effective_status));
      if (key.booking_code) statusCell.append(keyElement("small", "", `Booking ${key.booking_code} · ${key.student_name || "Mahasiswa"}`));
      row.append(statusCell);
      const notesCell = document.createElement("td");
      const notes = document.createElement("input");
      notes.type = "text";
      notes.maxLength = 500;
      notes.placeholder = "Catatan jika perlu mengubah status";
      notes.value = key.notes || "";
      notes.dataset.keyNotes = "";
      notesCell.append(notes);
      row.append(notesCell);
      const actionCell = document.createElement("td");
      const select = document.createElement("select");
      select.dataset.keyInventoryStatus = "";
      for (const [value, label] of [["available", "Tersedia"], ["maintenance", "Perawatan"], ["unavailable", "Tidak tersedia"]]) {
        const option = keyElement("option", "", label);
        option.value = value;
        select.append(option);
      }
      select.value = key.asset_status;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "admin-keys-action";
      button.textContent = "Simpan Status";
      button.dataset.keyInventorySave = String(key.id);
      const delButton = document.createElement("button");
      delButton.type = "button";
      delButton.className = "admin-row-action is-danger";
      delButton.textContent = "Hapus";
      delButton.dataset.keyInventoryDelete = String(key.id);
      delButton.dataset.keyCode = key.key_code || "";
      delButton.dataset.keyLocation = key.pantry_name || "";
      actionCell.append(select, button, delButton);
      row.append(actionCell);
      inventoryRows.append(row);
    }
  }

  function renderKeyBooking(row) {
    const tr = document.createElement("tr");
    const codeCell = document.createElement("td");
    codeCell.append(keyElement("strong", "admin-keys-booking-code", row.booking_code));
    codeCell.append(keyElement("small", "", `ID ${row.id}`));

    const studentCell = document.createElement("td");
    studentCell.append(keyElement("strong", "", row.student_name || "Nama belum tersedia"));
    const dormitory = row.dormitory_name || "Asrama belum dicatat";
    const room = row.room_number ? ` · Kamar ${row.room_number}` : "";
    studentCell.append(keyElement("small", "", `${dormitory}${room}`));

    const pantryCell = document.createElement("td");
    pantryCell.append(keyElement("strong", "", row.pantry_name || "Lokasi tidak tersedia"));
    pantryCell.append(keyElement(
      "small",
      "",
      row.stove_name ? `${row.stove_name} · Unit ${row.stove_number}` : "Unit kompor tidak tersedia",
    ));
    if (row.key_code) {
      pantryCell.append(keyElement("span", "admin-keys-status-key", `Kunci: ${row.key_code}`));
    }

    const sessionCell = document.createElement("td");
    sessionCell.append(keyElement("strong", "", row.session_label || "Sesi"));
    sessionCell.append(keyElement("small", "", `${keyDateLabel(row.booking_date)} · ${keyTime(row.start_time)}–${keyTime(row.end_time).replace(" WIB", "")}`));

    const handoverCell = document.createElement("td");
    const handoverLabel = row.handover_time
      ? ["Sudah diserahkan", "is-borrowed"]
      : row.key_status === "reserved" ? ["Siap diambil", "is-not-picked"]
        : ["Belum dialokasikan", "is-not-picked"];
    handoverCell.append(keyElement("span", `admin-keys-status ${handoverLabel[1]}`, handoverLabel[0]));
    if (row.handover_time) handoverCell.append(keyElement("small", "admin-keys-status-note", `Diserahkan ${keyTimestamp(row.handover_time)}`));
    const returnCell = document.createElement("td");
    const returnLabels = {
      return_pending: ["Menunggu verifikasi", "is-borrowed"],
      returned: ["Selesai - Kunci Telah Dikembalikan", "is-returned"],
      damaged: ["Dikembalikan · rusak", "is-not-picked"],
      lost: ["Kunci hilang", "is-not-picked"],
      borrowed: ["Sedang memasak · Menunggu SOP", "is-not-picked"],
    };
    const returnLabel = row.booking_status === "awaiting_sop_review"
      ? ["SOP terkirim · Menunggu verifikasi kunci", "is-borrowed"]
      : returnLabels[row.key_status] || ["Belum diserahkan", "is-not-picked"];
    returnCell.append(keyElement("span", `admin-keys-status ${returnLabel[1]}`, returnLabel[0]));
    if (row.sop_submitted_at && row.key_status === "return_pending") {
      returnCell.append(keyElement("small", "admin-keys-status-note", `SOP dikirim ${keyTimestamp(row.sop_submitted_at)}`));
    }
    if (Number(row.late_minutes) > 0) {
      returnCell.append(keyElement("span", "admin-keys-late-badge", `Terlambat ${numberFormatter.format(row.late_minutes)} menit`));
      returnCell.append(keyElement("small", "admin-keys-late-note", "Perlu tindak lanjut pengurus"));
    } else if (["returned", "damaged", "lost"].includes(row.key_status)) {
      returnCell.append(keyElement("small", "admin-keys-status-note", `Dikembalikan ${keyTimestamp(row.returned_time)}`));
    } else if (row.key_log_id && !row.handover_time) {
      returnCell.append(keyElement("small", "admin-keys-status-note", "Log terdahulu belum lengkap; hubungi pengurus."));
    }

    const actionCell = document.createElement("td");
    const actionStack = document.createElement("div");
    actionStack.className = "admin-keys-actions-stack";
    const actionButton = document.createElement("button");
    actionButton.type = "button";
    actionButton.className = "admin-keys-action";
    if (row.key_status === "return_pending") {
      actionButton.textContent = "Verifikasi Kunci Dikembalikan";
      actionButton.classList.add("is-verify-return");
      actionButton.dataset.verifyReturn = String(row.id);
      actionStack.append(actionButton);
      if (row.booking_status === "awaiting_sop_review") {
        const reviewLink = document.createElement("a");
        reviewLink.className = "admin-keys-secondary-link";
        reviewLink.href = "/admin/bookings#sopReviewHeading";
        reviewLink.textContent = "Verifikasi SOP";
        actionStack.append(reviewLink);
      }
    } else if (row.key_status === "returned") {
      actionButton.textContent = "Selesai - Kunci Telah Dikembalikan";
      actionButton.disabled = true;
      actionButton.classList.add("is-complete");
      actionStack.append(actionButton);
    } else if (["damaged", "lost"].includes(row.key_status)) {
      actionButton.textContent = "Pengembalian Tercatat";
      actionButton.disabled = true;
      actionButton.classList.add("is-complete");
      actionStack.append(actionButton);
    } else if (row.key_status === "reserved"
      && row.booking_status === "approved"
      && !row.key_log_id) {
      actionButton.textContent = "Konfirmasi Penyerahan Kunci";
      actionButton.dataset.keyAction = "pickup";
      actionButton.dataset.bookingId = String(row.id);
      actionStack.append(actionButton);
    } else {
      actionButton.textContent = row.key_status === "borrowed" ? "Menunggu Checklist SOP" : "Tidak dapat diserahkan";
      actionButton.disabled = true;
      actionButton.title = row.key_status === "borrowed"
        ? "Verifikasi pengembalian muncul setelah mahasiswa mengirim checklist SOP."
        : "Pastikan booking disetujui, alokasi masih reserved, dan belum ada log penyerahan.";
      actionButton.classList.add("is-unavailable");
      actionStack.append(actionButton);
    }
    actionCell.append(actionStack);
    tr.append(codeCell, studentCell, pantryCell, sessionCell, handoverCell, returnCell, actionCell);
    return tr;
  }

  function renderKeyHandover(data) {
    keyData = data;
    pageSize = data.pageSize;
    const summary = data.summary || {};
    document.querySelector("#keySummaryAwaitingPickup").textContent = numberFormatter.format(Number(summary.awaiting_pickup) || 0);
    document.querySelector("#keySummaryBorrowed").textContent = numberFormatter.format(Number(summary.borrowed) || 0);
    document.querySelector("#keySummaryReturned").textContent = numberFormatter.format(Number(summary.returned) || 0);
    document.querySelector("#keySummaryOverdue").textContent = numberFormatter.format(Number(summary.overdue) || 0);
    if (!dateFilter.value) dateFilter.value = data.date;
    renderKeyLocations(data.locations || []);
    renderKeyInventory(data.keys || []);
    document.querySelector("#keyDateTotal").textContent = numberFormatter.format(data.dateTotal);
    document.querySelector("#keyDateTotalLabel").textContent = data.date === data.today
      ? "Reservasi kunci hari ini"
      : `Reservasi kunci · ${keyDateLabel(data.date)}`;

    records.replaceChildren();
    if (!data.bookings.length) {
      const tr = document.createElement("tr");
      const td = keyElement("td", "admin-keys-empty", "Tidak ada catatan kunci untuk filter yang dipilih.");
      td.colSpan = 7;
      tr.append(td);
      records.append(tr);
    } else {
      records.append(...data.bookings.map(renderKeyBooking));
    }
    const first = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
    const last = Math.min(data.page * data.pageSize, data.total);
    document.querySelector("#keyHandoverCount").textContent =
      `Menampilkan ${numberFormatter.format(first)}–${numberFormatter.format(last)} dari ${numberFormatter.format(data.total)} catatan · ${numberFormatter.format(data.dateTotal)} reservasi pada tanggal terpilih`;
    const pages = Math.max(data.totalPages, 1);
    document.querySelector("#keyPageLabel").textContent = `Halaman ${data.page} dari ${pages}`;
    document.querySelector("#keyPagePrevious").disabled = data.page <= 1;
    document.querySelector("#keyPageNext").disabled = data.page >= pages;
  }

  let showArchivedHistory = false;

  function renderKeyHistory(data) {
    document.querySelector("#keyHistoryCount").dataset.total = String(data.total);
    document.querySelector("#keyHistoryCount").dataset.pages = String(data.totalPages);
    historyRows.replaceChildren();
    if (!data.events.length) {
      const row = document.createElement("tr");
      const cell = keyElement("td", "admin-keys-empty", showArchivedHistory ? "Belum ada riwayat transaksi di arsip." : "Belum ada transaksi kunci yang tercatat.");
      cell.colSpan = 7;
      row.append(cell);
      historyRows.append(row);
    } else {
      for (const item of data.events) {
        const row = document.createElement("tr");
        const values = [
          item.booking_code || "Kode tidak tersedia",
          item.student_name || "Nama tidak tersedia",
          item.activity || "Aktivitas",
          item.event_time ? keyTimestamp(item.event_time) : "Waktu tidak tersedia",
          item.admin_name || "Admin tidak tercatat",
          item.notes || "Tidak ada catatan",
        ];
        for (const value of values) row.append(keyElement("td", "", value));
        const actionCell = document.createElement("td");
        if (item.log_id) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "admin-row-action";
          btn.textContent = showArchivedHistory ? "Pulihkan" : "Arsipkan";
          btn.dataset.archiveLog = String(item.log_id);
          btn.dataset.archiveCode = item.booking_code || `#${item.log_id}`;
          btn.dataset.archiveRestore = showArchivedHistory ? "1" : "0";
          actionCell.append(btn);
        }
        row.append(actionCell);
        historyRows.append(row);
      }
    }
    const start = data.total ? (data.page - 1) * data.pageSize + 1 : 0;
    const end = Math.min(data.page * data.pageSize, data.total);
    document.querySelector("#keyHistoryCount").textContent =
      `Menampilkan ${numberFormatter.format(start)}–${numberFormatter.format(end)} dari ${numberFormatter.format(data.total)} aktivitas${showArchivedHistory ? " (Arsip)" : ""}`;
    document.querySelector("#keyHistoryPageLabel").textContent = `Halaman ${data.page} dari ${Math.max(data.totalPages, 1)}`;
    document.querySelector("#keyHistoryPrevious").disabled = data.page <= 1;
    document.querySelector("#keyHistoryNext").disabled = data.page >= data.totalPages;
  }

  async function loadKeyHistory() {
    const response = await fetch(`/api/admin/keys/history?page=${historyPage}&pageSize=20&archived=${showArchivedHistory ? "1" : "0"}`, { credentials: "same-origin" });
    if (await handleKeyAuthFailure(response)) return;
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Riwayat transaksi tidak dapat dimuat.");
    renderKeyHistory(result.history);
  }

  async function loadKeyHandover() {
    const sequence = ++requestSequence;
    message.hidden = true;
    records.replaceChildren();
    const loadingRow = document.createElement("tr");
    const loadingCell = keyElement("td", "admin-keys-empty", "Memuat catatan serah terima...");
    loadingCell.colSpan = 7;
    loadingRow.append(loadingCell);
    records.append(loadingRow);
    const params = new URLSearchParams({
      search: searchFilter.value.trim(),
      locationId: locationFilter.value || "all",
      status: statusFilter.value || "all",
      page: String(currentPage),
      pageSize: String(pageSize),
    });
    if (dateFilter.value) params.set("date", dateFilter.value);
    try {
      const response = await fetch(`/api/admin/keys?${params}`, { credentials: "same-origin" });
      if (sequence !== requestSequence || await handleKeyAuthFailure(response)) return false;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Daftar serah terima tidak dapat dimuat.");
      renderKeyHandover(result.keyHandover);
      await loadKeyHistory();
      return true;
    } catch (error) {
      if (sequence !== requestSequence) return false;
      records.replaceChildren();
      const tr = document.createElement("tr");
      const td = keyElement("td", "admin-keys-empty is-error", "Data serah terima tidak dapat dimuat.");
      td.colSpan = 7;
      tr.append(td);
      records.append(tr);
      showKeyMessage(error.message || "Daftar serah terima tidak dapat dimuat.", true);
      return false;
    }
  }

  async function loadKeyAdminIdentity() {
    try {
      const response = await fetch("/api/admin/profile", { credentials: "same-origin" });
      if (await handleKeyAuthFailure(response)) return;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Identitas admin tidak dapat dimuat.");
      const name = result.profile.name || "Admin";
      const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      document.querySelectorAll("[data-key-admin-name]").forEach((element) => { element.textContent = name; });
      document.querySelectorAll("[data-key-initials]").forEach((element) => { element.textContent = initials; });
    } catch (error) {
      showKeyMessage(error.message || "Identitas admin tidak dapat dimuat.", true);
    }
  }

  function updateKeyJakartaClock() {
    document.querySelector("#keyJakartaClock").textContent =
      `${new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      }).format(new Date())} WIB`;
  }

  function setDialogError(text) {
    dialogError.textContent = text;
    dialogError.hidden = !text;
  }

  function updateKeyConfirmAvailability() {
    if (!currentAction) {
      confirmButton.disabled = true;
      return;
    }
    confirmButton.disabled = !document.querySelector("#keyIdentityChecked").checked;
  }

  function openKeyAction(booking) {
    currentAction = { booking, type: "pickup" };
    setDialogError("");
    document.querySelector("#keyActionTitle").textContent = "Konfirmasi Penyerahan Kunci";
    document.querySelector("#keyActionEyebrow").textContent = "SERAH TERIMA KUNCI";
    document.querySelector("#keyActionIntro").textContent =
      "Apakah Anda yakin ingin menyerahkan kunci kepada mahasiswa ini? Pastikan identitas, kode booking, lokasi pantry, dan kode kunci sudah sesuai.";
    document.querySelector("#keyActionCode").textContent = booking.booking_code;
    document.querySelector("#keyActionStudent").textContent =
      `${booking.student_name || "Nama belum tersedia"} · ${booking.dormitory_name || "Asrama tidak tercatat"}${booking.room_number ? `, kamar ${booking.room_number}` : ""}`;
    document.querySelector("#keyActionPantry").textContent =
      `${booking.pantry_name || "Lokasi tidak tersedia"} · ${booking.stove_name || "Kompor"} unit ${booking.stove_number || "—"}`;
    document.querySelector("#keyActionSession").textContent =
      `${keyDateLabel(booking.booking_date)} · ${keyTime(booking.start_time)} – ${keyTime(booking.end_time)}`;
    document.querySelector("#keyActionPhysicalKey").textContent = booking.key_code || "Kode kunci tidak tersedia";
    document.querySelector("#keyActionActualHandoverRow").hidden = false;
    document.querySelector("#keyActionActualHandoverTime").textContent = keyTimestamp(new Date());
    document.querySelector("#keyActionHandoverRow").hidden = true;
    document.querySelector("#keyPickupVerification").hidden = false;
    document.querySelector("#keyIdentityChecked").checked = false;
    confirmButton.textContent = "Ya, Konfirmasi Penyerahan";
    updateKeyConfirmAvailability();
    dialog.showModal();
  }

  async function submitDirectKeyReturn(bookingId, button) {
    button.disabled = true;
    const originalText = button.textContent;
    button.textContent = "Memverifikasi…";
    message.hidden = true;
    try {
      const response = await fetch(`/api/admin/keys/${encodeURIComponent(bookingId)}/return`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (await handleKeyAuthFailure(response)) return;
      const responseText = await response.text();
      let result = {};
      try {
        result = responseText ? JSON.parse(responseText) : {};
      } catch {
        result = { error: responseText };
      }
      if (!response.ok) throw new Error(result.error || "Verifikasi pengembalian kunci gagal disimpan.");
      button.textContent = "Selesai - Kunci Telah Dikembalikan";
      button.classList.remove("is-verify-return");
      button.classList.add("is-complete");
      const lateNote = result.keyHandover?.lateMinutes > 0
        ? ` (terlambat ${result.keyHandover.lateMinutes} menit untuk tindak lanjut pengurus).`
        : ".";
      const successMessage = `Selesai - Kunci Telah Dikembalikan${lateNote}`;
      currentPage = 1;
      const refreshed = await loadKeyHandover();
      showKeyMessage(refreshed
        ? successMessage
        : `${successMessage} Daftar belum berhasil diperbarui; muat ulang halaman untuk memastikan status.`,
      !refreshed);
    } catch (error) {
      button.disabled = false;
      button.textContent = originalText;
      showKeyMessage(error.message || "Verifikasi pengembalian kunci gagal disimpan.", true);
    }
  }

  async function submitKeyAction() {
    if (!currentAction) return;
    const { booking } = currentAction;
    const payload = {
      verified: document.querySelector("#keyIdentityChecked").checked,
    };
    confirmButton.disabled = true;
    setDialogError("");
    try {
      document.querySelector("#keyActionActualHandoverTime").textContent = keyTimestamp(new Date());
      const response = await fetch(`/api/admin/keys/${encodeURIComponent(booking.id)}/pickup`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (await handleKeyAuthFailure(response)) return;
      const responseText = await response.text();
      let result = {};
      try {
        result = responseText ? JSON.parse(responseText) : {};
      } catch {
        result = { error: responseText };
      }
      if (!response.ok) throw new Error(result.error || "Perubahan serah terima tidak dapat disimpan.");
      dialog.close();
      currentAction = null;
      const successMessage = "Penyerahan kunci berhasil dicatat.";
      currentPage = 1;
      const refreshed = await loadKeyHandover();
      showKeyMessage(refreshed
        ? successMessage
        : `${successMessage} Daftar belum berhasil diperbarui; muat ulang halaman untuk memastikan status.`,
      !refreshed);
    } catch (error) {
      setDialogError(error.message || "Perubahan serah terima tidak dapat disimpan.");
      updateKeyConfirmAvailability();
    }
  }

  document.querySelector("#keyInventoryForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector("[type='submit']");
    const formData = new FormData(form);
    const locationId = Number(formData.get("locationId"));
    if (!Number.isSafeInteger(locationId) || locationId <= 0) {
      inventoryMessage.textContent = "Pilih lokasi pantry yang valid.";
      inventoryMessage.classList.add("is-error");
      inventoryMessage.hidden = false;
      return;
    }
    submit.disabled = true;
    inventoryMessage.hidden = true;
    try {
      const response = await fetch("/api/admin/keys", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyCode: formData.get("keyCode"), locationId }),
      });
      if (await handleKeyAuthFailure(response)) return;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Kunci tidak dapat didaftarkan.");
      form.reset();
      const refreshed = await loadKeyHandover();
      inventoryMessage.textContent = refreshed ? "Kunci berhasil didaftarkan." : "Kunci tersimpan, tetapi inventaris belum berhasil dimuat ulang.";
      inventoryMessage.classList.toggle("is-error", !refreshed);
      inventoryMessage.hidden = false;
    } catch (error) {
      inventoryMessage.textContent = error.message || "Kunci tidak dapat didaftarkan.";
      inventoryMessage.classList.add("is-error");
      inventoryMessage.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });

  inventoryRows.addEventListener("click", async (event) => {
    const deleteButton = event.target.closest("[data-key-inventory-delete]");
    if (deleteButton) {
      const keyCode = deleteButton.dataset.keyCode;
      const location = deleteButton.dataset.keyLocation;
      const confirmed = await showConfirmModal({
        title: "Hapus Kunci dari Inventaris?",
        message: "Apakah Anda yakin ingin menghapus data ini? Data yang sudah dihapus tidak dapat dikembalikan.",
        detail: `${keyCode}${location ? ` · ${location}` : ""}`,
        confirmText: "Ya, Hapus",
        cancelText: "Batal",
        danger: true,
      });
      if (!confirmed) return;
      deleteButton.disabled = true;
      try {
        const response = await fetch(`/api/admin/keys/${encodeURIComponent(deleteButton.dataset.keyInventoryDelete)}`, {
          method: "DELETE",
          credentials: "same-origin",
        });
        if (await handleKeyAuthFailure(response)) return;
        const result = await readJsonSafe(response, "Kunci tidak dapat dihapus.");
        if (!response.ok) throw new Error(result.error || "Kunci tidak dapat dihapus.");
        await loadKeyHandover();
        inventoryMessage.textContent = `Kunci ${keyCode} berhasil dihapus dari inventaris.`;
        inventoryMessage.classList.remove("is-error");
        inventoryMessage.hidden = false;
      } catch (error) {
        deleteButton.disabled = false;
        inventoryMessage.textContent = error.message;
        inventoryMessage.classList.add("is-error");
        inventoryMessage.hidden = false;
      }
      return;
    }
    const button = event.target.closest("[data-key-inventory-save]");
    if (!button) return;
    const row = button.closest("tr");
    const status = row.querySelector("[data-key-inventory-status]").value;
    const notes = row.querySelector("[data-key-notes]").value.trim();
    button.disabled = true;
    try {
      const response = await fetch(`/api/admin/keys/${encodeURIComponent(button.dataset.keyInventorySave)}/status`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, notes }),
      });
      if (await handleKeyAuthFailure(response)) return;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Status kunci tidak dapat diubah.");
      const refreshed = await loadKeyHandover();
      inventoryMessage.textContent = refreshed ? "Status inventaris kunci diperbarui." : "Status tersimpan, tetapi data belum berhasil dimuat ulang.";
      inventoryMessage.classList.toggle("is-error", !refreshed);
      inventoryMessage.hidden = false;
    } catch (error) {
      inventoryMessage.textContent = error.message || "Status kunci tidak dapat diubah.";
      inventoryMessage.classList.add("is-error");
      inventoryMessage.hidden = false;
    } finally {
      button.disabled = false;
    }
  });

  dateFilter.addEventListener("change", () => {
    currentPage = 1;
    loadKeyHandover();
  });
  locationFilter.addEventListener("change", () => {
    currentPage = 1;
    loadKeyHandover();
  });
  statusFilter.addEventListener("change", () => {
    currentPage = 1;
    loadKeyHandover();
  });
  searchFilter.addEventListener("input", () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      currentPage = 1;
      loadKeyHandover();
    }, 250);
  });
  document.querySelector("#keyHandoverFilters").addEventListener("submit", (event) => {
    event.preventDefault();
    currentPage = 1;
    loadKeyHandover();
  });
  document.querySelector("#keyPagePrevious").addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage -= 1;
      loadKeyHandover();
    }
  });
  document.querySelector("#keyPageNext").addEventListener("click", () => {
    if (keyData && currentPage < keyData.totalPages) {
      currentPage += 1;
      loadKeyHandover();
    }
  });
  document.querySelector("#keyHistoryToggleArchived")?.addEventListener("click", (event) => {
    showArchivedHistory = !showArchivedHistory;
    event.currentTarget.setAttribute("aria-pressed", String(showArchivedHistory));
    event.currentTarget.textContent = showArchivedHistory ? "Lihat Transaksi Aktif" : "Lihat Arsip";
    historyPage = 1;
    loadKeyHistory().catch((error) => showKeyMessage(error.message, true));
  });
  historyRows?.addEventListener("click", async (event) => {
    const btn = event.target.closest("[data-archive-log]");
    if (!btn) return;
    const restore = btn.dataset.archiveRestore === "1";
    const confirmed = await showConfirmModal({
      title: restore ? "Pulihkan Riwayat Transaksi?" : "Arsipkan Riwayat Transaksi?",
      message: restore
        ? "Riwayat transaksi akan dikembalikan ke daftar aktif."
        : "Riwayat dipindahkan ke arsip tanpa menghapus jejak audit di database.",
      detail: `Booking ${btn.dataset.archiveCode}`,
      confirmText: restore ? "Ya, Pulihkan" : "Ya, Arsipkan",
      danger: false,
    });
    if (!confirmed) return;
    btn.disabled = true;
    try {
      const response = await fetch(`/api/admin/keys/history/${encodeURIComponent(btn.dataset.archiveLog)}/archive`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore }),
      });
      if (await handleKeyAuthFailure(response)) return;
      const result = await readJsonSafe(response, "Gagal memproses arsip riwayat.");
      if (!response.ok) throw new Error(result.error || "Gagal memproses arsip riwayat.");
      await loadKeyHistory();
      const maxPages = Math.max(1, Number(document.querySelector("#keyHistoryCount").dataset.pages) || 1);
      if (historyPage > maxPages) {
        historyPage = maxPages;
        await loadKeyHistory();
      }
      showKeyMessage(restore ? "Riwayat berhasil dipulihkan dari arsip." : "Riwayat berhasil dipindahkan ke arsip.");
    } catch (error) {
      btn.disabled = false;
      showKeyMessage(error.message, true);
    }
  });
  document.querySelector("#keyHistoryPrevious").addEventListener("click", () => {
    if (historyPage > 1) {
      historyPage -= 1;
      loadKeyHistory().catch((error) => showKeyMessage(error.message, true));
    }
  });
  document.querySelector("#keyHistoryNext").addEventListener("click", () => {
    if (keyData && historyPage < (Number(document.querySelector("#keyHistoryCount").dataset.pages) || 0)) {
      historyPage += 1;
      loadKeyHistory().catch((error) => showKeyMessage(error.message, true));
    }
  });
  records.addEventListener("click", (event) => {
    const returnButton = event.target.closest("[data-verify-return]");
    if (returnButton) {
      submitDirectKeyReturn(returnButton.dataset.verifyReturn, returnButton);
      return;
    }
    const button = event.target.closest("[data-key-action]");
    if (!button || !keyData) return;
    const booking = keyData.bookings.find((row) => String(row.id) === button.dataset.bookingId);
    if (booking) openKeyAction(booking);
  });
  document.querySelector("#keyIdentityChecked").addEventListener("change", updateKeyConfirmAvailability);
  confirmButton.addEventListener("click", submitKeyAction);
  document.querySelector("#keyActionCancel").addEventListener("click", () => dialog.close());
  document.querySelector("#keyActionClose").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    currentAction = null;
    setDialogError("");
    updateKeyConfirmAvailability();
  });

  const initialKeySearch = new URLSearchParams(window.location.search).get("search");
  if (initialKeySearch && searchFilter) {
    searchFilter.value = initialKeySearch.trim().slice(0, 100);
  }
  updateKeyJakartaClock();
  window.setInterval(updateKeyJakartaClock, 30000);
  loadKeyHandover();
  loadKeyAdminIdentity();
}

const logoutButton = document.querySelector("#logoutButton");
if (logoutButton) {
  const accountContainer = logoutButton.closest(".dashboard-account, .admin-control-account");
  const switchAccountButton = document.createElement("button");
  switchAccountButton.className = "dashboard-account__switch";
  switchAccountButton.type = "button";
  switchAccountButton.title = "Pindah akun";
  switchAccountButton.setAttribute("aria-label", "Pindah akun");
  switchAccountButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 8h5m-2-2 2 2-2 2"/></svg>';
  logoutButton.title = "Keluar dari akun";
  logoutButton.setAttribute("aria-label", "Keluar dari akun");
  logoutButton.before(switchAccountButton);

  async function endAccountSession(button, switchAccount) {
    const buttons = [logoutButton, switchAccountButton];
    buttons.forEach((item) => { item.disabled = true; });
    button.classList.add("is-loading");
    try {
      const response = await fetch("/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Logout request failed");
      if (switchAccount) {
        window.location.replace("/auth/google?switchAccount=1");
        return;
      }
      window.location.replace(result.providerSessionRevoked ? "/" : "/?error=logout_partial");
    } catch (error) {
      buttons.forEach((item) => { item.disabled = false; });
      button.classList.remove("is-loading");
      let message = accountContainer?.querySelector("[data-account-action-message]");
      if (!message && accountContainer) {
        message = document.createElement("small");
        message.dataset.accountActionMessage = "";
        message.setAttribute("role", "alert");
        accountContainer.append(message);
      }
      if (message) {
        message.textContent = switchAccount
          ? `Tidak dapat pindah akun: ${error.message}`
          : `Tidak dapat keluar: ${error.message}`;
      } else if (portalMessage) {
        portalMessage.textContent = `Tidak dapat keluar dari akun saat ini: ${error.message}`;
        portalMessage.hidden = false;
      }
    }
  }

  logoutButton.addEventListener("click", () => endAccountSession(logoutButton, false));
  switchAccountButton.addEventListener("click", () => endAccountSession(switchAccountButton, true));
}
