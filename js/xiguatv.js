/** 西瓜TV（zhu3.xiguatv.xyz）TVBox 自造爬虫，纯 ES5。
 *  - 全站 POST /api/* 为 AES-256-CTR 加密 JSON（{data,iv}），GET /api/home 同样加密；
 *    前端内置密钥 wK05tMq7sH2aP1cQ6eB9rV3fG4hL8nDx，?lang=zh_cn 必须小写，否则搜索返回 0。
 *  - 详情 /api/video/detail 带 episodeNo 即返回对应集官方播放页 playUrl；
 *    playerUrl 指向 jx.lxyy.club 公开解析器：index.php?url= -> public.php -> 真实 m3u8。
 */
var SITE_HOST = "https://zhu3.xiguatv.xyz";
var LX_HOST = "https://jx.lxyy.club";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var AES_KEY = "wK05tMq7sH2aP1cQ6eB9rV3fG4hL8nDx";
var DEVICE_ID = "0123456789abcdef0123456789abcdef";
var PAGE_SIZE = 24;
var CHANNELS = [
    { id: "1", name: "电影" },
    { id: "2", name: "剧集" },
    { id: "3", name: "动漫" },
    { id: "4", name: "综艺" },
    { id: "5", name: "港台剧" },
    { id: "6", name: "日韩剧" },
    { id: "latest", name: "最新" },
    { id: "popular", name: "热门" }
];
var HOME_CACHE = null;
var BROWSER_SECRET = "";
var DIAG = "";

function init(cfg) {
    SITE_HOST = "https://zhu3.xiguatv.xyz";
    LX_HOST = "https://jx.lxyy.club";
    HOME_CACHE = null;
    DIAG = "";
    var e = cfg;
    try {
        if (typeof e === "string") e = JSON.parse(e);
        if (e && e.ext) {
            var ext = e.ext;
            if (typeof ext === "string") {
                try { ext = JSON.parse(ext); } catch (ex) { ext = { site: ext }; }
            }
            if (ext && ext.site) SITE_HOST = String(ext.site).split(",")[0].replace(/\/+$/, "");
            if (ext && ext.lx_host) LX_HOST = String(ext.lx_host).replace(/\/+$/, "");
        }
    } catch (ex) {}
}

/* ---------- 纯 ES5 Base64 / UTF-8 ---------- */
var B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function b64enc(bytes) {
    var out = "", i, c1, c2, c3;
    for (i = 0; i < bytes.length; i += 3) {
        c1 = bytes[i];
        c2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
        c3 = i + 2 < bytes.length ? bytes[i + 2] : 0;
        out += B64_CHARS.charAt(c1 >> 2);
        out += B64_CHARS.charAt(((c1 & 3) << 4) | (c2 >> 4));
        out += i + 1 < bytes.length ? B64_CHARS.charAt(((c2 & 15) << 2) | (c3 >> 6)) : "=";
        out += i + 2 < bytes.length ? B64_CHARS.charAt(c3 & 63) : "=";
    }
    return out;
}

function b64dec(str) {
    var s = String(str || "").replace(/[^A-Za-z0-9+/=]/g, ""), out = [], i, a, b, c, d;
    for (i = 0; i < s.length; i += 4) {
        a = B64_CHARS.indexOf(s.charAt(i));
        b = B64_CHARS.indexOf(s.charAt(i + 1));
        c = B64_CHARS.indexOf(s.charAt(i + 2));
        d = B64_CHARS.indexOf(s.charAt(i + 3));
        if (a < 0 || b < 0) break;
        out.push((a << 2) | (b >> 4));
        if (c >= 0) out.push(((b & 15) << 4) | (c >> 2));
        if (d >= 0) out.push(((c & 3) << 6) | d);
    }
    return out;
}

function utf8Encode(str) {
    var s = String(str), out = [], i, c;
    for (i = 0; i < s.length; i++) {
        c = s.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) {
            out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        } else {
            out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        }
    }
    return out;
}

