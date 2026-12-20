const APP = {
  catalog: null,
  seriesCache: {},
  chapterCache: {},
  activeCategory: 'all',
  chapSortDesc: true,
  chapFilter: '',
  chapEditionTab: {},
  readerWidth: localStorage.getItem('mkc_reader_w') || 'w-md',
  readerMode: localStorage.getItem('mkc_reader_mode') || 'scroll',
  singlePageIdx: 0,
  currentReader: null,
  lastScrollY: 0,
  viewTimer: null,
};

function clearViewTimer() {
  if (APP.viewTimer) {
    clearInterval(APP.viewTimer);
    APP.viewTimer = null;
  }
}

/** Chỉ tính 1 lượt xem khi người đọc ở lại trong chap và màn hình đang mở đủ 30 giây */
function startQualifiedViewTimer(mangaId, chapSlug) {
  clearViewTimer();
  const dedupeKey = `mkc_v_${mangaId}_${chapSlug}`;
  if (sessionStorage.getItem(dedupeKey)) return;

  let activeSec = 0;
  APP.viewTimer = setInterval(() => {
    if (!APP.currentReader || APP.currentReader.mangaId !== mangaId || APP.currentReader.chap.chap_slug !== chapSlug) {
      clearViewTimer();
      return;
    }
    if (document.visibilityState === 'visible') {
      activeSec += 1;
      if (activeSec >= 30) {
        clearViewTimer();
        MKCommunity.recordView(mangaId, chapSlug);
      }
    }
  }, 1000);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(APP._toastTimer);
  APP._toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2800);
}

async function fetchJson(path) {
  const r = await fetch(path + '?v=' + Math.floor(Date.now() / 60000));
  if (!r.ok) throw new Error('Không tải được dữ liệu: ' + path);
  return r.json();
}

function getHistory() {
  try { return JSON.parse(localStorage.getItem('mkc_history') || localStorage.getItem('mas_history') || '[]'); } catch { return []; }
}

function saveHistory(mangaId, titleVi, coverUrl, chapSlug, chapLabel) {
  const list = getHistory().filter(x => x.mangaId !== mangaId);
  list.unshift({ mangaId, titleVi, coverUrl, chapSlug, chapLabel, ts: Date.now() });
  localStorage.setItem('mkc_history', JSON.stringify(list.slice(0, 15)));
}

function getFavorites() {
  try { return JSON.parse(localStorage.getItem('mkc_favs') || '[]'); } catch { return []; }
}

function isFav(mangaId) {
  return getFavorites().includes(mangaId);
}

async function toggleFav(mangaId, ev) {
  if (ev) { ev.preventDefault(); ev.stopPropagation(); }
  const favs = getFavorites();
  const adding = !favs.includes(mangaId);
  const next = adding ? [mangaId, ...favs] : favs.filter(x => x !== mangaId);
  localStorage.setItem('mkc_favs', JSON.stringify(next));
  MKCommunity.setBookmarkCloud(mangaId, adding);
  showToast(adding ? '♥ Đã lưu vào Theo dõi' : 'Đã bỏ Theo dõi');
  renderCategoryBar();
  route();
}

async function _sha256Hex(str) {
  try {
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  return '';
}

async function _checkMaintenanceBypass(maintCfg) {
  const params = new URLSearchParams(location.search);
  const previewVal = params.get('preview');
  if (previewVal === 'off' || previewVal === '0') {
    sessionStorage.removeItem('mkc_maint_bypass');
    return false;
  }
  // Trên máy cá nhân (localhost / 127.0.0.1) luôn cho chủ web xem bình thường (trừ khi cố tình ?preview=off để test)
  if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
    return true;
  }
  if (previewVal && maintCfg?.bypass_hash) {
    const h = await _sha256Hex(previewVal.trim());
    if (h && h === maintCfg.bypass_hash) {
      sessionStorage.setItem('mkc_maint_bypass', maintCfg.bypass_hash);
      return true;
    }
  }
  const saved = sessionStorage.getItem('mkc_maint_bypass');
  return Boolean(saved && maintCfg?.bypass_hash && saved === maintCfg.bypass_hash);
}

function renderMaintenanceScreen(maint) {
  document.title = `${maint.title || 'Bảo trì hệ thống'} — MKComic`;
  document.getElementById('topbar').style.display = 'none';
  document.getElementById('cat-bar').style.display = 'none';
  document.getElementById('footer').style.display = 'none';
  document.getElementById('read-progress').style.width = '0%';
  updateMobileNav('', false);
  const appEl = document.getElementById('app');
  appEl.className = 'container';
  appEl.innerHTML = `
    <div style="min-height:82vh;display:flex;align-items:center;justify-content:center;padding:20px 10px;">
      <div style="max-width:480px;width:100%;background:var(--surface);border:1px solid var(--border-hi);border-radius:18px;padding:34px 26px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.65);">
        <img src="logo.svg" alt="MKComic" style="width:58px;height:58px;margin-bottom:14px;filter:drop-shadow(0 0 18px rgba(168,85,247,.4));" />
        <div style="display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.45);color:#fcd34d;font-size:12px;font-weight:700;margin-bottom:14px;">
          🛠️ ĐANG BẢO TRÌ HỆ THỐNG
        </div>
        <h1 style="margin:0 0 10px;font-size:21px;line-height:1.35;">${esc(maint.title || 'MKComic đang nâng cấp hệ thống')}</h1>
        <p style="margin:0 0 18px;color:var(--muted);font-size:14px;line-height:1.6;">
          ${esc(maint.message || 'Chúng tôi đang cập nhật chap mới và bảo trì máy chủ. Mong bạn quay lại sau ít phút!')}
        </p>
        ${maint.eta ? `<div style="background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:10px;padding:10px 14px;font-size:13px;color:#cbd5e1;margin-bottom:18px;">⏰ ${esc(maint.eta)}</div>` : ''}
        <button class="btn" onclick="location.reload()">🔄 Thử tải lại trang</button>
      </div>
    </div>
  `;
}

async function ensureCatalog() {
  if (!APP.catalog) {
    APP.catalog = await fetchJson('data/catalog.json');
    MKCommunity.init(APP.catalog.community || {});
    // Kiểm tra trạng thái bảo trì (nếu catalog.json HOẶC Supabase mk_site_status đang BẬT -> đóng bảo trì!)
    const baseMaint = Object.assign({ enabled: false }, APP.catalog.maintenance || {});
    try {
      if (typeof MKCommunity.getSiteStatus === 'function') {
        const liveStatus = await MKCommunity.getSiteStatus();
        if (liveStatus && typeof liveStatus.maintenance_mode === 'boolean') {
          baseMaint.enabled = Boolean(baseMaint.enabled || liveStatus.maintenance_mode);
          if (liveStatus.maintenance_mode) {
            if (liveStatus.title) baseMaint.title = liveStatus.title;
            if (liveStatus.message) baseMaint.message = liveStatus.message;
            if (liveStatus.eta !== undefined && liveStatus.eta !== null) baseMaint.eta = liveStatus.eta;
          }
        }
      }
    } catch {}
    APP.maintenance = baseMaint;
    APP.maintenanceBypassed = await _checkMaintenanceBypass(baseMaint);

    const googleUser = await MKCommunity.handleOAuthRedirect();
    if (googleUser) {
      showToast('Xin chào ' + googleUser.name + '!');
    }
    if (!baseMaint.enabled || APP.maintenanceBypassed) {
      await MKCommunity.loadAllStats();
    }
  }
  return APP.catalog;
}

async function getSeriesInfo(mangaId) {
  if (!APP.seriesCache[mangaId]) {
    APP.seriesCache[mangaId] = await fetchJson(`data/${mangaId}/info.json`);
  }
  return APP.seriesCache[mangaId];
}

async function getChapterData(mangaId, chapSlug) {
  const key = `${mangaId}/${chapSlug}`;
  if (!APP.chapterCache[key]) {
    APP.chapterCache[key] = await fetchJson(`data/${mangaId}/${chapSlug}.json`);
  }
  return APP.chapterCache[key];
}

