/** 西瓜TV（zhu3.xiguatv.xyz）TVBox 自造爬虫 · SSR 改版适配版，纯 ES5。
 *  背景：2026-12-31 上游下线全部 AES 加密 /api/* 接口（/api/home、/api/category-type/list、
 *  /api/video/latest、/api/video/detail、/api/search 均返回 404），改为服务端渲染页面：
 *    - 分类 /category/<id>?page=N、/category-type/<id>?page=N、/show?kind=<名称>&page=N、/rank
 *    - 详情 /work/<id>；播放 /xg-play/<work>/<line>/<ep>（需 X-Xigua-Work 头）
 *  限制：/xg-play 在无浏览器人机验证 Cookie 时统一返回 {"mode":"external"}（外链/验证门槛），
 *        TVBox 内无法完成 Cloudflare Turnstile，因此本脚本可恢复首页/分类/详情/搜索，
 *        但播放需等待上游放开直链或另配解析器。
 */
var SITE_HOST = "https://zhu3.xiguatv.xyz";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var PAGE_SIZE = 24;

/* 保留旧版 type_id，使原配置无需改分类即可显示 */
var CHANNELS = [
    { id: "1", name: "电影", path: "/show?kind=%e7%94%b5%e5%bd%b1" },
    { id: "2", name: "剧集", path: "/show?kind=%e7%94%b5%e8%a7%86%e5%89%a7" },
    { id: "3", name: "动漫", path: "/category-type/3" },
    { id: "4", name: "综艺", path: "/category/25" },
    { id: "5", name: "港台剧", path: "/category-type/5" },
    { id: "6", name: "日韩剧", path: "/category-type/6" },
    { id: "latest", name: "最新", path: "/show" },
    { id: "popular", name: "热门", path: "/rank" }
];
var HOME_CACHE = null;
var LINE_CACHE = {};

function init(cfg) {
    SITE_HOST = "https://zhu3.xiguatv.xyz";
    HOME_CACHE = null;
    LINE_CACHE = {};
    var e = cfg;
    try {
        if (typeof e === "string") e = JSON.parse(e);
        if (e && e.ext) {
            var ext = e.ext;
            if (typeof ext === "string") {
                try { ext = JSON.parse(ext); } catch (ex) { ext = { site: ext }; }
            }
            if (ext && ext.site) SITE_HOST = String(ext.site).split(",")[0].replace(/\/+$/, "");
        }
    } catch (ex) {}
}

/* ---------- 纯 ES5 HTTP / HTML 工具 ---------- */
function asText(resp) {
    if (typeof resp === "string") return resp;
    if (resp && typeof resp === "object") return String(resp.content || resp.body || resp.data || "");
    return String(resp == null ? "" : resp);
}

function httpGetUrl(url, headers) {
    var h = { "User-Agent": UA, "Referer": SITE_HOST + "/" };
    if (headers) {
        for (var k in headers) if (Object.prototype.hasOwnProperty.call(headers, k)) h[k] = headers[k];
    }
    return asText(req(url, {
        async: false, timeout: 20000, method: "GET", headers: h
    }));
}

function httpGet(path, headers) {
    return httpGetUrl(SITE_HOST + path, headers);
}

function unescapeHtml(s) {
    return String(s || "")
        .replace(/&#34;|&quot;/g, "\"")
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">");
}

function attr(block, name) {
    var m = new RegExp("\\b" + name + "=\"([^\"]*)\"", "i").exec(block || "");
    return m ? unescapeHtml(m[1]) : "";
}

function pathFor(id) {
    var i;
    for (i = 0; i < CHANNELS.length; i++) {
        if (CHANNELS[i].id === id) return CHANNELS[i].path;
    }
    /* 允许直接传新版路径 id：category/2、category-type/3、show?kind=...、rank */
    if (/^(category|category-type)\/\d+$/.test(id) || /^show(\?.*)?$/.test(id) || id === "rank") {
        return "/" + id.replace(/^\/+/, "");
    }
    if (/^\d+$/.test(id)) return "/category/" + id;
    return "/show";
}

function withPage(path, page) {
    var sep = path.indexOf("?") >= 0 ? "&" : "?";
    return path + (page > 1 ? sep + "page=" + page : "");
}

function parseCards(html, tid) {
    var re = /<a[^>]*href="\/work\/(\d+)"[^>]*class="[^"]*video-card[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
    var out = [], seen = {}, m, block, title, pic, meta;
    while ((m = re.exec(html || "")) !== null) {
        if (seen[m[1]]) continue;
        seen[m[1]] = 1;
        block = m[2];
        title = attr(block, "title");
        if (!title) {
            var tm = /class="video-card__title"[^>]*>([^<]*)</i.exec(block);
            title = tm ? unescapeHtml(tm[1]) : "";
        }
        if (!title) continue;
        pic = attr(block, "src");
        var mm = /class="video-card__meta"[^>]*>[\s\S]*?<\/svg>\s*([^<]*)</i.exec(block);
        meta = mm ? unescapeHtml(mm[1]).replace(/\s+/g, " ").trim() : "";
        out.push({
            vod_id: m[1],
            vod_name: title,
            vod_pic: pic,
            vod_remarks: meta,
            vod_play_from: "西瓜TV",
            type_id: String(tid == null ? "" : tid)
        });
    }
    return out;
}

