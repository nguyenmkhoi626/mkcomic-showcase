/**
 * MKComic Community Engine v2 (Google-Only Auth + Đổi tên + Sửa/Thích/Trả lời bình luận + Rate + View)
 * Nhẹ, không cần thư viện ngoài, tự đồng bộ qua Supabase Cloud.
 */
const MKCommunity = (() => {
  const SESS_KEY = 'mkc_session_v1';
  const LOCAL_RATINGS_KEY = 'mkc_local_ratings_v1';
  const LOCAL_COMMENTS_KEY = 'mkc_local_comments_v1';
  const LOCAL_LIKES_KEY = 'mkc_local_likes_v1';
  const LOCAL_VIEWS_KEY = 'mkc_local_views_v1';

  let cfg = { url: '', anonKey: '', cloud: false };
  let session = null; // { user: { id, email, name, avatar }, access_token, refresh_token, expires_at }
  let statsCache = { views: {}, ratings: {} };

  function _readJson(k, fallback) {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fallback; } catch { return fallback; }
  }
  function _writeJson(k, v) { localStorage.setItem(k, JSON.stringify(v)); }

  function formatViews(n) {
    const num = Number(n) || 0;
    if (num >= 1_000_000) return (num / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (num >= 1_000) return (num / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(num);
  }

  function timeAgo(isoStr) {
    if (!isoStr) return '';
    const diff = Math.max(0, (Date.now() - new Date(isoStr).getTime()) / 1000);
    if (diff < 60) return 'Vừa xong';
    if (diff < 3600) return `${Math.floor(diff / 60)} phút trước`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} giờ trước`;
    if (diff < 2592000) return `${Math.floor(diff / 86400)} ngày trước`;
    return new Date(isoStr).toLocaleDateString('vi-VN');
  }

  function _friendlyError(rawMsg) {
    const m = String(rawMsg || '').toLowerCase();
    if (m.includes('provider is not enabled')) {
      return 'Đăng nhập Google chưa được bật trên Supabase (Authentication → Providers → Google).';
    }
    if (m.includes('rate limit') || m.includes('429')) {
      return 'Bạn thao tác hơi nhanh — đợi vài giây rồi thử lại nhé.';
    }
    if (m.includes('column') && (m.includes('parent_id') || m.includes('updated_at') || m.includes('avatar_url'))) {
      return 'Cần chạy thêm file SQL nâng cấp (supabase_comments_v2.sql) trong Supabase SQL Editor để bật Sửa/Trả lời/Thích bình luận.';
    }
    return rawMsg || 'Có lỗi xảy ra, vui lòng thử lại.';
  }

  function init(communityConfig) {
    const url = (communityConfig?.supabase_url || '').trim().replace(/\/+$/, '');
    const anonKey = (communityConfig?.supabase_anon_key || '').trim();
    cfg = { url, anonKey, cloud: Boolean(url && anonKey) };
    session = _readJson(SESS_KEY, null);
    return cfg;
  }

  function isCloud() { return cfg.cloud; }
  function getUser() { return session?.user || null; }

  async function _ensureFreshToken() {
    if (!cfg.cloud || !session?.refresh_token || !session?.expires_at) return;
    if (Date.now() < session.expires_at - 60_000) return;
    try {
      const r = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      });
      if (r.ok) {
        const res = await r.json();
        if (res?.access_token) {
          session.access_token = res.access_token;
          session.refresh_token = res.refresh_token || session.refresh_token;
          session.expires_at = Date.now() + (res.expires_in || 3600) * 1000;
          _writeJson(SESS_KEY, session);
        }
      }
    } catch {}
  }

  async function _sbFetch(path, opts = {}, useAuth = false) {
    if (useAuth) await _ensureFreshToken();
    const headers = {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    };
    if (useAuth && session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    } else if (!headers.Authorization && !cfg.anonKey.startsWith('sb_publishable_')) {
      headers.Authorization = `Bearer ${cfg.anonKey}`;
    }
    const r = await fetch(`${cfg.url}${path}`, { ...opts, headers });
    const txt = await r.text();
    let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
    if (!r.ok) {
      const msg = data?.msg || data?.error_description || data?.message || data?.error || `HTTP ${r.status}`;
      throw new Error(_friendlyError(msg));
    }
    return data;
  }

  // ============================================================
  // AUTH: GOOGLE 1 CHẠM + ĐỔI TÊN HIỂN THỊ (BIỆT DANH)
  // ============================================================
  async function handleOAuthRedirect() {
    if (!cfg.cloud) return null;
    const h = window.location.hash || '';
    if (!h.includes('access_token=')) return null;
    const params = new URLSearchParams(h.replace(/^#/, ''));
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token') || '';
    const expiresIn = Number(params.get('expires_in') || 3600);
    if (!accessToken) return null;

    try {
      const r = await fetch(`${cfg.url}/auth/v1/user`, {
        headers: { apikey: cfg.anonKey, Authorization: `Bearer ${accessToken}` },
      });
      if (!r.ok) return null;
      const u = await r.json();
      const meta = u.user_metadata || {};
      session = {
        user: {
          id: u.id,
          email: u.email || '',
          name: meta.display_name || meta.full_name || meta.name || (u.email || 'User').split('@')[0],
          avatar: meta.avatar_url || meta.picture || '',
        },
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: Date.now() + expiresIn * 1000,
      };
      _writeJson(SESS_KEY, session);
      history.replaceState(null, '', window.location.pathname + '#/');
      await syncCloudBookmarksToLocal();
      return session.user;
    } catch {
      return null;
    }
  }

  function signInWithGoogle() {
    if (!cfg.cloud) {
      throw new Error('Cần kết nối Supabase Cloud để dùng đăng nhập Google.');
    }
    const redirectTo = window.location.origin + window.location.pathname;
    window.location.href = `${cfg.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`;
  }

  async function updateDisplayName(newName) {
    const user = getUser();
    if (!user) throw new Error('AUTH_REQUIRED');
    const clean = (newName || '').trim().slice(0, 32);
    if (clean.length < 2) throw new Error('Tên hiển thị cần tối thiểu 2 ký tự.');

    if (cfg.cloud) {
      await _sbFetch('/auth/v1/user', {
        method: 'PUT',
        body: JSON.stringify({ data: { display_name: clean } }),
      }, true);
    }
    session.user.name = clean;
    _writeJson(SESS_KEY, session);
    return session.user;
  }

  async function signOut() {
    if (cfg.cloud && session?.access_token) {
      try { await _sbFetch('/auth/v1/logout', { method: 'POST' }, true); } catch {}
    }
    session = null;
    localStorage.removeItem(SESS_KEY);
  }

  // ============================================================
  // BOOKMARKS (TỦ TRUYỆN THEO DÕI)
  // ============================================================
  async function syncCloudBookmarksToLocal() {
    if (!cfg.cloud || !session?.user) return;
    try {
      const rows = await _sbFetch(`/rest/v1/mk_bookmarks?user_id=eq.${session.user.id}&select=manga_id`, {}, true);
      const cloudIds = (rows || []).map(r => r.manga_id);
      const localIds = _readJson('mkc_favs', []);
      const merged = [...new Set([...cloudIds, ...localIds])];
      _writeJson('mkc_favs', merged);
      const missing = localIds.filter(id => !cloudIds.includes(id));
      for (const mid of missing) {
        await _sbFetch('/rest/v1/mk_bookmarks', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({ user_id: session.user.id, manga_id: mid }),
        }, true);
      }
    } catch {}
  }

  async function setBookmarkCloud(mangaId, shouldAdd) {
    if (!cfg.cloud || !session?.user) return;
    try {
      if (shouldAdd) {
        await _sbFetch('/rest/v1/mk_bookmarks', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({ user_id: session.user.id, manga_id: mangaId }),
        }, true);
      } else {
        await _sbFetch(`/rest/v1/mk_bookmarks?user_id=eq.${session.user.id}&manga_id=eq.${encodeURIComponent(mangaId)}`, {
          method: 'DELETE',
        }, true);
      }
    } catch {}
  }

  // ============================================================
  // VIEWS & RATINGS
  // ============================================================
  async function loadAllStats() {
    if (cfg.cloud) {
      try {
        const [vRows, rRows] = await Promise.all([
          _sbFetch('/rest/v1/mk_views?chap_slug=eq.&select=manga_id,view_count'),
          _sbFetch('/rest/v1/mk_ratings?select=manga_id,stars,user_id'),
        ]);
        const views = {};
        for (const r of (vRows || [])) views[r.manga_id] = Number(r.view_count) || 0;

        const agg = {};
        const uid = session?.user?.id || '';
        for (const r of (rRows || [])) {
          const cur = agg[r.manga_id] || { sum: 0, count: 0, myStars: 0 };
          cur.sum += Number(r.stars) || 0;
          cur.count += 1;
          if (uid && r.user_id === uid) cur.myStars = Number(r.stars) || 0;
          agg[r.manga_id] = cur;
        }
        const ratings = {};
        for (const [mid, a] of Object.entries(agg)) {
          ratings[mid] = { avg: a.count ? +(a.sum / a.count).toFixed(1) : 0, count: a.count, myStars: a.myStars };
        }
        statsCache = { views, ratings };
        return statsCache;
      } catch {}
    }

    const views = _readJson(LOCAL_VIEWS_KEY, {});
    const allR = _readJson(LOCAL_RATINGS_KEY, {});
    const uid = session?.user?.id || 'guest';
    const ratings = {};
    for (const [mid, userMap] of Object.entries(allR)) {
      const vals = Object.values(userMap).map(Number).filter(Boolean);
      const avg = vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : 0;
      ratings[mid] = { avg, count: vals.length, myStars: Number(userMap[uid]) || 0 };
    }
    statsCache = { views, ratings };
    return statsCache;
  }

  function getMangaStat(mangaId) {
    return {
      views: statsCache.views[mangaId] || 0,
      rating: statsCache.ratings[mangaId] || { avg: 0, count: 0, myStars: 0 },
    };
  }

  async function recordView(mangaId, chapSlug = '') {
    const dedupeKey = `mkc_v_${mangaId}_${chapSlug}`;
    if (sessionStorage.getItem(dedupeKey)) return;
    sessionStorage.setItem(dedupeKey, '1');

    if (cfg.cloud) {
      try {
        const total = await _sbFetch('/rest/v1/rpc/mk_increment_view', {
          method: 'POST',
          body: JSON.stringify({ p_manga_id: mangaId, p_chap_slug: chapSlug }),
        });
        if (typeof total === 'number') statsCache.views[mangaId] = total;
        return;
      } catch {}
    }

    const views = _readJson(LOCAL_VIEWS_KEY, {});
    views[mangaId] = (Number(views[mangaId]) || 0) + 1;
    _writeJson(LOCAL_VIEWS_KEY, views);
    statsCache.views[mangaId] = views[mangaId];
  }

  async function rateManga(mangaId, stars) {
    const user = getUser();
    if (!user) throw new Error('AUTH_REQUIRED');
    stars = Math.min(5, Math.max(1, Number(stars)));

    if (cfg.cloud) {
      await _sbFetch('/rest/v1/mk_ratings', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({ user_id: user.id, manga_id: mangaId, stars, updated_at: new Date().toISOString() }),
      }, true);
      await loadAllStats();
      return getMangaStat(mangaId).rating;
    }

    const allR = _readJson(LOCAL_RATINGS_KEY, {});
    if (!allR[mangaId]) allR[mangaId] = {};
    allR[mangaId][user.id] = stars;
    _writeJson(LOCAL_RATINGS_KEY, allR);
    await loadAllStats();
    return getMangaStat(mangaId).rating;
  }

  // ============================================================
  // COMMENTS v2: ĐĂNG, TRẢ LỜI (THREAD), SỬA, XÓA, THÍCH (LIKE)
  // ============================================================
  async function getComments(mangaId, chapSlug = '') {
    const uid = session?.user?.id || '';
    if (cfg.cloud) {
      try {
        const rows = await _sbFetch(
          `/rest/v1/mk_comments?manga_id=eq.${encodeURIComponent(mangaId)}&chap_slug=eq.${encodeURIComponent(chapSlug)}&order=created_at.desc&limit=120`
        );
        const list = rows || [];
        // Batch load likes for all fetched comments
        const likeCounts = {};
        const myLiked = new Set();
        if (list.length) {
          try {
            const ids = list.map(c => c.id).join(',');
            const likes = await _sbFetch(`/rest/v1/mk_comment_likes?comment_id=in.(${ids})&select=comment_id,user_id`);
            for (const lk of (likes || [])) {
              likeCounts[lk.comment_id] = (likeCounts[lk.comment_id] || 0) + 1;
              if (uid && lk.user_id === uid) myLiked.add(lk.comment_id);
            }
          } catch {}
        }
        return list.map(c => ({
          ...c,
          like_count: likeCounts[c.id] || 0,
          liked_by_me: myLiked.has(c.id),
        }));
      } catch {
        return [];
      }
    }

    const allC = _readJson(LOCAL_COMMENTS_KEY, {});
    const allL = _readJson(LOCAL_LIKES_KEY, {});
    const list = allC[`${mangaId}__${chapSlug}`] || [];
    return list.map(c => {
      const lkArr = allL[c.id] || [];
      return { ...c, like_count: lkArr.length, liked_by_me: Boolean(uid && lkArr.includes(uid)) };
    });
  }

  async function postComment(mangaId, chapSlug, content, parentId = null) {
    const user = getUser();
    if (!user) throw new Error('AUTH_REQUIRED');
    content = (content || '').trim();
    if (!content) throw new Error('Hãy nhập nội dung bình luận.');
    if (content.length > 1000) throw new Error('Bình luận tối đa 1.000 ký tự.');

    if (cfg.cloud) {
      const payload = {
        user_id: user.id,
        display_name: user.name,
        avatar_url: user.avatar || '',
        manga_id: mangaId,
        chap_slug: chapSlug || '',
        content,
      };
      if (parentId) payload.parent_id = Number(parentId);
      await _sbFetch('/rest/v1/mk_comments', { method: 'POST', body: JSON.stringify(payload) }, true);
      return getComments(mangaId, chapSlug);
    }

    const allC = _readJson(LOCAL_COMMENTS_KEY, {});
    const key = `${mangaId}__${chapSlug || ''}`;
    const list = allC[key] || [];
    list.unshift({
      id: Date.now(),
      user_id: user.id,
      display_name: user.name,
      avatar_url: user.avatar || '',
      manga_id: mangaId,
      chap_slug: chapSlug || '',
      parent_id: parentId ? Number(parentId) : null,
      content,
      created_at: new Date().toISOString(),
      updated_at: null,
    });
    allC[key] = list.slice(0, 150);
    _writeJson(LOCAL_COMMENTS_KEY, allC);
    return getComments(mangaId, chapSlug);
  }

  async function editComment(commentId, newContent, mangaId, chapSlug = '') {
    const user = getUser();
    if (!user) throw new Error('AUTH_REQUIRED');
    newContent = (newContent || '').trim();
    if (!newContent) throw new Error('Nội dung không được để trống.');
    if (newContent.length > 1000) throw new Error('Bình luận tối đa 1.000 ký tự.');

    if (cfg.cloud) {
      await _sbFetch(
        `/rest/v1/mk_comments?id=eq.${commentId}&user_id=eq.${user.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ content: newContent, updated_at: new Date().toISOString() }),
        },
        true
      );
      return getComments(mangaId, chapSlug);
    }

    const allC = _readJson(LOCAL_COMMENTS_KEY, {});
    const key = `${mangaId}__${chapSlug || ''}`;
    for (const c of (allC[key] || [])) {
      if (String(c.id) === String(commentId) && c.user_id === user.id) {
        c.content = newContent;
        c.updated_at = new Date().toISOString();
      }
    }
    _writeJson(LOCAL_COMMENTS_KEY, allC);
    return getComments(mangaId, chapSlug);
  }

  async function toggleCommentLike(commentId, currentlyLiked) {
    const user = getUser();
    if (!user) throw new Error('AUTH_REQUIRED');

    if (cfg.cloud) {
      if (currentlyLiked) {
        await _sbFetch(`/rest/v1/mk_comment_likes?comment_id=eq.${commentId}&user_id=eq.${user.id}`, { method: 'DELETE' }, true);
      } else {
        await _sbFetch('/rest/v1/mk_comment_likes', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({ comment_id: Number(commentId), user_id: user.id }),
        }, true);
      }
      return !currentlyLiked;
    }

    const allL = _readJson(LOCAL_LIKES_KEY, {});
    const arr = allL[commentId] || [];
    allL[commentId] = currentlyLiked ? arr.filter(u => u !== user.id) : [...new Set([...arr, user.id])];
    _writeJson(LOCAL_LIKES_KEY, allL);
    return !currentlyLiked;
  }

  async function getSiteStatus() {
    if (!cfg.cloud) return null;
    try {
      const r = await fetch(`${cfg.url}/rest/v1/mk_site_status?id=eq.1&select=maintenance_mode,title,message,eta`, {
        headers: { apikey: cfg.anonKey, Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!r.ok) return null;
      const rows = await r.json();
      if (Array.isArray(rows) && rows.length > 0) return rows[0];
    } catch {}
    return null;
  }

  async function deleteComment(commentId, mangaId, chapSlug = '') {
    const user = getUser();
    if (!user) return;
    if (cfg.cloud) {
      await _sbFetch(`/rest/v1/mk_comments?id=eq.${commentId}&user_id=eq.${user.id}`, { method: 'DELETE' }, true);
      return getComments(mangaId, chapSlug);
    }
    const allC = _readJson(LOCAL_COMMENTS_KEY, {});
    const key = `${mangaId}__${chapSlug || ''}`;
    allC[key] = (allC[key] || []).filter(
      c => !(String(c.id) === String(commentId) && c.user_id === user.id) && String(c.parent_id) !== String(commentId)
    );
    _writeJson(LOCAL_COMMENTS_KEY, allC);
    return getComments(mangaId, chapSlug);
  }

  return {
    init, isCloud, getUser, formatViews, timeAgo, getSiteStatus,
    handleOAuthRedirect, signInWithGoogle, updateDisplayName, signOut,
    syncCloudBookmarksToLocal, setBookmarkCloud,
    loadAllStats, getMangaStat, recordView, rateManga,
    getComments, postComment, editComment, toggleCommentLike, deleteComment,
  };
})();
