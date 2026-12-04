/* =========================================================
   CineScope — mood-driven movie / TV / anime discovery
   Data: TMDB. Playback: vidsrc, vidlink, multiembed, vidnest.
   ========================================================= */
(() => {
"use strict";

const TMDB_API_KEY = "d7ff494718186ed94ee75cf73c1a3214";

// Accounts (optional): paste your Firebase web-app config here to turn on sign-in and cross-device sync.
const FIREBASE_CONFIG = null;
const FB_VER = "10.12.2";

const API = {
    base: "https://api.themoviedb.org/3",
    sm: "https://image.tmdb.org/t/p/w185",
    img: "https://image.tmdb.org/t/p/w342",
    imgLg: "https://image.tmdb.org/t/p/w500",
    bg: "https://image.tmdb.org/t/p/w1280",
    logo: "https://image.tmdb.org/t/p/w92"
};

// ---- Playback sources (third-party embed providers) ----
const PLAY_SOURCES = [
    {
        key: "vidsrc",
        label: "Vidsrc",
        movie: (id) => `https://vidsrc.me/embed/movie?tmdb=${id}`,
        tv: (id, s, e) => `https://vidsrc.me/embed/tv?tmdb=${id}&season=${s}&episode=${e}`
    },
    {
        key: "vidlink",
        label: "Vidlink",
        movie: (id) => `https://vidlink.pro/movie/${id}`,
        tv: (id, s, e) => `https://vidlink.pro/tv/${id}/${s}/${e}`
    },
    {
        key: "multiembed",
        label: "MultiEmbed",
        movie: (id) => `https://multiembed.mov/?video_id=${id}&tmdb=1`,
        tv: (id, s, e) => `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}`
    },
    {
        key: "vidnest",
        label: "Vidnest",
        movie: (id) => `https://vidnest.fun/movie/${id}`,
        tv: (id, s, e) => `https://vidnest.fun/tv/${id}/${s}/${e}`
    }
];

const DEFAULT_ACCENT = "#c6ff3d";
const svg = (w, h, inner) => "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#1d1a2a"/>${inner}</svg>`);
const NO_POSTER = svg(300, 450, `<text x="50%" y="50%" fill="#6b6780" font-family="sans-serif" font-size="18" text-anchor="middle">No poster</text>`);
const NO_FACE = svg(100, 100, `<text x="50%" y="62%" fill="#6b6780" font-family="sans-serif" font-size="36" text-anchor="middle">?</text>`);

const MOODS = [
    { key: "", label: "Anything", emoji: "✨" },
    { key: "cozy", label: "Cozy", emoji: "🛋️", movie: "35|10751|10749", tv: "35|10751", anime: "35" },
    { key: "mind", label: "Mind-bending", emoji: "🌀", movie: "878|9648|53", tv: "10765|9648", anime: "10765" },
    { key: "action", label: "Adrenaline", emoji: "⚡", movie: "28|12", tv: "10759", anime: "10759" },
    { key: "heart", label: "Heartfelt", emoji: "💛", movie: "18|10749", tv: "18", anime: "18" },
    { key: "spooky", label: "Spooky", emoji: "👻", movie: "27|53", tv: "9648", anime: "9648" },
    { key: "laugh", label: "Laugh out loud", emoji: "😂", movie: "35", tv: "35", anime: "35" },
    { key: "anim", label: "Animated", emoji: "🎈", movie: "16", tv: "16", anime: null }
];

/* ---------- DOM ---------- */
const $ = (id) => document.getElementById(id);
const els = {
    home: $("homeView"), browse: $("browseView"), detail: $("detailView"), page: $("detailPage"),
    trending: $("trendingGrid"), popular: $("popularGrid"), tv: $("tvGrid"), anime: $("animeGrid"),
    palette: $("palette"), pInput: $("paletteInput"), pList: $("paletteList"),
    surprise: $("surprise"), slotImg: $("slotImg"), slotInfo: $("slotInfo"),
    drawer: $("drawer"), scrim: $("scrim"), dList: $("drawerList"),
    toast: $("toast"), intro: $("introOverlay"),
    contactBtn: $("contactToggleBtn"), contact: $("contactDropdown"),
    wlCount: $("wlCount"), stack: $("heroStack"), progress: $("heroProgress")
};
const browseGrids = [els.popular, els.tv, els.anime];

/* ---------- Utilities ---------- */
const escapeHTML = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const yearOf = (i) => (i.release_date || i.first_air_date || "").slice(0, 4) || "—";
const ratingOf = (i) => (i.vote_average ? i.vote_average.toFixed(1) : "N/A");
const posterURL = (p, size = API.img) => (p ? size + p : NO_POSTER);
const typeOf = (i, fallback) => i.media_type === "tv" || (!i.media_type && i.first_air_date && !i.release_date) ? "tv" : i.media_type === "movie" ? "movie" : fallback || "movie";
const isAnime = (i) => (i.genres || []).some((g) => g.name.toLowerCase() === "animation") && i.original_language === "ja";
const rand = (n) => Math.floor(Math.random() * n);
const skeletons = (n = 8) => '<div class="skeleton-card"></div>'.repeat(n);
const withType = (list = [], t) => list.map((x) => ({ ...x, media_type: t }));

let toastTimer;
function showToast(msg, ms = 2200) {
    els.toast.textContent = msg;
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove("show"), ms);
}

/* ---------- Fetch (cache + abort) ---------- */
const cache = new Map();
async function tmdb(endpoint, params = {}, signal) {
    const url = `${API.base}${endpoint}?${new URLSearchParams({ api_key: TMDB_API_KEY, language: "en-US", ...params })}`;
    const hit = cache.get(url);
    if (hit && Date.now() - hit.t < 300000) return hit.data;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`TMDB ${res.status}`);
    const data = await res.json();
    cache.set(url, { data, t: Date.now() });
    return data;
}

/* ---------- Dynamic accent colour ---------- */
const colorCache = new Map();
function accentFrom(url) {
    if (!url) return Promise.resolve(DEFAULT_ACCENT);
    if (colorCache.has(url)) return Promise.resolve(colorCache.get(url));
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            let out = DEFAULT_ACCENT;
            try {
                const c = document.createElement("canvas");
                c.width = 24; c.height = 36;
                const ctx = c.getContext("2d", { willReadFrequently: true });
                ctx.drawImage(img, 0, 0, 24, 36);
                const d = ctx.getImageData(0, 0, 24, 36).data;
                let r = 0, g = 0, b = 0, w = 0;
                for (let i = 0; i < d.length; i += 4) {
                    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
                    if (mx < 50) continue;
                    const s = (mx - mn) / mx, wt = s * s + 0.02;
                    r += d[i] * wt; g += d[i + 1] * wt; b += d[i + 2] * wt; w += wt;
                }
                if (w) {
                    r /= w; g /= w; b /= w;
                    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn;
                    let h = 0;
                    if (dl) h = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4;
                    h = Math.round(((h * 60) + 360) % 360);
                    const s = dl ? Math.max(70, Math.round((dl / mx) * 100)) : 0;
                    out = s < 15 ? DEFAULT_ACCENT : `hsl(${h} ${Math.min(s, 100)}% 62%)`;
                }
            } catch { /* tainted canvas etc. */ }
            colorCache.set(url, out);
            resolve(out);
        };
        img.onerror = () => resolve(DEFAULT_ACCENT);
        img.src = url;
    });
}
const setAccent = (c) => document.documentElement.style.setProperty("--accent", c);

/* ---------- Watchlist ---------- */
const WL_KEY = "cinescope:watchlist";
const registry = new Map();
let watchlist = [];
try { watchlist = JSON.parse(localStorage.getItem(WL_KEY)) || []; } catch { watchlist = []; }
watchlist.forEach((w) => registry.set(w.key, w));

const keyOf = (id, type) => `${type}:${id}`;
let wlTab = "todo";

const EP_KEY = "cinescope:eps", PR_KEY = "cinescope:progress";
let epsSeen = {}, progress = {};
try { epsSeen = JSON.parse(localStorage.getItem(EP_KEY)) || {}; } catch { epsSeen = {}; }
try { progress = JSON.parse(localStorage.getItem(PR_KEY)) || {}; } catch { progress = {}; }
const saveEps = () => { try { localStorage.setItem(EP_KEY, JSON.stringify(epsSeen)); } catch { /* storage blocked */ } };
const savePR = () => { try { localStorage.setItem(PR_KEY, JSON.stringify(progress)); } catch { /* storage blocked */ } };
const inWL = (key) => watchlist.some((w) => w.key === key);
function register(item, fallbackType) {
    const type = typeOf(item, fallbackType);
    const key = keyOf(item.id, type);
    registry.set(key, { key, id: item.id, type, title: item.title || item.name || "Unknown", poster_path: item.poster_path, year: yearOf(item), release: item.release_date || item.first_air_date || "" });
    return { key, type };
}
function saveWL() { try { localStorage.setItem(WL_KEY, JSON.stringify(watchlist)); } catch { /* storage blocked */ } }

function toggleWL(key) {
    if (!key) return;
    if (inWL(key)) {
        watchlist = watchlist.filter((w) => w.key !== key);
        showToast("Removed from watchlist");
    } else {
        const item = registry.get(key);
        if (!item) return;
        const waiting = !!item.release && item.release > today();
        watchlist.unshift({ ...item, waiting });
        showToast(waiting ? "Saved ♥ We'll flag it when it's out" : "Added to watchlist ♥");
        els.wlCount.classList.remove("bump"); void els.wlCount.offsetWidth; els.wlCount.classList.add("bump");
    }
    saveWL();
    refreshWL();
}

function toggleWatched(key) {
    if (!key) return;
    let w = watchlist.find((x) => x.key === key);
    if (!w) {
        const item = registry.get(key);
        if (!item) return;
        w = { ...item, watched: true };
        watchlist.unshift(w);
    } else w.watched = !w.watched;
    saveWL();
    refreshWL();
    showToast(w.watched ? "Marked as watched ✓" : "Moved back to To watch");
}

function refreshWL() {
    const todo = watchlist.filter((w) => !w.watched), done = watchlist.filter((w) => w.watched);
    els.wlCount.textContent = todo.length;
    $("wlTodoN").textContent = todo.length;
    $("wlDoneN").textContent = done.length;
    document.querySelectorAll("[data-wltab]").forEach((b) => { const on = b.dataset.wltab === wlTab; b.classList.toggle("active", on); b.setAttribute("aria-selected", String(on)); });
    document.querySelectorAll("[data-seen]").forEach((b) => {
        const on = !!watchlist.find((w) => w.key === b.dataset.key)?.watched;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
        const tx = b.querySelector(".sn-tx");
        if (tx) tx.textContent = on ? "Watched" : "Mark watched";
    });
    document.querySelectorAll("[data-fav]").forEach((b) => {
        const on = inWL(b.dataset.key);
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
        const tx = b.querySelector(".wl-tx");
        if (tx) tx.textContent = on ? "In watchlist" : "Watchlist";
    });
    const shown = wlTab === "done" ? done : todo;
    els.dList.innerHTML = shown.length
        ? shown.map((w) => `<li class="drawer-item" data-open data-id="${w.id}" data-type="${w.type}" tabindex="0">
              <img src="${posterURL(w.poster_path, API.sm)}" alt="" loading="lazy" draggable="false">
              <div><div class="di-title">${escapeHTML(w.title)}</div><div class="di-sub">${w.type === "tv" ? "TV" : "Movie"} · ${w.year}${w.waiting && w.release ? " · Out " + fmtDate(w.release) : ""}</div></div>
              <button type="button" class="di-check ${w.watched ? "on" : ""}" data-watched="${w.key}" aria-label="${w.watched ? "Move back to To watch" : "Mark as watched"}: ${escapeHTML(w.title)}">✓</button>
              <button type="button" class="di-remove" data-remove="${w.key}" aria-label="Remove ${escapeHTML(w.title)}">✕</button></li>`).join("")
        : `<li class="drawer-empty"><div>${wlTab === "done" ? "✓" : "♥"}</div><p>${wlTab === "done" ? "Nothing watched yet.<br>Tap the ✓ on a saved title once you've seen it." : "Nothing here yet.<br>Tap the heart on any poster to save it."}</p></li>`;
}

/* ---------- Cards ---------- */
function createCard(item, index = 0, fallbackType, opts = {}) {
    const { key, type } = register(item, fallbackType);
    const title = escapeHTML(item.title || item.name || "Unknown");
    const on = inWL(key);
    return `<article class="movie-card" data-open data-id="${item.id}" data-type="${type}" tabindex="0" role="link" aria-label="${title}" style="animation-delay:${Math.min(index * 45, 450)}ms">
        <div class="card-poster">
            <img src="${posterURL(item.poster_path)}" alt="" loading="lazy" decoding="async" draggable="false">
            <span class="card-badge ${type}">${type === "tv" ? "TV" : "FILM"}</span>
            <button type="button" class="fav-btn ${on ? "on" : ""}" data-fav data-key="${key}" aria-pressed="${on}" aria-label="Toggle watchlist: ${title}">♥</button>
            <div class="card-glare"></div>
            ${opts.noOv ? "" : `<div class="card-ov">${item.vote_average ? `<span class="rating">★ ${ratingOf(item)}</span>` : ""}<p>${escapeHTML(item.overview || "No description yet.")}</p></div>`}
        </div>
        <div class="movie-info"><div class="movie-title" title="${title}">${title}</div><div class="movie-meta">${yearOf(item)}</div>${opts.line || ""}</div>
    </article>`;
}
function renderGrid(container, items, empty = "Nothing found", fb) {
    if (!container) return;
    container.innerHTML = items?.length ? items.map((it, i) => createCard(it, i, fb)).join("") : `<div class="loading">${escapeHTML(empty)}</div>`;
}

/* ---------- Hero ---------- */
const hero = { items: [], index: 0 };
let stackEls = [], segEls = [];

function buildHero() {
    els.stack.innerHTML = hero.items.map((it, i) =>
        `<button type="button" class="stack-card" data-stack="${i}" aria-label="${escapeHTML(it.title || it.name)}"><img src="${posterURL(it.poster_path, API.imgLg)}" alt="" draggable="false"></button>`).join("");
    stackEls = [...els.stack.children];
    els.progress.innerHTML = hero.items.map((_, i) => `<button type="button" class="seg" data-seg="${i}" aria-label="Slide ${i + 1}"><i></i></button>`).join("");
    segEls = [...els.progress.children];
}

function setHero(i) {
    const n = hero.items.length;
    if (!n) return;
    hero.index = (i + n) % n;
    const item = hero.items[hero.index];
    const isTV = typeOf(item) === "tv";
    const { key } = register(item);

    $("heroBg").style.backgroundImage = item.backdrop_path ? `url('${API.bg}${item.backdrop_path}')` : "none";
    $("heroTitle").innerHTML = (item.title || item.name || "").split(" ")
        .map((w, k) => `<span class="w"><span style="--i:${k}">${escapeHTML(w)}</span></span>`).join(" ");
    $("heroMeta").innerHTML = `<span>${yearOf(item)}</span><span class="dot">•</span><span class="rating">★ ${ratingOf(item)}</span><span class="dot">•</span><span>${isTV ? "TV series" : "Movie"}</span>`;
    $("heroOverview").textContent = item.overview || "No overview available.";
    $("heroBadge").textContent = `● FEATURED ${isTV ? "SERIES" : "FILM"}  ${hero.index + 1}/${n}`;
    $("heroPlayBtn").dataset.id = item.id;
    $("heroPlayBtn").dataset.type = isTV ? "tv" : "movie";
    $("heroWlBtn").dataset.key = key;
    refreshWL();

    const half = Math.floor(n / 2);
    stackEls.forEach((el, k) => {
        const o = ((k - hero.index + n + half) % n) - half;
        el.style.setProperty("--o", o);
        el.style.setProperty("--a", Math.abs(o));
        el.style.zIndex = 10 - Math.abs(o);
        el.classList.toggle("active", o === 0);
    });
    segEls.forEach((s, k) => {
        s.classList.remove("active", "done");
        if (k < hero.index) s.classList.add("done");
        if (k === hero.index) { void s.offsetWidth; s.classList.add("active"); }
    });
    accentFrom(posterURL(item.poster_path, API.sm)).then((c) => { if (!els.home.hidden && hero.items[hero.index] === item) setAccent(c); });
}

/* ---------- Home ---------- */
let trendItems = [];
async function loadHome() {
    [els.trending, ...browseGrids].forEach((g) => { if (g) g.innerHTML = skeletons(); });
    try {
        const trending = await tmdb("/trending/all/week");
        trendItems = trending.results.filter((r) => r.media_type === "movie" || r.media_type === "tv");
        renderGrid(els.trending, trendItems);
        hero.items = trendItems.filter((i) => i.backdrop_path && i.poster_path).slice(0, 5);
        if (hero.items.length) { buildHero(); setHero(0); }
        else $("heroTitle").textContent = "Welcome to CineScope";
    } catch (err) {
        console.error(err);
        if (els.trending) els.trending.innerHTML = `<div class="loading">Couldn't reach TMDB. Check your API key and connection.</div>`;
        showToast("⚠️ Failed to load content");
    }
    loadBrowse("");
}

