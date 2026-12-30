/**
 * 青禾影视 (https://qh3.movie1080.online/) —— FongMi / TVBox JS 爬虫（纯 ES5 直连）
 *
 * 站点特征（2026-12 实测）：
 *  - Cloudflare 后端 SSR HTML，首页 / 与 /show 共用 .vod-card 卡片；
 *  - 分类 /show?kind=&sub=&genre=&area=&year=&player=&sort=&page= ，筛选行 .filter-row/.f-pill；
 *  - 详情 /work/{id} 内联 <script id="workData"> 给出全部线路与 ep_runs；
 *  - 播放 GET /api/resolve?w=&line=&ep=&pidx= ：自营/自营4K 线返回 raw_url 明文 m3u8
 *    （绝对 https .ts 分片，可直接交播放器）；官方线需网页端授权，不选入；
 *  - 搜索 /search?q=&page= 由 /turnstile_gate.php 做 14-bit SHA-256 PoW 人机验证，
 *    验证Cookie 绑定 mv_res_vid/mv_res_sid，本脚本自管 Cookie 并纯 JS 解 PoW。
 *
 * 配置示例：
 * {
 *   "key": "qinghe", "name": "青禾影视", "type": 3,
 *   "api": "https://cdn.jsdelivr.net/gh/wsc7758/suoye@main/js/qinghe.js",
 *   "searchable": 1, "quickSearch": 1, "filterable": 1, "changeable": 1,
 *   "ext": {"site": "https://qh3.movie1080.online"}, "timeout": 15, "playerType": 1
 * }
 */

var SITE_HOST = "https://qh3.movie1080.online";
var LX_HOST = "https://jx.lxyy.club";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var KINDS = ["电影", "电视剧", "动漫", "综艺", "普通短剧", "AI漫剧", "漫剧", "纪录片", "体育赛事", "影视解说", "预告片"];
var DIRECT_PLAYERS = { "jlm3u8": 1, "mjzy": 1 };
var COOKIES = {};
var LAST_HDR = "";
var DIAG = "";
var FILTER_CACHE = null;
var SHOW_CACHE = "";
var ALLOW_OFFICIAL = 1;
var LX_SCOPE = "";

function init(cfg) {
    SITE_HOST = "https://qh3.movie1080.online";
    LX_HOST = "https://jx.lxyy.club";
    COOKIES = {};
    LAST_HDR = "";
    DIAG = "";
    FILTER_CACHE = null;
    SHOW_CACHE = "";
    ALLOW_OFFICIAL = 1;
    LX_SCOPE = "";
    var e = cfg;
    try {
        if (typeof e === "string") e = JSON.parse(e);
        if (e && e.ext) {
            var ext = e.ext;
            if (typeof ext === "string") {
                try { ext = JSON.parse(ext); } catch (ex) { ext = { site: ext }; }
            }
            var site = ext && ext.site ? String(ext.site).split(",")[0].replace(/\/+$/, "") : "";
            if (site) SITE_HOST = site;
            var lx = ext && ext.lx_host ? String(ext.lx_host).replace(/\/+$/, "") : "";
            if (lx) LX_HOST = lx;
            if (ext && (ext.no_lx || ext.official === 0 || ext.official === "0")) ALLOW_OFFICIAL = 0;
        }
    } catch (ex) {}
}

function clean(s) {
    return String(s == null ? "" : s).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
}

function enc(s) {
    try { return encodeURIComponent(String(s == null ? "" : s)); } catch (ex) { return ""; }
}

function dec(s) {
    try { return decodeURIComponent(String(s == null ? "" : s)); } catch (ex) { return String(s || ""); }
}

