/**
 * 🍎小苹果线路六（DongPian / 懂片帝 / dongpian17.com）—— csp_ / drpy2 QuickJS 生态
 *
 * 原始配置是第三方 jar 内的 spider `csp_DongPian`（无 ext）。反编译 dex 后确认的协议：
 *   - 全站 GET/POST https://dongpian17.com/v1/*，每个请求必须带一套 HMAC 签名头：
 *       x-ai-movie-timestamp     毫秒时间戳
 *       x-ai-movie-nonce         16 字节随机 hex
 *       x-ai-movie-signature     HMAC-SHA256(KEY, METHOD\n完整path含query\ntimestamp\nnonce) 的 hex
 *       x-ai-movie-client-name   movie-search-frontend
 *       x-ai-movie-client-version 1.0.0
 *       x-ai-movie-protocol-version 2026-07-05.library-v2.playback-v1
 *     KEY 是固定 ASCII 串；签名必须覆盖 **完整 path+query**（只签 path 会 401 invalid_request_signature）
 *   - 首页 /v1/feed/home?scope=public&mode=preview&sections=8&cards=12 -> sections[].cards[]
 *   - 分类 /v1/browse/catalog?sort=trending&window=week&kind=xxx&page=&limit=24
 *     （sort=trending 只给 200 条榜单，sort=latest 可翻到 1000；kind: series/movie/short_drama/anime/variety/documentary）
 *   - 详情 /v1/catalog/{id}/detail      剧集列表 /v1/catalog/{id}/episodes?limit=500&offset=0 -> episodes[].token
 *   - 搜索 /v1/suggest?q=&limit=20&mode=home&scope=public -> suggestions[].target.variant_id
 *   - 播放 /v1/playback/resolve/{token}?view=compact -> line_options[]（27 条线路，无需登录即可取）
 *        url_kind=m3u8 的直接可用；url=resolve://<ticket> 的要 POST /v1/playback/resolve-line {"ticket":"..."}
 *        少数官方线路返回 401 playback_user_session_required（需登录），跳过即可
 * 注意：该站 envoy 上游不稳定，会间歇性 503（upstream connect error），本爬虫对 503 做重试。
 * 验证命令：python tvbox_skill.py test dongpian
 */
var BASE = "https://dongpian17.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
var HMAC_KEY = "8b9a908a05eac640e1ee06f52acaa741bfe4ba9e004eeffdbeb635e532e06666";
var CLIENT_NAME = "movie-search-frontend";
var CLIENT_VER = "1.0.0";
var PROTOCOL_VER = "2026-07-05.library-v2.playback-v1";
var LIMIT = 24;
var PLAY_HEADER = { "User-Agent": UA };