function utf8Decode(bytes) {
    var out = "", i = 0, c, c2, c3;
    while (i < bytes.length) {
        c = bytes[i++];
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0xe0) {
            c2 = bytes[i++] || 0;
            out += String.fromCharCode(((c & 31) << 6) | (c2 & 63));
        } else {
            c2 = bytes[i++] || 0;
            c3 = bytes[i++] || 0;
            out += String.fromCharCode(((c & 15) << 12) | ((c2 & 63) << 6) | (c3 & 63));
        }
    }
    return out;
}

/* ---------- 纯 ES5 AES-256-CTR（QuickJS 无 crypto.subtle / BigInt） ---------- */
var AES_SBOX = [
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
    0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
    0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
    0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
    0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
    0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
    0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
    0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
    0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
];
var AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80];

function aesExpandKey(key) {
    var w = [], i, j, t, tmp, p;
    for (i = 0; i < 8; i++) w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
    for (i = 8; i < 60; i++) {
        t = w[i - 1].slice();
        if (i % 8 === 0) {
            tmp = t[0];
            t = [t[1], t[2], t[3], tmp];
            for (j = 0; j < 4; j++) t[j] = AES_SBOX[t[j]];
            t[0] ^= AES_RCON[(i / 8) - 1];
        } else if (i % 8 === 4) {
            for (j = 0; j < 4; j++) t[j] = AES_SBOX[t[j]];
        }
        p = w[i - 8];
        w.push([p[0] ^ t[0], p[1] ^ t[1], p[2] ^ t[2], p[3] ^ t[3]]);
    }
    return w;
}

function aesXtime(x) { return ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 255; }

function aesEncryptBlock(w, blk) {
    var s = blk.slice(), r, c, i, a0, a1, a2, a3, t;
    for (i = 0; i < 16; i++) s[i] ^= w[(i >> 2)][i % 4];
    for (r = 1; r <= 14; r++) {
        for (i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];
        t = [s[0], s[5], s[10], s[15], s[4], s[9], s[14], s[3], s[8], s[13], s[2], s[7], s[12], s[1], s[6], s[11]];
        s = t;
        if (r < 14) {
            for (c = 0; c < 4; c++) {
                i = 4 * c;
                a0 = s[i]; a1 = s[i + 1]; a2 = s[i + 2]; a3 = s[i + 3];
                s[i] = aesXtime(a0) ^ (aesXtime(a1) ^ a1) ^ a2 ^ a3;
                s[i + 1] = a0 ^ aesXtime(a1) ^ (aesXtime(a2) ^ a2) ^ a3;
                s[i + 2] = a0 ^ a1 ^ aesXtime(a2) ^ (aesXtime(a3) ^ a3);
                s[i + 3] = (aesXtime(a0) ^ a0) ^ a1 ^ a2 ^ aesXtime(a3);
            }
        }
        for (i = 0; i < 16; i++) s[i] ^= w[4 * r + (i >> 2)][i % 4];
    }
    return s;
}

function aesCtr(keyBytes, ivBytes, dataBytes) {
    var w = aesExpandKey(keyBytes), ctr = ivBytes.slice(), out = [], i, j, ks;
    for (i = 0; i < dataBytes.length; i += 16) {
        ks = aesEncryptBlock(w, ctr);
        for (j = 0; j < 16 && i + j < dataBytes.length; j++) out.push(dataBytes[i + j] ^ ks[j]);
        for (j = 15; j >= 0; j--) { ctr[j] = (ctr[j] + 1) & 255; if (ctr[j]) break; }
    }
    return out;
}