// ============================================================
// HEADER USER BUTTON & MOBILE NAV
// ============================================================
function renderTopAuthButton() {
  const box = document.getElementById('top-actions');
  const u = MKCommunity.getUser();
  if (u) {
    const ch = (u.name || u.email || 'U')[0].toUpperCase();
    const av = u.avatar
      ? `<img class="avatar-img" src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer" />`
      : `<span class="avatar-dot">${esc(ch)}</span>`;
    box.innerHTML = `<a class="user-chip" href="#/account">${av}<span class="hide-mobile">${esc(u.name)}</span></a>`;
  } else {
    box.innerHTML = `<button class="btn sm" onclick="openAuthModal('in')">Đăng nhập</button>`;
  }
}

function updateMobileNav(activeId, visible = true) {
  const nav = document.getElementById('mobile-nav');
  if (!nav) return;
  nav.style.display = visible ? '' : 'none';
  document.querySelectorAll('.mnav-item').forEach(el => el.classList.remove('active'));
  const target = document.getElementById(activeId);
  if (target) target.classList.add('active');
}

function renderCategoryBar() {
  const bar = document.getElementById('cat-bar');
  if (!APP.catalog) return;
  const series = APP.catalog.series || [];
  const cats = APP.catalog.categories || [
    { id: 'manga', label: 'Manga' },
    { id: 'manhwa', label: 'Manhwa' },
    { id: 'manhua', label: 'Manhua' },
    { id: 'truyen_viet', label: 'Truyện Việt' },
  ];
  const favCount = getFavorites().filter(id => series.some(s => s.manga_id === id)).length;

  const tabs = [
    { id: 'all', label: 'Tất cả', count: series.length, hash: '#/' },
    ...cats.map(c => ({
      id: c.id,
      label: c.label,
      count: series.filter(s => (s.category || 'manga') === c.id).length,
      hash: '#/cat/' + c.id,
    })),
    { id: 'favorites', label: '♥ Theo dõi', count: favCount, hash: '#/favorites' },
  ];

  bar.innerHTML = tabs.map(t => `
    <a class="cat-tab ${APP.activeCategory === t.id ? 'active' : ''}" href="${t.hash}">
      <span>${esc(t.label)}</span>
      <span class="cat-count">${t.count}</span>
    </a>
  `).join('');
}

// ============================================================
// AUTH MODAL (GOOGLE 1 CHẠM)
// ============================================================
function openAuthModal() {
  const errEl = document.getElementById('auth-error');
  if (errEl) errEl.textContent = '';
  document.getElementById('auth-modal').classList.add('open');
}

function closeAuthModal() {
  document.getElementById('auth-modal').classList.remove('open');
}

function handleGoogleLogin() {
  try {
    MKCommunity.signInWithGoogle();
  } catch (e) {
    document.getElementById('auth-error').textContent = e.message;
  }
}

async function handleUpdateName(ev) {
  ev.preventDefault();
  const inp = document.getElementById('profile-name-input');
  if (!inp) return;
  try {
    const u = await MKCommunity.updateDisplayName(inp.value);
    showToast('Đã đổi tên hiển thị thành: ' + u.name);
    renderAccount();
  } catch (e) {
    showToast(e.message);
  }
}

async function handleSignOut() {
  await MKCommunity.signOut();
  showToast('Đã đăng xuất.');
  location.hash = '#/';
  route();
}

// ============================================================
// HOME VIEW (MOBILE-FIRST COMPACT CARDS + ★ + 👁)
// ============================================================
function renderHome(filterQuery = '') {
  const cat = APP.catalog;
  const appEl = document.getElementById('app');
  appEl.className = 'container';
  document.getElementById('topbar').style.display = '';
  document.getElementById('cat-bar').style.display = '';
  document.getElementById('search-wrap').style.display = '';
  document.getElementById('footer').style.display = '';
  document.getElementById('read-progress').style.width = '0%';
  document.title = `${cat.site_name || 'MKComic'} — Đọc Truyện Tranh Sắc Nét`;

  renderTopAuthButton();
  renderCategoryBar();
  updateMobileNav(
    APP.activeCategory === 'favorites' ? 'mnav-fav' :
    APP.activeCategory !== 'all' ? 'mnav-cat' : 'mnav-home',
    true
  );

  const q = filterQuery.trim().toLowerCase();
  const favSet = new Set(getFavorites());
  const catsMeta = cat.categories || [];
  const curCatObj = catsMeta.find(c => c.id === APP.activeCategory);

  const series = (cat.series || []).filter(s => {
    if (APP.activeCategory === 'favorites' && !favSet.has(s.manga_id)) return false;
    if (APP.activeCategory !== 'all' && APP.activeCategory !== 'favorites' && (s.category || 'manga') !== APP.activeCategory) return false;
    if (!q) return true;
    return (
      (s.title_vi || '').toLowerCase().includes(q) ||
      (s.title_original || '').toLowerCase().includes(q) ||
      (s.category_label || '').toLowerCase().includes(q) ||
      (s.character_names || []).some(n => n.toLowerCase().includes(q))
    );
  });

  const hist = getHistory().filter(h => (cat.series || []).some(s => s.manga_id === h.mangaId));
  const continueHtml = (!q && APP.activeCategory === 'all' && hist.length) ? `
    <div class="section-head"><h2 class="section-title">🕒 Đọc tiếp</h2></div>
    <div class="continue-strip">
      ${hist.map(h => `
        <a class="continue-card" href="#/read/${encodeURIComponent(h.mangaId)}/${encodeURIComponent(h.chapSlug)}">
          <img src="${esc(h.coverUrl)}" alt="${esc(h.titleVi)}" loading="lazy" />
          <div style="min-width:0;">
            <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(h.titleVi)}</div>
            <div style="color:var(--muted);font-size:12px;margin-top:3px;">Tiếp tục ${esc(h.chapLabel)} →</div>
          </div>
        </a>
      `).join('')}
    </div>
  ` : '';

  const sectionHeading =
    APP.activeCategory === 'favorites' ? '♥ Truyện đang theo dõi' :
    curCatObj ? `${curCatObj.label} — ${curCatObj.desc || ''}` :
    (q ? `Tìm kiếm: "${filterQuery}"` : 'Truyện mới cập nhật');

  const emptyHtml = APP.activeCategory === 'favorites'
    ? `<div class="empty-box"><img src="logo.svg" alt="" /><h3>Chưa theo dõi truyện nào</h3><p>Bấm biểu tượng ♥ trên bìa truyện để lưu lại.</p></div>`
    : `<div class="empty-box"><img src="logo.svg" alt="" /><h3>${esc(curCatObj ? curCatObj.label : 'Mục này')} đang cập nhật</h3><p>Truyện mới sẽ sớm ra mắt tại đây.</p></div>`;

  appEl.innerHTML = `
    <div class="hero">
      <img class="hero-watermark" src="logo.svg" alt="" />
      <div>
        <h1><img src="logo.svg" alt="" style="width:24px;height:24px;" /> ${esc(cat.site_name || 'MKComic')}</h1>
        <p>${esc(cat.site_tagline || 'Manga · Manhwa · Manhua · Truyện Việt')}</p>
      </div>
      <div class="hero-badges">
        <span class="badge">${cat.total_series} bộ</span>
        <span class="badge">${cat.total_chapters} chương</span>
      </div>
    </div>

    ${continueHtml}

    <div class="section-head">
      <h2 class="section-title">${esc(sectionHeading)}</h2>
      <span style="font-size:12px;color:var(--muted);">${series.length} bộ</span>
    </div>

    ${series.length ? `
      <div class="manga-grid">
        ${series.map(s => {
          const st = MKCommunity.getMangaStat(s.manga_id);
          const starTxt = st.rating.count ? `★ ${st.rating.avg}` : '★ Mới';
          const viewTxt = MKCommunity.formatViews(st.views);
          return `
          <a class="manga-card" href="#/manga/${encodeURIComponent(s.manga_id)}">
            <div class="cover-box">
              <img src="${esc(s.cover_url)}" alt="${esc(s.title_vi)}" loading="lazy" />
              <span class="cat-tag-float">${esc(s.category_label || 'Manga')}</span>
              <button class="fav-float ${favSet.has(s.manga_id) ? 'on' : ''}" title="Theo dõi" onclick="toggleFav('${esc(s.manga_id)}', event)">♥</button>
              <span class="chap-pill">${esc(s.latest_chapter)}</span>
              ${s.fanmade_count ? `<span class="fanmade-pill-float">+${s.fanmade_count} Fanmade</span>` : ''}
            </div>
            <div class="manga-meta">
              <div class="manga-title">${esc(s.title_vi)}</div>
              <div class="manga-stats">
                <span class="stat-star">${starTxt}</span>
                <span>•</span>
                <span>👁 ${viewTxt}</span>
                <span>•</span>
                <span>${s.chapter_count} ch</span>
              </div>
            </div>
          </a>`;
        }).join('')}
      </div>
    ` : emptyHtml}
  `;
}