/* ---------- Continue watching ---------- */
function renderContinue() {
    const list = Object.entries(progress).sort((a, b) => b[1].t - a[1].t).slice(0, 12);
    $("continueSection").hidden = !list.length;
    if (!list.length) return;
    $("continueGrid").innerHTML = list.map(([k, p], i) => createCard(
        { id: p.id, name: p.title, poster_path: p.poster_path, first_air_date: p.year === "—" ? "" : p.year, media_type: "tv" }, i, "tv",
        { noOv: true, line: `<div class="cw-line"><span>Watched S${p.s} E${p.e}</span><button type="button" class="cw-rm" data-cwrm="${k}" aria-label="Remove ${escapeHTML(p.title)} from Continue watching">✕</button></div>` })).join("");
}
function touchProgress(season, ep) {
    const k = keyOf(current.id, "tv"), m = registry.get(k);
    if (!m) return;
    progress[k] = { id: m.id, title: m.title, poster_path: m.poster_path, year: m.year, s: season, e: ep, t: Date.now() };
    savePR();
    renderContinue();
}

/* ---------- Coming soon ---------- */
const dateOf = (i) => i.release_date || i.first_air_date || "";
const fmtDate = (d) => {
    if (!d) return "TBA";
    const dt = new Date(d + "T00:00:00");
    return dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: dt.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};