function absUrl(u) {
    var s = String(u == null ? "" : u).replace(/^\s+|\s+$/g, "");
    if (!s) return "";
    if (/^https?:\/\//i.test(s)) return s;
    if (s.charAt(0) === "/") return SITE_HOST + s;
    return SITE_HOST + "/" + s;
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

function takeCookies(hdrText) {
    var lines = String(hdrText || "").split(/\r?\n/), i, m;
    for (i = 0; i < lines.length; i++) {
        m = /^set-cookie:\s*([^=;\s]+)=([^;\s]*)/i.exec(lines[i].replace(/^\s+/, ""));
        if (m) COOKIES[m[1]] = m[1] + "=" + m[2];
    }
}

function cookieHeader() {
    var arr = [], k;
    for (k in COOKIES) if (Object.prototype.hasOwnProperty.call(COOKIES, k)) arr.push(COOKIES[k]);
    return arr.join("; ");
}

function rawReq(url, opt) {
    opt = opt || {};
    var hd = {}, k;
    for (k in (opt.headers || {})) {
        if (Object.prototype.hasOwnProperty.call(opt.headers, k)) hd[k] = opt.headers[k];
    }
    if (!hd["User-Agent"]) hd["User-Agent"] = UA;
    if (!hd["Referer"]) hd["Referer"] = SITE_HOST + "/";
    var ck = cookieHeader();
    if (ck && !hd["Cookie"] && !hd["cookie"] && url.indexOf(SITE_HOST) === 0) hd["Cookie"] = ck;
    var o = { async: false, timeout: 15000, headers: hd, cookie: true };
    if (opt.method) o.method = opt.method;
    if (opt.body != null) o.body = opt.body;
    if (opt.wantHeaders) o.wantHeaders = true;
    LAST_HDR = "";
    var r;
    try {
        r = req(url, o);
    } catch (ex) {
        DIAG = "REQ_ERR:" + ex.message;
        return "";
    }
    if (r && typeof r === "object") {
        var hv = r.headers || r.responseHeaders || r.header || r.response_header || "";
        LAST_HDR = hdrToText(hv);
        if (r.cookies) LAST_HDR += "\n" + hdrToText(r.cookies);
        takeCookies(LAST_HDR);
        if (typeof r.content === "string") return r.content;
        if (typeof r.body === "string") return r.body;
        if (typeof r.data === "string") return r.data;
        return r.content != null ? String(r.content) : "";
    }
    return r == null ? "" : String(r);
}

function getPage(path, wantHdr) {
    var url = /^https?:\/\//i.test(path) ? path : SITE_HOST + path;
    return rawReq(url, wantHdr ? { wantHeaders: true } : {});
}

function diagCard(tag) {
    var txt = tag ? tag + " | " : "";
    txt += "LAST_DIAG: " + (DIAG || "empty") + " len=" + LAST_HDR.length;
    return JSON.stringify({
        list: [{
            vod_id: "diag",
            vod_name: "青禾影视抓取诊断",
            vod_remarks: txt.substring(0, 140),
            vod_content: txt
        }]
    });
}

function parseCards(html) {
    var chunks = String(html || "").split('<a class="vod-card"');
    var out = [], seen = {}, i, seg, m, tm, im;
    for (i = 1; i < chunks.length; i++) {
        seg = chunks[i];
        m = /href="\/work\/(\d+)"/.exec(seg);
        if (!m || seen[m[1]]) continue;
        seen[m[1]] = 1;
        var vod = { vod_id: m[1] };
        tm = /<span class="vod-title">([^<]*)<\/span>/.exec(seg) || /title="([^"]*)"/.exec(seg);
        if (tm && clean(tm[1])) vod.vod_name = clean(tm[1]);
        im = /<img[^>]+src="([^"]+)"/.exec(seg);
        if (im && im[1].indexOf("data:") !== 0) vod.vod_pic = absUrl(im[1]);
        tm = /<span class="vod-badge-br">([^<]*)<\/span>/.exec(seg) ||
             /<span class="vod-badge-tl">([^<]*)<\/span>/.exec(seg);
        if (tm && clean(tm[1])) vod.vod_remarks = clean(tm[1]).substring(0, 60);
        tm = /<div class="vod-sub">([\s\S]*?)<\/div>/.exec(seg);
        if (tm && clean(tm[1])) vod.vod_actor = clean(tm[1]).substring(0, 100);
        tm = /<small>([^<]*)<\/small>/.exec(seg);
        if (tm && clean(tm[1]) && !vod.vod_type) vod.vod_type = clean(tm[1]);
        out.push(vod);
    }
    return out;
}

function queryParam(href, key) {
    var m = new RegExp("[?&]" + key + "=([^&#]*)").exec(String(href || ""));
    return m ? dec(m[1]) : "";
}

function filterGroup(label, key, hrefs, names) {
    var values = [{ n: "全部", v: "" }], i, v, n;
    for (i = 0; i < hrefs.length; i++) {
        v = queryParam(hrefs[i], key);
        n = clean(names[i]);
        if (!v || !n || n === "全部") continue;
        var dup = false, j;
        for (j = 0; j < values.length; j++) if (values[j].v === v) dup = true;
        if (!dup) values.push({ n: n, v: v });
    }
    if (values.length < 2) return null;
    return { key: key, name: label, value: values };
}

