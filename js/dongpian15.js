/* TVBox 自造接口：懂片帝AI (dongpian15.com)
 * 全站 /v1/* API 需 HMAC-SHA256 请求签名（纯 ES5 实现，禁 BigInt/crypto.subtle/TextEncoder）。
 * 播放链路：/v1/catalog/{id} -> episodes[].token -> /v1/playback/resolve/{token}
 *           -> line_options[].url (resolve://ticket) -> POST /v1/playback/resolve-line
 *           -> line.url 真实 MP4 / m3u8 直链（ticket 现取现用）。
 */
var SITE_HOST = "dongpian15.com";
var API_ROOT = "https://" + SITE_HOST;
var HMAC_KEY = "8b9a908a05eac640e1ee06f52acaa741bfe4ba9e004eeffdbeb635e532e06666";
var CLIENT_NAME = "movie-search-frontend";
var CLIENT_VER = "1.0.0";
var BUILD_VER = "dongpiandi-v2026.12.28.3-library-sync-7d1ac6dbc690-web";
var PROTO_VER = "2026-07-05.library-v2.playback-v1";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var REQ_SEQ = 0;

var KINDS = [
    { id: "movie", name: "电影" },
    { id: "series", name: "电视剧" },
    { id: "variety", name: "综艺" },
    { id: "anime", name: "动漫" },
    { id: "short_drama", name: "短剧" },
    { id: "documentary", name: "纪录片" },
    { id: "sports", name: "体育" }
];
var GENRES = ["动作", "喜剧", "爱情", "科幻", "悬疑", "奇幻", "古装", "剧情", "战争", "动画"];
var YEARS = ["2026", "2025", "2024", "2023", "2022"];
var FILTER_DEFS = {
    genre: [{ n: "全部", v: "" }],
    year: [{ n: "全部", v: "" }]
};
(function () {
    var i;
    for (i = 0; i < GENRES.length; i++) FILTER_DEFS.genre.push({ n: GENRES[i], v: GENRES[i] });
    for (i = 0; i < YEARS.length; i++) FILTER_DEFS.year.push({ n: YEARS[i], v: YEARS[i] });
})();

function utf8Bytes(s) {
    var out = [], i, c, n;
    for (i = 0; i < s.length; i++) {
        c = s.charCodeAt(i);
        if (c < 128) out.push(c);
        else if (c < 2048) { out.push(192 | (c >> 6), 128 | (c & 63)); }
        else if (c >= 55296 && c <= 56319 && i + 1 < s.length) {
            n = 1024 * (c - 55296) + (s.charCodeAt(i + 1) - 56320) + 65536;
            i++;
            out.push(240 | (n >> 18), 128 | ((n >> 12) & 63), 128 | ((n >> 6) & 63), 128 | (n & 63));
        } else { out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63)); }
    }
    return out;
}