// ============================================================
// COMMENTS v2 COMPONENT (THÍCH ♥, TRẢ LỜI NHÁNH ↩, SỬA ✎, XÓA)
// ============================================================
const CMT_STATE = {}; // stores comments cache by containerId for inline edit/reply

function _renderAvatarHtml(name, avatarUrl, size = 26) {
  if (avatarUrl) {
    return `<img class="avatar-img" src="${esc(avatarUrl)}" alt="" referrerpolicy="no-referrer" style="width:${size}px;height:${size}px;flex-shrink:0;" />`;
  }
  const initial = (name || 'U')[0].toUpperCase();
  return `<span class="avatar-dot" style="width:${size}px;height:${size}px;flex-shrink:0;">${esc(initial)}</span>`;
}

function _renderSingleComment(c, containerId, mangaId, chapSlug, user, rootParentId) {
  const isMine = user && String(user.id) === String(c.user_id);
  const replyParent = rootParentId || c.id;
  const editedBadge = c.updated_at ? `<span class="edited-tag">(đã sửa)</span>` : '';
  return `
    <div class="comment-item" id="cmt-row-${esc(containerId)}-${c.id}">
      ${_renderAvatarHtml(c.display_name, c.avatar_url, rootParentId ? 22 : 28)}
      <div class="comment-body">
        <div class="comment-head">
          <div>
            <strong>${esc(c.display_name)}</strong>
            <span style="color:var(--muted);margin-left:6px;">${MKCommunity.timeAgo(c.created_at)}</span>
            ${editedBadge}
          </div>
        </div>
        <div class="comment-text" id="cmt-text-${esc(containerId)}-${c.id}">${esc(c.content)}</div>
        <div class="comment-actions">
          <button class="cmt-act-btn ${c.liked_by_me ? 'liked' : ''}" onclick="handleLikeComment(${c.id}, ${c.liked_by_me ? 'true' : 'false'}, '${esc(containerId)}', '${esc(mangaId)}', '${esc(chapSlug)}')">
            ${c.liked_by_me ? '♥' : '♡'} Thích${c.like_count ? ` (${c.like_count})` : ''}
          </button>
          <button class="cmt-act-btn" onclick="openReplyBox(${c.id}, ${replyParent}, '${esc(c.display_name)}', '${esc(containerId)}', '${esc(mangaId)}', '${esc(chapSlug)}')">
            ↩ Trả lời
          </button>
          ${isMine ? `<button class="cmt-act-btn" onclick="openEditBox(${c.id}, '${esc(containerId)}', '${esc(mangaId)}', '${esc(chapSlug)}')">✎ Sửa</button>` : ''}
          ${isMine ? `<button class="cmt-act-btn danger" onclick="removeComment('${esc(c.id)}', '${esc(containerId)}', '${esc(mangaId)}', '${esc(chapSlug)}')">Xóa</button>` : ''}
        </div>
        <div id="cmt-inline-${esc(containerId)}-${c.id}"></div>
      </div>
    </div>
  `;
}

async function renderCommentsInto(containerId, mangaId, chapSlug = '') {
  const box = document.getElementById(containerId);
  if (!box) return;
  const user = MKCommunity.getUser();
  const list = await MKCommunity.getComments(mangaId, chapSlug);
  CMT_STATE[containerId] = Object.fromEntries(list.map(c => [String(c.id), c]));

  // Group into root comments (newest first) + replies (oldest first for natural reading)
  const roots = list.filter(c => !c.parent_id);
  const repliesByParent = {};
  for (const c of list) {
    if (c.parent_id) {
      const pk = String(c.parent_id);
      if (!repliesByParent[pk]) repliesByParent[pk] = [];
      repliesByParent[pk].push(c);
    }
  }
  for (const arr of Object.values(repliesByParent)) arr.reverse();

  const threadsHtml = roots.map(r => {
    const reps = repliesByParent[String(r.id)] || [];
    return (
      _renderSingleComment(r, containerId, mangaId, chapSlug, user, null) +
      (reps.length ? `<div class="cmt-replies">${reps.map(rep => _renderSingleComment(rep, containerId, mangaId, chapSlug, user, r.id)).join('')}</div>` : '')
    );
  }).join('');

  box.innerHTML = `
    <div class="comments-card">
      <div class="section-head" style="margin-bottom:10px;">
        <h3 class="section-title">💬 Bình luận (${list.length})</h3>
        ${!user ? `<button class="btn sec sm" onclick="openAuthModal()">Đăng nhập Google để bình luận</button>` : `<span style="font-size:12px;color:var(--muted);">Bình luận với tên <strong style="color:var(--white);">${esc(user.name)}</strong></span>`}
      </div>
      <form class="comment-form" onsubmit="submitComment(event, '${esc(containerId)}', '${esc(mangaId)}', '${esc(chapSlug)}')">
        <textarea id="cmt-input-${esc(containerId)}" rows="2" placeholder="${user ? 'Chia sẻ cảm nhận của bạn...' : 'Bấm để đăng nhập Google và bình luận...'}" ${!user ? 'onclick="openAuthModal()" readonly' : ''}></textarea>
        ${user ? `<div style="display:flex;justify-content:flex-end;"><button class="btn sm" type="submit">Gửi bình luận</button></div>` : ''}
      </form>
      <div id="cmt-list-${esc(containerId)}">
        ${roots.length ? threadsHtml : '<div style="color:var(--muted);font-size:13px;padding:6px 0;">Chưa có bình luận nào. Hãy là người đầu tiên mở bát!</div>'}
      </div>
    </div>
  `;
}

async function submitComment(ev, containerId, mangaId, chapSlug) {
  ev.preventDefault();
  const inp = document.getElementById('cmt-input-' + containerId);
  if (!inp) return;
  try {
    await MKCommunity.postComment(mangaId, chapSlug, inp.value, null);
    showToast('Đã đăng bình luận!');
    renderCommentsInto(containerId, mangaId, chapSlug);
  } catch (e) {
    if (e.message === 'AUTH_REQUIRED') openAuthModal();
    else showToast(e.message);
  }
}

function openReplyBox(anchorId, rootParentId, targetName, containerId, mangaId, chapSlug) {
  if (!MKCommunity.getUser()) { showToast('Đăng nhập Google để trả lời nhé!'); return openAuthModal(); }
  const slot = document.getElementById(`cmt-inline-${containerId}-${anchorId}`);
  if (!slot) return;
  slot.innerHTML = `
    <div class="cmt-inline-box">
      <textarea id="reply-ta-${anchorId}" rows="2" placeholder="Trả lời ${esc(targetName)}...">@${esc(targetName)} </textarea>
      <div style="display:flex;gap:6px;justify-content:flex-end;">
        <button class="btn sec sm" type="button" onclick="this.closest('.cmt-inline-box').remove()">Hủy</button>
        <button class="btn sm" type="button" onclick="sendReply(${anchorId}, ${rootParentId}, '${esc(containerId)}', '${esc(mangaId)}', '${esc(chapSlug)}')">Gửi trả lời</button>
      </div>
    </div>
  `;
  const ta = document.getElementById(`reply-ta-${anchorId}`);
  if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
}