function parseShowFilters(html) {
    var rows = String(html || "").split('<div class="filter-row">'), i, row, label, links, hrefs, names;
    var kinds = [], common = [], map = { "题材": "genre", "地区": "area", "年份": "year", "线路": "player" };
    for (i = 1; i < rows.length; i++) {
        row = rows[i];
        label = /<div class="filter-label">([^<]*)<\/div>/.exec(row);
        label = label ? clean(label[1]) : "";
        links = /<a class="f-pill[^"]*"[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g;
        hrefs = []; names = [];
        var m;
        while ((m = links.exec(row)) !== null) { hrefs.push(m[1]); names.push(m[2]); }
        if (label === "频道") {
            for (var j = 0; j < hrefs.length; j++) {
                var k = queryParam(hrefs[j], "kind");
                if (k && clean(names[j]) && clean(names[j]) !== "全部" && kinds.indexOf(k) < 0) kinds.push(k);
            }
        } else if (map[label]) {
            var g = filterGroup(label, map[label], hrefs, names);
            if (g) common.push(g);
        }
    }
    if (!kinds.length) kinds = KINDS.slice(0);
    var filters = {}, cls = [], i2;
    for (i2 = 0; i2 < kinds.length; i2++) {
        var tid = String(i2 + 1);
        cls.push({ type_id: tid, type_name: kinds[i2] });
        filters[tid] = [];
        var k2;
        for (k2 = 0; k2 < common.length; k2++) filters[tid].push(common[k2]);
    }
    return { class: cls, filters: filters, kinds: kinds };
}

function home(filter) {
    try {
        var html = getPage("/show");
        if (!html) { DIAG = "GET /show 空响应"; html = getPage("/"); }
        if (!html) return diagCard("home");
        SHOW_CACHE = html;
        var info = parseShowFilters(html);
        FILTER_CACHE = info;
        return JSON.stringify({ class: info.class, filters: filter ? info.filters : {} });
    } catch (ex) {
        DIAG = "home:" + ex.message;
        return JSON.stringify({ class: [], filters: {} });
    }
}

function homeVod() {
    try {
        var html = getPage("/");
        var list = parseCards(html);
        if (!list.length && SHOW_CACHE) list = parseCards(SHOW_CACHE);
        if (!list.length) {
            html = getPage("/show");
            list = parseCards(html);
        }
        if (!list.length) return diagCard("homeVod");
        DIAG = "";
        return JSON.stringify({ list: list });
    } catch (ex) {
        DIAG = "homeVod:" + ex.message;
        return diagCard("homeVod");
    }
}

function kindOfTid(tid, extend) {
    var ex = extend || {};
    if (typeof ex === "string") { try { ex = JSON.parse(ex); } catch (e) { ex = {}; } }
    if (ex.kind) return String(ex.kind);
    var s = String(tid == null ? "" : tid);
    if (/^\d+$/.test(s)) {
        var n = parseInt(s, 10);
        if (n >= 1 && n <= KINDS.length) return FILTER_CACHE && FILTER_CACHE.kinds ? FILTER_CACHE.kinds[n - 1] : KINDS[n - 1];
    }
    return s;
}

function parsePageCount(html) {
    var re = /<a[^>]*class="page-btn[^"]*"[^>]*href="[^"]*[?&]page=(\d+)[^"]*"/g, m, max = 1;
    while ((m = re.exec(String(html || ""))) !== null) max = Math.max(max, parseInt(m[1], 10) || 1);
    return max;
}

function category(tid, pg, filter, extend) {
    try {
        pg = parseInt(String(pg || "1"), 10) || 1;
        if (pg < 1) pg = 1;
        var ex = extend || {};
        if (typeof ex === "string") { try { ex = JSON.parse(ex); } catch (e) { ex = {}; } }
        var params = [
            ["kind", kindOfTid(tid, ex)],
            ["sub", ex.sub || ""],
            ["genre", ex.genre || ""],
            ["area", ex.area || ""],
            ["year", ex.year || ""],
            ["player", ex.player || ""],
            ["sort", ex.sort || "updated"],
            ["page", String(pg)]
        ], qs = [], i;
        for (i = 0; i < params.length; i++) qs.push(params[i][0] + "=" + enc(params[i][1]));
        var html = getPage("/show?" + qs.join("&"));
        var list = parseCards(html);
        var pages = parsePageCount(html);
        return JSON.stringify({
            list: list,
            page: String(pg),
            pagecount: pages,
            limit: 30,
            total: pages * 30
        });
    } catch (ex) {
        DIAG = "category:" + ex.message;
        return JSON.stringify({ list: [], page: "1", pagecount: 1, limit: 30, total: 0 });
    }
}