function maxPage(html) {
    var re = /[?&](?:amp;)?page=(\d+)/g, m, mx = 1;
    while ((m = re.exec(html || "")) !== null) {
        var n = parseInt(m[1], 10);
        if (n > mx) mx = n;
    }
    return mx;
}

/* ---------- 接口 ---------- */
function home(isFilter) {
    var classList = [], filters = {}, i, c;
    for (i = 0; i < CHANNELS.length; i++) {
        c = CHANNELS[i];
        classList.push({ type_id: c.id, type_name: c.name });
        filters[c.id] = [{ key: "sort", name: "排序", value: [{ n: "默认", v: "" }] }];
    }
    var html = httpGet("/index");
    var list = parseCards(html, "1");
    HOME_CACHE = list;
    return JSON.stringify({ class: classList, filters: isFilter ? filters : {}, list: list });
}

function homeVod() {
    var list = HOME_CACHE || [];
    if (!list.length) {
        var html = httpGet("/show");
        list = parseCards(html, "latest");
        HOME_CACHE = list;
    }
    return JSON.stringify({ list: list, page: 1, limit: PAGE_SIZE, total: list.length, pagecount: 1 });
}

function category(tid, pg, filter, extend) {
    var id = String(tid == null ? "1" : tid);
    var page = parseInt(pg, 10) || 1;
    if (page < 1) page = 1;
    var html = httpGet(withPage(pathFor(id), page));
    var list = parseCards(html, id);
    var pages = maxPage(html);
    return JSON.stringify({
        list: list, page: page, limit: PAGE_SIZE,
        total: pages * PAGE_SIZE, pagecount: pages
    });
}

