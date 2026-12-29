/**
 * LIBVIO（www.libvio.pw）—— csp_ / drpy2 QuickJS 生态自造爬虫
 *
 * 站点是 MacCMS + stui 模板，但全站挂了自研 CDN 防护（响应头 x-cdn-challenge: js-pow）：
 *   - 首次访问返回 403 + 一段 HTML 挑战页，页面里给出 TS / SIG / DIFF / MODE
 *   - 客户端要在 __cdn_pow cookie 里回填 "{TS}_{MODE}_{nonce}_{SIG}"，
 *     其中 nonce 是满足 sha256(SIG + nonce) 以 DIFF 开头的数字串（DIFF 现为 "0000"，约 6.5 万次尝试）
 *   - 带上该 cookie 后，同一时段内全站（首页/分类/详情/播放/搜索）都放行
 * 本爬虫自己实现了 PoW 求解：
 *   SIG 是 64 个 hex 字符 = 恰好一个 SHA-256 分组，所以第一个分组的中间态（midstate）只算一次，
 *   每个候选只压第二个分组 → 比整串重算快一倍，真机 1~3 秒内出结果；解出的 cookie 全模块复用。
 *
 * 页面结构（无 JSON 接口，/index.php/ajax/data 已 500）：
 *   分类 /type/{tid}.html、/type/{tid}-{pg}.html    列表 <div class="stui-vodlist__box">
 *   详情 /detail/{id}.html                          剧集在 <div class="detail-source-pane" data-sid> 内的 /w/{id}-{sid}-{nid}.html
 *   播放 /w/{id}-{sid}-{nid}.html                   服务端下发 var player_aaaa={...}，url 是直链 mp4（from=vr2）
 *        部分片需登录（页面出现 data-lv-gate-code="NEED_LOGIN"），此时不下发 player_aaaa，改试其它线路
 *   mp4 直链必须带站点 Referer，否则 CDN 回 403（已实测 206 带 Referer / 403 不带）
 *   搜索 /search/{wd}----------{pg}---.html         （?wd= 形式已失效，必须走路径式）
 */

var BASE = "https://www.libvio.pw";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var HDR = {
    "User-Agent": UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
    "sec-ch-ua": "\"Chromium\";v=\"131\", \"Not_A Brand\";v=\"24\"",
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": "\"Windows\""
};
var PLAY_HEADER = { "User-Agent": UA, "Referer": BASE + "/" };
var PAGE_LIMIT = 36;

var POW = "";                                  // 当前 __cdn_pow 值
var VERIFIED = "";                             // 从 Set-Cookie 提取的 __cdn_verified（30 分钟有效）
var LAST_HDR = "";
var DIAG = { n: 0, ms: 0, msg: "" };

/* ---------------- SHA-256（分组中间态复用，专为 PoW 优化） ---------------- */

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
var IV256 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
var W256 = new Array(64);