async function sendReply(anchorId, rootParentId, containerId, mangaId, chapSlug) {
  const ta = document.getElementById(`reply-ta-${anchorId}`);
  if (!ta) return;
  try {
    await MKCommunity.postComment(mangaId, chapSlug, ta.value, rootParentId);
    showToast('Đã gửi câu trả lời!');
    renderCommentsInto(containerId, mangaId, chapSlug);
  } catch (e) { showToast(e.message); }
}

function openEditBox(commentId, containerId, mangaId, chapSlug) {
  const cur = CMT_STATE[containerId]?.[String(commentId)];
  const slot = document.getElementById(`cmt-inline-${containerId}-${commentId}`);
  if (!cur || !slot) return;
  slot.innerHTML = `
    <div class="cmt-inline-box">
      <textarea id="edit-ta-${commentId}" rows="2">${esc(cur.content)}</textarea>
      <div style="display:flex;gap:6px;justify-content:flex-end;">
        <button class="btn sec sm" type="button" onclick="this.closest('.cmt-inline-box').remove()">Hủy</button>
        <button class="btn sm" type="button" onclick="saveEditComment(${commentId}, '${esc(containerId)}', '${esc(mangaId)}', '${esc(chapSlug)}')">Lưu chỉnh sửa</button>
      </div>
    </div>
  `;
  document.getElementById(`edit-ta-${commentId}`)?.focus();
}

async function saveEditComment(commentId, containerId, mangaId, chapSlug) {
  const ta = document.getElementById(`edit-ta-${commentId}`);
  if (!ta) return;
  try {
    await MKCommunity.editComment(commentId, ta.value, mangaId, chapSlug);
    showToast('Đã cập nhật bình luận!');
    renderCommentsInto(containerId, mangaId, chapSlug);
  } catch (e) { showToast(e.message); }
}

async function handleLikeComment(commentId, currentlyLiked, containerId, mangaId, chapSlug) {
  try {
    await MKCommunity.toggleCommentLike(commentId, currentlyLiked);
    renderCommentsInto(containerId, mangaId, chapSlug);
  } catch (e) {
    if (e.message === 'AUTH_REQUIRED') { showToast('Đăng nhập Google để thích bình luận nhé!'); openAuthModal(); }
    else showToast(e.message);
  }
}

async function removeComment(commentId, containerId, mangaId, chapSlug) {
  if (!confirm('Xóa bình luận này?')) return;
  await MKCommunity.deleteComment(commentId, mangaId, chapSlug);
  showToast('Đã xóa bình luận.');
  renderCommentsInto(containerId, mangaId, chapSlug);
}

// ============================================================
// SERIES DETAIL VIEW (CÓ ĐÁNH GIÁ 1-5★, LƯỢT XEM 👁, BÌNH LUẬN)
// ============================================================
async function renderSeriesDetail(mangaId) {
  const appEl = document.getElementById('app');
  appEl.className = 'container';
  document.getElementById('topbar').style.display = '';
  document.getElementById('cat-bar').style.display = 'none';
  document.getElementById('search-wrap').style.display = 'none';
  document.getElementById('footer').style.display = '';
  document.getElementById('read-progress').style.width = '0%';
  renderTopAuthButton();
  updateMobileNav('mnav-home', true);

  appEl.innerHTML = '<div style="padding:40px;color:var(--muted);">Đang tải thông tin truyện...</div>';
  const info = await getSeriesInfo(mangaId);
  document.title = `${info.title_vi} — MKComic`;

  const st = MKCommunity.getMangaStat(mangaId);
  const chapsAsc = info.chapters || [];
  const origChaps = chapsAsc.filter(c => (c.edition || 'original') !== 'fanmade');
  const fanChaps = chapsAsc.filter(c => c.edition === 'fanmade');
  const hasFanmade = fanChaps.length > 0;
  if (!APP.chapEditionTab[mangaId]) {
    APP.chapEditionTab[mangaId] = origChaps.length ? 'original' : 'fanmade';
  }
  const activeTab = hasFanmade ? APP.chapEditionTab[mangaId] : 'original';
  const activeListAsc = activeTab === 'fanmade' ? fanChaps : origChaps;
  const firstChap = activeListAsc[0] || chapsAsc[0];
  const latestChap = activeListAsc[activeListAsc.length - 1] || chapsAsc[chapsAsc.length - 1];
  const histItem = getHistory().find(h => h.mangaId === mangaId);
  const fav = isFav(mangaId);
  const castCount = (info.characters || []).length;

  const editionTabsHtml = hasFanmade ? `
    <div class="edition-tabs" role="tablist" aria-label="Phân loại bản truyện">
      <button type="button" class="edition-tab ${activeTab === 'original' ? 'active' : ''}" onclick="setChapEditionTab('${esc(mangaId)}', 'original')">
        📖 Dịch gốc <span class="edition-count">${origChaps.length}</span>
      </button>
      <button type="button" class="edition-tab is-fanmade ${activeTab === 'fanmade' ? 'active' : ''}" onclick="setChapEditionTab('${esc(mangaId)}', 'fanmade')">
        🎨 Fanmade <span class="edition-count">${fanChaps.length}</span>
      </button>
    </div>
    ${activeTab === 'fanmade' ? `
      <div class="edition-note">
        🎨 <strong>Bản Fanmade (tiếp nối mạch Light Novel):</strong> Các chương nối tiếp sau phần Manhwa gốc (từ Chap 173 trở đi) do studio AI dựng theo nét vẽ &amp; cốt truyện Light Novel chuẩn để đọc cá nhân.
      </div>
    ` : ''}
  ` : '';

  appEl.innerHTML = `
    <div style="margin-bottom:10px;"><a class="btn sec sm" href="#/">← Quay lại</a></div>
    <div class="detail-hero">
      <img class="detail-cover" src="${esc(info.cover_url)}" alt="${esc(info.title_vi)}" />
      <div class="detail-info">
        <h1>${esc(info.title_vi)}</h1>
        <div class="detail-orig">
          <span class="badge cat-${esc(info.category || 'manga')}">${esc(info.category_label || 'Manga')}</span>
          ${hasFanmade ? `<span class="badge-fanmade">🎨 Có ${fanChaps.length} chap Fanmade</span>` : ''}
          <span>👁 ${MKCommunity.formatViews(st.views)}</span>
          <span>• ${origChaps.length} gốc${hasFanmade ? ` + ${fanChaps.length} fanmade` : ''}</span>
        </div>
        <div class="detail-desc">${esc(info.story_summary || info.setting_and_tone || '')}</div>
        <div class="rating-box" id="rating-box"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${histItem ? `<a class="btn" href="#/read/${encodeURIComponent(mangaId)}/${encodeURIComponent(histItem.chapSlug)}">▶ Đọc tiếp (${esc(histItem.chapLabel)})</a>` : (firstChap ? `<a class="btn" href="#/read/${encodeURIComponent(mangaId)}/${encodeURIComponent(firstChap.chap_slug)}">▶ Đọc từ đầu</a>` : '')}
          ${latestChap && latestChap !== firstChap ? `<a class="btn sec" href="#/read/${encodeURIComponent(mangaId)}/${encodeURIComponent(latestChap.chap_slug)}">⚡ ${esc(latestChap.chap_label)}${latestChap.edition === 'fanmade' ? ' (Fanmade)' : ''}</a>` : ''}
          ${hasFanmade && activeTab !== 'fanmade' && fanChaps[0] ? `<button class="btn sec" onclick="setChapEditionTab('${esc(mangaId)}', 'fanmade')" style="border-color:rgba(168,85,247,.55);color:#e9d5ff;">🎨 Xem ${fanChaps.length} chap Fanmade</button>` : ''}
          <button class="btn sec ${fav ? 'fav-on' : ''}" onclick="toggleFav('${esc(mangaId)}')">${fav ? '♥ Đang theo dõi' : '♡ Theo dõi'}</button>
          ${castCount ? `<button class="btn sec" onclick="openCastModal('${esc(mangaId)}')">🎭 Nhân vật (${castCount})</button>` : ''}
        </div>
      </div>
    </div>

    <div class="section-head">
      <h2 class="section-title">📑 Danh sách chương (${hasFanmade ? activeListAsc.length : chapsAsc.length})</h2>
      <div class="chap-tools">
        <input id="chap-filter-input" type="search" placeholder="Lọc số chap..." value="${esc(APP.chapFilter)}" oninput="onFilterChapters(this.value, '${esc(mangaId)}')" />
        <button class="btn sec sm" onclick="toggleChapSort('${esc(mangaId)}')">${APP.chapSortDesc ? '↓ Mới nhất' : '↑ Cũ nhất'}</button>
      </div>
    </div>
    ${editionTabsHtml}
    <div id="chap-list-box" class="chap-list"></div>

    <div id="series-comments"></div>
  `;
  drawRatingBox(mangaId);
  drawChapterList(info);
  renderCommentsInto('series-comments', mangaId, '');
}

