/**
 * 看看记 (https://www.kankanji.pro) —— TVBox / FongMi JS 爬虫
 *
 * 契约：export function __jsEvalReturn() 返回
 * {init, home, homeVod, category, detail, play, search}；同步 HTTP 用全局 req。
 *
 * 站点要点：
 * - 自建 PHP 人机验证：首次访问返回「人机验证」页，需 POST /robot.php 提交
 *   value=encrypt(location.href)、token=encrypt(页面内 base64 时间戳) 换取会话放行。
 *   本爬虫自维护固定 PHPSESSID 并在所有请求带 Cookie，纯 JS 实现 encrypt/base64，
 *   不依赖 btoa/Buffer/cookie jar。
 * - MACCMS (mxtheme) 页面：/type/{tid}.html 分类（1 电影 / 2 剧集 / 3 综艺 / 4 动漫）、
 *   /search/{kw}----------{pg}---.html 搜索、/video/{id}.html 详情与线路集数。
 *   分类页服务端分页失效（第 N 页返回同一批约 90 条），故缓存后本地 24 条/页切片。
 * - 播放：/play/{id}-{sid}-{nid}.html 内 var player_aaaa={...} 给出加密 vid；
 *   POST /kkjplay/api.php (vid=...) 返回 {code:200,data:{url,urlmode:2}}；
 *   urlmode=2 时用 Decode2 还原：base64 解码后从第 1 字节起每 3 取 1，
 *   落在 SC 字符表内的按 (idx+59)%62（即 -3）回退，得到明文 m3u8。
 *
 * 配置示例：
 * {
 *   "key": "kankanji", "name": "看看记", "type": 3,
 *   "api": "https://cdn.jsdelivr.net/gh/wsc7758/suoye@main/js/看看记.js",
 *   "searchable": 1, "quickSearch": 1, "filterable": 0, "changeable": 1,
 *   "ext": {"site": "https://www.kankanji.pro"}, "timeout": 12, "playerType": 1
 * }
 */
var SITE_HOST = "https://www.kankanji.pro";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var SC = "PXhw7UT1B0a9kQDKZsjIASmOezxYG4CHo5Jyfg2b8FLpEvRr3WtVnlqMidu6cN";
var B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var SESSION_ID = "k8a1c3e5b7d9f02468ace02468ace0246";
var COOKIE = "PHPSESSID=" + SESSION_ID;
var CAT_TYPES = [["1", "电影"], ["2", "剧集"], ["3", "综艺"], ["4", "动漫"]];
var PAGE_SIZE = 24;
var CAT_CACHE = {};

function init(cfg) {
    SITE_HOST = "https://www.kankanji.pro";
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        if (e && e.ext) {
            var ext = typeof e.ext === "string" ? (function () { try { return JSON.parse(e.ext); } catch (x) { return {}; } })() : e.ext;
            if (ext && ext.site) {
                var s = String(ext.site).split(",")[0].replace(/\/+$/, "");
                if (s) SITE_HOST = s;
            }
        }
    } catch (ex) {}
}

/* ---------- 纯 JS base64（不依赖 btoa / Buffer / TextEncoder） ---------- */
function b64encode(str) {
    var out = "", i = 0, len = str.length, c1, c2, c3;
    while (i < len) {
        c1 = str.charCodeAt(i++) & 255;
        if (i === len) { out += B64C.charAt(c1 >> 2) + B64C.charAt((c1 & 3) << 4) + "=="; break; }
        c2 = str.charCodeAt(i++);
        if (i === len) {
            out += B64C.charAt(c1 >> 2) + B64C.charAt(((c1 & 3) << 4) | (c2 >> 4)) + B64C.charAt((c2 & 15) << 2) + "=";
            break;
        }
        c3 = str.charCodeAt(i++);
        out += B64C.charAt(c1 >> 2) + B64C.charAt(((c1 & 3) << 4) | (c2 >> 4)) +
            B64C.charAt(((c2 & 15) << 2) | (c3 >> 6)) + B64C.charAt(c3 & 63);
    }
    return out;
}