async function loadComing() {
    const g = $("comingGrid");
    if (!g) return;
    g.innerHTML = skeletons();
    const from = today(), to = new Date(Date.now() + 150 * 864e5).toISOString().slice(0, 10);
    try {
        const [m, t] = await Promise.all([
            tmdb("/discover/movie", { sort_by: "popularity.desc", "primary_release_date.gte": from, "primary_release_date.lte": to }),
            tmdb("/discover/tv", { sort_by: "popularity.desc", "first_air_date.gte": from, "first_air_date.lte": to })
        ]);
        const items = [...withType(m.results, "movie").slice(0, 14), ...withType(t.results, "tv").slice(0, 10)]
            .filter((x) => x.poster_path).sort((a, b) => dateOf(a).localeCompare(dateOf(b))).slice(0, 18);
        g.innerHTML = items.length
            ? items.map((it, i) => createCard(it, i, it.media_type, { line: `<div class="cw-line"><span>Out ${fmtDate(dateOf(it))}</span></div>` })).join("")
            : `<div class="loading">Nothing announced yet. Check back soon.</div>`;
    } catch { g.innerHTML = `<div class="loading">Couldn't load upcoming releases.</div>`; }
}
function checkReleases() {
    const out = watchlist.filter((w) => w.waiting && w.release && w.release <= today());
    if (!out.length) return;
    out.forEach((w) => (w.waiting = false));
    saveWL(); refreshWL();
    showToast(out.length === 1 ? `${out[0].title} is out now` : `${out.length} titles you saved are out now`, 5000);
}

/* ---------- Moods ---------- */
let mood = "", browseRun = 0;
const moodByKey = (k) => MOODS.find((m) => m.key === k) || MOODS[0];

let sortMode = "rating";
const SORT_LABEL = { rating: "Highest rated of all time", popular: "Most popular right now", new: "Newest releases" };
const today = () => new Date().toISOString().slice(0, 10);
const emptyMsg = (what) => `No ${what} for this mood.`;

function discoverParams(kind, m = moodByKey(mood)) {
    const p = sortMode === "new"
        ? { sort_by: kind === "movie" ? "primary_release_date.desc" : "first_air_date.desc", "vote_count.gte": 50, [kind === "movie" ? "primary_release_date.lte" : "first_air_date.lte"]: today() }
        : { sort_by: sortMode === "popular" ? "popularity.desc" : "vote_average.desc", "vote_count.gte": kind === "movie" ? 800 : 300 };
    if (m[kind]) p.with_genres = m[kind];
    return p;
}
function animeParams(genres) {
    const p = sortMode === "new"
        ? { sort_by: "first_air_date.desc", "vote_count.gte": 20, "first_air_date.lte": today() }
        : { sort_by: sortMode === "popular" ? "popularity.desc" : "vote_average.desc", "vote_count.gte": 100 };
    return { ...p, with_genres: genres, with_original_language: "ja" };
}

async function loadBrowse(key) {
    const run = ++browseRun;
    const m = moodByKey(key);
    browseGrids.forEach((g) => { if (g) g.innerHTML = skeletons(); });
    const base = SORT_LABEL[sortMode];
    document.querySelectorAll("[data-mood-sub]").forEach((s) => (s.textContent = key ? `${m.emoji} ${m.label} picks · ${base}` : base));
    try {
        const animeGenres = m.anime && m.anime !== "16" ? `16,${m.anime}` : "16";
        const [movies, shows, anime] = await Promise.all([
            tmdb("/discover/movie", discoverParams("movie", m)),
            tmdb("/discover/tv", discoverParams("tv", m)),
            tmdb("/discover/tv", animeParams(animeGenres))
        ]);
        if (run !== browseRun) return;
        renderGrid(els.popular, withType(movies.results, "movie"), emptyMsg("movies"));
        renderGrid(els.tv, withType(shows.results, "tv"), emptyMsg("shows"));
        renderGrid(els.anime, withType(anime.results, "tv"), emptyMsg("anime"));
    } catch (err) {
        if (run !== browseRun) return;
        console.error(err);
        browseGrids.forEach((g) => { if (g) g.innerHTML = `<div class="loading">Failed to load.</div>`; });
    }
}

if ($("moodChips")) {
    $("moodChips").innerHTML = MOODS.map((m) =>
        `<button type="button" class="chip ${m.key === "" ? "active" : ""}" data-mood="${m.key}"><span class="chip-emoji" aria-hidden="true">${m.emoji}</span>${m.label}</button>`).join("");
}

/* ---------- Navigation ---------- */
function showHome(keepScroll = false) {
    openToken++;
    els.home.hidden = false;
    els.browse.hidden = true;
    els.detail.hidden = true;
    els.page.innerHTML = "";
    document.title = "CineScope – Discover Movies, TV & Anime";
    if (hero.items.length) setHero(hero.index); else setAccent(DEFAULT_ACCENT);
    if (!keepScroll) window.scrollTo({ top: 0, behavior: "smooth" });
}
function goHome() { if (location.search) history.pushState(null, "", location.pathname); showHome(); }

/* ---------- Playback helpers ---------- */
function playURL(source, type, id, season, episode) {
    if (type === "tv") return source.tv(id, season || 1, episode || 1);
    return source.movie(id);
}

const play = { source: PLAY_SOURCES[0].key, season: 1, episode: 1 };

function watchBlockHTML(item, type) {
    const isTV = type === "tv";
    return `<div class="container detail-block watch-block" id="watchBlock">
        <h3 class="block-title">Watch full ${isTV ? "series" : "movie"}</h3>
        <div class="watch-sources" role="group" aria-label="Playback source">
            ${PLAY_SOURCES.map((s) => `<button type="button" class="src-btn ${s.key === play.source ? "active" : ""}" data-src="${s.key}">${s.label}</button>`).join("")}
        </div>
        <div class="watch-actions">
            <button class="btn-solid btn-play" type="button" id="watchNowBtn" data-id="${item.id}" data-type="${type}">▶ Watch now</button>
            <button class="btn-ghost" type="button" id="watchOpenBtn" data-id="${item.id}" data-type="${type}">Open in new tab ↗</button>
        </div>
        ${isTV ? `<div class="watch-ep">
            <div class="field"><span class="field-label">Season</span>
                <div class="stepper">
                    <button type="button" class="step-btn" id="playSeasonPrev" aria-label="Previous season">‹</button>
                    <div class="select-wrap"><select id="playSeasonSelect" aria-label="Playback season">${(item.seasons || []).filter((s) => s.season_number > 0).map((s) => `<option value="${s.season_number}">Season ${s.season_number}</option>`).join("") || '<option value="1">Season 1</option>'}</select></div>
                    <button type="button" class="step-btn" id="playSeasonNext" aria-label="Next season">›</button>
                </div>
            </div>
            <div class="field"><span class="field-label">Episode</span>
                <div class="stepper">
                    <button type="button" class="step-btn" id="playEpPrev" aria-label="Previous episode">‹</button>
                    <div class="select-wrap"><select id="playEpSelect" aria-label="Playback episode"></select></div>
                    <button type="button" class="step-btn" id="playEpNext" aria-label="Next episode">›</button>
                </div>
            </div>
        </div>` : ""}
        <p class="player-note">Playback is provided by free third-party hosts (Vidsrc, Vidlink, MultiEmbed, Vidnest). If one source doesn't load or is blocked, switch to another above. Ads may appear — CineScope does not host any video.</p>
    </div>`;
}