// ============================================================
// CAST POPUP MODAL (TÌM KIẾM TRONG 50-100 NHÂN VẬT KHÔNG CHE MỤC LỤC)
// ============================================================
function openCastModal(mangaId) {
  const info = APP.seriesCache[mangaId];
  if (!info) return;
  APP._castList = info.characters || [];
  document.getElementById('cast-modal-title').textContent = `🎭 Danh sách nhân vật (${APP._castList.length})`;
  const inp = document.getElementById('cast-search-input');
  if (inp) inp.value = '';
  filterCastModal('');
  document.getElementById('cast-modal').classList.add('open');
}

function closeCastModal() {
  document.getElementById('cast-modal').classList.remove('open');
}

function filterCastModal(query) {
  const box = document.getElementById('cast-modal-list');
  if (!box) return;
  const q = (query || '').trim().toLowerCase();
  const list = (APP._castList || []).filter(c => {
    if (!q) return true;
    return (
      (c.name || '').toLowerCase().includes(q) ||
      (c.faction || '').toLowerCase().includes(q) ||
      (c.role || '').toLowerCase().includes(q) ||
      (c.aliases || []).some(a => String(a).toLowerCase().includes(q))
    );
  });
  box.innerHTML = list.length ? list.map(c => `
    <div class="cast-row">
      <div class="cast-row-head">
        <strong style="font-size:13.5px;">${esc(c.name)}</strong>
        ${c.gender ? `<span class="badge">${esc(c.gender)}</span>` : ''}
        ${c.faction ? `<span class="badge" style="color:#cbd5e1;">${esc(c.faction)}</span>` : ''}
      </div>
      ${c.aliases && c.aliases.length ? `<div style="font-size:11.5px;color:var(--muted);margin-bottom:3px;">Biệt danh: ${esc(c.aliases.join(', '))}</div>` : ''}
      <div style="color:#cfd6e6;line-height:1.45;">${esc(c.role || '')}</div>
    </div>
  `).join('') : '<div style="color:var(--muted);text-align:center;padding:20px;">Không tìm thấy nhân vật khớp từ khóa.</div>';
}

function drawRatingBox(mangaId) {
  const box = document.getElementById('rating-box');
  if (!box) return;
  const r = MKCommunity.getMangaStat(mangaId).rating;
  const lit = r.myStars || Math.round(r.avg || 0);
  box.innerHTML = `
    <div class="stars-row">
      ${[1,2,3,4,5].map(n => `<button class="star-btn ${n <= lit ? 'lit' : ''}" title="Chấm ${n} sao" onclick="handleRate('${esc(mangaId)}', ${n})">★</button>`).join('')}
    </div>
    <div class="rating-meta">
      ${r.count ? `<strong>${r.avg} / 5</strong> (${r.count} đánh giá)${r.myStars ? ` • Bạn chấm ${r.myStars}★` : ''}` : 'Chưa có đánh giá — chạm sao để chấm điểm!'}
    </div>
  `;
}

async function handleRate(mangaId, stars) {
  try {
    await MKCommunity.rateManga(mangaId, stars);
    drawRatingBox(mangaId);
    showToast(`Đã đánh giá ${stars}★ — cảm ơn bạn!`);
  } catch (e) {
    if (e.message === 'AUTH_REQUIRED') {
      showToast('Đăng nhập để chấm sao truyện nhé!');
      openAuthModal('in');
    } else {
      showToast(e.message);
    }
  }
}

function setChapEditionTab(mangaId, tab) {
  APP.chapEditionTab[mangaId] = tab;
  renderSeriesDetail(mangaId);
}

function drawChapterList(info) {
  const box = document.getElementById('chap-list-box');
  if (!box) return;
  const allChaps = info.chapters || [];
  const hasFanmade = allChaps.some(c => c.edition === 'fanmade');
  const activeTab = hasFanmade ? (APP.chapEditionTab[info.manga_id] || 'original') : 'original';
  let list = hasFanmade
    ? allChaps.filter(c => activeTab === 'fanmade' ? c.edition === 'fanmade' : (c.edition || 'original') !== 'fanmade')
    : [...allChaps];
  if (APP.chapSortDesc) list.reverse();
  const q = APP.chapFilter.trim().toLowerCase();
  if (q) {
    list = list.filter(c => c.chap_label.toLowerCase().includes(q) || c.chap_slug.toLowerCase().includes(q) || (c.summary_vi || '').toLowerCase().includes(q));
  }
  box.innerHTML = list.length ? list.map(c => {
    const isFan = c.edition === 'fanmade';
    return `
    <a class="chap-row ${isFan ? 'is-fanmade' : ''}" href="#/read/${encodeURIComponent(info.manga_id)}/${encodeURIComponent(c.chap_slug)}">
      <div class="chap-row-top">
        <span style="display:inline-flex;align-items:center;gap:6px;">
          ${esc(c.chap_label)}
          ${isFan ? '<span class="badge-fanmade">Fanmade</span>' : ''}
        </span>
        <span style="color:var(--muted);font-size:11.5px;font-weight:500;">${c.page_count} trang</span>
      </div>
      ${c.summary_vi ? `<div class="chap-row-sum">${esc(c.summary_vi)}</div>` : ''}
    </a>`;
  }).join('') : '<div style="color:var(--muted);">Không tìm thấy chương khớp bộ lọc.</div>';
}

function onFilterChapters(val, mangaId) {
  APP.chapFilter = val;
  if (APP.seriesCache[mangaId]) drawChapterList(APP.seriesCache[mangaId]);
}

function toggleChapSort(mangaId) {
  APP.chapSortDesc = !APP.chapSortDesc;
  renderSeriesDetail(mangaId);
}