function randomHex(len) {
    var s = "", i;
    for (i = 0; i < len; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
}

/* ---------- HTTP 封装 ---------- */
function asText(resp) {
    if (typeof resp === "string") return resp;
    if (resp && typeof resp === "object") return String(resp.content || resp.body || resp.data || "");
    return String(resp == null ? "" : resp);
}

function httpReq(url, opt) {
    var o = opt || {}, headers = { "User-Agent": UA };
    if (o.headers) {
        for (var k in o.headers) if (Object.prototype.hasOwnProperty.call(o.headers, k)) headers[k] = o.headers[k];
    }
    return asText(req(url, {
        async: false,
        timeout: o.timeout || 15000,
        method: o.method || "GET",
        headers: headers,
        body: o.body
    }));
}

function decryptEnvelope(text) {
    var env, plain;
    try { env = JSON.parse(text); } catch (ex) { return null; }
    if (!env || typeof env !== "object") return null;
    if (env.data && env.iv) {
        try {
            plain = utf8Decode(aesCtr(utf8Encode(AES_KEY), b64dec(env.iv), b64dec(env.data)));
            return JSON.parse(plain);
        } catch (ex) { DIAG = "AES解密失败:" + ex.message; return null; }
    }
    return env;
}

function postApi(path, obj) {
    var iv = utf8Encode(randomHex(16));
    var plain = utf8Encode(JSON.stringify(obj || {}));
    var body = JSON.stringify({
        data: b64enc(aesCtr(utf8Encode(AES_KEY), iv, plain)),
        iv: b64enc(iv)
    });
    var text = httpReq(SITE_HOST + path + "?lang=zh_cn", {
        method: "POST", body: body, timeout: 15000,
        headers: {
            "Content-Type": "application/json;charset=utf-8",
            "Referer": SITE_HOST + "/index",
            "Origin": SITE_HOST
        }
    });
    return decryptEnvelope(text);
}

function getApi(path) {
    return decryptEnvelope(httpReq(SITE_HOST + path + "?lang=zh_cn", {
        timeout: 15000, headers: { "Referer": SITE_HOST + "/index" }
    }));
}

/* ---------- 卡片映射 ---------- */
function toVod(x, tid) {
    var v = {
        vod_id: String(x.id),
        vod_name: String(x.title || ""),
        vod_pic: String(x.coverUrl || x.thumbnailUrl || ""),
        vod_play_from: "西瓜TV",
        type_id: String(tid == null ? "" : tid)
    };
    var ep = Number(x.episodeCount) || 0;
    if (ep > 1) v.vod_remarks = "共" + ep + "集";
    else if (x.createdAt) v.vod_remarks = String(x.createdAt).slice(0, 10);
    if (x.year) v.vod_year = String(x.year);
    if (x.categoryName) v.vod_area = String(x.categoryName);
    return v;
}

function listResult(res, tid, page) {
    var d = (res && res.data) || {}, list = d.list || [], out = [], i;
    for (i = 0; i < list.length; i++) out.push(toVod(list[i], tid));
    var total = Number(d.total) || out.length;
    return {
        list: out,
        page: page,
        limit: PAGE_SIZE,
        total: total,
        pagecount: total > 0 ? Math.ceil(total / PAGE_SIZE) : 1
    };
}

/* ---------- 接口 ---------- */
function home(isFilter) {
    var classList = [], filters = {}, i, c;
    for (i = 0; i < CHANNELS.length; i++) {
        c = CHANNELS[i];
        classList.push({ type_id: c.id, type_name: c.name });
        filters[c.id] = [{
            key: "sort", name: "排序",
            value: [
                { n: "全部", v: "" },
                { n: "最新", v: "created_at-desc" },
                { n: "最多播放", v: "views_count-desc" },
                { n: "最多点赞", v: "like_count-desc" }
            ]
        }];
    }
    var res = getApi("/api/home");
    var secs = (res && res.data && res.data.sections) || [];
    var list = [], seen = {}, s, rows, j, it, o;
    for (i = 0; i < secs.length; i++) {
        s = secs[i];
        if (s.type !== "video_list" || !s.data || typeof s.data.length !== "number") continue;
        rows = s.data;
        for (j = 0; j < rows.length; j++) {
            it = rows[j];
            if (!it || !it.id || seen[it.id]) continue;
            seen[it.id] = 1;
            o = toVod(it, "1");
            if (!o.vod_remarks && it.createdAt) o.vod_remarks = String(it.createdAt).slice(0, 10);
            list.push(o);
        }
    }
    if (!list.length) {
        var lr = postApi("/api/video/latest", { page: 1, pageSize: PAGE_SIZE });
        list = listResult(lr, "latest", 1).list;
    }
    HOME_CACHE = list;
    return JSON.stringify({ class: classList, filters: isFilter ? filters : {}, list: list });
}

function homeVod() {
    var list = HOME_CACHE || [];
    if (!list.length) {
        var lr = postApi("/api/video/latest", { page: 1, pageSize: PAGE_SIZE });
        list = listResult(lr, "latest", 1).list;
        HOME_CACHE = list;
    }
    return JSON.stringify({ list: list, page: 1, limit: PAGE_SIZE, total: list.length, pagecount: 1 });
}

function parseExtend(extend) {
    var e = extend || {};
    if (typeof e === "string") {
        try { e = JSON.parse(e); } catch (ex) { e = {}; }
    }
    return e && typeof e === "object" ? e : {};
}

function category(tid, pg, filter, extend) {
    var id = String(tid == null ? "1" : tid).replace(/[^a-z0-9_]/gi, "");
    var page = parseInt(pg, 10) || 1;
    if (page < 1) page = 1;
    var ext = parseExtend(extend);
    var sortBy = "created_at", sortOrder = "desc";
    var sv = ext.sort || "";
    if (typeof sv === "string" && sv.indexOf("-") > 0) {
        var parts = sv.split("-");
        if (/^(created_at|views_count|like_count|updated_at)$/.test(parts[0])) sortBy = parts[0];
        if (/^(asc|desc)$/i.test(parts[1])) sortOrder = parts[1].toLowerCase();
    }
    var res = null, catId = id;
    if (/^\d+$/.test(id) && ext.sub && /^\d+$/.test(String(ext.sub))) {
        catId = String(ext.sub);
        res = postApi("/api/category/list", {
            categoryId: Number(catId), sortBy: sortBy, sortOrder: sortOrder,
            page: page, pageSize: PAGE_SIZE
        });
    } else if (/^\d+$/.test(id)) {
        res = postApi("/api/category-type/list", {
            categoryTypeId: Number(id), sortBy: sortBy, sortOrder: sortOrder,
            page: page, pageSize: PAGE_SIZE
        });
    } else if (id === "popular") {
        res = postApi("/api/video/popular", { page: page, pageSize: PAGE_SIZE });
    } else {
        res = postApi("/api/video/latest", { page: page, pageSize: PAGE_SIZE });
    }
    return JSON.stringify(listResult(res, id, page));
}

function detail(ids) {
    var raw = String(Array.isArray(ids) ? ids[0] : ids);
    var m = /(\d+)/.exec(raw);
    var vid = m ? m[1] : "";
    if (!vid) return JSON.stringify({ list: [] });
    var res = postApi("/api/video/detail", {
        videoId: Number(vid), episodeNo: 1, deviceId: DEVICE_ID
    });
    var d = res && res.data;
    if (!d || !d.id) return JSON.stringify({ list: [] });
    var eps = d.episodes || [], items = [], i, no;
    for (i = 0; i < eps.length; i++) {
        no = Number(eps[i].episodeNo) || (i + 1);
        items.push("第" + no + "集$" + vid + "|" + no);
    }
    if (!items.length) items.push("正片$" + vid + "|1");
    var v = {
        vod_id: String(d.id),
        vod_name: String(d.title || ""),
        vod_pic: String(d.coverUrl || ""),
        vod_des: String(d.description || ""),
        vod_content: String(d.description || ""),
        vod_year: d.year ? String(d.year) : "",
        vod_area: d.area ? String(d.area) : "",
        vod_remarks: (Number(d.episodeCount) || eps.length) > 1 ? "共" + (d.episodeCount || eps.length) + "集" : "",
        vod_play_from: "LX解析",
        vod_play_url: items.join("#")
    };
    if (d.categories && d.categories.length) v.type_id = String(d.categories[0].id || "");
    return JSON.stringify({ list: [v] });
}

function unescapeAttr(s) {
    return String(s || "")
        .replace(/&#34;|&quot;/g, "\"")
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">");
}

function attr(html, name) {
    var re = new RegExp("\\b" + name + "=\"([^\"]*)\"", "i");
    var m = re.exec(html || "");
    return m ? unescapeAttr(m[1]) : "";
}

function lxPublicParse(playUrl, vid, routes) {
    if (!BROWSER_SECRET) BROWSER_SECRET = randomHex(32);
    var pageUrl = LX_HOST + "/index.php?url=" + encodeURIComponent(playUrl);
    var html = httpReq(pageUrl, { timeout: 15000, headers: { "Referer": SITE_HOST + "/" } });
    if (html.indexOf("LX解析播放器") < 0) return "";
    var code = attr(html, "data-code");
    var video = attr(html, "data-video") || playUrl;
    var playerPage = attr(html, "data-player-page");
    if (attr(html, "data-public") !== "1") return "";
    var rts = routes || [];
    if (!rts.length) {
        var m = /data-initial-routes="([^"]*)"/i.exec(html);
        if (m) {
            try { rts = JSON.parse(unescapeAttr(m[1]) || "[]"); } catch (ex) { rts = []; }
        }
    }
    var attempts = [""], i;
    for (i = 0; i < rts.length; i++) if (rts[i] && rts[i].id) attempts.push(String(rts[i].id));
    for (i = 0; i < attempts.length; i++) {
        var body = JSON.stringify({
            url: video, code: code, browser: BROWSER_SECRET,
            player_page: playerPage, interface: attempts[i], excluded: [],
            caller: SITE_HOST + "/video/" + vid
        });
        var text = httpReq(LX_HOST + "/public.php", {
            method: "POST", body: body, timeout: 15000,
            headers: {
                "Content-Type": "application/json",
                "Referer": LX_HOST + "/",
                "Origin": LX_HOST
            }
        });
        var d;
        try { d = JSON.parse(text); } catch (ex) { continue; }
        if (d && d.success && /^https?:\/\//i.test(String(d.url || ""))) return String(d.url);
    }
    return "";
}