/** 对 64 字节分组做一次压缩，H 原地更新（H 为 8 个 int32） */
function _compress(H, m, off) {
    var i, w, a, b, c, d, e, f, g, h, t1, t2, s0, s1, ch, maj, S0, S1;
    for (i = 0; i < 16; i++) {
        w = off + i * 4;
        W256[i] = ((m[w] << 24) | (m[w + 1] << 16) | (m[w + 2] << 8) | m[w + 3]);
    }
    for (i = 16; i < 64; i++) {
        var x = W256[i - 15], y = W256[i - 2];
        s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        W256[i] = (W256[i - 16] + s0 + W256[i - 7] + s1) | 0;
    }
    a = H[0]; b = H[1]; c = H[2]; d = H[3]; e = H[4]; f = H[5]; g = H[6]; h = H[7];
    for (i = 0; i < 64; i++) {
        S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        ch = (e & f) ^ ((~e) & g);
        t1 = (h + S1 + ch + K256[i] + W256[i]) | 0;
        S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        maj = (a & b) ^ (a & c) ^ (b & c);
        t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
}

function _ascii(s) {
    var out = [], i;
    for (i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 0xFF);
    return out;
}

function _hx(w) {
    var s = (w < 0 ? w + 0x100000000 : w).toString(16);
    while (s.length < 8) s = "0" + s;
    return s;
}

/** 完整 SHA-256（hex），用于非 64 字节 SIG 的兜底场景 */
function sha256hex(bytes) {
    var H = IV256.slice(0), bl, m, i, l = bytes.length;
    bl = (((l + 9 + 63) >> 6) << 6);
    m = new Array(bl);
    for (i = 0; i < bl; i++) m[i] = 0;
    for (i = 0; i < l; i++) m[i] = bytes[i] & 0xFF;
    m[l] = 0x80;
    var bits = l * 8;              // 64 位长度域：高 32 位恒 0（本处消息都 < 512MB）
    m[bl - 4] = (bits >>> 24) & 0xFF; m[bl - 3] = (bits >>> 16) & 0xFF;
    m[bl - 2] = (bits >>> 8) & 0xFF; m[bl - 1] = bits & 0xFF;
    for (i = 0; i < bl; i += 64) _compress(H, m, i);
    return _hx(H[0]) + _hx(H[1]) + _hx(H[2]) + _hx(H[3]) + _hx(H[4]) + _hx(H[5]) + _hx(H[6]) + _hx(H[7]);
}

/** SIG(64 字节) + nonce 的 SHA-256，只重算第二个分组 */
function _sha256Sig(sigBytes, tail, mid) {
    var blk = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
               0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
               0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
               0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var L = tail.length, i, bits = (64 + L) * 8;
    for (i = 0; i < L; i++) blk[i] = tail[i] & 0xFF;
    blk[L] = 0x80;
    blk[60] = (bits >>> 24) & 0xFF; blk[61] = (bits >>> 16) & 0xFF;
    blk[62] = (bits >>> 8) & 0xFF; blk[63] = bits & 0xFF;
    var H = mid.slice(0);
    _compress(H, blk, 0);
    return H;
}

/* ---------------- PoW 求解 ---------------- */

function _pad6(i) {
    var s = String(i);
    while (s.length < 6) s = "0" + s;
    return s;
}

/** 从挑战页解出 __cdn_pow，成功返回 true */
function solvePow(html) {
    var ts = /TS\s*=\s*"(\d+)"/.exec(html);
    var sig = /SIG\s*=\s*"([0-9a-fA-F]+)"/.exec(html);
    var diff = /DIFF\s*=\s*"([0-9a-fA-F]+)"/.exec(html);
    var mode = /MODE\s*=\s*"([A-Za-z]+)"/.exec(html);
    if (!ts || !sig || !diff) return false;
    var TS = ts[1], SIG = sig[1], DIFF = diff[1].toLowerCase(), MODE = mode ? mode[1] : "auto";
    var sigBytes = _ascii(SIG), start = new Date().getTime(), nonce = null;
    var i, h, mid = null;
    if (sigBytes.length === 64) {
        mid = IV256.slice(0);
        _compress(mid, sigBytes, 0);
    }
    var maxI = 700000;
    for (i = 0; i < maxI; i++) {
        // 挑战页 Worker 用 jssha256(SIG + i)，i 为 String(i) 无前导零；补零会导致哈希永远不匹配
        var n = String(i), tail = _ascii(n);
        if (mid) {
            h = _sha256Sig(sigBytes, tail, mid);
            if (_hx(h[0]).substring(0, DIFF.length) === DIFF) { nonce = n; break; }
        } else {
            if (sha256hex(sigBytes.concat(tail)).substring(0, DIFF.length) === DIFF) { nonce = n; break; }
        }
        if ((i & 4095) === 4095 && new Date().getTime() - start > 9000) break;
    }
    if (nonce == null) { DIAG.msg = "PoW 求解超时"; return false; }
    POW = TS + "_" + MODE + "_" + nonce + "_" + SIG;
    DIAG.msg = "PoW " + (new Date().getTime() - start) + "ms";
    return true;
}

function isChallenge(body) {
    return /TS\s*=\s*"\d+"\s*,\s*SIG\s*=/.test(body) ||
        /Computing security token|browser verification required|Checking your browser/i.test(body);
}

function hdrToText(v) {
    if (!v) return "";
    if (typeof v === "string") return v;
    var out = [], k;
    if (Object.prototype.toString.call(v) === "[object Array]") {
        for (k = 0; k < v.length; k++) {
            if (typeof v[k] === "string") out.push(v[k]);
            else if (v[k]) out.push(hdrToText(v[k]));
        }
        return out.join("\n");
    }
    if (typeof v === "object") {
        for (k in v) {
            if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
            out.push(k + ": " + hdrToText(v[k]));
        }
        return out.join("\n");
    }
    return String(v);
}

function rawGet(url, hd, timeout, wantHdr) {
    LAST_HDR = "";
    try {
        var opt = { async: false, timeout: timeout || 6000, headers: hd, cookie: true };
        if (wantHdr) opt.wantHeaders = true;
        var r = req(url, opt);
        if (r && typeof r === "object") {
            // 真机 req() 可能返回字符串或 {content/body/data, headers/responseHeaders} 对象；
            // headers 还可能是 map/数组，必须逐项展开后再找 Set-Cookie，不能 String() 成 [object Object]
            var hv = r.headers || r.responseHeaders || r.header || r.response_header || "";
            DIAG.probe = "obj:" + (hv ? (Object.prototype.toString.call(hv) === "[object Array]" ? "arr" : typeof hv) : "noHdr");
            LAST_HDR = hdrToText(hv);
            if (r.cookies) LAST_HDR += "\n" + hdrToText(r.cookies);
            return typeof r.content === "string" ? r.content
                : (typeof r.body === "string" ? r.body : (typeof r.data === "string" ? r.data : ""));
        }
        DIAG.probe = "str";
        return typeof r === "string" ? r : "";
    } catch (ex) { return ""; }
}

function takeVerified() {
    var lines = LAST_HDR.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
        var m = /(?:^|set-cookie:\s*|;\s*,?\s*|["'])\s*__cdn_verified=([^;,"']+)/i.exec(lines[i]);
        if (m && m[1]) return "__cdn_verified=" + m[1].trim();
    }
    return "";
}

function copyHdr(extra) {
    var hd = {}, k;
    for (k in HDR) hd[k] = HDR[k];
    if (extra) for (k in extra) hd[k] = extra[k];
    return hd;
}

function authHdr(extra) {
    var o = {};
    if (extra) for (var k in extra) o[k] = extra[k];
    if (!o["Cookie"] && VERIFIED) o["Cookie"] = VERIFIED;
    return copyHdr(o);
}

/**
 * 带 js-pow 验证的 GET：
 *   1) 先裸取一次 → 若是挑战页就解 PoW；
 *   2) 带 __cdn_pow 再请求 → 服务端 302 并下发 __cdn_verified，客户端若保存 Cookie 会在跳转后自动带上，
 *      一次性拿到正文；这一步是本站在 2026-12 新增的验证（pow 只是入场券，verified 才是通行证）；
 *   3) 若正文为空（客户端没保存 Cookie），不带 pow 再打一次，仍空则判为「客户端不支持 Cookie」。
 */
function httpGet(path, budget) {
    var url = path.indexOf("http") === 0 ? path : BASE + path;
    var start = new Date().getTime(), tries = 0, body = "", ck;

    // 已持有 __cdn_verified：直接取正文（本地测试器/可响应头的客户端走此快路径）
    if (VERIFIED) {
        body = rawGet(url, authHdr(), 9000, true);
        tries++;
        ck = takeVerified();
        if (ck) VERIFIED = ck;
        if (body && !isChallenge(body)) { DIAG.n = tries; DIAG.ms = new Date().getTime() - start; return body; }
    }

    if (!POW) {
        var first = rawGet(url, copyHdr(), 8000, true);
        tries++;
        ck = takeVerified();
        if (ck) VERIFIED = ck;
        if (first && !isChallenge(first)) { DIAG.n = tries; DIAG.ms = new Date().getTime() - start; return first; }
        if (first && isChallenge(first)) solvePow(first);
        if (!POW) { DIAG.n = tries; DIAG.ms = new Date().getTime() - start; return ""; }
    }

    // 带 __cdn_pow 触发 302 下发 __cdn_verified；若可读响应头则立刻带新 cookie 重取正文
    body = rawGet(url, authHdr({ "Cookie": "__cdn_pow=" + POW }), 9000, true);
    tries++;
    ck = takeVerified();
    if (ck) {
        VERIFIED = ck;
        POW = "";
        body = rawGet(url, authHdr(), 9000, true);
        tries++;
        if (body && !isChallenge(body)) { DIAG.n = tries; DIAG.ms = new Date().getTime() - start; return body; }
    }
    if (body && !isChallenge(body)) {
        POW = "";   // pow 一次性：用掉后由客户端保存的 __cdn_verified 接手
        DIAG.n = tries; DIAG.ms = new Date().getTime() - start; return body;
    }

    // 不显式带 Cookie 头再打一次：若宿主 req() 带 CookieJar/WebView Cookie，
    // 上一步 302 下发的 __cdn_verified 会被自动附带，这一次即可拿到正文
    body = rawGet(url, copyHdr(), 9000, true);
    tries++;
    ck = takeVerified();
    if (ck) VERIFIED = ck;
    if (body && !isChallenge(body)) { POW = ""; DIAG.n = tries; DIAG.ms = new Date().getTime() - start; return body; }

    DIAG.n = tries;
    DIAG.ms = new Date().getTime() - start;
    DIAG.msg = "PoW已解无verified[" + (DIAG.probe || "str") + "]需Cookie支持";
    return "";
}

/* ---------------- 解析工具 ---------------- */

function str(v) { return v == null ? "" : String(v); }

function unesc(s) {
    return str(s).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&apos;/g, "'")
        .replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, function (a, b) { return String.fromCharCode(parseInt(b, 10)); });
}