// ============================================================
// ACCOUNT VIEW (#/account)
// ============================================================
function renderAccount() {
  const appEl = document.getElementById('app');
  appEl.className = 'container';
  document.getElementById('topbar').style.display = '';
  document.getElementById('cat-bar').style.display = 'none';
  document.getElementById('search-wrap').style.display = 'none';
  document.getElementById('footer').style.display = '';
  document.getElementById('read-progress').style.width = '0%';
  document.title = 'Tài khoản — MKComic';
  renderTopAuthButton();
  updateMobileNav('mnav-acc', true);

  const u = MKCommunity.getUser();
  const favIds = getFavorites();
  const seriesMap = Object.fromEntries((APP.catalog.series || []).map(s => [s.manga_id, s]));
  const favSeries = favIds.map(id => seriesMap[id]).filter(Boolean);
  const hist = getHistory();

  if (!u) {
    appEl.innerHTML = `
      <div class="empty-box" style="max-width:420px;margin:24px auto;">
        <img src="logo.svg" alt="MKComic" />
        <h3>Tài khoản MKComic</h3>
        <p style="margin-bottom:16px;">Đăng nhập để lưu truyện theo dõi, đánh giá và bình luận.</p>
        <button class="btn-google" style="max-width:260px;margin:0 auto;" onclick="handleGoogleLogin()">
          <svg viewBox="0 0 24 24" width="18" height="18"><path fill="#EA4335" d="M12 5.04c1.94 0 3.51.68 4.75 1.81l3.48-3.48C18.08 1.38 15.27 0 12 0 7.31 0 3.25 2.69 1.28 6.61l4.06 3.15C6.31 6.91 8.93 5.04 12 5.04z"/><path fill="#4285F4" d="M23.49 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46c-.28 1.5-1.12 2.77-2.39 3.63l3.7 2.87c2.16-2 3.72-4.94 3.72-8.71z"/><path fill="#FBBC05" d="M5.34 14.24A7.18 7.18 0 0 1 4.96 12c0-.78.14-1.53.38-2.24L1.28 6.61A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.06-3.15z"/><path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.7-2.87c-1.07.72-2.44 1.15-4.25 1.15-3.07 0-5.69-1.87-6.66-4.72l-4.06 3.15C3.25 21.31 7.31 24 12 24z"/></svg>
          <span>Tiếp tục với Google</span>
        </button>
      </div>
    `;
    return;
  }

  appEl.innerHTML = `
    <div class="hero">
      <div style="display:flex;align-items:flex-start;gap:13px;flex:1;min-width:240px;">
        ${_renderAvatarHtml(u.name, u.avatar, 48)}
        <div>
          <h1 style="font-size:19px;margin:0 0 3px;">${esc(u.name)}</h1>
          <p>${esc(u.email)}</p>
          <form class="profile-edit-row" onsubmit="handleUpdateName(event)">
            <input id="profile-name-input" type="text" value="${esc(u.name)}" maxlength="32" placeholder="Đổi tên hiển thị" />
            <button class="btn sec sm" type="submit">Đổi tên</button>
          </form>
        </div>
      </div>
      <button class="btn sec sm" onclick="handleSignOut()">Đăng xuất</button>
    </div>

    <div class="section-head"><h2 class="section-title">♥ Tủ truyện đang theo dõi (${favSeries.length})</h2></div>
    ${favSeries.length ? `
      <div class="manga-grid" style="margin-bottom:24px;">
        ${favSeries.map(s => `
          <a class="manga-card" href="#/manga/${encodeURIComponent(s.manga_id)}">
            <div class="cover-box">
              <img src="${esc(s.cover_url)}" alt="${esc(s.title_vi)}" loading="lazy" />
              <span class="chap-pill">${esc(s.latest_chapter)}</span>
              ${s.fanmade_count ? `<span class="fanmade-pill-float">+${s.fanmade_count} Fanmade</span>` : ''}
            </div>
            <div class="manga-meta"><div class="manga-title">${esc(s.title_vi)}</div></div>
          </a>
        `).join('')}
      </div>
    ` : '<p style="color:var(--muted);margin-bottom:24px;">Bạn chưa theo dõi bộ truyện nào.</p>'}

    <div class="section-head"><h2 class="section-title">🕒 Lịch sử đọc gần đây (${hist.length})</h2></div>
    ${hist.length ? `
      <div class="chap-list">
        ${hist.map(h => `
          <a class="chap-row" href="#/read/${encodeURIComponent(h.mangaId)}/${encodeURIComponent(h.chapSlug)}">
            <div class="chap-row-top"><span>${esc(h.titleVi)}</span><span style="color:var(--muted);font-size:12px;">${esc(h.chapLabel)} →</span></div>
          </a>
        `).join('')}
      </div>
    ` : '<p style="color:var(--muted);">Chưa có lịch sử đọc.</p>'}
  `;
}