function detail(ids) {
    var raw = String(Array.isArray(ids) ? ids[0] : ids);
    var m = /(\d+)/.exec(raw);
    if (!m) return JSON.stringify({ list: [] });
    var vid = m[1];
    var html = httpGet("/work/" + vid);
    var tm = /class="video-detail__title"[^>]*>([^<]*)</i.exec(html);
    if (!tm) return JSON.stringify({ list: [] });
    var dm = /class="video-detail__desc"[^>]*>([\s\S]*?)<\/p>/i.exec(html);
    var cm = /class="preview-cover"[^>]*src="([^"]*)"/i.exec(html);
    var lineNames = {}, froms = [], playUrls = [], sm;
    var sel = /<select[^>]*class="live-line"[^>]*>([\s\S]*?)<\/select>/i.exec(html);
    if (sel) {
        var ore = /<option value="(\d+)"[^>]*>([^<]*)<\/option>/gi;
        while ((sm = ore.exec(sel[1])) !== null) {
            lineNames[sm[1]] = unescapeHtml(sm[2]).replace(/\s+/g, " ").trim();
            froms.push(lineNames[sm[1]]);
            playUrls.push("");
        }
    }
    var gre = /class="episode-grid"[^>]*data-line="(\d+)"[^>]*>([\s\S]*?)<\/div>/gi;
    var lineIdx = {}, k;
    for (k = 0; k < froms.length; k++) lineIdx[froms[k]] = k;
    while ((sm = gre.exec(html)) !== null) {
        var line = sm[1];
        var name = lineNames[line] || ("线路" + line);
        var idx = lineIdx[name];
        if (idx == null && sel && froms.length) { idx = froms.length; froms.push(name); playUrls.push(""); }
        if (idx == null) idx = 0;
        var eps = [], ere = /data-episode="(\d+)"[^>]*>([^<]*)<\/button>/gi, em;
        while ((em = ere.exec(sm[2])) !== null) {
            eps.push(unescapeHtml(em[2]).replace(/[|$#]/g, " ").trim() + "$" + vid + "|" + line + "|" + em[1]);
        }
        playUrls[idx] = eps.join("#");
    }
    var nonEmptyFrom = [], nonEmptyUrl = [];
    for (k = 0; k < froms.length; k++) {
        if (playUrls[k]) { nonEmptyFrom.push(froms[k]); nonEmptyUrl.push(playUrls[k]); }
    }
    if (!nonEmptyFrom.length) { nonEmptyFrom.push("西瓜TV"); nonEmptyUrl.push(vid + "|0|1"); }
    var v = {
        vod_id: vid,
        vod_name: unescapeHtml(tm[1]).trim(),
        vod_pic: cm ? unescapeHtml(cm[1]) : "",
        vod_des: dm ? unescapeHtml(dm[1]).replace(/<[^>]+>/g, "").trim() : "",
        vod_content: dm ? unescapeHtml(dm[1]).replace(/<[^>]+>/g, "").trim() : "",
        vod_play_from: nonEmptyFrom.join("$$$"),
        vod_play_url: nonEmptyUrl.join("$$$")
    };
    return JSON.stringify({ list: [v] });
}

function isStream(url) {
    return /^https?:\/\//i.test(String(url || "")) && /\.(m3u8|mp4)(?:\?|$)/i.test(String(url));
}

/* iframe 模式可能是 jx 中转页（?url=真实m3u8）或内联 sources 的播放页 */
function extractStream(url) {
    var u = String(url || "");
    if (!u) return "";
    var m = /[?&]url=([^&]+)/i.exec(u);
    if (m) {
        var inner = "";
        try { inner = decodeURIComponent(m[1].replace(/\+/g, " ")); } catch (ex) { inner = m[1]; }
        if (isStream(inner)) return inner;
    }
    if (isStream(u)) return u;
    if (!/^https?:\/\//i.test(u)) return "";
    var html = httpGetUrl(u);
    var sm = /"sources"\s*:\s*(\[[\s\S]*?\])/.exec(html);
    if (sm) {
        try {
            var arr = JSON.parse(sm[1]), i, su;
            for (i = 0; i < arr.length; i++) {
                su = String(arr[i] && arr[i].url || "");
                if (isStream(su)) return su;
            }
        } catch (ex) {}
    }
    var rm = /https?:\\?\/\\?\/[^"'\s<>]+?\.m3u8(?:\?[^"'\s<>]*)?/i.exec(html);
    if (rm) return rm[0].replace(/\\\//g, "/");
    return "";
}

function getWorkLines(vid) {
    if (LINE_CACHE[vid]) return LINE_CACHE[vid];
    var html = httpGet("/work/" + vid), lines = [], sm;
    var ore = /<option value="(\d+)"[^>]*>([^<]*)<\/option>/gi;
    while ((sm = ore.exec(html)) !== null) {
        if (lines.indexOf(sm[1]) < 0) lines.push(sm[1]);
    }
    if (!lines.length) {
        var gre = /class="episode-grid"[^>]*data-line="(\d+)"/gi;
        while ((sm = gre.exec(html)) !== null) {
            if (lines.indexOf(sm[1]) < 0) lines.push(sm[1]);
        }
    }
    LINE_CACHE[vid] = lines;
    return lines;
}

function tryLine(vid, line, ep) {
    var text = httpGet("/xg-play/" + vid + "/" + line + "/" + ep, { "X-Xigua-Work": vid });
    var d = null;
    try { d = JSON.parse(text); } catch (ex) { return { url: "", mode: "err", msg: "播放接口无响应" }; }
    if (!d || !d.mode) return { url: "", mode: "err", msg: "播放接口无响应" };
    if (d.mode === "hls" || d.mode === "video" || d.mode === "iframe") {
        var stream = extractStream(d.url);
        if (stream) return { url: stream, mode: d.mode, msg: "" };
    }
    if (d.mode === "verify") return { url: "", mode: "verify", msg: "上游要求人机验证" };
    if (d.mode === "limited") return { url: "", mode: "limited", msg: "上游请求频繁，请稍后重试" };
    return { url: "", mode: d.mode, msg: "该线路不可用" };
}

function play(flag, id, flags) {
    var parts = String(id || "").split("|");
    var vid = parts[0] || "", line = parts[1] || "", ep = parts[2] || "1";
    if (!/^\d+$/.test(vid)) return JSON.stringify({ parse: 0, url: "", msg: "无效播放标识" });
    var r = tryLine(vid, line, ep);
    if (r.url) return JSON.stringify({ parse: 0, url: r.url, header: { "User-Agent": UA } });
    if (r.mode === "verify") return JSON.stringify({ parse: 0, url: "", msg: "上游要求人机验证，TVBox 无法通过" });
    if (r.mode === "limited") return JSON.stringify({ parse: 0, url: "", msg: "上游请求频繁，请稍后重试" });
    /* 平台外链线路（爱奇艺/芒果TV等）不可用时，自动回退同片其它线路 */
    var lines = getWorkLines(vid), tried = {}, i;
    tried[line] = 1;
    for (i = 0; i < lines.length; i++) {
        if (tried[lines[i]]) continue;
        tried[lines[i]] = 1;
        r = tryLine(vid, lines[i], ep);
        if (r.url) return JSON.stringify({ parse: 0, url: r.url, header: { "User-Agent": UA } });
        if (r.mode === "limited") return JSON.stringify({ parse: 0, url: "", msg: "上游请求频繁，请稍后重试" });
    }
    return JSON.stringify({ parse: 0, url: "", msg: "该片所有线路均无可用直链" });
}

function search(keyword, quick, pg) {
    var page = parseInt(pg, 10) || 1;
    if (page < 1) page = 1;
    var html = httpGet("/search?q=" + encodeURIComponent(String(keyword || "")) + "&page=" + page);
    var list = parseCards(html, "");
    var pages = maxPage(html);
    return JSON.stringify({ list: list, page: page, limit: PAGE_SIZE, total: pages * PAGE_SIZE, pagecount: pages });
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