function play(flag, id, flags) {
    try {
        var raw = String(id || "");
        var parts = raw.split("|");
        var vid = /^\d+$/.test(parts[0]) ? parts[0] : "";
        var ep = parts.length > 1 ? (parseInt(parts[1], 10) || 1) : 1;
        if (!vid) return JSON.stringify({ parse: 0, url: "", msg: "无效播放标识" });
        var res = postApi("/api/video/detail", {
            videoId: Number(vid), episodeNo: ep, deviceId: DEVICE_ID
        });
        var d = res && res.data, ce = d && d.currentEpisode;
        var playUrl = ce ? String(ce.playUrl || "") : "";
        if (!playUrl) {
            var sw = postApi("/api/video/switch-episode", {
                videoId: Number(vid), episodeNo: ep, deviceId: DEVICE_ID
            });
            playUrl = (sw && sw.data && sw.data.currentEpisode && sw.data.currentEpisode.playUrl) || "";
        }
        if (!playUrl) return JSON.stringify({ parse: 0, url: "", msg: "该集暂无播放地址" });
        if (/\.m3u8(?:\?|$)/i.test(playUrl) || /\.mp4(?:\?|$)/i.test(playUrl)) {
            return JSON.stringify({ parse: 0, url: playUrl, header: { "User-Agent": UA } });
        }
        var parsed = lxPublicParse(playUrl, vid, []);
        if (parsed) return JSON.stringify({ parse: 0, url: parsed, header: { "User-Agent": UA } });
        return JSON.stringify({ parse: 0, url: "", msg: "LX公开解析失败，请换一集重试" });
    } catch (ex) {
        DIAG = "play:" + ex.message;
        return JSON.stringify({ parse: 0, url: "", msg: "播放异常: " + ex.message });
    }
}

function search(keyword, quick, pg) {
    var page = parseInt(pg, 10) || 1;
    if (page < 1) page = 1;
    var res = postApi("/api/search", {
        keyword: String(keyword || ""), page: page, pageSize: PAGE_SIZE,
        sortBy: "created_at", sortOrder: "desc"
    });
    return JSON.stringify(listResult(res, "", page));
}

export function __jsEvalReturn() {
    return {
        init: init,
        home: home,
        homeVod: homeVod,
        category: category,
        detail: detail,
        play: play,
        search: search
    };
}