function mountPlayer(item, type) {
    const sec = $("playerSection");
    if (!sec) return;
    const source = PLAY_SOURCES.find((s) => s.key === play.source) || PLAY_SOURCES[0];
    const url = playURL(source, type, item.id, play.season, play.episode);
    $("playerWrapper").innerHTML = `<iframe src="${url}" title="Player" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    sec.hidden = false;
    sec.scrollIntoView({ behavior: "smooth", block: "start" });
}

function updatePlayEpisodes(season) {
    const item = current?.item;
    if (!item || !$("playEpSelect")) return;
    const sn = item.seasons?.find((s) => s.season_number === season);
    const count = sn?.episode_count || 24;
    const sel = $("playEpSelect");
    sel.innerHTML = Array.from({ length: count }, (_, i) => `<option value="${i + 1}">Episode ${i + 1}</option>`).join("");
    if (play.episode > count) play.episode = 1;
    sel.value = String(play.episode);
}

/* ---------- Detail page ---------- */
let openToken = 0;
let current = null;

function ringHTML(v) {
    const C = 2 * Math.PI * 18;
    return `<div class="ring-wrap" title="TMDB user score"><svg class="ring" viewBox="0 0 44 44" style="--c:${C};--off:${C * (1 - (v || 0) / 10)}"><circle cx="22" cy="22" r="18" class="ring-bg"/><circle cx="22" cy="22" r="18" class="ring-fg"/></svg><span>${v ? v.toFixed(1) : "–"}</span></div>`;
}

async function openMedia(id, type = "movie", { push = true } = {}) {
    const token = ++openToken;
    const isTV = type === "tv";
    els.home.hidden = true;
    els.browse.hidden = true;
    els.detail.hidden = false;
    els.page.innerHTML = `<div class="loading" style="padding:140px 20px">Loading…</div>`;
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (push) history.pushState({ detail: true }, "", `?id=${encodeURIComponent(id)}&type=${type}`);

    try {
        const item = await tmdb(`/${isTV ? "tv" : "movie"}/${id}`, { append_to_response: "videos,credits,recommendations" });
        if (token !== openToken) return;

        const title = item.title || item.name || "Unknown";
        const safeTitle = escapeHTML(title);
        const { key } = register({ ...item, media_type: type });
        document.title = `${title} – CineScope`;

        play.source = PLAY_SOURCES[0].key;
        play.season = 1;
        play.episode = 1;

        const trailer = (item.videos?.results || [])
            .filter((v) => v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser"))
            .sort((a, b) => (b.type === "Trailer") - (a.type === "Trailer") || (b.official - a.official))[0];
        const runtime = item.runtime ? `${item.runtime} min` : item.episode_run_time?.[0] ? `${item.episode_run_time[0]} min/ep` : "";
        const seasons = (item.seasons || []).filter((s) => s.season_number > 0);
        const seasonList = seasons.length ? seasons : item.seasons || [];

        const cast = (item.credits?.cast || []).slice(0, 12).map((c) => `
            <div class="cast-member"><img class="cast-img" src="${c.profile_path ? API.img + c.profile_path : NO_FACE}" alt="" loading="lazy" draggable="false">
            <div class="cast-name">${escapeHTML(c.name)}</div><div class="cast-char">${escapeHTML(c.character || "")}</div></div>`).join("");
        const recs = (item.recommendations?.results || []).slice(0, 14).map((r, i) => createCard(r, i, type)).join("");
        const on = inWL(key);

        els.page.innerHTML = `
            <div class="detail-hero">
                <div class="detail-bg" style="background-image:url('${item.backdrop_path ? API.bg + item.backdrop_path : ""}')"></div>
                <div class="detail-fade"></div>
                <div class="container detail-hero-content">
                    <img class="detail-poster" src="${posterURL(item.poster_path, API.imgLg)}" alt="${safeTitle} poster" draggable="false">
                    <div class="detail-info">
                        <div class="detail-kicker">${isTV ? "TV SERIES" : "MOVIE"}${isAnime(item) ? " · ANIME" : ""} · ${yearOf(item)}${runtime ? " · " + runtime : ""}</div>
                        <h1 class="detail-title">${safeTitle}</h1>
                        ${item.tagline ? `<p class="detail-tagline">${escapeHTML(item.tagline)}</p>` : ""}
                        <div class="detail-row">
                            ${ringHTML(item.vote_average)}
                            <div class="genres">${(item.genres || []).map((g) => `<span class="genre-tag">${escapeHTML(g.name)}</span>`).join("")}</div>
                        </div>
                        <p class="detail-overview">${escapeHTML(item.overview || "No overview available.")}</p>
                        <div class="hero-actions">
                            <button class="btn-solid btn-play" type="button" id="watchNowHero" data-id="${item.id}" data-type="${type}">▶ Watch now</button>
                            ${trailer ? `<button class="btn-ghost" type="button" id="trailerBtn" data-key="${escapeHTML(trailer.key)}">▶ Trailer</button>` : ""}
                            <button class="btn-ghost ${on ? "on" : ""}" type="button" data-fav data-key="${key}" aria-pressed="${on}"><span class="wl-ic" aria-hidden="true">♥</span> <span class="wl-tx">${on ? "In watchlist" : "Watchlist"}</span></button>
                            <button class="btn-ghost" type="button" data-seen data-key="${key}" aria-pressed="false"><span aria-hidden="true">✓</span> <span class="sn-tx">Mark watched</span></button>
                            <button class="btn-ghost" type="button" id="shareBtn">⤴ Share</button>
                        </div>
                    </div>
                </div>
            </div>

            <div class="player-section" id="playerSection" hidden>
                <div class="container">
                    <div class="player-header"><span>Now playing · <strong>${safeTitle}</strong></span>
                        <div class="player-header-actions"><button class="btn-ghost sm" id="fullscreenBtn" type="button">⛶ Fullscreen</button><button class="btn-ghost sm" id="closePlayerBtn" type="button">✕ Close</button></div>
                    </div>
                    <div class="player-wrapper" id="playerWrapper"></div>
                    <p class="player-note" id="playerSourceNote"></p>
                </div>
            </div>

            ${watchBlockHTML(item, type)}

            ${isTV && seasonList.length ? `
            <div class="container detail-block"><h3 class="block-title">Seasons &amp; episodes</h3>
                <div class="ep-toolbar">
                    <div class="field"><span class="field-label">Season</span>
                        <div class="stepper">
                            <button type="button" class="step-btn" id="seasonPrev" data-sstep="-1" aria-label="Previous season">‹</button>
                            <div class="select-wrap"><select id="seasonSelect" aria-label="Season">${seasonList.map((s) => `<option value="${s.season_number}">${escapeHTML(seasonLabel(s))}</option>`).join("")}</select></div>
                            <button type="button" class="step-btn" id="seasonNext" data-sstep="1" aria-label="Next season">›</button>
                        </div>
                    </div>
                    <div class="field" id="rangeField" hidden><span class="field-label">Episodes</span>
                        <div class="select-wrap"><select id="rangeSelect" aria-label="Episode range"></select></div>
                    </div>
                    <div class="field" id="jumpField" hidden><span class="field-label">Go to #</span>
                        <input id="epJump" class="jump-input" type="number" inputmode="numeric" min="1" placeholder="e.g. 120" aria-label="Go to episode number">
                    </div>
                </div>
                <div class="ep-grid" id="episodePills"></div>
                <div class="episode-info" id="episodeInfo"></div>
            </div>` : ""}

            ${cast ? `<div class="container detail-block"><h3 class="block-title">Top cast</h3><div class="cast-scroll movie-grid">${cast}</div></div>` : ""}
            ${recs ? `<div class="container detail-block"><h3 class="block-title">More like this</h3><div class="movie-grid">${recs}</div></div>` : ""}`;

        refreshWL();
        accentFrom(posterURL(item.poster_path, API.sm)).then((c) => { if (token === openToken) setAccent(c); });
        current = { id, type, item, seasonNumber: null, episodes: [], seasons: seasonList, chunk: -1, epNum: null };
        if (isTV && seasonList.length) {
            play.season = seasonList[0].season_number;
            updatePlayEpisodes(play.season);
            const pr = progress[key], resume = pr && seasonList.some((s) => s.season_number === pr.s);
            loadSeason(resume ? pr.s : seasonList[0].season_number, token, resume ? pr.e : null);
        }
    } catch (err) {
        if (token !== openToken) return;
        console.error(err);
        els.page.innerHTML = `<div class="loading" style="padding:140px 20px">Failed to load details. Please try again.</div>`;
        showToast("⚠️ Failed to load details");
    }
}

/* ---------- Browse all ---------- */
const B = { type: "movie", genre: "", year: "", rating: "", runtime: "", sort: "rating", page: 1, pages: 1, run: 0, busy: false, ready: false, genres: {} };
const YEAR_RANGES = { "2020": ["2020-01-01", "2029-12-31"], "2010": ["2010-01-01", "2019-12-31"], "2000": ["2000-01-01", "2009-12-31"], "1990": ["1990-01-01", "1999-12-31"], pre: [null, "1989-12-31"] };
const RUNTIMES = { short: [null, 90], mid: [90, 120], long: [120, null] };

function showBrowse(push = true) {
    openToken++;
    els.home.hidden = true; els.detail.hidden = true; els.page.innerHTML = ""; els.browse.hidden = false;
    document.title = "Browse – CineScope";
    if (push && !new URLSearchParams(location.search).get("browse")) history.pushState({ browse: true }, "", "?browse=1");
    setAccent(DEFAULT_ACCENT);
    if (!B.ready) { B.ready = true; loadGenres(); loadBrowseAll(); }
    window.scrollTo({ top: 0, behavior: "smooth" });
}
async function loadGenres() {
    try {
        const [m, t] = await Promise.all([tmdb("/genre/movie/list"), tmdb("/genre/tv/list")]);
        B.genres = { movie: m.genres, tv: t.genres };
    } catch { /* leave the genre list empty */ }
    fillGenres();
}
function fillGenres() {
    const list = (B.genres[B.type === "movie" ? "movie" : "tv"] || []).filter((g) => !(B.type === "anime" && g.id === 16));
    const sel = $("bGenre");
    if (!sel) return;
    sel.innerHTML = `<option value="">All genres</option>` + list.map((g) => `<option value="${g.id}">${escapeHTML(g.name)}</option>`).join("");
    sel.value = list.some((g) => String(g.id) === B.genre) ? B.genre : "";
    B.genre = sel.value;
}
function browseParams() {
    const mv = B.type === "movie", dk = mv ? "primary_release_date" : "first_air_date";
    const p = { page: B.page, include_adult: "false" };
    p.sort_by = { rating: "vote_average.desc", popular: "popularity.desc", new: dk + ".desc", old: dk + ".asc" }[B.sort];
    p["vote_count.gte"] = B.sort === "rating" ? (mv ? 300 : B.type === "anime" ? 80 : 150) : B.rating ? 50 : 10;
    if (B.rating) p["vote_average.gte"] = B.rating;
    let [gte, lte] = YEAR_RANGES[B.year] || [null, null];
    if (B.sort === "new" && (!lte || lte > today())) lte = today();
    if (gte) p[dk + ".gte"] = gte;
    if (lte) p[dk + ".lte"] = lte;
    if (B.type === "anime") { p.with_original_language = "ja"; p.with_genres = B.genre ? `16,${B.genre}` : "16"; }
    else if (B.genre) p.with_genres = B.genre;
    if (mv && B.runtime) { const [a, b] = RUNTIMES[B.runtime]; if (a) p["with_runtime.gte"] = a; if (b) p["with_runtime.lte"] = b; }
    return p;
}
async function loadBrowseAll(append = false) {
    const run = ++B.run, grid = $("browseGrid"), kind = B.type === "movie" ? "movie" : "tv";
    if (!grid) return;
    B.busy = true;
    $("bMore").hidden = true;
    if (!append) { B.page = 1; grid.innerHTML = skeletons(12); }
    try {
        const d = await tmdb(`/discover/${kind}`, browseParams());
        if (run !== B.run) return;
        B.pages = Math.min(d.total_pages || 1, 500);
        const html = withType(d.results, kind).map((it, i) => createCard(it, i % 12, kind)).join("");
        if (append) grid.insertAdjacentHTML("beforeend", html);
        else {
            grid.innerHTML = html || `<div class="loading">Nothing matches these filters. Try a lower rating or a wider year range.</div>`;
            $("browseCount").textContent = d.total_results ? `${d.total_results.toLocaleString()} titles` : "";
        }
        $("bMore").hidden = B.page >= B.pages;
    } catch (err) {
        if (run !== B.run) return;
        console.error(err);
        if (append) { B.page--; $("bMore").hidden = false; showToast("Couldn't load more. Try again."); }
        else grid.innerHTML = `<div class="loading">Couldn't load titles. Check your connection and try again.</div>`;
    } finally { if (run === B.run) B.busy = false; }
}
function moreBrowse() { if (B.busy || B.page >= B.pages) return; B.page++; loadBrowseAll(true); }
function setBrowseType(type) {
    B.type = type;
    document.querySelectorAll("[data-btype]").forEach((c) => c.classList.toggle("active", c.dataset.btype === type));
    $("bRuntimeField").hidden = type !== "movie";
    if (type !== "movie") B.runtime = "";
    fillGenres();
    syncBrowseControls();
    loadBrowseAll();
}
function syncBrowseControls() { 
    if ($("bYear")) $("bYear").value = B.year; 
    if ($("bRating")) $("bRating").value = B.rating; 
    if ($("bRuntime")) $("bRuntime").value = B.runtime; 
    if ($("bSort")) $("bSort").value = B.sort; 
    if ($("bGenre")) $("bGenre").value = B.genre; 
}
function resetBrowse() {
    Object.assign(B, { genre: "", year: "", rating: "", runtime: "", sort: "rating" });
    syncBrowseControls();
    loadBrowseAll();
}
if ($("browseFilters")) {
    $("browseFilters").addEventListener("change", () => {
        B.genre = $("bGenre").value; B.year = $("bYear").value; B.rating = $("bRating").value;
        B.runtime = $("bRuntime").value; B.sort = $("bSort").value;
        loadBrowseAll();
    });
}
if ("IntersectionObserver" in window && $("bMore")) new IntersectionObserver((en) => { if (en[0].isIntersecting && !$("bMore").hidden) moreBrowse(); }, { rootMargin: "500px" }).observe($("bMore"));