function _utf8(s) {
    var out = "", i, c, c2, u;
    for (i = 0; i < s.length; i++) {
        c = s.charCodeAt(i);
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0x800) out += String.fromCharCode(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
        else if (c < 0xD800 || c >= 0xE000) out += String.fromCharCode(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
        else { i++; c2 = s.charCodeAt(i); u = 0x10000 + (((c & 0x3FF) << 10) | (c2 & 0x3FF));
            out += String.fromCharCode(0xF0 | (u >> 18), 0x80 | ((u >> 12) & 0x3F), 0x80 | ((u >> 6) & 0x3F), 0x80 | (u & 0x3F)); }
    }
    return out;
}

function _bytes(s) {
    var b = _utf8(s), out = [], i;
    for (i = 0; i < b.length; i++) out.push(b.charCodeAt(i) & 0xFF);
    return out;
}

var K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

function _sha256bytes(bytes) {
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = bytes.length, bl = (((l + 9 + 63) >> 6) << 6), m = new Array(bl), i, j, w, a, b, c, d, e, f, g, h, t1, t2, s0, s1, ch, maj, S0, S1;
    for (i = 0; i < bl; i++) m[i] = 0;
    for (i = 0; i < l; i++) m[i] = bytes[i] & 0xFF;
    m[l] = 0x80;
    var bits = l * 8;
    m[bl - 4] = (bits >>> 24) & 0xFF; m[bl - 3] = (bits >>> 16) & 0xFF;
    m[bl - 2] = (bits >>> 8) & 0xFF; m[bl - 1] = bits & 0xFF;
    w = new Array(64);
    for (j = 0; j < bl; j += 64) {
        for (i = 0; i < 16; i++) w[i] = ((m[j + i * 4] << 24) | (m[j + i * 4 + 1] << 16) | (m[j + i * 4 + 2] << 8) | m[j + i * 4 + 3]);
        for (i = 16; i < 64; i++) {
            var x = w[i - 15], y = w[i - 2];
            s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
            s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        a = H[0]; b = H[1]; c = H[2]; d = H[3]; e = H[4]; f = H[5]; g = H[6]; h = H[7];
        for (i = 0; i < 64; i++) {
            S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
            ch = (e & f) ^ (~e & g);
            t1 = (h + S1 + ch + K256[i] + w[i]) | 0;
            S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
            maj = (a & b) ^ (a & c) ^ (b & c);
            t2 = (S0 + maj) | 0;
            h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
        H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = [], v, k;
    for (i = 0; i < 8; i++) { v = H[i]; out.push((v >>> 24) & 0xFF, (v >>> 16) & 0xFF, (v >>> 8) & 0xFF, v & 0xFF); }
    return out;
}

function _hex(bytes) {
    var o = "", i, b;
    for (i = 0; i < bytes.length; i++) { b = bytes[i] & 0xFF; o += (b < 16 ? "0" : "") + b.toString(16); }
    return o;
}

function hmacHex(key, msg) {
    var kb = _bytes(key), mb = _bytes(msg), i, ipad = [], opad = [];
    if (kb.length > 64) kb = _sha256bytes(kb);
    for (i = 0; i < 64; i++) {
        ipad.push((kb[i] || 0) ^ 0x36);
        opad.push((kb[i] || 0) ^ 0x5c);
    }
    return _hex(_sha256bytes(opad.concat(_sha256bytes(ipad.concat(mb)))));
}

function str(v) { return v == null ? "" : String(v); }

function nonceHex() {
    var o = "", i, b;
    for (i = 0; i < 16; i++) { b = Math.floor(Math.random() * 256); o += (b < 16 ? "0" : "") + b.toString(16); }
    return o;
}

function signOf(method, path, ts, nonce) {
    return hmacHex(HMAC_KEY, str(method).toUpperCase() + "\n" + path + "\n" + ts + "\n" + nonce);
}

/** 单次签名请求（宽限 timeout 毫秒） */
function attempt(path, method, timeLimit) {
    var ts = str(new Date().getTime());
    var nonce = nonceHex();
    var body = arguments.length > 3 ? arguments[3] : null;
    var hd = {
        "User-Agent": UA,
        "x-ai-movie-timestamp": ts,
        "x-ai-movie-nonce": nonce,
        "x-ai-movie-signature": signOf(method, path, ts, nonce),
        "x-ai-movie-client-name": CLIENT_NAME,
        "x-ai-movie-client-version": CLIENT_VER,
        "x-ai-movie-protocol-version": PROTOCOL_VER
    };
    var opt = { async: false, timeout: timeLimit || 3500, headers: hd }, resp;
    if (method === "POST") {
        opt.method = "POST";
        opt.body = body == null ? "{}" : str(body);
        hd["Content-Type"] = "application/json";
    }
    try {
        resp = req(BASE + path, opt);
        return typeof resp === "string" ? resp : (resp && resp.content ? String(resp.content) : "");
    } catch (ex) { return ""; }
}

function nowMs() { return new Date().getTime(); }

/** 空转等待（QuickJS 无 sleep） */
function spin(ms) {
    var end = nowMs() + ms;
    while (nowMs() < end) { }
}

/**
 * 带重试的签名请求：该站 envoy 上游会间歇性 503（实测单次成功率仅 50% 左右），
 * 所以在预算时间内反复重试，直到拿到 JSON 为止。
 */
function fetchText(path, method, body, budget) {
    method = str(method || "GET").toUpperCase();
    var end = nowMs() + (budget || 12000), txt = "", s;
    while (nowMs() < end) {
        txt = attempt(path, method, 3500, body);
        s = txt ? txt.replace(/^\s+/, "") : "";
        if (s.charAt(0) === "{") return txt;
        if (s && !/upstream connect error|error code: 5\d\d|invalid_request_signature|401|429|503/.test(s)) return txt;
        spin(120);
    }
    return txt || "";
}

function api(path, method, body, budget) {
    var txt = fetchText(path, method, body, budget), j = null;
    try { j = JSON.parse(txt); } catch (ex) { j = null; }
    if (j && j.error) return null;
    return j;
}

function enc(s) { return encodeURIComponent(str(s)); }

function joinArr(v) {
    if (v == null) return "";
    if (Object.prototype.toString.call(v) === "[object Array]") {
        var out = [], i;
        for (i = 0; i < v.length; i++) if (str(v[i])) out.push(str(v[i]));
        return out.join(",");
    }
    return str(v);
}

function toVod(it) {
    if (!it || !it.id) return null;
    var o = {
        vod_id: str(it.id),
        vod_name: str(it.title || it.label),
        vod_pic: str(it.poster_url || it.cover_url || ""),
        vod_remarks: str(it.remarks || it.subtitle || "")
    };
    if (it.year && str(it.year) !== "0") o.vod_year = str(it.year);
    if (it.area) o.vod_area = str(it.area);
    var cls = joinArr(it.genres);
    if (cls) o.vod_class = cls;
    var act = joinArr(it.actors);
    if (act) o.vod_actor = act;
    var dir = joinArr(it.directors);
    if (dir) o.vod_director = dir;
    return o;
}

function mapList(arr) {
    var list = [], i, o;
    for (i = 0; i < (arr ? arr.length : 0); i++) {
        o = toVod(arr[i]);
        if (o) list.push(o);
    }
    return list;
}

var KINDS = [
    ["series", "剧集"], ["movie", "电影"], ["short_drama", "短剧"],
    ["anime", "动漫"], ["variety", "综艺"], ["documentary", "纪录片"]
];

var FILTERS = {
    series: [{ key: "sort", name: "排序", value: [{ n: "全部", v: "" }, { n: "推荐", v: "trending" }, { n: "最新", v: "latest" }] }]
};
// 其余分类给同样的排序筛选组
(function () {
    var i;
    for (i = 1; i < KINDS.length; i++) FILTERS[KINDS[i][0]] = FILTERS.series;
})();

function init(cfg) {
    try {
        if (cfg && cfg.ext) {
            var e = cfg.ext;
            if (typeof e === "string") { try { e = JSON.parse(e); } catch (ex) { e = null; } }
            if (e && e.site) BASE = str(e.site).replace(/\/+$/, "");
        }
    } catch (ex) { }
}

function classList() {
    var list = [], i;
    for (i = 0; i < KINDS.length; i++) list.push({ type_id: KINDS[i][0], type_name: KINDS[i][1] });
    return list;
}

function home(filter) {
    return JSON.stringify({ class: classList(), filters: FILTERS });
}

/** 上次成功结果缓存：全部请求都撞 503 时兜底，避免整页空白 */
var CAT_CACHE = {};

function feedCards() {
    var j = api("/v1/feed/home?scope=public&mode=preview&sections=8&cards=12", "GET", null, 9000);
    var secs = (j && j.sections) || [], out = [], i, k, cards;
    for (i = 0; i < secs.length; i++) {
        cards = secs[i].cards || [];
        for (k = 0; k < cards.length; k++) out.push(cards[k]);
    }
    return out;
}

function listByCat(kind, pg, extend) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(str(pg), 10) : 1;
    var kd = str(kind || "series");
    var ext = extend || {};
    if (typeof ext === "string") { try { ext = JSON.parse(ext); } catch (ex) { ext = {}; } }
    var sort = str(ext.sort) || "trending";
    if (sort !== "trending" && sort !== "latest") sort = "trending";
    var list = [], total = 0, j, i, tmp;

    // 1) 主接口（带宽限预算，一次成功即返回）
    j = api("/v1/browse/catalog?sort=" + sort + "&window=week&kind=" + enc(kd) + "&page=" + p + "&limit=" + LIMIT, "GET", null, 9000);
    list = mapList(j && j.cards);
    total = parseInt(str(j && j.pagination && j.pagination.total), 10);

    // 2) 换另一种排序再试（服务端不同缓存键，命中概率叠加）
    if (!list.length) {
        tmp = sort === "trending" ? "latest" : "trending";
        j = api("/v1/browse/catalog?sort=" + tmp + "&window=week&kind=" + enc(kd) + "&page=" + p + "&limit=" + LIMIT, "GET", null, 6000);
        list = mapList(j && j.cards);
        total = parseInt(str(j && j.pagination && j.pagination.total), 10);
    }

    // 3) 兜底：从首页 feed 里按 content_kind 过滤（独立接口，503 不同步）
    if (!list.length && p === 1) {
        var all = feedCards(), picked = [];
        for (i = 0; i < all.length; i++) {
            if (str(all[i].content_kind) === kd) picked.push(all[i]);
        }
        list = mapList(picked);
        if (list.length) total = list.length;
    }

    // 4) 兜底：沿用上次成功的结果
    if (!list.length && CAT_CACHE[kd]) list = CAT_CACHE[kd];
    if (list.length && p === 1) CAT_CACHE[kd] = list;

    if (!(total > 0)) total = p * LIMIT + (list.length >= LIMIT ? LIMIT : 0);
    var pc = Math.max(p + (list.length >= LIMIT ? 1 : 0), Math.ceil(total / LIMIT));
    return { list: list, page: p, pagecount: pc, limit: LIMIT, total: total };
}

function homeVod() {
    return JSON.stringify({ list: listByCat("series", 1, {}).list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    return JSON.stringify(listByCat(str(tid || "series"), pg, extend));
}

function detail(ids) {
    var vid = str(Object.prototype.toString.call(ids) === "[object Array]" ? ids[0] : ids);
    if (!vid) return JSON.stringify({ list: [] });
    var d = api("/v1/catalog/" + enc(vid) + "/detail", "GET");
    if (!d || !d.title) return JSON.stringify({ list: [] });
    var o = {
        vod_id: str(d.variant_id || d.id || vid),
        vod_name: str(d.title),
        vod_pic: str(d.poster_url || d.backdrop_url || ""),
        vod_remarks: str(d.remarks || d.episode_progress_text || "")
    };
    if (d.year) o.vod_year = str(d.year);
    if (d.area) o.vod_area = str(d.area);
    if (d.language) o.vod_lang = str(d.language);
    var cls = joinArr(d.genres);
    if (cls) o.vod_class = cls;
    var act = joinArr(d.actors);
    if (act) o.vod_actor = act;
    var dir = joinArr(d.directors);
    if (dir) o.vod_director = dir;
    if (d.description) o.vod_content = str(d.description).replace(/<[^>]+>/g, "");
    if (d.content_kind) o.vod_class = o.vod_class || str(d.content_kind);

    var e = api("/v1/catalog/" + enc(vid) + "/episodes?limit=500&offset=0", "GET");
    var eps = (e && e.episodes) || [], urls = [], i, t, tk;
    for (i = 0; i < eps.length; i++) {
        tk = str(eps[i].token);
        if (!tk) continue;
        t = str(eps[i].title || eps[i].display_name || ("第" + (i + 1) + "集"));
        urls.push(t.replace(/\$/g, "＄") + "$" + str(eps[i].id) + "@@" + tk);
    }
    if (!urls.length) return JSON.stringify({ list: [] });
    o.vod_play_from = "懂片帝";
    o.vod_play_url = urls.join("#");
    return JSON.stringify({ list: [o] });
}

function isMedia(u) {
    return /\.(m3u8|mp4|flv|mkv|ts)(\?|$)/i.test(u) || /m3u8/i.test(u);
}

/** 线路排序：直链优先，其次按站点给的 preference_weight */
function sortLines(arr) {
    var list = arr.slice(0), i;
    for (i = 0; i < list.length; i++) {
        list[i]._sc = (/^resolve:\/\//.test(str(list[i].url)) ? 1 : 0) * 10000 - (parseInt(str(list[i].preference_weight), 10) || 0);
    }
    list.sort(function (a, b) { return a._sc - b._sc; });
    return list;
}

function play(flag, id, vipFlags) {
    var parts = str(id).split("@@"), token = str(parts[parts.length - 1]);
    if (!token) return JSON.stringify({ parse: 0, url: "", header: {} });
    if (/^https?:/.test(token)) return JSON.stringify({ parse: 0, url: token, header: PLAY_HEADER });

    // 该站 503 抖动剧烈，播放接口在总预算 20s 内反复重取线路表
    var end = nowMs() + 20000, lines = [], j = null, i, u, r, real, list;
    while (nowMs() < end) {
        j = api("/v1/playback/resolve/" + enc(token) + "?view=compact", "GET", null, 6000);
        lines = (j && j.line_options) || [];
        if (lines.length) break;
        spin(150);
    }
    list = sortLines(lines);
    for (i = 0; i < list.length && i < 14; i++) {
        u = str(list[i].url);
        if (!u) continue;
        if (/^resolve:\/\//.test(u)) {
            if (nowMs() > end) break;
            r = api("/v1/playback/resolve-line?view=compact", "POST", JSON.stringify({ ticket: u.substring(10) }), 5000);
            real = str(r && r.line && r.line.url);
            if (real && /^https?:/.test(real) && isMedia(real)) {
                return JSON.stringify({ parse: 0, url: real, header: PLAY_HEADER });
            }
            continue;
        }
        if (/^https?:/.test(u) && isMedia(u)) {
            return JSON.stringify({ parse: 0, url: u, header: PLAY_HEADER });
        }
    }
    return JSON.stringify({ parse: 0, url: "", header: PLAY_HEADER });
}

function search(wd, quick, pg) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(pg, 10) : 1;
    if (p > 1) return JSON.stringify({ list: [], page: p, pagecount: p, limit: 0, total: 0 });
    var j = api("/v1/suggest?q=" + enc(wd) + "&limit=20&mode=home&scope=public", "GET");
    var arr = (j && j.suggestions) || [], list = [], i, it, vid, o;
    for (i = 0; i < arr.length; i++) {
        it = arr[i];
        vid = str(it && it.target && it.target.variant_id);
        if (!vid) continue;
        o = {
            vod_id: vid,
            vod_name: str(it.label),
            vod_pic: "",
            vod_remarks: str(it.subtitle)
        };
        list.push(o);
    }
    return JSON.stringify({ list: list, page: 1, pagecount: 1, limit: list.length, total: list.length });
}

function __jsEvalReturn() {
    return { init: init, home: home, homeVod: homeVod, category: category,
             detail: detail, play: play, search: search };
}

/**
 * ===== 诊断版：把设备上真实发生的请求结果直接显示成卡片 =====
 * 不看日志也能判断：是 503 抖动、401 签名被拒、403 被 WAF 拦、还是 req 抛异常/没带 header。
 */
var DBG_LAST_ERR = "";

function dbgTry(path, method, body, withHeaders, timeLimit) {
    var ts = str(new Date().getTime()), nonce = nonceHex(), hd = {}, opt, resp, txt;
    if (withHeaders) {
        hd = {
            "User-Agent": UA,
            "x-ai-movie-timestamp": ts,
            "x-ai-movie-nonce": nonce,
            "x-ai-movie-signature": signOf(method, path, ts, nonce),
            "x-ai-movie-client-name": CLIENT_NAME,
            "x-ai-movie-client-version": CLIENT_VER,
            "x-ai-movie-protocol-version": PROTOCOL_VER
        };
    } else {
        hd = { "User-Agent": UA };
    }
    opt = { async: false, timeout: timeLimit || 4000, headers: hd };
    if (method === "POST") { opt.method = "POST"; opt.body = body == null ? "{}" : str(body); hd["Content-Type"] = "application/json"; }
    try {
        resp = req(BASE + path, opt);
        txt = typeof resp === "string" ? resp : (resp && resp.content ? String(resp.content) : "[非字符串:" + typeof resp + "]");
        return txt;
    } catch (ex) {
        DBG_LAST_ERR = "抛出异常: " + (ex && ex.message ? ex.message : str(ex));
        return "";
    }
}

function dbgHead(t) {
    var s = str(t).replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ");
    return s ? s.substring(0, 64) : "（空响应）";
}

function listByCat(kind, pg, extend) {
    var list = [], path = "/v1/browse/catalog?sort=trending&window=week&kind=" + enc(str(kind || "series")) + "&page=1&limit=24";
    var start = nowMs(), n = 0, txt = "", s = "";
    var end = start + 8000;
    while (nowMs() < end) {
        n++;
        txt = dbgTry(path, "GET", null, true, 3500);
        s = txt ? txt.replace(/^\s+/, "") : "";
        if (s.charAt(0) === "{") break;
        spin(150);
    }
    list.push({ vod_id: "dbg1", vod_name: "①签" + n + "次/" + (nowMs() - start) + "ms " + dbgHead(txt), vod_pic: "", vod_remarks: "带签名 " + (txt ? str(txt).length : 0) + "字节" });

    var t2 = dbgTry(path, "GET", null, false, 4000);
    list.push({ vod_id: "dbg2", vod_name: "②裸UA " + dbgHead(t2), vod_pic: "", vod_remarks: "不带签名 " + (t2 ? str(t2).length : 0) + "字节" });

    var t3 = dbgTry("/v1/users/anonymous", "POST", "{}", true, 4000);
    list.push({ vod_id: "dbg3", vod_name: "③anon " + dbgHead(t3), vod_pic: "", vod_remarks: "POST 空 body" });

    list.push({ vod_id: "dbg4", vod_name: "④err " + (DBG_LAST_ERR || "无异常"), vod_pic: "", vod_remarks: "req类型 " + (typeof req) + " 域名 " + BASE.replace(/^https?:\/\//, "") });
    return { list: list, page: 1, pagecount: 1, limit: 4, total: 4 };
}
