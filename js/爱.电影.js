/**
 * 爱电影 (https://www.gs4x7nq4.com/) —— csp_ / drpy2 QuickJS 生态
 *
 * 直连站点匿名 JSON API（与历史 Java jar 版 AiDianYing 同链路，速度快一个量级）：
 *   /mw-movie/anonymous/v1/home/newest/list?typeId=N&pageNum=N
 *   /mw-movie/anonymous/video/detail?id=ID
 *   /mw-movie/anonymous/video/searchByWord?keyword=X&pageNum=1&pageSize=40
 *   /mw-movie/anonymous/v2/video/episode/url?id=ID&nid=NID&clientType=1
 * 所有请求需自定义头 sign/t/deviceId/authorization：
 *   sign = SHA1( hex( MD5( 参数按 key 排序拼成 k=v&...&key=SIGNKEY&t=毫秒时间戳 ) ) )
 * 验证命令：python tvbox_skill.py test gs4x7nq4
 */
var SITE_HOST = "https://www.gs4x7nq4.com";
var API_BASE = SITE_HOST + "/mw-movie";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var SIGN_KEY = "cb808529bae6b6be45ecfab29a4889bc";
var DEVICE_ID = "11111111-1111-4111-8111-111111111111";
var CATEGORIES = [
    { type_id: "1", type_name: "电影" },
    { type_id: "2", type_name: "电视剧" },
    { type_id: "3", type_name: "综艺" },
    { type_id: "4", type_name: "动漫" },
    { type_id: "88", type_name: "短剧" }
];

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var u = String(ext.site);
            var m = u.match(/^(https?:\/\/[^/]+)/i);
            if (m) {
                SITE_HOST = m[1];
                API_BASE = SITE_HOST + "/mw-movie";
            }
        }
        if (ext && ext.deviceId) DEVICE_ID = String(ext.deviceId);
    } catch (ex) {}
}