function b64decode(str) {
    var s = String(str == null ? "" : str).replace(/[^A-Za-z0-9+/=]/g, "");
    var out = [], i = 0, c1, c2, c3, c4;
    while (i < s.length) {
        c1 = B64C.indexOf(s.charAt(i++)); if (c1 < 0) break;
        c2 = i < s.length ? B64C.indexOf(s.charAt(i++)) : -1; if (c2 < 0) break;
        out.push(((c1 << 2) | (c2 >> 4)) & 255);
        if (i >= s.length || s.charAt(i) === "=") break;
        c3 = B64C.indexOf(s.charAt(i++)); if (c3 < 0) break;
        out.push((((c2 & 15) << 4) | (c3 >> 2)) & 255);
        if (i >= s.length || s.charAt(i) === "=") break;
        c4 = B64C.indexOf(s.charAt(i++)); if (c4 < 0) break;
        out.push((((c3 & 3) << 6) | c4) & 255);
    }
    return out;
}

/* ---------- 防火墙人机验证：robot.php 握手 ---------- */
function robotEncrypt(s) {
    var out = "", i, idx, code, r1, r2, ts = (new Date()).getTime();
    for (i = 0; i < s.length; i++) {
        idx = SC.indexOf(s.charAt(i));
        code = idx >= 0 ? SC.charAt((idx + 3) % 62) : s.charAt(i);
        r1 = SC.charAt((i * 7 + ts) % 62);
        r2 = SC.charAt((i * 11 + ts + 7) % 62);
        out += r1 + code + r2;
    }
    return b64encode(out);
}

function rawReq(url, opt) {
    var o = opt || {}, hd = {
        "User-Agent": UA,
        "Cookie": COOKIE,
        "Referer": o.referer || (SITE_HOST + "/")
    };
    if (o.headers) {
        for (var k in o.headers) if (Object.prototype.hasOwnProperty.call(o.headers, k)) hd[k] = o.headers[k];
    }
    var r = req(url, {
        async: false,
        timeout: 15000,
        method: o.method || "GET",
        body: o.body || "",
        headers: hd
    });
    if (typeof r === "string") return r;
    if (r && typeof r === "object") {
        if (r.content != null) return String(r.content);
        if (r.body != null) return String(r.body);
    }
    return r == null ? "" : String(r);
}

function httpGet(path, referer, depth) {
    var url = /^https?:\/\//i.test(path) ? path : SITE_HOST + path;
    var body = rawReq(url, { referer: referer });
    if (body && body.indexOf("/robot.php") >= 0 && body.indexOf("人机验证") >= 0 && (depth || 0) < 2) {
        var m = body.match(/encrypt\("([^"]+)"\)/);
        if (m) {
            var data = "value=" + encodeURIComponent(robotEncrypt(encodeURI(url))) +
                "&token=" + encodeURIComponent(robotEncrypt(m[1]));
            rawReq(SITE_HOST + "/robot.php", {
                method: "POST",
                body: data,
                headers: { "Content-Type": "application/x-www-form-urlencoded" }
            });
            return httpGet(path, referer, (depth || 0) + 1);
        }
    }
    return body;
}

function httpPost(path, body, depth) {
    var url = /^https?:\/\//i.test(path) ? path : SITE_HOST + path;
    var res = rawReq(url, {
        method: "POST",
        body: body,
        headers: { "Content-Type": "application/x-www-form-urlencoded" }
    });
    if (res && res.indexOf("/robot.php") >= 0 && res.indexOf("人机验证") >= 0 && (depth || 0) < 2) {
        httpGet(SITE_HOST + "/", "", 0);
        return httpPost(path, body, (depth || 0) + 1);
    }
    return res;
}

/* ---------- Decode2：/kkjplay/api.php 返回的 urlmode=2 密文 ---------- */
function decode2(s) {
    var raw = b64decode(s), out = [], i, ch, idx;
    for (i = 1; i < raw.length; i += 3) {
        ch = String.fromCharCode(raw[i]);
        idx = SC.indexOf(ch);
        out.push(idx >= 0 ? SC.charAt((idx + 59) % 62) : ch);
    }
    return out.join("");
}

function clean(s) {
    return String(s == null ? "" : s)
        .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
        .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")
        .replace(/^\s+|\s+$/g, "");
}