function strip(s) { return str(s).replace(/<[^>]*>/g, ""); }

function clean(s) { return unesc(strip(s)).replace(/[\s\u3000]+/g, " ").trim(); }

function enc(s) { return encodeURIComponent(str(s)); }

function absUrl(u) {
    u = str(u).trim();
    if (!u) return "";
    if (u.indexOf("//") === 0) return "https:" + u;
    if (u.indexOf("http") === 0) return u;
    if (u.charAt(0) === "/") return BASE + u;
    return BASE + "/" + u;
}

/** 列表条目：<div class="stui-vodlist__box"> 为一个单元，盒内有两个指向同一 detail 的 a */
function parseItems(html) {
    var out = [], seen = {}, parts, i, c, id, nm, pic, rem, sc;
    parts = str(html).split('<div class="stui-vodlist__box">');
    for (i = 1; i < parts.length; i++) {
        c = parts[i].substring(0, 1500);
        id = /href="\/detail\/(\d+)\.html"/.exec(c);
        if (!id) continue;
        if (seen[id[1]]) continue;
        seen[id[1]] = 1;
        nm = /title="([^"]*)"/.exec(c);
        pic = /data-original="([^"]+)"/.exec(c) || /data-src="([^"]+)"/.exec(c) || /background-image:url\('([^']+)'\)/.exec(c);
        if (pic && /load\.gif|loading|placeholder|blank\.gif/i.test(pic[1])) pic = /background-image:url\('([^']+)'\)/.exec(c) || null;
        rem = /class="pic-text[^"]*">([^<]*)</.exec(c);
        sc = /class="pic-tag[^"]*">([^<]*)</.exec(c);
        var v = {
            vod_id: id[1],
            vod_name: clean(nm ? nm[1] : ""),
            vod_pic: absUrl(pic ? pic[1] : ""),
            vod_remarks: clean(rem ? rem[1] : "")
        };
        if (sc && /[\d.]/.test(sc[1])) v.vod_score = clean(sc[1]);
        out.push(v);
    }
    return out;
}