function utf8Bytes(str) {
    var out = [], c, i;
    for (i = 0; i < str.length; i++) {
        c = str.charCodeAt(i);
        if (c < 128) out.push(c);
        else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
        else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return out;
}

function toHexWords(words) {
    var out = [];
    for (var i = 0; i < words.length; i++) {
        out.push(("00000000" + ((words[i] >>> 0).toString(16))).slice(-8));
    }
    return out.join("");
}

function md5Hex(str) {
    var b = utf8Bytes(str), bitLen = b.length * 8, i, j;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var lo = bitLen >>> 0, hi = Math.floor(bitLen / 4294967296);
    for (i = 0; i < 4; i++) b.push((lo >>> (i * 8)) & 255);
    for (i = 0; i < 4; i++) b.push((hi >>> (i * 8)) & 255);
    var K = [], s1 = [7, 12, 17, 22], s2 = [5, 9, 14, 20], s3 = [4, 11, 16, 23], s4 = [6, 10, 15, 21];
    for (i = 0; i < 64; i++) K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (var off = 0; off < b.length; off += 64) {
        var M = [];
        for (j = 0; j < 16; j++) M.push(b[off + 4 * j] | (b[off + 4 * j + 1] << 8) | (b[off + 4 * j + 2] << 16) | (b[off + 4 * j + 3] << 24));
        var A = a0, B = b0, C = c0, D = d0;
        for (i = 0; i < 64; i++) {
            var F, G, s;
            if (i < 16) { F = (B & C) | (~B & D); G = i; s = s1[i % 4]; }
            else if (i < 32) { F = (D & B) | (~D & C); G = (5 * i + 1) % 16; s = s2[i % 4]; }
            else if (i < 48) { F = B ^ C ^ D; G = (3 * i + 5) % 16; s = s3[i % 4]; }
            else { F = C ^ (B | ~D); G = (7 * i) % 16; s = s4[i % 4]; }
            var tmp = (A + F + K[i] + M[G]) | 0;
            var rot = ((tmp << s) | (tmp >>> (32 - s))) | 0;
            var oldD = D; D = C; C = B; B = (B + rot) | 0; A = oldD;
        }
        a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    // MD5 摘要按小端字节序输出每个 32 位字（SHA1 则是大端字序）
    var out = "";
    var words = [a0, b0, c0, d0];
    for (var wi = 0; wi < words.length; wi++) {
        var w = words[wi] >>> 0;
        for (var bj = 0; bj < 4; bj++) {
            out += ("0" + ((w >>> (bj * 8)) & 255).toString(16)).slice(-2);
        }
    }
    return out;
}

function sha1Hex(str) {
    var b = utf8Bytes(str), bitLen = b.length * 8, i, j;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
    for (i = 3; i >= 0; i--) b.push((hi >>> (i * 8)) & 255);
    for (i = 3; i >= 0; i--) b.push((lo >>> (i * 8)) & 255);
    var h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    var W = new Array(80);
    for (var off = 0; off < b.length; off += 64) {
        for (j = 0; j < 16; j++) W[j] = (b[off + 4 * j] << 24) | (b[off + 4 * j + 1] << 16) | (b[off + 4 * j + 2] << 8) | b[off + 4 * j + 3];
        for (j = 16; j < 80; j++) { var v = W[j - 3] ^ W[j - 8] ^ W[j - 14] ^ W[j - 16]; W[j] = (v << 1) | (v >>> 31); }
        var A = h0, B = h1, C = h2, D = h3, E = h4;
        for (i = 0; i < 80; i++) {
            var f, k;
            if (i < 20) { f = (B & C) | (~B & D); k = 0x5a827999; }
            else if (i < 40) { f = B ^ C ^ D; k = 0x6ed9eba1; }
            else if (i < 60) { f = (B & C) | (B & D) | (C & D); k = 0x8f1bbcdc; }
            else { f = B ^ C ^ D; k = 0xca62c1d6; }
            var tmp = (((A << 5) | (A >>> 27)) + f + E + k + W[i]) | 0;
            E = D; D = C; C = (B << 30) | (B >>> 2); B = A; A = tmp;
        }
        h0 = (h0 + A) | 0; h1 = (h1 + B) | 0; h2 = (h2 + C) | 0; h3 = (h3 + D) | 0; h4 = (h4 + E) | 0;
    }
    return toHexWords([h0, h1, h2, h3, h4]);
}

/** 带双层签名的同步 JSON API 调用 */
function api(path, params) {
    try {
        var p = {}, k;
        if (params) {
            for (k in params) {
                if (params.hasOwnProperty(k) && params[k] != null && String(params[k]) !== "") {
                    p[k] = String(params[k]);
                }
            }
        }
        var t = String(Date.now());
        var keys = [];
        for (k in p) if (p.hasOwnProperty(k)) keys.push(k);
        keys.sort();
        var sorted = [], i;
        for (i = 0; i < keys.length; i++) sorted.push(keys[i] + "=" + p[keys[i]]);
        var signStr = (sorted.length ? sorted.join("&") + "&" : "") + "key=" + SIGN_KEY + "&t=" + t;
        var sign = sha1Hex(md5Hex(signStr));

        var q = [];
        for (k in p) if (p.hasOwnProperty(k)) q.push(encodeURIComponent(k) + "=" + encodeURIComponent(p[k]));
        var url = API_BASE + path + (q.length ? "?" + q.join("&") : "");
        var resp = req(url, {
            async: false,
            timeout: 15000,
            headers: {
                "User-Agent": UA,
                "Referer": SITE_HOST + "/",
                "sign": sign,
                "t": t,
                "deviceId": DEVICE_ID,
                "authorization": "",
                "Content-Type": "application/json"
            }
        });
        var text = typeof resp === "string" ? resp
            : (resp && typeof resp === "object" ? String(resp.content || resp.body || "") : String(resp == null ? "" : resp));
        return text ? JSON.parse(text) : {};
    } catch (ex) { return {}; }
}

function str(v) {
    return v == null ? "" : String(v);
}

/** 站点 JSON 影片对象 → TVBox vod 字段（空评分省略，避免真机反序列化异常） */
function vodItem(v) {
    if (!v || typeof v !== "object") return null;
    var o = {
        vod_id: str(v.vodId),
        vod_name: str(v.vodName),
        vod_pic: str(v.vodPic)
    };
    var fieldMap = {
        vod_sub: "vodSub", vod_class: "vodClass", vod_remarks: "vodRemarks",
        vod_year: "vodPubdate", vod_area: "vodArea", vod_actor: "vodActor",
        vod_director: "vodDirector", vod_content: "vodBlurb"
    };
    for (var k in fieldMap) {
        if (fieldMap.hasOwnProperty(k)) {
            var val = str(v[fieldMap[k]]);
            if (val) o[k] = val;
        }
    }
    if (!o.vod_remarks && str(v.vodVersion)) o.vod_remarks = str(v.vodVersion);
    if (!o.vod_content && str(v.vodContent)) o.vod_content = str(v.vodContent);
    var score = str(v.vodScore);
    if (score && score !== "0" && score !== "0.0") o.vod_score = score;
    return o;
}

/** 解析 /v1/home/newest/list 的 data.allList[].vodList */
function parseNewest(j) {
    var out = { list: [], pagecount: 1 };
    var data = j && j.data ? j.data : null;
    if (!data) return out;
    var all = data.allList || data.list;
    if (!all) return out;
    for (var i = 0; i < all.length; i++) {
        var grp = all[i];
        if (!grp) continue;
        var vl = grp.vodList || grp;
        if (vl.totalPage) out.pagecount = Math.max(out.pagecount, parseInt(vl.totalPage, 10) || 1);
        var items = vl.list || [];
        for (var k = 0; k < items.length; k++) {
            var item = vodItem(items[k]);
            if (item && item.vod_id && item.vod_name) out.list.push(item);
        }
    }
    return out;
}

function home(filter) {
    // 分类固定、无筛选组：避免为生成筛选器额外请求 5 个大页面
    return JSON.stringify({ class: CATEGORIES });
}

function homeVod() {
    var r = parseNewest(api("/anonymous/v1/home/newest/list", { typeId: "1", pageNum: "1" }));
    return JSON.stringify({ list: r.list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    var t = /^\d+$/.test(str(tid)) ? str(tid) : "1";
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    var r = parseNewest(api("/anonymous/v1/home/newest/list", { typeId: t, pageNum: p }));
    return JSON.stringify({
        list: r.list,
        page: parseInt(p, 10),
        pagecount: r.pagecount,
        limit: r.list.length || 48,
        total: r.pagecount * (r.list.length || 48)
    });
}

function detail(ids) {
    var id = str(Array.isArray(ids) ? ids[0] : ids).replace(/\D/g, "");
    var j = api("/anonymous/video/detail", { id: id });
    var d = j && j.data ? j.data : null;
    if (!d) return JSON.stringify({ list: [] });
    var o = vodItem(d);
    if (!o) return JSON.stringify({ list: [] });
    var eps = d.episodeList || [];
    var play = [], from = "";
    for (var i = 0; i < eps.length; i++) {
        var e = eps[i];
        if (!e) continue;
        var nid = str(e.nid);
        if (!nid) continue;
        var nm = str(e.name) || ("第" + (i + 1) + "集");
        play.push(nm + "$" + id + "_" + nid);
    }
    if (play.length) {
        from = "爱电影";
        o.vod_play_from = from;
        o.vod_play_url = play.join("#");
    }
    return JSON.stringify({ list: [o] });
}

function play(flag, id, vipFlags) {
    var parts = str(id).split("_");
    if (parts.length < 2) return JSON.stringify({ parse: 0, url: "", header: {} });
    var vid = parts[0], nid = parts.slice(1).join("_");
    var j = api("/anonymous/v2/video/episode/url", { id: vid, nid: nid, clientType: "1" });
    var data = j && j.data ? j.data : null;
    var arr = data && data.list ? data.list : [];
    var best = null, bestRes = -1, fallback = null;
    for (var i = 0; i < arr.length; i++) {
        var e = arr[i];
        if (!e || !str(e.url)) continue;
        if (!fallback) fallback = e;
        if (e.needLogin) continue;
        var res = parseInt(e.resolution, 10) || 0;
        if (res > bestRes) { bestRes = res; best = e; }
    }
    if (!best) best = fallback;
    return JSON.stringify({ parse: 0, url: best ? str(best.url) : "", header: {} });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var p = /^[1-9]\d*$/.test(str(pg)) ? str(pg) : "1";
    var j = api("/anonymous/video/searchByWord", { keyword: key, pageNum: p, pageSize: "40" });
    var data = j && j.data ? j.data : null;
    var arr = [];
    if (data) {
        var r1 = data.result, r2 = data.typeResult;
        if (r1 && r1.list && r1.list.length) arr = r1.list;
        else if (r2 && r2.list && r2.list.length) arr = r2.list;
    }
    var list = [];
    for (var i = 0; i < arr.length; i++) {
        var o = vodItem(arr[i]);
        if (o && o.vod_id && o.vod_name) list.push(o);
    }
    return JSON.stringify({ list: list });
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