function hexBytes(hex) {
    var out = [], i;
    for (i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
    return out;
}

function bytesToHex(bytes) {
    var out = [], i, h;
    for (i = 0; i < bytes.length; i++) {
        h = (bytes[i] & 255).toString(16);
        out.push(h.length < 2 ? "0" + h : h);
    }
    return out.join("");
}

var SHA_K = [
    1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221,
    3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580,
    3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986,
    2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895,
    666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037,
    2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344,
    430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779,
    1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298
];

function rotr32(x, n) { return (x >>> n) | (x << (32 - n)); }

function sha256RawBytes(bytes) {
    var len = bytes.length, bitLen = len * 8;
    var padLen = (((len + 9 + 63) >> 6) << 6);
    var buf = [], i, t;
    for (i = 0; i < padLen; i++) buf.push(0);
    for (i = 0; i < len; i++) buf[i] = bytes[i] & 255;
    buf[len] = 128;
    var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
    buf[padLen - 8] = (hi >>> 24) & 255;
    buf[padLen - 7] = (hi >>> 16) & 255;
    buf[padLen - 6] = (hi >>> 8) & 255;
    buf[padLen - 5] = hi & 255;
    buf[padLen - 4] = (lo >>> 24) & 255;
    buf[padLen - 3] = (lo >>> 16) & 255;
    buf[padLen - 2] = (lo >>> 8) & 255;
    buf[padLen - 1] = lo & 255;
    var h = [
        1779033703, 3144134277, 1013904242, 2773480762,
        1359893119, 2600822924, 528734635, 1541459225
    ];
    for (var off = 0; off < padLen; off += 64) {
        var w = [];
        for (t = 0; t < 16; t++) {
            var p = off + t * 4;
            w[t] = ((buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3]) | 0;
        }
        for (t = 16; t < 64; t++) {
            var x = w[t - 15], y = w[t - 2];
            var s0 = rotr32(x, 7) ^ rotr32(x, 18) ^ (x >>> 3);
            var s1 = rotr32(y, 17) ^ rotr32(y, 19) ^ (y >>> 10);
            w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
        }
        var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
        for (t = 0; t < 64; t++) {
            var S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
            var ch = (e & f) ^ (~e & g);
            var t1 = (hh + S1 + ch + SHA_K[t] + w[t]) | 0;
            var S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
            var maj = (a & b) ^ (a & c) ^ (b & c);
            var t2 = (S0 + maj) | 0;
            hh = g; g = f; f = e; e = (d + t1) | 0;
            d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
        h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var res = [];
    for (i = 0; i < 8; i++) {
        res.push((h[i] >>> 24) & 255, (h[i] >>> 16) & 255, (h[i] >>> 8) & 255, h[i] & 255);
    }
    return res;
}

function sha256Hex(s) { return bytesToHex(sha256RawBytes(utf8Bytes(s))); }

function hmacSha256Hex(keyStr, msgStr) {
    var kb = utf8Bytes(keyStr), i, iKey = [], oKey = [];
    if (kb.length > 64) kb = sha256RawBytes(utf8Bytes(keyStr));
    for (i = 0; i < 64; i++) {
        var b = i < kb.length ? kb[i] : 0;
        iKey.push(b ^ 54);
        oKey.push(b ^ 92);
    }
    var inner = iKey.concat(utf8Bytes(msgStr));
    var innerHash = sha256RawBytes(inner);
    return bytesToHex(sha256RawBytes(oKey.concat(innerHash)));
}

function normResp(r) {
    if (typeof r === "string") return r;
    if (r && typeof r === "object") {
        if (typeof r.content === "string") return r.content;
        if (typeof r.body === "string") return r.body;
        if (typeof r.data === "string") return r.data;
    }
    return "";
}

function getJson(path, method, body) {
    method = method || "GET";
    REQ_SEQ++;
    var ts = String(Date.now());
    var nonce = sha256Hex(ts + ":" + Math.random() + ":" + REQ_SEQ).substring(0, 32);
    var signText = method + "\n" + path + "\n" + ts + "\n" + nonce;
    var sig = hmacSha256Hex(HMAC_KEY, signText);
    var headers = {
        "User-Agent": UA,
        "Accept": "application/json",
        "X-AI-Movie-Site-Host": SITE_HOST,
        "x-ai-movie-timestamp": ts,
        "x-ai-movie-nonce": nonce,
        "x-ai-movie-signature": sig,
        "x-ai-movie-client-name": CLIENT_NAME,
        "x-ai-movie-client-version": CLIENT_VER,
        "x-ai-movie-build-version": BUILD_VER,
        "x-ai-movie-protocol-version": PROTO_VER
    };
    var opt = { async: false, method: method, headers: headers, timeout: 15000 };
    if (body !== undefined && body !== null) {
        opt.body = typeof body === "string" ? body : JSON.stringify(body);
        headers["Content-Type"] = "application/json";
    }
    var raw = normResp(req(API_ROOT + path, opt));
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
}

function cardToVod(c) {
    if (!c || !c.id) return null;
    var av = c.availability || {};
    if (av.playable === false || av.disabled === true) return null;
    var pic = c.poster_url || c.carousel_url || c.backdrop_url || "";
    var remark = c.remarks || c.episode_progress_text || "";
    var v = {
        vod_id: String(c.id),
        vod_name: String(c.title || c.normalized_title || ""),
        vod_pic: String(pic),
        vod_remarks: String(remark || (c.year ? c.year : ""))
    };
    if (c.year) v.vod_year = String(c.year);
    if (c.area) v.vod_area = String(c.area);
    if (c.actors && c.actors.length) v.vod_actor = c.actors.join(",");
    if (c.directors && c.directors.length) v.vod_director = c.directors.join(",");
    if (c.genres && c.genres.length) v.type_name = c.genres.slice(0, 4).join(",");
    if (c.description) v.vod_content = String(c.description);
    return v;
}

function cardsToVods(cards) {
    var out = [], i, v;
    for (i = 0; i < (cards || []).length; i++) {
        v = cardToVod(cards[i]);
        if (v) out.push(v);
    }
    return out;
}

function kindOf(tid) {
    var s = String(tid || "");
    var i;
    for (i = 0; i < KINDS.length; i++) {
        if (KINDS[i].id === s || KINDS[i].name === s) return KINDS[i].id;
    }
    return "movie";
}

function extValue(extend, key) {
    if (!extend) return "";
    var v;
    if (typeof extend === "string") {
        try { extend = JSON.parse(extend); } catch (e) { return ""; }
    }
    if (typeof extend !== "object") return "";
    v = extend[key] || extend["ext_" + key] || extend["f_" + key];
    return v ? String(v).trim() : "";
}

function init(extend) {
    var site = "";
    if (extend && typeof extend === "object" && typeof extend.site === "string") site = extend.site.trim();
    if (site.indexOf("http") === 0) {
        try {
            var m = site.match(/^https?:\/\/([^\/:]+)/i);
            if (m && m[1]) SITE_HOST = m[1];
        } catch (e) {}
    }
    API_ROOT = "https://" + SITE_HOST;
}

function home(filter) {
    var cls = [], filters = {}, i;
    for (i = 0; i < KINDS.length; i++) {
        var kid = KINDS[i].id;
        cls.push({ type_id: kid, type_name: KINDS[i].name });
        filters[kid] = [
            { key: "genre", name: "类型", value: FILTER_DEFS.genre },
            { key: "year", name: "年份", value: FILTER_DEFS.year }
        ];
    }
    return JSON.stringify({ class: cls, filters: filters });
}

function homeVod() {
    var d = getJson("/v1/browse/catalog?page=1&limit=20&intent=latest_catalog");
    return JSON.stringify({ list: d ? cardsToVods(d.cards) : [] });
}

function category(tid, pg, filter, extend) {
    var page = parseInt(pg, 10);
    if (!page || page < 1) page = 1;
    var kind = kindOf(tid);
    var params = [
        "kind=" + encodeURIComponent(kind),
        "page=" + page,
        "limit=20",
        "intent=latest_catalog"
    ];
    var genre = extValue(extend, "genre");
    var year = extValue(extend, "year");
    var area = extValue(extend, "area");
    if (genre) params.push("genre=" + encodeURIComponent(genre));
    if (year) params.push("year=" + encodeURIComponent(year));
    if (area) params.push("area=" + encodeURIComponent(area));
    var d = getJson("/v1/browse/catalog?" + params.join("&"));
    var p = (d && d.pagination) || {};
    var total = typeof p.total === "number" ? p.total : 0;
    var list = d ? cardsToVods(d.cards) : [];
    var pagecount = total > 0 ? Math.min(Math.ceil(total / 20), 50) : (list.length ? page : 1);
    return JSON.stringify({
        page: page,
        pagecount: pagecount,
        limit: 20,
        total: total,
        list: list
    });
}

function detail(ids) {
    var id = "";
    if (Array.isArray(ids)) id = String(ids[0] || "");
    else id = String(ids || "");
    if (!id) return JSON.stringify({ list: [] });
    if (id.indexOf("|") >= 0) id = id.split("|")[0];
    var d = getJson("/v1/catalog/" + encodeURIComponent(id) + "?episodes=window&episode_limit=100");
    if (!d || !d.id) return JSON.stringify({ list: [] });
    var v = cardToVod(d) || { vod_id: String(d.id), vod_name: String(d.title || "") };
    v.vod_id = String(d.id);
    v.vod_remarks = String(d.episode_progress_text || d.remarks || "");
    var eps = d.episodes || [];
    var urlParts = [], i, ep, name, token;
    for (i = 0; i < eps.length; i++) {
        ep = eps[i];
        token = ep.token || "";
        if (!token) continue;
        name = ep.display_name || ep.title || ("第" + (ep.number || (i + 1)) + "集");
        urlParts.push(name + "$" + token);
    }
    v.vod_play_from = "懂片帝";
    v.vod_play_url = urlParts.join("#");
    return JSON.stringify({ list: [v] });
}

function expandMaster(m3u8Url, body) {
    if (!body || body.indexOf("#EXT-X-STREAM-INF") < 0) return m3u8Url;
    var lines = body.split(/\r?\n/), i, line;
    for (i = 0; i < lines.length; i++) {
        line = lines[i].trim();
        if (!line || line.charAt(0) === "#") continue;
        if (line.indexOf("http") === 0) return line;
        var base = m3u8Url.split("?")[0].replace(/\/[^\/]*$/, "/");
        return base + line;
    }
    return m3u8Url;
}

function play(flag, id, vipFlags) {
    var empty = JSON.stringify({ parse: 0, url: "", header: { "User-Agent": UA } });
    var token = String(id || "").trim();
    if (!token) return empty;
    if (token.indexOf("|") >= 0) token = token.split("|").pop();
    var d = getJson("/v1/playback/resolve/" + encodeURIComponent(token));
    if (!d) return empty;
    var lines = d.line_options || [];
    var cands = [], i, line, raw, c;
    // line_options 混有两类：url_kind=m3u8/mp4 直接可播；url_kind=resolve_ticket 需二次 POST 解析
    for (i = 0; i < lines.length; i++) {
        line = lines[i];
        if (!line) continue;
        raw = String(line.url || "");
        if (!raw) continue;
        if (raw.indexOf("http") === 0) {
            cands.push({ direct: true, url: raw, w: (line.preference_weight || 0) + 1000 });
        } else if (raw.indexOf("resolve://") === 0) {
            cands.push({ direct: false, ticket: raw.substring(10), w: (line.preference_weight || 0) });
        }
    }
    cands.sort(function (a, b) { return b.w - a.w; });
    var url, r, body, tried = 0;
    for (i = 0; i < cands.length && tried < 8; i++) {
        c = cands[i];
        url = c.url || "";
        if (!c.direct) {
            tried++;
            r = getJson("/v1/playback/resolve-line", "POST", { ticket: c.ticket });
            if (!r || !r.line) continue;
            url = String(r.line.url || "");
        }
        if (!url || url.indexOf("#EXTM3U") >= 0) continue;
        if (url.indexOf("m3u8") >= 0) {
            try {
                body = normResp(req(url, { async: false, headers: { "User-Agent": UA }, timeout: 12000 }));
                if (body && body.indexOf("#EXTM3U") >= 0) url = expandMaster(url, body);
            } catch (e) {}
        }
        if (url) return JSON.stringify({ parse: 0, url: url, header: { "User-Agent": UA } });
    }
    return empty;
}

function search(key, quick, pg) {
    var page = parseInt(pg, 10);
    if (!page || page < 1) page = 1;
    var q = String(key || "").trim();
    if (!q) return JSON.stringify({ list: [] });
    var d = getJson("/v1/browse/catalog?q=" + encodeURIComponent(q) + "&page=" + page + "&limit=20");
    return JSON.stringify({ list: d ? cardsToVods(d.cards) : [] });
}

export function __jsEvalReturn() {
    return { init: init, home: home, homeVod: homeVod, category: category,
             detail: detail, play: play, search: search };
}