/* ---------- Seasons / episodes ---------- */
const EP_CHUNK = 50;
function seasonLabel(s) {
    const named = s.name && !/^season \d+$/i.test(s.name);
    return `Season ${s.season_number}${named ? " · " + s.name : ""}${s.episode_count ? ` · ${s.episode_count} eps` : ""}`;
}

async function loadSeason(num, token, after = null) {
    const grid = $("episodePills"), info = $("episodeInfo");
    if (!grid) return;
    current.seasonNumber = num;
    current.chunk = -1;
    $("seasonSelect").value = String(num);
    const si = current.seasons.findIndex((s) => s.season_number === num);
    $("seasonPrev").disabled = si <= 0;
    $("seasonNext").disabled = si >= current.seasons.length - 1;
    $("rangeField").hidden = $("jumpField").hidden = true;
    grid.innerHTML = `<span class="muted">Loading episodes…</span>`;
    info.innerHTML = "";
    try {
        const data = await tmdb(`/tv/${current.id}/season/${num}`);
        if (token !== openToken || current.seasonNumber !== num) return;
        current.episodes = data.episodes || [];
        const n = current.episodes.length;
        if (!n) { grid.innerHTML = `<span class="muted">No episodes listed.</span>`; return; }
        if (after != null && !current.episodes.some((e) => e.episode_number > after)) {
            const nx = current.seasons[current.seasons.findIndex((s) => s.season_number === num) + 1];
            if (nx) return loadSeason(nx.season_number, token);
        }

        const chunks = Math.ceil(n / EP_CHUNK);
        $("rangeSelect").innerHTML = Array.from({ length: chunks }, (_, c) => {
            const part = current.episodes.slice(c * EP_CHUNK, (c + 1) * EP_CHUNK);
            return `<option value="${c}">Episodes ${part[0].episode_number}–${part.at(-1).episode_number}</option>`;
        }).join("");
        $("rangeField").hidden = chunks < 2;
        const jump = $("epJump");
        jump.value = "";
        jump.min = current.episodes[0].episode_number;
        jump.max = current.episodes[n - 1].episode_number;
        jump.placeholder = `${jump.min}–${jump.max}`;
        $("jumpField").hidden = n <= 30;
        const next = after != null ? current.episodes.find((e) => e.episode_number > after) : null;
        selectEpisode((next || current.episodes[0]).episode_number);
    } catch {
        grid.innerHTML = `<span class="muted">Couldn't load episodes.</span>`;
    }
}

function renderEpisodes(chunk) {
    current.chunk = chunk;
    const part = current.episodes.slice(chunk * EP_CHUNK, (chunk + 1) * EP_CHUNK);
    $("episodePills").innerHTML = part.map((ep) =>
        `<button type="button" class="ep-btn episode-pill${epSeen(current.seasonNumber, ep.episode_number) ? " seen" : ""}" data-episode="${ep.episode_number}" title="${escapeHTML(ep.name || "")}">${ep.episode_number}</button>`).join("");
    $("rangeSelect").value = String(chunk);
}

function selectEpisode(num, { focus = false } = {}) {
    const idx = current.episodes.findIndex((e) => e.episode_number === num);
    if (idx < 0) return false;
    const chunk = Math.floor(idx / EP_CHUNK);
    if (current.chunk !== chunk) renderEpisodes(chunk);
    current.epNum = num;
    const grid = $("episodePills");
    grid.querySelectorAll(".ep-btn").forEach((b) => {
        const on = +b.dataset.episode === num;
        b.classList.toggle("active", on);
        if (on && focus) b.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
    showEpisode(idx);
    return true;
}

function showEpisode(idx) {
    const ep = current.episodes[idx], box = $("episodeInfo");
    if (!ep || !box) return;
    const sn = current.seasonNumber, seen = epSeen(sn, ep.episode_number);
    const done = current.episodes.filter((e) => epSeen(sn, e.episode_number)).length;
    const bits = [ep.air_date, ep.runtime ? `${ep.runtime} min` : "", ep.vote_average ? `★ ${ep.vote_average.toFixed(1)}` : ""].filter(Boolean).join(" · ");
    box.innerHTML = `
        ${ep.still_path ? `<img class="ep-still" src="https://image.tmdb.org/t/p/w300${ep.still_path}" alt="" loading="lazy" draggable="false">` : ""}
        <div class="ep-body">
            <div class="ep-kicker">S${ep.season_number} · E${ep.episode_number}</div>
            <h4>${escapeHTML(ep.name || "Untitled")}</h4>
            ${bits ? `<p class="muted small">${escapeHTML(bits)}</p>` : ""}
            <p class="ep-ov">${escapeHTML(ep.overview || "No description available.")}</p>
            <div class="ep-progress"><span class="muted small">${done} of ${current.episodes.length} watched this season</span><button type="button" class="link-btn" data-sseen>${done === current.episodes.length ? "Clear season" : "Mark season watched"}</button></div>
            <div class="ep-step">
                <button type="button" class="btn-ghost sm" data-estep="-1" ${idx === 0 ? "disabled" : ""}>← Previous</button>
                <button type="button" class="btn-ghost sm" id="watchEpBtn" data-id="${current.id}" data-type="tv" data-season="${sn}" data-episode="${ep.episode_number}">▶ Watch now</button>
                <button type="button" class="btn-ghost sm ${seen ? "on" : ""}" data-eseen aria-pressed="${seen}">${seen ? "✓ Watched" : "Mark watched"}</button>
                <button type="button" class="btn-ghost sm" data-estep="1" ${idx === current.episodes.length - 1 ? "disabled" : ""}>Next →</button>
            </div>
        </div>`;
}

const epSeen = (s, e) => !!epsSeen[keyOf(current.id, "tv")]?.includes(`${s}:${e}`);
function writeEps(set) { const k = keyOf(current.id, "tv"); if (set.size) epsSeen[k] = [...set]; else delete epsSeen[k]; saveEps(); }
function toggleEp() {
    const set = new Set(epsSeen[keyOf(current.id, "tv")] || []), id = `${current.seasonNumber}:${current.epNum}`;
    const adding = !set.has(id);
    if (adding) set.add(id); else set.delete(id);
    writeEps(set);
    if (adding) touchProgress(current.seasonNumber, current.epNum);
}
function toggleSeason() {
    const set = new Set(epsSeen[keyOf(current.id, "tv")] || []);
    const ids = current.episodes.map((e) => `${current.seasonNumber}:${e.episode_number}`);
    const all = ids.every((i) => set.has(i));
    ids.forEach((i) => (all ? set.delete(i) : set.add(i)));
    writeEps(set);
    if (!all) touchProgress(current.seasonNumber, current.episodes.at(-1).episode_number);
}
function refreshEps(refocus) {
    document.querySelectorAll(".ep-btn").forEach((b) => b.classList.toggle("seen", epSeen(current.seasonNumber, +b.dataset.episode)));
    const idx = current.episodes.findIndex((e) => e.episode_number === current.epNum);
    if (idx >= 0) showEpisode(idx);
    if (refocus) $("episodeInfo").querySelector("[data-eseen]")?.focus();
}

function jumpToEpisode() {
    const input = $("epJump"), n = parseInt(input.value, 10);
    if (!n) return;
    input.value = ""; 
    if (!selectEpisode(n, { focus: true })) showToast(`Episode ${n} isn't in this season (${input.min}–${input.max})`);
}

/* ---------- Trailer ---------- */
function playTrailer(k) {
    const s = $("playerSection");
    $("playerWrapper").innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(k)}?autoplay=1&rel=0" title="Trailer" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    const note = $("playerSourceNote");
    if (note) note.innerHTML = `Playing trailer from YouTube. <a href="https://www.youtube.com/watch?v=${encodeURIComponent(k)}" target="_blank" rel="noopener noreferrer">Open on YouTube ↗</a>`;
    s.hidden = false;
    s.scrollIntoView({ behavior: "smooth", block: "start" });
}
function closeTrailer() {
    const s = $("playerSection");
    if (!s) return;
    $("playerWrapper").innerHTML = "";
    s.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen?.();
}

/* ---------- Command palette search ---------- */
let pItems = [], pActive = 0, pCtl, pTimer, pOpener;
const paletteOpen = () => !els.palette.hidden;

function openPalette() {
    pOpener = document.activeElement;
    els.palette.hidden = false;
    document.body.classList.add("no-scroll");
    els.pInput.value = "";
    renderPalette(trendItems.slice(0, 8), "Trending now");
    els.pInput.focus();
}
function closePalette() {
    if (!paletteOpen()) return;
    els.palette.hidden = true;
    document.body.classList.remove("no-scroll");
    pCtl?.abort();
    pOpener?.focus?.();
}
function renderPalette(list, heading) {
    pItems = list;
    pActive = 0;
    els.pList.innerHTML = (heading ? `<li class="p-heading" role="presentation">${heading}</li>` : "") + (list.length
        ? list.map((it, i) => {
            const t = typeOf(it);
            return `<li class="p-item ${i === 0 ? "active" : ""}" role="option" data-pi="${i}" aria-selected="${i === 0}">
                <img src="${posterURL(it.poster_path, API.sm)}" alt="" loading="lazy" draggable="false">
                <div class="p-main"><div class="p-title">${escapeHTML(it.title || it.name)}</div><div class="p-sub">${t === "tv" ? "TV" : "Movie"} · ${yearOf(it)}</div></div>
                <span class="rating">★ ${ratingOf(it)}</span></li>`;
        }).join("")
        : `<li class="p-empty" role="presentation">No matches. Try another title.</li>`);
}
function paletteMove(d) {
    if (!pItems.length) return;
    pActive = (pActive + d + pItems.length) % pItems.length;
    els.pList.querySelectorAll(".p-item").forEach((li, i) => {
        li.classList.toggle("active", i === pActive);
        li.setAttribute("aria-selected", String(i === pActive));
        if (i === pActive) li.scrollIntoView({ block: "nearest" });
    });
}
function paletteChoose(i = pActive) {
    const it = pItems[i];
    if (!it) return;
    closePalette();
    openMedia(it.id, typeOf(it));
}
els.pInput.addEventListener("input", () => {
    clearTimeout(pTimer);
    const q = els.pInput.value.trim();
    if (!q) return renderPalette(trendItems.slice(0, 8), "Trending now");
    pTimer = setTimeout(async () => {
        pCtl?.abort();
        pCtl = new AbortController();
        try {
            const r = await tmdb("/search/multi", { query: q, include_adult: "false" }, pCtl.signal);
            const list = r.results.filter((x) => (x.media_type === "movie" || x.media_type === "tv")).slice(0, 8);
            list.forEach((x) => register(x));
            renderPalette(list, "Results");
        } catch (e) { if (e.name !== "AbortError") els.pList.innerHTML = `<li class="p-empty">Search failed. Try again.</li>`; }
    }, 220);
});
els.pInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); paletteMove(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); paletteMove(-1); }
    else if (e.key === "Enter") { e.preventDefault(); paletteChoose(); }
});