function pageCount(html, pg, got, fallback) {
    var m = /(\d+)\/(\d+)<\/a><\/li>/.exec(str(html));
    if (m) return parseInt(m[2], 10);
    if (got > 0) return got >= fallback ? pg + 1 : pg;
    return pg;
}

/* ---------------- 站点结构 ---------------- */

var CLASSES = [
    { type_id: "1", type_name: "电影" },
    { type_id: "2", type_name: "剧集" },
    { type_id: "4", type_name: "番剧" },
    { type_id: "3", type_name: "综艺" },
    { type_id: "15", type_name: "日韩" },
    { type_id: "16", type_name: "欧美" }
];

function init(cfg) {
    try {
        cfg = typeof cfg === "string" ? JSON.parse(cfg) : cfg;
        var ext = cfg && cfg.ext ? cfg.ext : cfg;
        var site = ext && (ext.site || ext.base) ? (ext.site || ext.base) : "";
        if (site) BASE = str(site).replace(/\/+$/, "");
        // 应急兜底：客户端既不回传响应头也不保存 Cookie 时，可在 ext.cookie 手填一次 __cdn_verified（30 分钟有效）
        var ck = ext && (ext.cookie || ext.verified) ? (ext.cookie || ext.verified) : "";
        if (ck) VERIFIED = ck.indexOf("__cdn_verified=") === 0 ? str(ck) : "__cdn_verified=" + str(ck);
    } catch (ex) { }
    PLAY_HEADER = { "User-Agent": UA, "Referer": BASE + "/" };
}