/* ---------- 卡片解析 ---------- */
function parsePosterItems(html) {
    var list = [], re = /<a\s+href="\/video\/(\d+)\.html"[^>]*class="module-poster-item[^"]*"[^>]*>([\s\S]*?)<\/a>/g, m, blk, img, note, title;
    while ((m = re.exec(html)) !== null) {
        blk = m[2];
        img = blk.match(/data-original="([^"]+)"/);
        note = blk.match(/class="module-item-note">([^<]*)</);
        title = blk.match(/class="module-poster-item-title">([^<]*)</);
        var name = clean(title ? title[1] : "");
        if (!name) {
            var alt = blk.match(/alt="([^"]+)"/);
            name = clean(alt ? alt[1] : "");
        }
        if (!name) continue;
        var item = { vod_id: m[1], vod_name: name, vod_pic: img ? img[1] : "" };
        if (note && clean(note[1])) item.vod_remarks = clean(note[1]);
        list.push(item);
    }
    return list;
}

function parseCardItems(html) {
    var list = [], re = /<div class="module-card-item module-item">([\s\S]*?)<div class="module-card-item-footer">/g, m, blk, hid, img, tit, info;
    while ((m = re.exec(html)) !== null) {
        blk = m[1];
        hid = blk.match(/href="\/video\/(\d+)\.html"/);
        img = blk.match(/data-original="([^"]+)"/);
        tit = blk.match(/class="module-card-item-title">[\s\S]*?<strong>([^<]*)<\/strong>/);
        info = blk.match(/class="module-info-item-content">([^<]*)/);
        var name = clean(tit ? tit[1] : "");
        if (!hid || !name) continue;
        var item = { vod_id: hid[1], vod_name: name, vod_pic: img ? img[1] : "" };
        if (info && clean(info[1])) item.vod_remarks = clean(info[1]);
        list.push(item);
    }
    return list;
}

function getTypes(html) {
    // 首页各分类模块按「有影片卡片」判定有效分类（源站综艺模块为空，不展示空分类）
    var out = [], re = /class="module-title"><a href="\/type\/(\d+)\.html"[^>]*>([^<]+)/g, m;
    while ((m = re.exec(html)) !== null) {
        var next = html.indexOf('class="module-heading"', m.index + 20);
        var blk = html.slice(m.index, next > 0 ? next : m.index + 40000);
        if (blk.indexOf('/video/') < 0) continue;
        out.push({ type_id: m[1], type_name: clean(m[2]) });
    }
    return out.length ? out : (function () {
        var r = [];
        for (var i = 0; i < CAT_TYPES.length; i++) r.push({ type_id: CAT_TYPES[i][0], type_name: CAT_TYPES[i][1] });
        return r;
    })();
}

/* ---------- 接口实现 ---------- */
function home(refresh) {
    var html = httpGet("/");
    var cls = getTypes(html);
    return JSON.stringify({ class: cls, filters: {} });
}

function homeVod() {
    var html = httpGet("/");
    var list = parsePosterItems(html);
    var out = [], i, n = Math.min(list.length, 40);
    for (i = 0; i < n; i++) out.push(list[i]);
    return JSON.stringify({ list: out });
}

function category(tid, pg, filter, extend) {
    var id = String(tid || "1"), page = parseInt(pg, 10);
    if (!page || page < 1) page = 1;
    if (!CAT_CACHE[id]) {
        var html = httpGet("/type/" + encodeURIComponent(id) + ".html");
        CAT_CACHE[id] = parsePosterItems(html);
    }
    var all = CAT_CACHE[id] || [], start = (page - 1) * PAGE_SIZE;
    return JSON.stringify({
        page: page,
        pagecount: Math.max(1, Math.ceil(all.length / PAGE_SIZE)),
        total: all.length,
        list: all.slice(start, start + PAGE_SIZE)
    });
}