function stripDollar(s) {
    return String(s == null ? "" : s).replace(/[\$$#]/g, " ").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
}

function parseDetailFields(html, vid) {
    var vod = { vod_id: vid };
    var m = /<h1[^>]*id="workTitle"[^>]*>([^<]*)<\/h1>/.exec(html) ||
            /<h1[^>]*class="detail-title"[^>]*>([^<]*)<\/h1>/.exec(html) ||
            /<title>([^<]*?)\s*-\s*青禾影视<\/title>/.exec(html);
    if (m) vod.vod_name = clean(m[1]);
    m = /data-poster-origin="([^"]+)"/.exec(html) ||
        /<div class="detail-poster">[\s\S]*?<img[^>]+src="([^"]+)"/.exec(html);
    if (m) vod.vod_pic = absUrl(m[1]);

    m = /<div class="detail-badges">([\s\S]*?)<\/div>/.exec(html);
    if (m) {
        var txt = clean(m[1]);
        var ym = /(?:^|\s)(19\d{2}|20\d{2})(?:\s|$)/.exec(txt);
        if (ym) vod.vod_year = ym[1];
        var rm = /<span class="tag-pill[^"]*">([^<]*)<\/span>/.exec(m[1]);
        if (rm) vod.vod_remarks = clean(rm[1]);
        var am = /area=([^&"]+)/.exec(m[1]);
        if (am) vod.vod_area = dec(am[1]);
        var sm = /sub=([^&"]+)/.exec(m[1]);
        if (sm) vod.vod_type = dec(sm[1]);
    }
    m = /<div class="work-genre">([\s\S]*?)<\/div>/.exec(html);
    if (m) {
        var g = [], gr = /<a[^>]*href="\/show[^"]*"[^>]*>([^<]*)<\/a>/g, gm;
        while ((gm = gr.exec(m[1])) !== null) if (clean(gm[1])) g.push(clean(gm[1]));
        if (g.length) vod.vod_type = g.join(",");
    }
    m = /<div class="work-credit">[\s\S]*?<div>([\s\S]*?)<\/div>/.exec(html);
    if (m) {
        var ac = [], ar = /<a[^>]*href="\/search[^"]*"[^>]*>([^<]*)<\/a>/g, am2;
        while ((am2 = ar.exec(m[1])) !== null) if (clean(am2[1])) ac.push(clean(am2[1]));
        if (ac.length) vod.vod_actor = ac.join(" / ");
    }
    m = /<div class="work-story">([\s\S]*?)<\/div>/.exec(html);
    if (m) vod.vod_content = clean(m[1]);
    m = /<div>别名\s+([^<]*)<\/div>/.exec(html);
    if (m && clean(m[1])) vod.vod_sub = clean(m[1]);

    var from = [], urls = [], wd = null;
    m = /<script[^>]+id="workData"[^>]*>([\s\S]*?)<\/script>/.exec(html);
    if (m) { try { wd = JSON.parse(m[1]); } catch (e) { wd = null; } }
    if (wd && wd.lines && wd.lines.length) {
        var lines = wd.lines, pass = [], i, ln;
        for (i = 0; i < lines.length; i++) if (DIRECT_PLAYERS[lines[i].player]) pass.push(lines[i]);
        // 无直连线时默认保留官方线（腾讯/爱奇艺/B站/芒果/优酷等），由 play() 复刻网页端
        // LX 授权链路（entry.php -> parse.php）解出真实 m3u8；ext.no_lx=1 可关闭
        if (!pass.length && ALLOW_OFFICIAL) pass = lines;
        var used = {};
        for (i = 0; i < pass.length; i++) {
            ln = pass[i];
            var label = stripDollar(ln.label || ln.base_name || ("线路" + (i + 1)));
            if (used[label]) label = label + "(" + (i + 1) + ")";
            used[label] = 1;
            var eps = ln.ep_runs && ln.ep_runs.length ? ln.ep_runs : ["正片"];
            var items = [], j;
            for (j = 0; j < eps.length; j++) {
                items.push(stripDollar(eps[j] || ("第" + (j + 1) + "集")) + "$" +
                    vid + "|" + ln.line_id + "|" + j + "|0");
            }
            from.push(label);
            urls.push(items.join("#"));
        }
    }
    vod.vod_play_from = from.join("$$$");
    vod.vod_play_url = urls.join("$$$");
    return vod;
}