// ============================================================
// PRO MOBILE READER VIEW (THUMB BAR + CHAPTER COMMENTS)
// ============================================================
async function renderReader(mangaId, chapSlug) {
  const appEl = document.getElementById('app');
  appEl.className = 'container reader-container';
  document.getElementById('topbar').style.display = 'none';
  document.getElementById('footer').style.display = 'none';
  updateMobileNav('', false);
  toggleDialogueDrawer(false);

  appEl.innerHTML = '<div style="padding:60px;text-align:center;color:var(--muted);">Đang tải chương...</div>';
  const [info, chap] = await Promise.all([getSeriesInfo(mangaId), getChapterData(mangaId, chapSlug)]);
  document.title = `${chap.chap_label} — ${info.title_vi} | MKComic`;

  saveHistory(mangaId, info.title_vi, info.cover_url, chapSlug, chap.chap_label);

  const chaps = info.chapters || [];
  const curMeta = chaps.find(c => c.chap_slug === chapSlug);
  const curEdition = (curMeta?.edition || chap.edition || 'original') === 'fanmade' ? 'fanmade' : 'original';
  APP.chapEditionTab[mangaId] = curEdition;
  const sameEdChaps = chaps.filter(c => ((c.edition || 'original') === 'fanmade' ? 'fanmade' : 'original') === curEdition);
  const curIdx = sameEdChaps.findIndex(c => c.chap_slug === chapSlug);
  const prevChap = curIdx > 0 ? sameEdChaps[curIdx - 1] : null;
  const nextChap = curIdx >= 0 && curIdx < sameEdChaps.length - 1 ? sameEdChaps[curIdx + 1] : null;

  APP.currentReader = { mangaId, info, chap, prevChap, nextChap };
  APP.singlePageIdx = 0;

  const dBody = document.getElementById('drawer-body');
  const dPages = chap.dialogue_by_page || {};
  const dEntries = Object.entries(dPages);
  dBody.innerHTML = `
    ${chap.summary_vi ? `<div style="background:var(--surface2);padding:10px 12px;border-radius:9px;margin-bottom:14px;"><strong>Tóm tắt:</strong><br/>${esc(chap.summary_vi)}</div>` : ''}
    ${dEntries.length ? dEntries.map(([pg, lines]) => `
      <div style="margin-bottom:12px;">
        <div style="color:var(--white);font-weight:700;margin-bottom:4px;">Trang ${esc(pg)}</div>
        ${lines.map(l => `<div style="margin-bottom:3px;color:#cbd5e1;">• ${esc(l)}</div>`).join('')}
      </div>
    `).join('') : '<div style="color:var(--muted);">Không có dữ liệu lời thoại đi kèm.</div>'}
  `;

  drawReaderView();
  startQualifiedViewTimer(mangaId, chapSlug);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function drawReaderView() {
  const ctx = APP.currentReader;
  if (!ctx) return;
  const { mangaId, info, chap, prevChap, nextChap } = ctx;
  const chaps = info.chapters || [];
  const pages = chap.pages || [];

  const isSingle = APP.readerMode === 'single';
  const isWebtoon = (info.category || '') === 'manhwa' || (info.category || '') === 'manhua';
  const wtCls = isWebtoon ? ' webtoon-mode' : '';
  const curP = pages[APP.singlePageIdx];
  const dimAttr = (p) => (p && p.width && p.height ? `width="${Number(p.width)}" height="${Number(p.height)}"` : '');
  const renderPageSlot = (p, i, eager) => {
    if (!p) return '';
    // [Public Showcase] Protected canvas renderer lives in Private Core.
    const srcAttr = eager
      ? `src="${esc(p.url)}" fetchpriority="${i === 0 ? 'high' : 'auto'}"`
      : `data-src="${esc(p.url)}" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"`;
    return `<img class="reader-page-img" data-pidx="${i + 1}" ${srcAttr} ${dimAttr(p)} decoding="async" alt="Trang ${esc(p.page || i + 1)}" />`;
  };
  const pagesHtml = isSingle
    ? `
      <div class="reader-pages ${APP.readerWidth}${wtCls}" onclick="stepSinglePage(1)" oncontextmenu="return false;" ondragstart="return false;" style="cursor:pointer;">
        ${renderPageSlot(curP, APP.singlePageIdx, true)}
      </div>
      <div class="reader-after">
        <div class="reader-bottom-nav">
          <button class="btn sec" onclick="stepSinglePage(-1)" ${APP.singlePageIdx <= 0 ? 'disabled' : ''}>← Trang trước</button>
          <span style="font-weight:700;">Trang ${APP.singlePageIdx + 1} / ${pages.length}</span>
          <button class="btn" onclick="stepSinglePage(1)">${APP.singlePageIdx < pages.length - 1 ? 'Trang sau →' : (nextChap ? 'Sang ' + esc(nextChap.chap_label) + ' →' : 'Hết chương')}</button>
        </div>
        <div id="chap-comments"></div>
      </div>
    `
    : `
      <div class="reader-pages ${APP.readerWidth}${wtCls}" onclick="toggleReaderBars()" oncontextmenu="return false;" ondragstart="return false;">
        ${pages.map((p, i) => renderPageSlot(p, i, i < 4)).join('')}
      </div>
      <div class="reader-after">
        <div class="reader-bottom-nav">
          ${prevChap ? `<a class="btn sec" href="#/read/${encodeURIComponent(mangaId)}/${encodeURIComponent(prevChap.chap_slug)}">← ${esc(prevChap.chap_label)}</a>` : '<span></span>'}
          <a class="btn sec" href="#/manga/${encodeURIComponent(mangaId)}">📑 Mục lục</a>
          ${nextChap ? `<a class="btn" href="#/read/${encodeURIComponent(mangaId)}/${encodeURIComponent(nextChap.chap_slug)}">${esc(nextChap.chap_label)} →</a>` : '<span class="badge">Hết chap mới nhất</span>'}
        </div>
        <div id="chap-comments"></div>
      </div>
    `;

  const origOpts = chaps.filter(c => (c.edition || 'original') !== 'fanmade');
  const fanOpts = chaps.filter(c => c.edition === 'fanmade');
  const hasBothEd = origOpts.length > 0 && fanOpts.length > 0;
  const isCurFanmade = (chap.edition === 'fanmade') || fanOpts.some(c => c.chap_slug === chap.chap_slug);
  const chapOptionsHtml = hasBothEd
    ? `
      <optgroup label="📖 Dịch gốc">
        ${origOpts.map(c => `<option value="${esc(c.chap_slug)}" ${c.chap_slug === chap.chap_slug ? 'selected' : ''}>${esc(c.chap_label)}</option>`).join('')}
      </optgroup>
      <optgroup label="🎨 Fanmade">
        ${fanOpts.map(c => `<option value="${esc(c.chap_slug)}" ${c.chap_slug === chap.chap_slug ? 'selected' : ''}>${esc(c.chap_label)} (Fanmade)</option>`).join('')}
      </optgroup>
    `
    : chaps.map(c => `<option value="${esc(c.chap_slug)}" ${c.chap_slug === chap.chap_slug ? 'selected' : ''}>${esc(c.chap_label)}</option>`).join('');

  document.getElementById('app').innerHTML = `
    <div class="reader-toolbar" id="reader-toolbar">
      <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
        <a class="btn sec sm" href="#/" title="Trang chủ MKComic"><img src="logo.svg" alt="" style="width:15px;height:15px;" /></a>
        <a class="btn sec sm" href="#/manga/${encodeURIComponent(mangaId)}">← ${esc(info.title_vi)}</a>
        ${isCurFanmade ? '<span class="badge-fanmade">🎨 Fanmade</span>' : ''}
        <select onchange="location.hash = '#/read/${encodeURIComponent(mangaId)}/' + this.value">
          ${chapOptionsHtml}
        </select>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <button class="btn sec sm" onclick="toggleReaderMode()">${isSingle ? '📜 Cuộn' : '📄 Trang'}</button>
        <select class="hide-mobile" onchange="setReaderWidth(this.value)">
          <option value="w-sm" ${APP.readerWidth === 'w-sm' ? 'selected' : ''}>Gọn (720px)</option>
          <option value="w-md" ${APP.readerWidth === 'w-md' ? 'selected' : ''}>Chuẩn (920px)</option>
          <option value="w-lg" ${APP.readerWidth === 'w-lg' ? 'selected' : ''}>Rộng (1280px)</option>
          <option value="w-full" ${APP.readerWidth === 'w-full' ? 'selected' : ''}>Toàn màn hình</option>
        </select>
        <button class="btn sec sm" onclick="toggleDialogueDrawer()">📜 Thoại</button>
      </div>
    </div>

    ${pagesHtml}

    <div class="page-counter-float" id="page-float">${isSingle ? `${APP.singlePageIdx + 1}` : '1'} / ${pages.length}</div>

    <div class="reader-thumb-bar" id="reader-thumb-bar">
      <a class="thumb-btn ${!prevChap ? 'disabled' : ''}" href="${prevChap ? `#/read/${encodeURIComponent(mangaId)}/${encodeURIComponent(prevChap.chap_slug)}` : '#'}">← Trước</a>
      <a class="thumb-btn" href="#/manga/${encodeURIComponent(mangaId)}">📑 Chap</a>
      <button class="thumb-btn" onclick="scrollToChapComments()">💬 B.luận</button>
      <a class="thumb-btn primary ${!nextChap ? 'disabled' : ''}" href="${nextChap ? `#/read/${encodeURIComponent(mangaId)}/${encodeURIComponent(nextChap.chap_slug)}` : '#'}">Sau →</a>
    </div>
  `;

  setupSmartImagePreloader(isSingle, pages);
  renderCommentsInto('chap-comments', mangaId, chap.chap_slug);
}

// [Public Showcase Edition] Image Anti-Scrape Canvas Unscrambler is maintained in the Private Core repository.
function drawProtectedCanvas() { /* Private Core Module */ }

function setupSmartImagePreloader(isSingle, pages) {
  if (APP._imgObserver) {
    APP._imgObserver.disconnect();
    APP._imgObserver = null;
  }
  if (isSingle) {
    const curCanvas = document.querySelector('.reader-page-canvas');
    if (curCanvas && pages[APP.singlePageIdx]) {
      drawProtectedCanvas(curCanvas, pages[APP.singlePageIdx]);
    }
    // Chế độ từng trang: âm thầm tải sẵn 2 trang kế tiếp vào HTTP cache
    for (let k = 1; k <= 2; k++) {
      const nxt = pages[APP.singlePageIdx + k];
      if (nxt?.url) { const pre = new Image(); pre.src = nxt.url; }
    }
    return;
  }

  // 1. Hỗ trợ trang không mã hóa (tương thích ngược)
  const lazyImgs = Array.from(document.querySelectorAll('img.reader-page-img[data-src]'));
  const canvases = Array.from(document.querySelectorAll('canvas.reader-page-canvas'));
  if (!lazyImgs.length && !canvases.length) return;

  const drawnSet = new Set();
  const MAX_LIVE_CANVASES = 12;

  const recycleDistantCanvases = () => {
    if (drawnSet.size <= MAX_LIVE_CANVASES) return;
    const vh = window.innerHeight || 800;
    const scored = Array.from(drawnSet).map(cv => {
      const r = cv.getBoundingClientRect();
      const centerDist = Math.abs((r.top + r.bottom) * 0.5 - vh * 0.5);
      return { cv, dist: centerDist };
    });
    scored.sort((a, b) => b.dist - a.dist);
    while (drawnSet.size > MAX_LIVE_CANVASES && scored.length) {
      const far = scored.shift();
      if (!far || far.dist < vh * 3.0) break;
      far.cv.width = 1;
      far.cv.height = 1;
      far.cv.dataset.state = '';
      drawnSet.delete(far.cv);
    }
  };

  const paintCanvas = (cv) => {
    const idx = Number(cv.dataset.pidx0);
    const pObj = pages[idx];
    if (!pObj) return;
    drawProtectedCanvas(cv, pObj, (doneCv) => {
      drawnSet.add(doneCv);
      recycleDistantCanvases();
    });
  };

  // Vẽ ngay 3 trang đầu tiên để hiển thị tức thì
  canvases.slice(0, 3).forEach(paintCanvas);

  if (!('IntersectionObserver' in window)) {
    lazyImgs.forEach(img => { img.src = img.dataset.src; img.removeAttribute('data-src'); });
    canvases.forEach(paintCanvas);
    return;
  }

  APP._imgObserver = new IntersectionObserver((entries, obs) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const el = en.target;
      if (el.tagName === 'CANVAS') {
        paintCanvas(el);
      } else if (el.dataset.src) {
        el.src = el.dataset.src;
        el.removeAttribute('data-src');
        obs.unobserve(el);
      }
    }
  }, { rootMargin: '1600px 0px' });

  lazyImgs.forEach(img => APP._imgObserver.observe(img));
  canvases.forEach(cv => APP._imgObserver.observe(cv));
}

function scrollToChapComments() {
  const el = document.getElementById('chap-comments');
  if (el) el.scrollIntoView({ behavior: 'smooth' });
}

function toggleReaderBars() {
  const tb = document.getElementById('reader-toolbar');
  const bb = document.getElementById('reader-thumb-bar');
  const shouldHide = tb ? !tb.classList.contains('autohide') : false;
  if (tb) tb.classList.toggle('autohide', shouldHide);
  if (bb) bb.classList.toggle('autohide', shouldHide);
}

function toggleReaderMode() {
  APP.readerMode = APP.readerMode === 'scroll' ? 'single' : 'scroll';
  localStorage.setItem('mkc_reader_mode', APP.readerMode);
  drawReaderView();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function setReaderWidth(w) {
  APP.readerWidth = w;
  localStorage.setItem('mkc_reader_w', w);
  drawReaderView();
}

function stepSinglePage(delta) {
  const ctx = APP.currentReader;
  if (!ctx) return;
  const total = ctx.chap.pages.length;
  const next = APP.singlePageIdx + delta;
  if (next >= 0 && next < total) {
    APP.singlePageIdx = next;
    drawReaderView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  } else if (next >= total && ctx.nextChap) {
    location.hash = `#/read/${encodeURIComponent(ctx.mangaId)}/${encodeURIComponent(ctx.nextChap.chap_slug)}`;
  }
}

