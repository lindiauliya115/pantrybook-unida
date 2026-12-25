(() => {
  const page = document.querySelector(".admin-control-page");
  if (!page) return;

  const byId = (id) => document.getElementById(id);
  const message = byId("dashboardMessage");
  const searchInput = byId("dashboardSearch");
  const searchResults = byId("dashboardSearchResults");
  let searchTimer = null;
  let searchController = null;

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);

  const formatMoney = (value) => {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return "Belum tersedia";
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const formatDate = (value, options = {}) => {
    if (!value) return "Tanggal tidak tersedia";
    const date = new Date(`${value}T00:00:00+07:00`);
    if (Number.isNaN(date.getTime())) return "Tanggal tidak tersedia";
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric",
      ...options,
    }).format(date);
  };

  const formatTime = (value) => {
    if (!value) return "Waktu belum tersedia";
    return String(value).slice(0, 5);
  };

  const keyStatus = (status) => {
    if (status === "returned") return ["Sudah Dikembalikan", "is-returned"];
    if (status === "borrowed") return ["Sedang Dipinjam", "is-borrowed"];
    if (status === "return_pending") return ["Pengembalian Menunggu Verifikasi", "is-return-pending"];
    if (status === "damaged") return ["Kunci Rusak", "is-pending"];
    if (status === "lost") return ["Kunci Hilang", "is-pending"];
    if (status === "not_allocated") return ["Belum Dialokasikan", "is-pending"];
    return ["Belum Diambil", "is-pending"];
  };

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("is-error", isError);
    message.hidden = !text;
  }

  function renderFollowUps(items) {
    const container = byId("dashboardFollowUps");
    if (!items.length) {
      container.innerHTML = '<p class="admin-control-empty">Tidak ada sesi yang memerlukan tindak lanjut saat ini.</p>';
      return;
    }

    container.innerHTML = items.map((item) => {
      const [statusText, statusClass] = keyStatus(item.key_status);
      let note = "Periksa status sesi dan checklist operasional.";
      if (item.attention_type === "key_not_picked_up") note = "Kunci belum diambil untuk booking hari ini.";
      if (item.attention_type === "key_borrowed") {
        note = item.late_minutes > 0
          ? `Kunci belum dikembalikan · terlambat ${item.late_minutes} menit`
          : "Kunci masih dipinjam; pastikan pengembalian setelah sesi.";
      }
      if (item.attention_type === "sop_pending") {
        note = item.key_status === "return_pending"
          ? "SOP dan pengembalian kunci menunggu verifikasi admin."
          : "Checklist SOP menunggu verifikasi admin.";
      }
      if (item.attention_type === "key_return_pending") note = "Pengembalian kunci menunggu verifikasi admin.";
      const room = item.room_number ? ` · Kamar ${escapeHtml(item.room_number)}` : "";
      return `<article class="admin-control-followup">
        <span class="admin-control-followup__icon" aria-hidden="true">${item.key_status === "borrowed" ? "⌁" : "!"}</span>
        <div class="admin-control-followup__main">
          <div class="admin-control-followup__title"><strong>${escapeHtml(item.student_name || "Nama belum tersedia")}</strong><span class="admin-control-badge ${statusClass}">${statusText}</span></div>
          <p>${escapeHtml(item.pantry_name || "Lokasi belum tersedia")} · ${escapeHtml(item.stove_name || "Kompor belum tersedia")}${room}</p>
          <small>${escapeHtml(note)} · ${formatDate(item.booking_date)} · ${formatTime(item.start_time)}–${formatTime(item.end_time)}</small>
        </div>
        <a class="admin-control-followup__action" href="/admin/keys" aria-label="Kelola kunci untuk ${escapeHtml(item.booking_code || "booking")}">Kelola Kunci <span aria-hidden="true">→</span></a>
      </article>`;
    }).join("");
  }

  function renderUpcoming(items) {
    const tbody = byId("dashboardUpcomingRows");
    if (!items.length) {
      tbody.innerHTML = '<tr><td class="admin-control-empty" colspan="5">Belum ada pemesanan aktif atau mendatang.</td></tr>';
      return;
    }
    tbody.innerHTML = items.map((item) => {
      const [statusText, statusClass] = keyStatus(item.key_status);
      const bookingStatus = item.booking_status === "approved"
        ? ["Disetujui", "is-approved"]
        : [item.booking_status || "Status tidak tersedia", "is-pending"];
      const room = item.room_number ? ` · Kamar ${escapeHtml(item.room_number)}` : "";
      return `<tr>
        <td><strong>${escapeHtml(item.student_name || "Nama belum tersedia")}</strong><small>${escapeHtml(item.nim || "NIM tidak tersedia")}${room}</small></td>
        <td>${escapeHtml(item.pantry_name || "Lokasi belum tersedia")}</td>
        <td>${escapeHtml(item.stove_name || "Kompor belum tersedia")}</td>
        <td><strong>${formatDate(item.booking_date)}</strong><small>${formatTime(item.start_time)} WIB</small></td>
        <td><span class="admin-control-badge ${bookingStatus[1]}">${escapeHtml(bookingStatus[0])}</span><span class="admin-control-badge ${statusClass}">${statusText}</span></td>
      </tr>`;
    }).join("");
  }

  function updateDashboard(dashboard) {
    const summary = dashboard.summary || {};
    byId("dashboardDateLabel").textContent = formatDate(dashboard.today);
    byId("dashboardGeneratedAt").textContent = `Data diperbarui ${new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(dashboard.generatedAt))} WIB`;
    byId("dashboardFooterTime").textContent = `Terakhir diperbarui ${formatDate(dashboard.today)} pukul ${dashboard.currentTime || "—"} WIB.`;
    byId("dashboardActiveSessions").textContent = String(summary.activeSessions ?? 0);
    byId("dashboardPendingKeys").textContent = String(summary.pendingKeyPickups ?? 0);
    byId("dashboardPendingVerification").textContent = String(summary.pendingVerification ?? 0);
    byId("dashboardSopHint").textContent =
      `${summary.pendingSopVerification ?? 0} SOP · ${summary.pendingKeyReturns ?? 0} kunci menunggu`;

    const distribution = (dashboard.activeSessionDistribution || [])
      .filter((location) => location.activeSessions > 0)
      .map((location) => `${location.name}: ${location.activeSessions}`)
      .join(" · ");
    byId("dashboardLocationDistribution").textContent = distribution || "Belum ada sesi aktif di lokasi pantry.";

    const balance = formatMoney(summary.cashBalance);
    byId("dashboardCashBalance").textContent = balance;
    byId("dashboardFinanceBalance").textContent = balance;
    byId("dashboardHeaderBalance").textContent = balance;
    byId("dashboardWeeklyDonations").textContent = formatMoney(summary.weeklyDonations);
    byId("dashboardDonationPeriod").textContent = `Transaksi sukarela ${formatDate(dashboard.week?.from)}–${formatDate(dashboard.week?.to)}.`;

    const expense = dashboard.latestExpense;
    byId("dashboardLatestExpense").textContent = expense ? formatMoney(expense.amount) : "Belum ada transaksi";
    byId("dashboardExpenseDescription").textContent = expense
      ? `${expense.category || "Kategori tidak dicatat"} · ${formatDate(expense.transaction_date)}${expense.pantry_name ? ` · ${expense.pantry_name}` : ""}`
      : "Belum ada pengeluaran yang tercatat.";

    const activeCount = Number(dashboard.activeLocationCount) || 0;
    const totalCount = Number(dashboard.totalLocationCount) || 0;
    const postStatus = byId("dashboardPostStatus");
    if (postStatus) {
      postStatus.textContent = totalCount === 0
        ? "Status lokasi belum tersedia"
        : `${activeCount} dari ${totalCount} lokasi dikonfigurasi aktif`;
    }
    const postHours = byId("dashboardPostHours");
    if (postHours) postHours.textContent = "Jam operasional belum dikonfigurasi";

    renderFollowUps(dashboard.followUps || []);
    renderUpcoming(dashboard.upcomingBookings || []);
  }

  async function loadDashboard() {
    const button = byId("dashboardRefresh");
    button.disabled = true;
    button.classList.add("is-loading");
    showMessage("");
    try {
      const response = await fetch("/api/admin/dashboard", { credentials: "same-origin", cache: "no-store" });
      const result = await response.json();
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (response.status === 403) {
        window.location.replace("/admin/operasional");
        return;
      }
      if (!response.ok) throw new Error(result.error || "Dashboard tidak dapat dimuat.");
      updateDashboard(result.dashboard);
    } catch (error) {
      showMessage(error.message || "Dashboard tidak dapat dimuat. Coba segarkan kembali.", true);
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
    }
  }

  async function loadAdminIdentity() {
    try {
      const response = await fetch("/api/admin", { credentials: "same-origin" });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (response.status === 403) {
        window.location.replace("/admin/operasional");
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Identitas admin tidak dapat dimuat.");
      const user = result.user || {};
      const name = user.name || user.full_name || user.email || "Admin";
      const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
      document.querySelectorAll("[data-control-admin-name]").forEach((element) => { element.textContent = name; });
      document.querySelectorAll("[data-control-initials]").forEach((element) => { element.textContent = initials || "AD"; });
    } catch (error) {
      document.querySelectorAll("[data-control-admin-name]").forEach((element) => { element.textContent = "Identitas tidak tersedia"; });
      showMessage(error.message || "Identitas admin tidak dapat dimuat.", true);
    }
  }

  function closeSearch() {
    searchResults.hidden = true;
    searchInput.setAttribute("aria-expanded", "false");
  }

  function renderSearch(matches) {
    if (!matches.length) {
      searchResults.innerHTML = '<p class="admin-control-search__empty">Tidak ada pemesanan yang cocok.</p>';
      searchResults.hidden = false;
      searchInput.setAttribute("aria-expanded", "true");
      return;
    }
    searchResults.innerHTML = matches.map((item) => {
      const [statusText, statusClass] = keyStatus(item.key_status);
      return `<a class="admin-control-search__result" role="option" href="/admin/bookings">
        <span><strong>${escapeHtml(item.student_name || "Nama belum tersedia")}</strong><small>${escapeHtml(item.nim || "NIM tidak tersedia")} · ${escapeHtml(item.stove_name || "Kompor tidak tersedia")}</small></span>
        <span class="admin-control-badge ${statusClass}">${statusText}</span>
      </a>`;
    }).join("");
    searchResults.hidden = false;
    searchInput.setAttribute("aria-expanded", "true");
  }

  async function searchBookings() {
    const query = searchInput.value.trim();
    if (query.length < 2) {
      if (query.length === 0) closeSearch();
      else {
        searchResults.innerHTML = '<p class="admin-control-search__empty">Masukkan minimal 2 karakter.</p>';
        searchResults.hidden = false;
        searchInput.setAttribute("aria-expanded", "true");
      }
      return;
    }

    if (searchController) searchController.abort();
    searchController = new AbortController();
    try {
      const response = await fetch(`/api/admin/dashboard/search?q=${encodeURIComponent(query)}`, {
        credentials: "same-origin",
        signal: searchController.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Pencarian gagal.");
      renderSearch(result.matches || []);
    } catch (error) {
      if (error.name === "AbortError") return;
      searchResults.innerHTML = `<p class="admin-control-search__empty">${escapeHtml(error.message || "Pencarian gagal.")}</p>`;
      searchResults.hidden = false;
      searchInput.setAttribute("aria-expanded", "true");
    }
  }

  byId("dashboardRefresh").addEventListener("click", loadDashboard);
  searchInput.addEventListener("input", () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(searchBookings, 250);
  });
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeSearch();
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".admin-control-search")) closeSearch();
  });

  loadDashboard();
  loadAdminIdentity();
})();
