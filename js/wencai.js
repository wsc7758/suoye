/**
 * 共享文采 (https://www.hellorlgzf7sn.com/) —— csp_JpysGuard 自造 QuickJS 实现
 *
 * 与金牌影院 (https://crs84e.com/) 同源镜像：同一套 /api/mw-movie/anonymous/* 接口、
 * 同一签名密钥与同一 10000 部片库；本站默认走文采当前有效域名 hellorlgzf7sn.com。
 *
 * 直连站点匿名 JSON API（不走 881KB SSR 首页），与历史 Python 版「金牌影视.py」同链路：
 *   /api/mw-movie/anonymous/get/filer/type
 *   /api/mw-movie/anonymous/v1/get/filer/list
 *   /api/mw-movie/anonymous/v1/home/all/list
 *   /api/mw-movie/anonymous/home/hotSearch
 *   /api/mw-movie/anonymous/video/list
 *   /api/mw-movie/anonymous/video/detail?id=ID
 *   /api/mw-movie/anonymous/video/searchByWord
 *   /api/mw-movie/anonymous/v2/video/episode/url
 * 签名（按业务参数固定出现顺序，空值参数必须保留，中文用未编码原文）：
 *   sign = SHA1( hex( MD5( k1=v1&k2=v2&...&key=SIGN_KEY&t=毫秒时间戳 ) ) )
 * 注意：本站业务参数必须按接口约定顺序拼接，key/t 放最后，不能整体字典序排序。
 * 验证命令：python tvbox_skill.py test wencai
 */