function home(filter) {
    return JSON.stringify({ class: CLASSES, filters: {} });
}

function homeVod() {
    var html = httpGet("/", 14000);
    var list = parseItems(html);
    if (!list.length) list = parseItems(httpGet("/type/1.html", 10000));
    return JSON.stringify({ list: list.slice(0, 30) });
}

function category(tid, pg, filter, extend) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(str(pg), 10) : 1;
    var t = str(tid || "1").replace(/[^\d]/g, "") || "1";
    var html = httpGet("/type/" + t + (p > 1 ? "-" + p : "") + ".html", 14000);
    var list = parseItems(html);
    if (!list.length) {
        // 首次访问可能只拿到挑战页且求解失败：留一张说明卡，避免整页空白看不出原因
        return JSON.stringify({
            list: [{ vod_id: "diag", vod_name: "诊断：无数据 " + DIAG.msg, vod_pic: "", vod_remarks: "试" + DIAG.n + "次 " + DIAG.ms + "ms" }],
            page: p, pagecount: 1, limit: 1, total: 1
        });
    }
    var pc = pageCount(html, p, list.length, PAGE_LIMIT);
    return JSON.stringify({ list: list, page: p, pagecount: Math.max(pc, p), limit: PAGE_LIMIT, total: pc * PAGE_LIMIT });
}