function detail(id) {
    var vid = String(id || "").match(/(\d+)/);
    vid = vid ? vid[1] : "";
    var html = httpGet("/video/" + vid + ".html");
    var t = html.match(/<title[^>]*>([^<]*)<\/title>/);
    var name = t ? clean(t[1].split("详情介绍")[0]) : "";
    var pic = html.match(/data-original="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
    var intro = html.match(/class="module-info-introduction-content">([\s\S]*?)<\/div>/);

    var froms = [], urls = [], seen = {};
    var tabRe = /<div class="module-tab-item tab-item" data-dropdown-value="([^"]*)"><span>([^<]*)<\/span>/g, tm;
    while ((tm = tabRe.exec(html)) !== null) {
        froms.push(clean(tm[2]) || clean(tm[1]) || ("线路" + (froms.length + 1)));
    }
    var epRe = /<a\s+class="module-play-list-link"\s+href="\/play\/(\d+)-(\d+)-(\d+)\.html"[^>]*title="([^"]*)"><span>([^<]*)<\/span><\/a>/g, em;
    while ((em = epRe.exec(html)) !== null) {
        var sid = parseInt(em[2], 10), key = String(sid);
        if (!seen[key]) { seen[key] = []; }
        var epName = clean(em[5]) || clean(em[4]) || ("第" + (seen[key].length + 1) + "集");
        seen[key].push(epName + "$" + "/play/" + em[1] + "-" + em[2] + "-" + em[3] + ".html");
    }
    var sids = Object.keys(seen).sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); });
    for (var i = 0; i < sids.length; i++) {
        froms[i] = froms[i] || ("线路" + (i + 1));
        urls.push(seen[sids[i]].join("#"));
    }
    var vod = { vod_id: vid, vod_name: name, vod_pic: pic ? pic[1] : "" };
    if (intro && clean(intro[1])) vod.vod_content = clean(intro[1]);
    if (froms.length && urls.length) {
        vod.vod_play_from = froms.slice(0, urls.length).join("$$$");
        vod.vod_play_url = urls.join("$$$");
    }
    return JSON.stringify({ list: [vod] });
}

function play(flag, play_url) {
    var input = String(play_url || flag || "");
    var url = parsePlayUrl(input);
    return JSON.stringify({ url: url, parse: 0 });
}

function parsePlayUrl(input) {
    var m = input.match(/\/play\/(\d+)-(\d+)-(\d+)\.html/);
    var path;
    if (m) {
        path = "/play/" + m[1] + "-" + m[2] + "-" + m[3] + ".html";
    } else {
        var idm = input.match(/(\d+)/);
        if (!idm) return "";
        path = "/play/" + idm[1] + "-1-1.html";
    }
    var html = httpGet(path);
    var p = html.indexOf("var player_aaaa=");
    if (p < 0) return "";
    var e = html.indexOf("</script>", p);
    if (e < 0) return "";
    var data;
    try {
        data = JSON.parse(html.slice(p + 16, e).replace(/;\s*$/, "").trim());
    } catch (ex) { return ""; }
    var vid = data && data.url;
    if (!vid) return "";
    // api.php 对同一 vid 随机返回 urlmode=1/2（约 3:1 偏向 2）；
    // urlmode=2 可用纯 JS Decode2 直解明文，urlmode=1 为混淆分支，重试取 urlmode=2
    for (var attempt = 0; attempt < 6; attempt++) {
        var resp = httpPost("/kkjplay/api.php", "vid=" + encodeURIComponent(vid));
        var j;
        try { j = JSON.parse(resp); } catch (ex2) { continue; }
        var d2 = j && j.data;
        if (!d2 || !d2.url) continue;
        if (d2.urlmode === 1 || d2.urlmode === "1") continue;
        var url = decode2(d2.url);
        if (/^https?:\/\//i.test(url)) return url;
    }
    return "";
}

function search(wd, st) {
    var kw = String(wd == null ? "" : wd).trim();
    if (!kw) return JSON.stringify({ page: 1, pagecount: 1, total: 0, list: [] });
    var pg = parseInt(st, 10);
    if (!pg || pg < 1) pg = 1;
    var path = pg === 1
        ? "/search/" + encodeURIComponent(kw) + "-------------.html"
        : "/search/" + encodeURIComponent(kw) + "----------" + pg + "---.html";
    var html = httpGet(path);
    var list = parseCardItems(html);
    return JSON.stringify({ page: pg, pagecount: Math.max(1, pg), total: list.length, list: list });
}

export function __jsEvalReturn() {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
}