function toggleDialogueDrawer(forceState) {
  const el = document.getElementById('dialogue-drawer');
  const open = forceState !== undefined ? forceState : !el.classList.contains('open');
  el.classList.toggle('open', open);
}

// Progress bar + auto-hide reader bars + page tracker
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  const backBtn = document.getElementById('back-top-btn');
  if (backBtn) backBtn.classList.toggle('show', y > 450);

  if (!APP.currentReader) {
    document.getElementById('read-progress').style.width = '0%';
    return;
  }
  const docH = document.documentElement.scrollHeight - window.innerHeight;
  const pct = docH > 0 ? Math.min(100, Math.max(0, (y / docH) * 100)) : 0;
  document.getElementById('read-progress').style.width = pct.toFixed(1) + '%';

  const tb = document.getElementById('reader-toolbar');
  const bb = document.getElementById('reader-thumb-bar');
  if (tb && APP.readerMode === 'scroll') {
    if (y > 160 && y > APP.lastScrollY + 14) {
      tb.classList.add('autohide');
      if (bb) bb.classList.add('autohide');
    } else if (y < APP.lastScrollY - 14 || y < 80) {
      tb.classList.remove('autohide');
      if (bb) bb.classList.remove('autohide');
    }
  }
  APP.lastScrollY = y;

  if (APP.readerMode === 'scroll') {
    const imgs = document.querySelectorAll('.reader-page-img');
    const mid = window.innerHeight * 0.4;
    let current = 1;
    for (const img of imgs) {
      const r = img.getBoundingClientRect();
      if (r.top <= mid) current = Number(img.dataset.pidx) || current;
    }
    const badge = document.getElementById('page-float');
    if (badge) badge.textContent = `${current} / ${imgs.length}`;
  }
}, { passive: true });

document.addEventListener('keydown', (e) => {
  if (!APP.currentReader || ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (APP.readerMode === 'single') {
    if (e.key === 'ArrowRight') stepSinglePage(1);
    if (e.key === 'ArrowLeft') stepSinglePage(-1);
  } else {
    if (e.key === 'ArrowRight' && APP.currentReader.nextChap) {
      location.hash = `#/read/${encodeURIComponent(APP.currentReader.mangaId)}/${encodeURIComponent(APP.currentReader.nextChap.chap_slug)}`;
    }
    if (e.key === 'ArrowLeft' && APP.currentReader.prevChap) {
      location.hash = `#/read/${encodeURIComponent(APP.currentReader.mangaId)}/${encodeURIComponent(APP.currentReader.prevChap.chap_slug)}`;
    }
  }
});

// Router
async function route() {
  clearViewTimer();
  closeCastModal();
  try {
    await ensureCatalog();
    // Chế độ Bảo Trì: chặn toàn bộ trang cho khách, riêng Admin có link ?preview=... vẫn vào test bình thường
    const oldBanner = document.getElementById('mk-maint-admin-bar');
    if (oldBanner) oldBanner.remove();
    if (APP.maintenance?.enabled && !APP.maintenanceBypassed) {
      APP.currentReader = null;
      document.body.classList.remove('in-reader');
      renderMaintenanceScreen(APP.maintenance);
      return;
    }
    if (APP.maintenance?.enabled && APP.maintenanceBypassed) {
      const bar = document.createElement('div');
      bar.id = 'mk-maint-admin-bar';
      bar.style.cssText = 'background:#78350f;color:#fef3c7;font-size:12px;padding:6px 12px;text-align:center;position:relative;z-index:99;display:flex;justify-content:center;align-items:center;gap:10px;flex-wrap:wrap;';
      bar.innerHTML = '<span>🚧 <strong>WEB ĐANG BẢO TRÌ VỚI KHÁCH</strong> — Bạn đang xem ở chế độ Quản trị.</span><a href="?preview=off" style="color:#fff;text-decoration:underline;font-weight:700;">Xem thử màn hình bảo trì</a>';
      document.body.prepend(bar);
    }
    const hash = location.hash || '#/';
    const mRead = hash.match(/^#\/read\/([^/]+)\/([^/]+)/);
    const mManga = hash.match(/^#\/manga\/([^/]+)/);
    const mCat = hash.match(/^#\/cat\/([^/]+)/);
    document.body.classList.toggle('in-reader', Boolean(mRead));
    if (mRead) {
      APP.currentReader = null;
      await renderReader(decodeURIComponent(mRead[1]), decodeURIComponent(mRead[2]));
    } else if (mManga) {
      APP.currentReader = null;
      APP.chapFilter = '';
      await renderSeriesDetail(decodeURIComponent(mManga[1]));
    } else if (hash === '#/account') {
      APP.currentReader = null;
      renderAccount();
    } else if (hash === '#/favorites') {
      APP.currentReader = null;
      APP.activeCategory = 'favorites';
      renderHome(document.getElementById('search-input').value || '');
    } else if (mCat) {
      APP.currentReader = null;
      APP.activeCategory = decodeURIComponent(mCat[1]);
      renderHome(document.getElementById('search-input').value || '');
    } else {
      APP.currentReader = null;
      APP.activeCategory = 'all';
      renderHome(document.getElementById('search-input').value || '');
    }
  } catch (e) {
    document.getElementById('app').innerHTML = `<div class="hero"><div><h1>Không thể tải dữ liệu</h1><p>Vui lòng thử tải lại trang sau giây lát.</p></div></div>`;
  }
}

// ============================================================
// LIGHTWEIGHT AMBIENT PARTICLES (22 HẠT SIÊU NHẸ — TỰ TẮT KHI ĐỌC CHƯƠNG)
// ============================================================
(function initParticles() {
  const canvas = document.getElementById('bg-particles');
  if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const COLORS = ['rgba(255,255,255,0.42)', 'rgba(56,189,248,0.34)', 'rgba(168,85,247,0.32)', 'rgba(244,63,94,0.28)'];
  let w = 0, h = 0;
  const dots = [];

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });

  const count = w < 768 ? 16 : 24;
  for (let i = 0; i < count; i++) {
    dots.push({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.9 + Math.random() * 1.7,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.12 - Math.random() * 0.24,
      c: COLORS[i % COLORS.length],
    });
  }

  function frame() {
    requestAnimationFrame(frame);
    if (document.visibilityState !== 'visible' || document.body.classList.contains('in-reader')) return;
    ctx.clearRect(0, 0, w, h);
    for (const d of dots) {
      d.x += d.vx;
      d.y += d.vy;
      if (d.y < -10) { d.y = h + 10; d.x = Math.random() * w; }
      if (d.x < -10) d.x = w + 10;
      if (d.x > w + 10) d.x = -10;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = d.c;
      ctx.fill();
    }
  }
  requestAnimationFrame(frame);
})();

document.getElementById('search-input').addEventListener('input', (e) => {
  if (!location.hash || location.hash === '#/' || location.hash.startsWith('#/cat/') || location.hash === '#/favorites') {
    renderHome(e.target.value);
  }
});
window.addEventListener('hashchange', route);
route();