/* ---------- Surprise me ---------- */
let rolling = false;
async function surpriseMe() {
    if (rolling) return;
    rolling = true;
    els.surprise.hidden = false;
    document.body.classList.add("no-scroll");
    els.surprise.classList.remove("landed");
    els.slotInfo.innerHTML = `<p class="rolling">Rolling the dice…</p>`;
    els.slotImg.src = NO_POSTER;
    try {
        const kind = Math.random() < 0.6 ? "movie" : "tv";
        let data = await tmdb(`/discover/${kind}`, { ...discoverParams(kind), page: 1 + rand(6) });
        let pool = data.results.filter((r) => r.poster_path);
        if (!pool.length) { data = await tmdb(`/discover/${kind}`, discoverParams(kind)); pool = data.results.filter((r) => r.poster_path); }
        if (!pool.length) throw new Error("empty");
        const pick = pool[rand(pool.length)];
        pool.forEach((p) => { const i = new Image(); i.src = posterURL(p.poster_path); });

        els.surprise.classList.add("spinning");
        await new Promise((resolve) => {
            let n = 0;
            const tick = () => {
                els.slotImg.src = posterURL(pool[n++ % pool.length].poster_path);
                if (n < 16) setTimeout(tick, 70 + n * 9); else resolve();
            };
            tick();
        });
        els.surprise.classList.remove("spinning");
        els.slotImg.src = posterURL(pick.poster_path, API.imgLg);
        const { key } = register({ ...pick, media_type: kind });
        const on = inWL(key);
        els.slotInfo.innerHTML = `
            <div class="detail-kicker">${kind === "tv" ? "TV SERIES" : "MOVIE"} · ${yearOf(pick)} · ★ ${ratingOf(pick)}</div>
            <h2 class="slot-title">${escapeHTML(pick.title || pick.name)}</h2>
            <p class="slot-ov">${escapeHTML(pick.overview || "")}</p>
            <div class="hero-actions">
                <button class="btn-solid" type="button" data-open data-id="${pick.id}" data-type="${kind}">Open details</button>
                <button class="btn-ghost ${on ? "on" : ""}" type="button" data-fav data-key="${key}" aria-pressed="${on}"><span class="wl-ic" aria-hidden="true">♥</span> <span class="wl-tx">${on ? "In watchlist" : "Watchlist"}</span></button>
                <button class="btn-ghost" type="button" id="spinAgain">🎲 Spin again</button>
            </div>`;
        els.surprise.classList.add("landed");
        accentFrom(posterURL(pick.poster_path, API.sm)).then(setAccent);
    } catch (err) {
        console.error(err);
        els.slotInfo.innerHTML = `<p class="rolling">Couldn't roll right now. Try again.</p><button class="btn-ghost" type="button" id="spinAgain">🎲 Retry</button>`;
    }
    rolling = false;
}
function closeSurprise() {
    els.surprise.hidden = true;
    document.body.classList.remove("no-scroll");
    if (els.home.hidden) return;
    if (hero.items.length) setHero(hero.index);
}

function copyList() {
    const list = watchlist.filter((w) => (wlTab === "done") === !!w.watched);
    if (!list.length) return showToast("Nothing to copy yet");
    const text = `My CineScope ${wlTab === "done" ? "watched list" : "watchlist"}:\n` + list.map((w) => `• ${w.title} (${w.year})`).join("\n");
    (navigator.clipboard?.writeText(text) || Promise.reject()).then(() => showToast("List copied"), () => showToast("Couldn't copy. Select the text and copy it manually."));
}

/* ---------- Drawer ---------- */
function setDrawer(open) {
    els.drawer.classList.toggle("open", open);
    els.drawer.setAttribute("aria-hidden", String(!open));
    els.scrim.hidden = !open;
    document.body.classList.toggle("no-scroll", open);
    if (open) $("drawerClose").focus();
}

/* ---------- Pointer effects ---------- */
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
let raf = 0;
if (finePointer) {
    document.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
            const root = document.documentElement.style;
            root.setProperty("--px", e.clientX + "px");
            root.setProperty("--py", e.clientY + "px");

            const card = e.target.closest?.(".movie-card");
            if (card && !drag?.moved) {
                const r = card.querySelector(".card-poster").getBoundingClientRect();
                const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
                card.style.setProperty("--rx", ((0.5 - y) * 16).toFixed(2) + "deg");
                card.style.setProperty("--ry", ((x - 0.5) * 16).toFixed(2) + "deg");
                card.style.setProperty("--mx", (x * 100).toFixed(1) + "%");
                card.style.setProperty("--my", (y * 100).toFixed(1) + "%");
            }
            const h = $("heroBanner");
            if (h && !els.home.hidden) {
                const r = h.getBoundingClientRect();
                els.stack.style.setProperty("--sx", (((e.clientX - r.left) / r.width) - 0.5).toFixed(3));
                els.stack.style.setProperty("--sy", (((e.clientY - r.top) / r.height) - 0.5).toFixed(3));
            }
        });
    });
    document.addEventListener("pointerout", (e) => {
        const c = e.target.closest?.(".movie-card");
        if (c && !c.contains(e.relatedTarget)) ["--rx", "--ry"].forEach((v) => c.style.removeProperty(v));
    });
}