var SITE_HOST = "https://www.hellorlgzf7sn.com";
var API_BASE = SITE_HOST + "/api/mw-movie";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; ) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.61 Chrome/126.0.6478.61 Not/A)Brand/8  Safari/537.36";
var SIGN_KEY = "cb808529bae6b6be45ecfab29a4889bc";
var DEVICE_ID = "11111111-1111-4111-8111-111111111111";

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var m = String(ext.site).match(/^(https?:\/\/[^/]+)/i);
            if (m) {
                SITE_HOST = m[1];
                API_BASE = SITE_HOST + "/api/mw-movie";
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

/**
 * 带签名的同步 JSON API 调用。
 * pairs: [[key, value], ...]，必须按服务端约定的固定顺序给出，空值不可省略。
 */
function api(path, pairs) {
    try {
        var ps = pairs || [], t = String(Date.now()), i;
        var rawParts = [], qParts = [];
        for (i = 0; i < ps.length; i++) {
            var k = ps[i][0], v = ps[i][1] == null ? "" : String(ps[i][1]);
            rawParts.push(k + "=" + v);
            qParts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
        }
        rawParts.push("key=" + SIGN_KEY);
        rawParts.push("t=" + t);
        var sign = sha1Hex(md5Hex(rawParts.join("&")));
        var url = API_BASE + path + (qParts.length ? "?" + qParts.join("&") : "");
        var resp = req(url, {
            async: false,
            timeout: 15000,
            headers: {
                "User-Agent": UA,
                "Accept": "application/json, text/plain, */*",
                "Referer": SITE_HOST + "/",
                "sign": sign,
                "t": t,
                "deviceid": DEVICE_ID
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

function getExt(cfg, key) {
    if (!cfg || typeof cfg !== "object") return "";
    var e = cfg[key];
    return e == null ? "" : String(e).trim();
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
    if (!o.vod_year && str(v.vodYear)) o.vod_year = str(v.vodYear);
    if (!o.vod_content && str(v.vodContent)) o.vod_content = str(v.vodContent);
    if (!o.vod_remarks && str(v.vodVersion)) o.vod_remarks = str(v.vodVersion);
    var score = str(v.vodScore);
    if (score && score !== "0" && score !== "0.0") o.vod_score = score;
    return o;
}

function appendVods(list, arr, seen) {
    for (var i = 0; i < (arr || []).length; i++) {
        var o = vodItem(arr[i]);
        if (o && o.vod_id && o.vod_name && !seen[o.vod_id]) {
            seen[o.vod_id] = 1;
            list.push(o);
        }
    }
}

function filterGroup(key, name, arr, withAll) {
    var value = [], i;
    if (withAll) value.push({ n: "全部", v: "" });
    for (i = 0; i < (arr || []).length; i++) {
        var d = arr[i];
        if (d && d.itemText) {
            value.push({ n: str(d.itemText), v: str(d.itemValue != null ? d.itemValue : d.itemText) });
        }
    }
    return value.length > (withAll ? 1 : 0) ? { key: key, name: name, value: value } : null;
}

function home(filter) {
    var ct = api("/anonymous/get/filer/type", []);
    var fl = api("/anonymous/v1/get/filer/list", []);
    var classes = [], filters = {};
    var types = ct && ct.data ? ct.data : [];
    for (var i = 0; i < types.length; i++) {
        var t = types[i];
        if (!t || t.typeJumpurl) continue; // 体育直播跳转 /sports，无影片分类
        var tid = str(t.typeId);
        classes.push({ type_id: tid, type_name: str(t.typeName) });
        var d = fl && fl.data ? fl.data[tid] : null;
        if (!d) continue;
        var sortValues = [
            { n: "全部", v: "" },
            { n: "最近更新", v: "2" },
            { n: "人气高低", v: "3" },
            { n: "评分高低", v: "4" }
        ];
        if (tid === "1") sortValues.splice(1, 1);
        var groups = [
            filterGroup("type", "类型", d.typeList, true),
            filterGroup("v_class", "剧情", d.plotList, true),
            filterGroup("area", "地区", d.districtList, true),
            filterGroup("year", "年份", d.yearList, true),
            filterGroup("lang", "语言", d.languageList, true),
            { key: "sort", name: "排序", value: sortValues }
        ];
        var out = [];
        for (var j = 0; j < groups.length; j++) if (groups[j]) out.push(groups[j]);
        if (out.length) filters[tid] = out;
    }
    if (!classes.length) {
        classes = [
            { type_id: "1", type_name: "电影" },
            { type_id: "2", type_name: "电视剧" },
            { type_id: "3", type_name: "综艺" },
            { type_id: "4", type_name: "动漫" },
            { type_id: "88", type_name: "短剧" }
        ];
    }
    return JSON.stringify({ class: classes, filters: filters });
}

function homeVod() {
    var r1 = api("/anonymous/v1/home/all/list", []);
    var r2 = api("/anonymous/home/hotSearch", []);
    var list = [], seen = {};
    var data1 = r1 && r1.data ? r1.data : null;
    if (data1) {
        for (var k in data1) {
            if (data1.hasOwnProperty(k) && data1[k] && data1[k].list) {
                appendVods(list, data1[k].list, seen);
            }
        }
    }
    var data2 = r2 && r2.data ? r2.data : [];
    appendVods(list, data2, seen);
    return JSON.stringify({ list: list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    var ext = (typeof extend === "string") ? (function () { try { return JSON.parse(extend); } catch (ex) { return {}; } })() : (extend || {});
    var t = /^\d+$/.test(str(tid)) ? str(tid) : "1";
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    // 字段顺序必须与服务端签名约定一致，空值保留
    var pairs = [
        ["area", getExt(ext, "area")],
        ["filterStatus", "1"],
        ["lang", getExt(ext, "lang")],
        ["pageNum", p],
        ["pageSize", "30"],
        ["sort", getExt(ext, "sort") || "1"],
        ["sortBy", "1"],
        ["type", getExt(ext, "type")],
        ["type1", t],
        ["v_class", getExt(ext, "v_class")],
        ["year", getExt(ext, "year")]
    ];
    var j = api("/anonymous/video/list", pairs);
    var d = j && j.data ? j.data : {};
    var list = [];
    appendVods(list, d.list, {});
    var totalPage = parseInt(d.totalPage, 10) || 1;
    var totalCount = parseInt(d.totalCount, 10) || list.length;
    return JSON.stringify({
        list: list,
        page: parseInt(p, 10),
        pagecount: totalPage,
        limit: 30,
        total: totalCount
    });
}

function detail(ids) {
    var id = str(Array.isArray(ids) ? ids[0] : ids).replace(/\D/g, "");
    var j = api("/anonymous/video/detail", [["id", id]]);
    var d = j && j.data ? j.data : null;
    var o = vodItem(d);
    if (!o) return JSON.stringify({ list: [] });
    var eps = d.episodeList || d.episodelist || [];
    var play = [];
    for (var i = 0; i < eps.length; i++) {
        var e = eps[i];
        if (!e) continue;
        var nid = str(e.nid);
        if (!nid) continue;
        var nm = str(e.name) || ("第" + (i + 1) + "集");
        play.push(nm + "$" + id + "@@" + nid);
    }
    if (play.length) {
        o.vod_play_from = "共享文采";
        o.vod_play_url = play.join("#");
    }
    return JSON.stringify({ list: [o] });
}

function play(flag, id, vipFlags) {
    var raw = str(id);
    var at = raw.indexOf("@@");
    var vid = at >= 0 ? raw.substring(0, at).split("$").pop() : raw.split("$").pop();
    var nid = at >= 0 ? raw.substring(at + 2) : "";
    if (!vid || !nid) return JSON.stringify({ parse: 0, url: "", header: {} });
    var j = api("/anonymous/v2/video/episode/url", [["clientType", "1"], ["id", vid], ["nid", nid]]);
    var d = j && j.data ? j.data : null;
    var arr = d && d.list ? d.list : [];
    var url = "";
    for (var i = 0; i < arr.length; i++) {
        if (arr[i] && str(arr[i].url)) { url = str(arr[i].url); break; }
    }
    return JSON.stringify({
        parse: 0,
        url: url,
        header: { "User-Agent": UA, "Referer": SITE_HOST + "/" }
    });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    var j = api("/anonymous/video/searchByWord", [
        ["keyword", key], ["pageNum", p], ["pageSize", "40"], ["sourceCode", "1"]
    ]);
    var d = j && j.data ? j.data : null;
    var list = [], seen = {};
    if (d) {
        appendVods(list, d.result && d.result.list, seen);
        appendVods(list, d.typeResult && d.typeResult.list, seen);
    }
    return JSON.stringify({ list: list, page: parseInt(p, 10) });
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