function detail(ids) {
    var id = str(ids && ids.length ? ids[0] : ids).replace(/[^\d]/g, "");
    var html = httpGet("/detail/" + id + ".html", 14000);
    if (!html) return JSON.stringify({ list: [] });

    var name = /<h1 class="title">([^<]*)<\/h1>/.exec(html);
    var pic = /data-vod-pic="([^"]+)"/.exec(html) || /<meta property="og:image" content="([^"]+)"/.exec(html);
    var score = /<span class="score">([\d.]+)/.exec(html);
    var cat = /<a class="vod-eyebrow__cat"[^>]*>([^<]*)<\/a>/.exec(html);
    var desc = /<div class="vod-desc"[^>]*>([\s\S]*?)<\/div>/.exec(html) ||
        /<meta property="og:description" content="([^"]+)"/.exec(html);

    var items = [], m, re = /<span[^>]*class="vod-eyebrow__item"[^>]*>([^<]*)<\/span>/g;
    while ((m = re.exec(html))) items.push(clean(m[1]));
    var year = "", area = "", lang = "", totalEp = "";
    for (var i = 0; i < items.length; i++) {
        if (/^\d{4}$/.test(items[i])) { if (!year) year = items[i]; }
        else if (/^共\s*\d+\s*集/.test(items[i]) || /集$/.test(items[i])) totalEp = items[i];
        else if (!area) area = items[i];
        else if (!lang) lang = items[i];
    }

    var tags = [], re2 = /<span class="vod-tag">([^<]*)<\/span>/g;
    while ((m = re2.exec(html))) tags.push(clean(m[1]));

    var actors = "", director = "", re3 = /<dt>([^<]*)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g;
    while ((m = re3.exec(html))) {
        var k = clean(m[1]), v = clean(m[2]);
        if (k.indexOf("导演") >= 0) director = v;
        else if (k.indexOf("主演") >= 0) actors = v;
    }

    // 线路名：<button class="detail-source-tab" data-sid="1" ...>BD5播放 </button>
    var tabs = {}, reTab = /<button[^>]*class="detail-source-tab"[^>]*data-sid="(\d+)"[^>]*>([\s\S]*?)<\/button>/g;
    while ((m = reTab.exec(html))) tabs[m[1]] = clean(m[2]);

    // 分集：按 data-sid 切 pane，再抓 pane 内 /w/ 链接与其文字
    var froms = [], urls = [], panes = str(html).split('<div class="detail-source-pane"');
    for (var pi = 1; pi < panes.length; pi++) {
        var pane = panes[pi];
        var sidM = /data-sid="(\d+)"/.exec(pane);
        if (!sidM) continue;
        var eps = [], reEp = /<a href="(\/w\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g, em;
        while ((em = reEp.exec(pane))) {
            var label = clean(em[2]) || "正片";
            eps.push(label + "$" + em[1]);
        }
        if (!eps.length) continue;
        froms.push(tabs[sidM[1]] ? tabs[sidM[1]].replace(/\s*播放$/, "") : ("线路" + sidM[1]));
        urls.push(eps.join("#"));
    }

    var v = {
        vod_id: id,
        vod_name: clean(name ? name[1] : ""),
        vod_pic: absUrl(pic ? pic[1] : ""),
        vod_remarks: totalEp || "",
        vod_year: year,
        vod_area: area,
        vod_lang: lang,
        vod_actor: actors,
        vod_director: director,
        vod_content: clean(desc ? desc[1] : ""),
        vod_play_from: froms.join("$$$"),
        vod_play_url: urls.join("$$$")
    };
    if (cat) v.type_name = clean(cat[1]);
    if (tags.length) v.vod_tag = tags.join(",");
    if (score) v.vod_score = score[1];
    if (!froms.length) v.vod_play_note = "该片暂无在线线路（可能仅网盘/需登录）";
    return JSON.stringify({ list: [v] });
}

/** 从播放页取 player_aaaa */
function isMediaUrl(u) {
    return /\.(?:mp4|m3u8|mkv|flv|avi|mov|ts)(?:\?|$)/i.test(str(u));
}