let drag = null, suppressClick = false;
document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const g = e.target.closest(".movie-grid");
    if (g) drag = { g, x: e.clientX, left: g.scrollLeft, moved: false };
});
window.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) { drag.moved = true; drag.g.classList.add("dragging"); }
    if (drag.moved) drag.g.scrollLeft = drag.left - dx;
});
window.addEventListener("pointerup", () => {
    if (!drag) return;
    drag.g.classList.remove("dragging");
    suppressClick = drag.moved;
    drag = null;
    setTimeout(() => (suppressClick = false), 0);
});
document.addEventListener("click", (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);

/* ---------- Click delegation ---------- */
document.addEventListener("click", (e) => {
    const t = e.target;

    if (!t.closest("#contactDropdown, #contactToggleBtn")) { els.contact.classList.remove("show"); els.contactBtn.setAttribute("aria-expanded", "false"); }

    const fav = t.closest("[data-fav]");
    if (fav) { e.preventDefault(); return toggleWL(fav.dataset.key); }

    const rm = t.closest("[data-remove]");
    if (rm) { e.stopPropagation(); return toggleWL(rm.dataset.remove); }

    const wd = t.closest("[data-watched]");
    if (wd) { e.stopPropagation(); return toggleWatched(wd.dataset.watched); }
    const seenBtn = t.closest("[data-seen]");
    if (seenBtn) return toggleWatched(seenBtn.dataset.key);
    const tab = t.closest("[data-wltab]");
    if (tab) { wlTab = tab.dataset.wltab; return refreshWL(); }
    if (t.closest("#drawerCopy")) return copyList();
    const cw = t.closest("[data-cwrm]");
    if (cw) { delete progress[cw.dataset.cwrm]; savePR(); return renderContinue(); }
    const bt = t.closest("[data-btype]");
    if (bt) return setBrowseType(bt.dataset.btype);
    if (t.closest("#bReset")) return resetBrowse();
    if (t.closest("#bMore")) return moreBrowse();
    if (t.closest("#browseBtn")) return showBrowse();
    if (t.closest("#accBtn")) return openAuth();
    if (t.closest("#authClose") || t === $("authModal")) return closeAuth();
    if (t.closest("#authGoogle")) return authAction((a, i) => a.signInWithPopup(i, new a.GoogleAuthProvider()));
    if (t.closest("#authSwitch")) return setAuthMode(cloud.mode === "signin" ? "signup" : "signin");
    if (t.closest("#authReset")) return resetPassword();
    if (t.closest("#authOutBtn")) return signOutUser();

    const opener = t.closest("[data-open]");
    if (opener) {
        closeSurprise(); closePalette();
        setDrawer(false);
        return openMedia(opener.dataset.id, opener.dataset.type);
    }

    const stackCard = t.closest("[data-stack]");
    if (stackCard) {
        const i = +stackCard.dataset.stack;
        return i === hero.index ? openMedia(hero.items[i].id, typeOf(hero.items[i])) : setHero(i);
    }
    const seg = t.closest("[data-seg]");
    if (seg) return setHero(+seg.dataset.seg);

    if (t.closest("#heroPlayBtn")) { const b = $("heroPlayBtn"); return b.dataset.id && openMedia(b.dataset.id, b.dataset.type); }

    // ---- Playback controls ----
    const srcBtn = t.closest("[data-src]");
    if (srcBtn) {
        play.source = srcBtn.dataset.src;
        document.querySelectorAll("[data-src]").forEach((b) => b.classList.toggle("active", b === srcBtn));
        if (current && !$("playerSection").hidden) mountPlayer(current.item, current.type);
        return;
    }
    const watchNow = t.closest("#watchNowBtn, #watchNowHero");
    if (watchNow) {
        if (!current) return;
        play.season = +($("playSeasonSelect")?.value || play.season || 1);
        play.episode = +($("playEpSelect")?.value || play.episode || 1);
        return mountPlayer(current.item, current.type);
    }
    const watchEp = t.closest("#watchEpBtn");
    if (watchEp) {
        if (!current) return;
        play.season = +watchEp.dataset.season;
        play.episode = +watchEp.dataset.episode;
        if ($("playSeasonSelect")) $("playSeasonSelect").value = play.season;
        updatePlayEpisodes(play.season);
        if ($("playEpSelect")) $("playEpSelect").value = play.episode;
        return mountPlayer(current.item, current.type);
    }
    const watchOpen = t.closest("#watchOpenBtn");
    if (watchOpen) {
        if (!current) return;
        const source = PLAY_SOURCES.find((s) => s.key === play.source) || PLAY_SOURCES[0];
        const url = playURL(source, current.type, current.id, +($("playSeasonSelect")?.value || 1), +($("playEpSelect")?.value || 1));
        window.open(url, "_blank", "noopener,noreferrer");
        return;
    }
    if (t.closest("#playSeasonPrev")) {
        if (!current) return;
        const sel = $("playSeasonSelect");
        const i = [...sel.options].findIndex((o) => o.selected);
        if (i > 0) { sel.selectedIndex = i - 1; sel.dispatchEvent(new Event("change", { bubbles: true })); }
        return;
    }
    if (t.closest("#playSeasonNext")) {
        if (!current) return;
        const sel = $("playSeasonSelect");
        const i = [...sel.options].findIndex((o) => o.selected);
        if (i < sel.options.length - 1) { sel.selectedIndex = i + 1; sel.dispatchEvent(new Event("change", { bubbles: true })); }
        return;
    }
    if (t.closest("#playEpPrev")) {
        if (!current) return;
        const sel = $("playEpSelect");
        if (+sel.value > 1) { sel.value = String(+sel.value - 1); sel.dispatchEvent(new Event("change", { bubbles: true })); }
        return;
    }
    if (t.closest("#playEpNext")) {
        if (!current) return;
        const sel = $("playEpSelect");
        if (sel.selectedIndex < sel.options.length - 1) { sel.selectedIndex = sel.selectedIndex + 1; sel.dispatchEvent(new Event("change", { bubbles: true })); }
        return;
    }

    const chip = t.closest("[data-mood]");
    if (chip) {
        mood = chip.dataset.mood;
        document.querySelectorAll("[data-mood]").forEach((c) => c.classList.toggle("active", c === chip));
        return loadBrowse(mood);
    }

    const nav = t.closest(".row-nav button");
    if (nav) { const g = nav.closest(".section").querySelector(".movie-grid"); return g.scrollBy({ left: +nav.dataset.dir * g.clientWidth * 0.85, behavior: "smooth" }); }

    const sstep = t.closest("[data-sstep]");
    if (sstep && current) {
        const i = current.seasons.findIndex((x) => x.season_number === current.seasonNumber) + +sstep.dataset.sstep;
        return current.seasons[i] && loadSeason(current.seasons[i].season_number, openToken);
    }
    const estep = t.closest("[data-estep]");
    if (estep && current) {
        const i = current.episodes.findIndex((x) => x.episode_number === current.epNum) + +estep.dataset.estep;
        return current.episodes[i] && selectEpisode(current.episodes[i].episode_number, { focus: true });
    }
    if (current && t.closest("[data-eseen]")) { toggleEp(); return refreshEps(true); }
    if (current && t.closest("[data-sseen]")) { toggleSeason(); return refreshEps(); }
    const ep = t.closest(".episode-pill");
    if (ep) return selectEpisode(+ep.dataset.episode);

    if (t.closest("#trailerBtn")) return playTrailer($("trailerBtn").dataset.key);
    if (t.closest("#closePlayerBtn")) return closeTrailer();
    if (t.closest("#fullscreenBtn")) return document.fullscreenElement ? document.exitFullscreen?.() : $("playerWrapper").requestFullscreen?.().catch(() => {});
    if (t.closest("#shareBtn")) {
        const url = location.href;
        return (navigator.share ? navigator.share({ title: document.title, url }).catch(() => {}) : navigator.clipboard?.writeText(url).then(() => showToast("Link copied")));
    }

    if (t.closest("#spinAgain")) return surpriseMe();
    if (t.closest("#surpriseBtn")) return surpriseMe();
    if (t.closest("#surpriseClose") || t === els.surprise) return closeSurprise();
    if (t.closest("#openSearch")) return openPalette();
    if (t === els.palette) return closePalette();
    const pi = t.closest("[data-pi]");
    if (pi) return paletteChoose(+pi.dataset.pi);
    if (t.closest("#wlBtn")) return setDrawer(true);
    if (t.closest("#drawerClose") || t === els.scrim) return setDrawer(false);
    if (t.closest("#drawerClear")) { watchlist = watchlist.filter((w) => (wlTab === "done" ? !w.watched : !!w.watched)); saveWL(); refreshWL(); return showToast("List cleared"); }
});

document.addEventListener("change", (e) => {
    if (!current) return;
    if (e.target.id === "seasonSelect") loadSeason(+e.target.value, openToken);
    else if (e.target.id === "rangeSelect") selectEpisode(current.episodes[+e.target.value * EP_CHUNK].episode_number);
    else if (e.target.id === "epJump") jumpToEpisode();
    else if (e.target.id === "playSeasonSelect") {
        play.season = +e.target.value;
        play.episode = 1;
        updatePlayEpisodes(play.season);
        if (!$("playerSection").hidden) mountPlayer(current.item, current.type);
    } else if (e.target.id === "playEpSelect") {
        play.episode = +e.target.value;
        if (!$("playerSection").hidden) mountPlayer(current.item, current.type);
    }
});

$("sortSelect").addEventListener("change", (e) => { sortMode = e.target.value; loadBrowse(mood); });
els.progress.addEventListener("animationend", (e) => { if (e.animationName === "segFill") setHero(hero.index + 1); });

document.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (e.key === "Enter" && e.target.id === "epJump") { e.preventDefault(); return jumpToEpisode(); }
    if (e.key === "Escape") { closePalette(); closeAuth(); if (!els.surprise.hidden) closeSurprise(); setDrawer(false); els.contact.classList.remove("show"); return; }
    if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) { e.preventDefault(); return paletteOpen() ? els.pInput.focus() : openPalette(); }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-open][tabindex]")) { e.preventDefault(); return openMedia(e.target.dataset.id, e.target.dataset.type); }
    if (!typing && !paletteOpen() && els.surprise.hidden && !els.home.hidden && (e.key === "ArrowRight" || e.key === "ArrowLeft")) setHero(hero.index + (e.key === "ArrowRight" ? 1 : -1));
});