function detail(id) {
    try {
        var raw = Array.isArray(id) ? String(id[0] || "") : String(id || "");
        var m = /\/work\/(\d+)/.exec(raw);
        var vid = m ? m[1] : raw.replace(/\D/g, "");
        if (!vid) return JSON.stringify({ list: [] });
        var html = getPage("/work/" + vid);
        if (!html) return diagCard("detail");
        return JSON.stringify({ list: [parseDetailFields(html, vid)] });
    } catch (ex) {
        DIAG = "detail:" + ex.message;
        return JSON.stringify({ list: [] });
    }
}

function extractPlayUrl(u) {
    var s = String(u || "").replace(/\\\//g, "/");
    if (/^https?:\/\//i.test(s) && /\.(?:m3u8|mp4)(?:\?|$)/i.test(s)) return s;
    var m = /[?&]url=([^&]+)/.exec(s);
    if (m) {
        var inner = dec(m[1]).replace(/\\\//g, "/");
        if (/^https?:\/\//i.test(inner) && /\.(?:m3u8|mp4)(?:\?|$)/i.test(inner)) return inner;
    }
    return "";
}

/** 官方授权线须带 /play 页下发的 lx_scope（X-QH-Playback 头）+ 同会话 qh_vid Cookie */
function resolveLxScope(vid, line, ep, force) {
    if (LX_SCOPE && !force && COOKIES["qh_vid"]) return LX_SCOPE;
    // qh_vid 由首页 Set-Cookie 下发，必须开启 wantHeaders 自行收取（真机 req 无 CookieJar）
    if (!COOKIES["qh_vid"]) rawReq(SITE_HOST + "/", { wantHeaders: true });
    var html = rawReq(SITE_HOST + "/play/" + vid + "?line=" + line + "&ep=" + ep + "&pidx=0", { wantHeaders: true });
    var m = /"lx_scope"\s*:\s*"([a-f0-9]+)"/i.exec(html || "");
    if (m) LX_SCOPE = m[1];
    return LX_SCOPE;
}

/**
 * 复刻网页端 LX 解析授权链路（纯 JSON POST，无需浏览器 / CookieJar）：
 *   1) POST {LX_HOST}/entry.php   {entry, page:"", browser:lx_browser} -> authorization
 *   2) POST {LX_HOST}/parse.php   {authorization, browser, interface, ...} -> 真实 m3u8
 * entry 内含 code（qq/qiyi/bilibili/mgtv/youku 等）与短期 exp/nonce，须现取现用。
 */
function lxParse(playUrl, browser, caller) {
    var m = /[?&]entry=([^&]+)/.exec(String(playUrl || ""));
    if (!m || !/^[a-f0-9]{32}$/i.test(String(browser || ""))) return "";
    var entry = dec(m[1]), round, data, auth, ifaces, attempt, iface, body, r, d2;
    // 短时限流/授权失效时重新换一次 authorization
    for (round = 0; round < 2; round++) {
        body = JSON.stringify({ entry: entry, page: "", browser: browser });
        r = rawReq(LX_HOST + "/entry.php", {
            method: "POST", body: body,
            headers: {
                "Content-Type": "application/json",
                "Referer": SITE_HOST + "/",
                "Origin": LX_HOST
            }
        });
        try { data = JSON.parse(r); } catch (ex) { continue; }
        if (!data || !data.success || !data.authorization) continue;
        auth = data.authorization;
        ifaces = (data.interfaces && data.interfaces.length) ? data.interfaces : [];
        // 默认线路优先，失败再遍历 LX-4K / ZX-1080 / SD-4K 等备选通道
        for (attempt = 0; attempt <= ifaces.length; attempt++) {
            iface = attempt === 0 ? "" : String(ifaces[attempt - 1].id || "");
            body = JSON.stringify({
                authorization: auth, browser: browser, recovery: "", interface: iface,
                excluded: [], caller: caller
            });
            r = rawReq(LX_HOST + "/parse.php", {
                method: "POST", body: body,
                headers: {
                    "Content-Type": "application/json",
                    "Referer": LX_HOST + "/",
                    "Origin": LX_HOST
                }
            });
            try { d2 = JSON.parse(r); } catch (ex) { continue; }
            if (d2 && d2.success && /^https?:\/\//i.test(String(d2.url || ""))) return d2.url;
        }
    }
    return "";
}

function play(flag, id, flags) {
    try {
        var parts = String(id || "").split("|");
        if (parts.length < 3 || !/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1])) {
            return JSON.stringify({ parse: 0, url: "", msg: "无效播放标识" });
        }
        var pidx = parseInt(parts[3] || "0", 10) || 0;
        var path = "/api/resolve?w=" + parts[0] + "&line=" + parts[1] + "&ep=" + parts[2] + "&pidx=" + pidx;
        var attempt, data = null, body, hd;
        for (attempt = 0; attempt < 3; attempt++) {
            hd = {};
            if (LX_SCOPE) hd["X-QH-Playback"] = LX_SCOPE;
            body = rawReq(SITE_HOST + path, { headers: hd });
            if (!body) return JSON.stringify({ parse: 0, url: "", msg: "播放解析请求失败" });
            try { data = JSON.parse(body); } catch (ex) {
                return JSON.stringify({ parse: 0, url: "", msg: "播放解析非 JSON" });
            }
            if (data && data.lx) {
                // 官方授权线：取 /play 页的 lx_scope + 站内 PoW 复核后重试
                if (attempt === 0) resolveLxScope(parts[0], parts[1], parts[2], true);
                if (attempt < 2) { ensureGate(true); continue; }
            }
            break;
        }
        var direct = extractPlayUrl(data.raw_url) || extractPlayUrl(data.play_url);
        if (direct) {
            return JSON.stringify({ parse: 0, url: direct, header: { "User-Agent": UA } });
        }
        if (ALLOW_OFFICIAL && data && data.lx_browser) {
            var caller = SITE_HOST + "/play/" + parts[0] + "?line=" + parts[1] + "&ep=" + parts[2] + "&pidx=" + pidx;
            var lxUrl = lxParse(data.play_url, data.lx_browser, caller);
            if (lxUrl) return JSON.stringify({ parse: 0, url: lxUrl, header: { "User-Agent": UA } });
            return JSON.stringify({ parse: 0, url: "", msg: "LX 解析通道暂不可用，请稍后重试或换线路" });
        }
        return JSON.stringify({
            parse: 0, url: "",
            msg: (data && data.error) || "该线路需网页端授权，暂无直连"
        });
    } catch (ex) {
        DIAG = "play:" + ex.message;
        return JSON.stringify({ parse: 0, url: "", msg: "播放解析异常: " + ex.message });
    }
}

/* ---------------- 纯 ES5 SHA-256 首字（搜索 PoW，14-bit） ---------------- */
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

function sha256FirstWordAscii(str) {
    var len = str.length, bl = (((len + 9 + 63) >> 6) << 6), words = bl >> 2;
    var m = [], w = [], i, t, x, y, s0, s1, a, b, c, d, e, f, g, h, S0, S1, ch, maj, t1, t2;
    var H = [0x6a09e667 | 0, 0xbb67ae85 | 0, 0x3c6ef372 | 0, 0xa54ff53a | 0,
             0x510e527f | 0, 0x9b05688c | 0, 0x1f83d9ab | 0, 0x5be0cd19 | 0];
    for (i = 0; i < words; i++) m[i] = 0;
    for (i = 0; i < len; i++) m[i >> 2] |= (str.charCodeAt(i) & 255) << (24 - ((i & 3) << 3));
    m[len >> 2] |= 0x80 << (24 - ((len & 3) << 3));
    m[words - 1] = len * 8;
    for (var off = 0; off < words; off += 16) {
        for (t = 0; t < 16; t++) w[t] = m[off + t] | 0;
        for (t = 16; t < 64; t++) {
            x = w[t - 15]; y = w[t - 2];
            s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
            s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
            w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
        }
        a = H[0]; b = H[1]; c = H[2]; d = H[3]; e = H[4]; f = H[5]; g = H[6]; h = H[7];
        for (t = 0; t < 64; t++) {
            S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
            ch = (e & f) ^ ((~e) & g);
            t1 = (h + S1 + ch + K256[t] + w[t]) | 0;
            S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
            maj = (a & b) ^ (a & c) ^ (b & c);
            t2 = (S0 + maj) | 0;
            h = g; g = f; f = e; e = (d + t1) | 0;
            d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
        H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H[0] >>> 0;
}

function solvePow(ch) {
    var salt = String(ch.salt || ""), bits = parseInt(ch.bits, 10) || 14;
    if (bits < 12) bits = 12;
    if (bits > 22) bits = 22;
    var shift = 32 - bits, prefix = salt + ":", nonce = 0, w0;
    for (; nonce < 5000000; nonce++) {
        w0 = sha256FirstWordAscii(prefix + nonce);
        if ((w0 >>> shift) === 0) return nonce;
    }
    return -1;
}

function ensureGate(force) {
    var body = getPage("/turnstile_gate.php", true);
    var data;
    try { data = JSON.parse(body); } catch (ex) { return false; }
    if (data && data.verified) return true;
    if (!data || !data.challenge) return false;
    var ch = data.challenge, nonce = solvePow(ch);
    if (nonce < 0) return false;
    var payload = JSON.stringify({
        mode: "pow", id: ch.id, sig: ch.sig, nonce: nonce, elapsed_ms: 15
    });
    var res = rawReq(SITE_HOST + "/turnstile_gate.php", {
        method: "POST",
        body: payload,
        wantHeaders: true,
        headers: { "Content-Type": "application/json" }
    });
    try {
        data = JSON.parse(res);
        return !!(data && data.success && data.verified);
    } catch (ex) { return false; }
}

function parseSearchCards(html) {
    var chunks = String(html || "").split('<article class="search-card"');
    var out = [], seen = {}, i, seg, m, tm, im, tags, j, tm2;
    for (i = 1; i < chunks.length; i++) {
        seg = chunks[i];
        m = /href="\/work\/(\d+)"/.exec(seg);
        if (!m || seen[m[1]]) continue;
        seen[m[1]] = 1;
        var vod = { vod_id: m[1] };
        tm = /<a class="search-card-title"[^>]*>([^<]*)<\/a>/.exec(seg);
        if (tm && clean(tm[1])) vod.vod_name = clean(tm[1]);
        im = /<img[^>]+src="([^"]+)"/.exec(seg);
        if (im && im[1].indexOf("data:") !== 0) vod.vod_pic = absUrl(im[1]);
        tags = [];
        var tr = /<span class="tag-pill[^"]*">([^<]*)<\/span>/g;
        while ((tm2 = tr.exec(seg)) !== null) if (clean(tm2[1])) tags.push(clean(tm2[1]));
        if (tags.length) {
            vod.vod_type = tags[0];
            for (j = 1; j < tags.length; j++) if (/^\d{4}$/.test(tags[j])) vod.vod_year = tags[j];
            vod.vod_remarks = tags.join(" / ").substring(0, 60);
        }
        tm = /<div class="search-card-meta">主演：([^<]*)<\/div>/.exec(seg);
        if (tm && clean(tm[1])) vod.vod_actor = clean(tm[1]).substring(0, 100);
        tm = /<div class="search-card-desc">([\s\S]*?)<\/div>/.exec(seg);
        if (tm && clean(tm[1])) vod.vod_content = clean(tm[1]).substring(0, 500);
        out.push(vod);
    }
    return out;
}

function search(wd, quick, pg) {
    try {
        pg = parseInt(String(pg || "1"), 10) || 1;
        if (!ensureGate(false)) {
            delete COOKIES["mv_res_human"];
            delete COOKIES["mv_search_pass"];
            delete COOKIES["mv_res_vid"];
            delete COOKIES["mv_res_sid"];
            ensureGate(true);
        }
        var url = "/search?q=" + enc(wd || "") + "&page=" + pg;
        var html = getPage(url);
        if (!html || html.indexOf("正在进行安全验证") >= 0 || html.indexOf("安全验证 - 青禾影视") >= 0) {
            delete COOKIES["mv_res_human"];
            delete COOKIES["mv_search_pass"];
            delete COOKIES["mv_res_vid"];
            delete COOKIES["mv_res_sid"];
            ensureGate(true);
            html = getPage(url);
        }
        return JSON.stringify({ list: parseSearchCards(html), page: String(pg) });
    } catch (ex) {
        DIAG = "search:" + ex.message;
        return JSON.stringify({ list: [], page: String(pg || "1") });
    }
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