function pickPlayer(html) {
    var m = /var player_aaaa=(\{[\s\S]*?\})<\/script>/.exec(html);
    if (!m) return null;
    var raw = m[1], url = /"url"\s*:\s*"([^"]*)"/.exec(raw);
    if (!url) return null;
    var u = unesc(url[1].replace(/\\\//g, "/"));
    if (!u || u === "null") return null;
    if (!isMediaUrl(u)) return null;          // 网盘（夸克/百度）链接不可在线播放，直接判为无线路
    return u.indexOf("http") === 0 ? u : absUrl(u);
}

function gateCode(html) {
    var m = /data-lv-gate-code="([^"]+)"/.exec(html);
    return m ? m[1] : "";
}

function play(flag, id, vipFlags) {
    var p = str(id);
    var m = /\/w\/(\d+)-(\d+)-(\d+)\.html/.exec(p);
    if (!p || (!m && p.length < 5)) return JSON.stringify({ parse: 0, url: "", msg: "参数错误" });

    var html = httpGet(p.indexOf("/w/") === 0 || p.indexOf("http") === 0 ? p : "/w/" + p, 12000);
    var u = pickPlayer(html);
    if (u) return JSON.stringify({ parse: 0, url: u, header: PLAY_HEADER });

    // 该集被登录门槛挡住时，换同集的其它线路再试（最多 4 条）
    if (m) {
        var vid = m[1], nid = m[3], sid;
        for (sid = 1; sid <= 4; sid++) {
            if (str(sid) === m[2]) continue;
            var alt = httpGet("/w/" + vid + "-" + sid + "-" + nid + ".html", 9000);
            var u2 = pickPlayer(alt);
            if (u2) return JSON.stringify({ parse: 0, url: u2, header: PLAY_HEADER });
        }
    }
    var g = gateCode(html);
    return JSON.stringify({ parse: 0, url: "", msg: g ? ("该片需登录（" + g + "）") : "未取到播放地址" });
}

function sleepMs(ms) {
    var t = new Date().getTime();
    while (new Date().getTime() - t < ms) { }
}

var SEARCH_CACHE = {};

/** 站点对搜索有频率限制：连打几次就返回 6KB 的「系统提示」页（不是错误页，纯限流） */
function searchLimited(html) {
    return !html || (html.indexOf("系统提示") >= 0 && html.length < 9000);
}

function search(wd, quick, pg) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(str(pg), 10) : 1;
    var kw = str(wd).trim();
    if (!kw) return JSON.stringify({ list: [], page: 1, pagecount: 1, limit: 1, total: 0 });
    var ck = kw + "@" + p;
    if (SEARCH_CACHE[ck]) return SEARCH_CACHE[ck];

    // 路径式搜索：第 1 页 /search/{wd}-------------.html，第 N 页 /search/{wd}----------{pg}---.html
    var url = "/search/" + enc(kw) + (p > 1 ? "----------" + p + "---.html" : "-------------.html");
    var html = httpGet(url, 12000), list = parseItems(html);
    if (searchLimited(html) || !list.length) {
        sleepMs(1500);                       // 触发限流：等一拍再试一次
        html = httpGet(url, 12000);
        list = parseItems(html);
    }
    if (searchLimited(html)) {
        return JSON.stringify({ list: [], page: p, pagecount: 1, limit: 1, total: 0 });
    }
    var pc = p;
    var m = /(\d+)\/(\d+)<\/a><\/li>/.exec(str(html));
    if (m) pc = parseInt(m[2], 10);
    else pc = list.length >= 18 ? p + 1 : p;
    var out = JSON.stringify({ list: list, page: p, pagecount: Math.max(pc, p), limit: list.length || 1, total: Math.max(pc, 1) * Math.max(list.length, 1) });
    if (list.length) SEARCH_CACHE[ck] = out;
    return out;
}

export function __jsEvalReturn() {
    return {
        init: init, home: home, homeVod: homeVod, category: category,
        detail: detail, play: play, search: search
    };
}
//（注：内容由AI生成）