$("backBtn").addEventListener("click", () => (history.state?.detail ? history.back() : goHome()));
$("logoBtn").addEventListener("click", (e) => { e.preventDefault(); goHome(); });
els.contactBtn.addEventListener("click", () => { const o = els.contact.classList.toggle("show"); els.contactBtn.setAttribute("aria-expanded", String(o)); });
$("heroWlBtn").addEventListener("click", () => {});

window.addEventListener("popstate", () => {
    const p = new URLSearchParams(location.search);
    if (p.get("id")) openMedia(p.get("id"), p.get("type") === "tv" ? "tv" : "movie", { push: false });
    else if (p.get("browse")) showBrowse(false);
    else showHome(true);
});

/* ---------- Accounts (Firebase, optional) ---------- */
const AUTH_ERR = {
    "auth/invalid-credential": "Email or password is wrong.", "auth/wrong-password": "Email or password is wrong.", "auth/user-not-found": "Email or password is wrong.",
    "auth/email-already-in-use": "That email already has an account. Sign in instead.", "auth/weak-password": "Use at least 6 characters.",
    "auth/invalid-email": "That email address isn't valid.", "auth/too-many-requests": "Too many attempts. Wait a minute and try again.",
    "auth/network-request-failed": "No connection. Check your network and try again.", "auth/popup-blocked": "Your browser blocked the sign-in window. Allow pop-ups and try again."
};
const UNAVAILABLE = "Accounts aren't available right now. Check your connection and reload.";
const setAuthMsg = (msg = "", ok = false) => { const m = $("authMsg"); m.textContent = msg; m.classList.toggle("ok", ok); };
const setSyncStatus = (msg) => { $("syncStatus").textContent = msg; };

function queueSync() {
    if (!cloud.user) return;
    try { localStorage.setItem(DIRTY_KEY, "1"); } catch { /* storage blocked */ }
    clearTimeout(cloud.timer);
    cloud.timer = setTimeout(pushCloud, 1500);
}
const snapshot = () => JSON.parse(JSON.stringify({ watchlist, eps: epsSeen, progress }));
function writeLocal() {
    try {
        localStorage.setItem(WL_KEY, JSON.stringify(watchlist)); localStorage.setItem(EP_KEY, JSON.stringify(epsSeen));
        localStorage.setItem(PR_KEY, JSON.stringify(progress));
    } catch { /* storage blocked */ }
}
function mergeData(a, b) {
    const wl = new Map();
    [...(b.watchlist || []), ...(a.watchlist || [])].forEach((w) => { const o = wl.get(w.key); wl.set(w.key, o ? { ...o, ...w, watched: !!(o.watched || w.watched) } : w); });
    const eps = { ...(b.eps || {}) };
    Object.entries(a.eps || {}).forEach(([k, v]) => (eps[k] = [...new Set([...(eps[k] || []), ...v])]));
    const prog = { ...(b.progress || {}) };
    Object.entries(a.progress || {}).forEach(([k, v]) => { if (!prog[k] || v.t > prog[k].t) prog[k] = v; });
    return { watchlist: [...wl.values()], eps, progress: prog };
}
function applyData(d) {
    watchlist = d.watchlist || []; epsSeen = d.eps || {}; progress = d.progress || {};
    watchlist.forEach((w) => registry.set(w.key, w));
    writeLocal(); refreshWL(); renderContinue();
    loadBrowse(mood);
}
async function pushCloud() {
    if (!cloud.user || !cloud.fb) return;
    const { doc, setDoc } = cloud.fb.fs;
    try {
        await setDoc(doc(cloud.fb.db, "users", cloud.user.uid), { ...snapshot(), updated: Date.now() });
        try { localStorage.removeItem(DIRTY_KEY); } catch { /* storage blocked */ }
        setSyncStatus("All changes synced.");
    } catch (err) { console.error(err); setSyncStatus("Sync failed. It will retry on your next change."); }
}
async function pullCloud() {
    setSyncStatus("Syncing…");
    const { doc, getDoc } = cloud.fb.fs;
    const snap = await getDoc(doc(cloud.fb.db, "users", cloud.user.uid));
    const remote = snap.exists() ? snap.data() : null;
    const sameDevice = localStorage.getItem(UID_KEY) === cloud.user.uid, dirty = localStorage.getItem(DIRTY_KEY) === "1";
    try { localStorage.setItem(UID_KEY, cloud.user.uid); } catch { /* storage blocked */ }
    if (!remote || (sameDevice && dirty)) return pushCloud();
    if (sameDevice) { applyData(remote); return setSyncStatus("All changes synced."); }
    applyData(mergeData(snapshot(), remote));
    return pushCloud();
}
function renderAccount() {
    const u = cloud.user;
    $("accText").textContent = u ? (u.displayName || u.email || "Account").split(/[ @]/)[0] : "Sign in";
    $("authOut").hidden = !!u; $("authIn").hidden = !u;
    if (u) $("authWho").textContent = `Signed in as ${u.email || u.displayName}`;
}
function openAuth() {
    $("authModal").hidden = false;
    document.body.classList.add("no-scroll");
    setAuthMsg(); renderAccount();
    (cloud.user ? $("authOutBtn") : $("authEmail")).focus();
}
function closeAuth() {
    if ($("authModal").hidden) return;
    $("authModal").hidden = true;
    document.body.classList.remove("no-scroll");
}
function setAuthMode(m) {
    cloud.mode = m;
    const up = m === "signup";
    $("authTitle").textContent = up ? "Create your account" : "Sign in to sync";
    $("authSubmit").textContent = up ? "Create account" : "Sign in";
    $("authSwitch").textContent = up ? "Have an account? Sign in" : "New here? Create an account";
    $("authPass").autocomplete = up ? "new-password" : "current-password";
    setAuthMsg();
}
async function authAction(fn) {
    setAuthMsg();
    if (!cloud.fb) return setAuthMsg(UNAVAILABLE);
    try { await fn(cloud.fb.auth, cloud.fb.authInst); closeAuth(); showToast("Signed in ✓"); }
    catch (e) { if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") setAuthMsg(AUTH_ERR[e.code] || "Something went wrong. Check your details and try again."); }
}
async function resetPassword() {
    const email = $("authEmail").value.trim();
    if (!email) return setAuthMsg("Enter your email above, then tap Forgot password.");
    if (!cloud.fb) return setAuthMsg(UNAVAILABLE);
    try { await cloud.fb.auth.sendPasswordResetEmail(cloud.fb.authInst, email); setAuthMsg("Reset link sent. Check your inbox.", true); }
    catch (e) { setAuthMsg(AUTH_ERR[e.code] || "Couldn't send the reset link. Check the email address."); }
}
async function signOutUser() {
    try { await cloud.fb.auth.signOut(cloud.fb.authInst); closeAuth(); showToast("Signed out. Your lists stay on this device."); }
    catch (err) { console.error(err); }
}
$("authForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = $("authEmail").value.trim(), pw = $("authPass").value;
    if (!email) return setAuthMsg("Enter your email.");
    if (pw.length < 6) return setAuthMsg("Use at least 6 characters.");
    authAction((a, i) => (cloud.mode === "signup" ? a.createUserWithEmailAndPassword(i, email, pw) : a.signInWithEmailAndPassword(i, email, pw)));
});
document.addEventListener("visibilitychange", () => { if (document.hidden && cloud.user && localStorage.getItem(DIRTY_KEY) === "1") pushCloud(); });
async function initAccounts() {
    if (!FIREBASE_CONFIG) return;
    $("accBtn").hidden = false;
    try {
        const base = `https://www.gstatic.com/firebasejs/${FB_VER}/`;
        const [app, auth, fs] = await Promise.all([import(base + "firebase-app.js"), import(base + "firebase-auth.js"), import(base + "firebase-firestore.js")]);
        const a = app.initializeApp(FIREBASE_CONFIG);
        cloud.fb = { auth, fs, authInst: auth.getAuth(a), db: fs.getFirestore(a) };
        auth.onAuthStateChanged(cloud.fb.authInst, async (u) => {
            cloud.user = u;
            renderAccount();
            if (u) { try { await pullCloud(); } catch (err) { console.error(err); setSyncStatus("Couldn't reach your saved data. Check your connection."); } }
        });
    } catch (err) { console.error(err); }
}

/* ---------- Scroll reveal ---------- */
function setupReveal() {
    const items = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window)) return items.forEach((i) => i.classList.add("in"));
    const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }), { threshold: 0.08 });
    items.forEach((i) => io.observe(i));
}

/* ---------- Init ---------- */
(function init() {
    $("year").textContent = new Date().getFullYear();
    refreshWL();
    setupReveal();
    setTimeout(() => { els.intro.classList.add("hidden"); setTimeout(() => els.intro.remove(), 700); }, 900);
    loadHome();
    renderContinue();
    loadComing();
    initAccounts();
    setTimeout(checkReleases, 2500);
    const p = new URLSearchParams(location.search);
    if (p.get("id")) openMedia(p.get("id"), p.get("type") === "tv" ? "tv" : "movie", { push: false });
    else if (p.get("browse")) showBrowse(false);
})();
})();