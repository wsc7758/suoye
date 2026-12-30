/**
 * 番茄酱影视 (https://fanqe.cc/) —— csp_ / drpy2 QuickJS 生态
 *
 * MACCMS(ds3) 模板站，/api.php/provide/vod/ 返回 closed，全部走 HTML + 同源 JSON 接口：
 *   首页 /                                   （public-list-exp 卡片）
 *   分类 /index.php/vod/show/id/{tid}/page/{pg}.html
 *        可组合 by/{time|hits|score} area/{地区} class/{类型} year/{年份}
 *   详情 /index.php/vod/detail/id/{id}.html   （线路 tab + anthology-list-box 选集）
 *   搜索 /index.php/vod/search.html?wd={词}   （public-list-exp 卡片）
 *   播放 GET /index.php/vod/play/id/{id}/sid/{sid}/nid/{nid}.html?meta=1
 *        返回 {from,url,url_next,kky,encrypt}；url 三种形态：
 *          1) https://...m3u8      明文直连
 *          2) na:xiguam3u8:...     GET /noad/parse.php?t=<url> -> {code:200,url}
 *          3) 2wmhhk-...           GET /noad/kky_play.php?vid=<url> + X-Kky-Token:<kky>
 *   fq_guard.js 只是浏览器防 DevTools 脚本，不影响 HTTP 请求。
 *   分片为相对 /redirect/*.ts，由播放器按 m3u8 最终 base 解析，实测 206 可播。
 * 验证命令：python tvbox_skill.py test fanqe
 */
var SITE_HOST = "https://fanqe.cc";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var VOD_CACHE = {};
// 站方空分类（悬疑片/犯罪片/灾难片/奇幻片下暂无片），分类栏隐藏、直接访问时回退电影主分类
var EMPTY_TIDS = { "49": 1, "50": 1, "51": 1, "52": 1 };
// 站方 nginx 频控：HTTP 429「你操作太频繁」返回整页 HTML 而非 JSON，
// 一旦连续命中，IP 会被锁十几到几十秒；此处限频 + 冷却短路，避免越点越封。
var RATE_UNTIL = 0;    // 冷却截止毫秒
var LAST_429_AT = 0;   // 最近一次仍被 429 拒绝的时刻
var LAST_REQ_AT = 0;   // 上次实际发请求时刻
var HOME_CACHE = { t: 0, data: "" };

function nowMs() { return new Date().getTime(); }
function isLimited(txt) {
    var s = str(txt);
    return s.indexOf("你操作太频繁") >= 0 || s.indexOf("操作太频繁") >= 0;
}
function busyWait(ms) {
    if (ms <= 0 || ms > 4000) return;
    var end = nowMs() + ms;
    while (nowMs() < end) {} // QuickJS 无 sleep，仅短时同步等待
}
function paceRequest() {
    busyWait(260 - (nowMs() - LAST_REQ_AT)); // 请求间最小间隔，防短时突发触发 429
    LAST_REQ_AT = nowMs();
}

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var m = String(ext.site).match(/^(https?:\/\/[^/]+)/i);
            if (m) SITE_HOST = m[1].replace(/\/+$/, "");
        }
    } catch (ex) {}
}

function str(o) {
    if (o === null || o === undefined) return "";
    return String(o);
}

function bodyText(r) {
    if (r === null || r === undefined) return "";
    if (typeof r === "string") return r;
    if (r.content !== undefined) return str(r.content);
    if (r.body !== undefined) return str(r.body);
    if (r.data !== undefined) return str(r.data);
    return "";
}

function decode(s) {
    s = str(s).replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
        .replace(/&quot;/g, "\"").replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    return s.replace(/\s+/g, " ").trim();
}

function httpGet(path, extra) {
    var url = path.indexOf("http") === 0 ? path : SITE_HOST + path;
    var opt = {
        async: false,
        timeout: 8000,
        headers: {
            "User-Agent": UA,
            "Referer": SITE_HOST + "/",
            "Accept-Language": "zh-CN,zh;q=0.9"
        }
    };
    if (extra && extra.headers) {
        for (var k in extra.headers) if (extra.headers.hasOwnProperty(k)) opt.headers[k] = extra.headers[k];
    }
    // 冷却期内：短于 3.5s 等一下，更长则直接短路，绝不继续发请求延长封禁
    var left = RATE_UNTIL - nowMs();
    if (left > 3500) { LAST_429_AT = nowMs(); return ""; }
    if (left > 0) busyWait(left);
    paceRequest();
    var txt = "";
    try { txt = bodyText(req(url, opt)); } catch (ex) {}
    if (isLimited(txt)) {
        // 首次命中：等 3.3 秒补发一次；若仍被拒，进入 20 秒静默冷却
        RATE_UNTIL = nowMs() + 3300;
        busyWait(3300);
        paceRequest();
        txt = "";
        try { txt = bodyText(req(url, opt)); } catch (ex2) {}
        if (isLimited(txt)) {
            RATE_UNTIL = nowMs() + 20000;
            LAST_429_AT = nowMs();
            return "";
        }
        RATE_UNTIL = 0;
    } else if (!txt) {
        try { txt = bodyText(req(url, opt)); } catch (ex3) {}
    }
    return txt;
}

function parseJson(txt) {
    txt = str(txt).replace(/^\ufeff/, "").trim();
    if (!txt) return null;
    try { return JSON.parse(txt); } catch (ex) { return null; }
}

function pick(s, re, idx) {
    var m = String(s || "").match(re);
    return m ? decode(m[idx === undefined ? 1 : idx] || "") : "";
}

function parseCards(html) {
    var list = [], seen = {}, blocks = String(html || "").split(/<div class="public-list-box/);
    for (var i = 1; i < blocks.length; i++) {
        var b = blocks[i];
        var a = b.match(/<a[^>]+class="public-list-exp"[^>]+href="([^"]*\/vod\/detail\/id\/(\d+)\.html)"([^>]*)>/i);
        if (!a) a = b.match(/<a[^>]+href="([^"]*\/vod\/detail\/id\/(\d+)\.html)"[^>]*class="public-list-exp"/i);
        if (!a) continue;
        var id = a[2];
        if (seen[id]) continue;
        seen[id] = 1;
        var title = pick(a[0] + b, /class="public-list-exp"[^>]*title="([^"]+)"/i)
                 || pick(b, /class="time-title[^"]*"[^>]*title="([^"]+)"/i)
                 || pick(b, /class="time-title[^"]*"[^>]*>([^<]+)<\/a>/i);
        var pic = pick(b, /data-src="(https?:\/\/[^"]+)"/i);
        var score = pick(b, /class="public-prt[^"]*">([^<]+)<\/span>/i);
        var sub = pick(b, /class="public-list-subtitle[^"]*">([^<]+)<\/div>/i);
        var v = {
            vod_id: id,
            vod_name: title || "未知",
            vod_pic: pic,
            type_name: sub
        };
        if (score && /^\d+(\.\d+)?$/.test(score)) v.vod_score = score;
        var yr = sub.match(/(19|20)\d{2}/);
        if (yr) v.vod_year = yr[0];
        list.push(v);
    }
    return list;
}

function fixList(list, tid, total, pagecount) {
    for (var i = 0; i < list.length; i++) {
        if (!list[i].type_id) list[i].type_id = tid;
        if (!list[i].vod_pic) list[i].vod_pic = "";
    }
    var t = Number(total);
    if (!isFinite(t) || t < 0) t = list.length;
    var pc = Number(pagecount);
    if (!isFinite(pc) || pc < 1) pc = Math.max(1, Math.ceil(t / Math.max(1, list.length)));
    return { list: list, total: t, pagecount: pc, limit: list.length, page: 1 };
}

function parseFilters(html) {
    var groups = [];
    var defs = [
        ["class", /\/index\.php\/vod\/show\/class\/([^/"']+)\/id\/(\d+)\.html/g, "类型"],
        ["area", /\/index\.php\/vod\/show\/area\/([^/"']+)\/id\/(\d+)\.html/g, "地区"],
        ["year", /\/index\.php\/vod\/show\/id\/(\d+)\/year\/([^/"']+)\.html/g, "年份"]
    ];
    var seen = {};
    for (var d = 0; d < defs.length; d++) {
        var key = defs[d][0], re = defs[d][1], name = defs[d][2];
        var opts = [{ n: "全部", v: "" }], used = {};
        re.lastIndex = 0;
        var m;
        while ((m = re.exec(html)) !== null) {
            var val = key === "year" ? decodeURIComponent(m[2]) : decodeURIComponent(m[1]);
            var n = decode(val);
            if (!n || used[n]) continue;
            used[n] = 1;
            opts.push({ n: n, v: n });
        }
        if (opts.length > 1 && !seen[key]) {
            seen[key] = 1;
            groups.push({ key: key, name: name, value: opts });
        }
    }
    var byOpts = [{ n: "全部", v: "" }, { n: "最新", v: "time" }, { n: "最热", v: "hits" }, { n: "高分", v: "score" }];
    groups.push({ key: "by", name: "排序", value: byOpts });
    return groups;
}

function home(flag) {
    if (HOME_CACHE.data && nowMs() - HOME_CACHE.t < 120000) return HOME_CACHE.data;
    var h = httpGet("/");
    var catHtml = httpGet("/index.php/vod/show/id/1.html");
    var classes = [], seen = {};
    var re = /<a[^>]+href="\/index\.php\/vod\/show\/id\/(\d+)\.html"[^>]*>([\s\S]{0,120}?)<\/a>/gi;
    var m;
    var navSources = [h, catHtml];
    for (var ns = 0; ns < navSources.length; ns++) {
        re.lastIndex = 0;
        while ((m = re.exec(navSources[ns])) !== null) {
            var tid = m[1], nm = decode(m[2].replace(/<[^>]+>/g, ""));
            if (!nm || nm === "更多" || seen[tid]) continue;
            seen[tid] = 1;
            classes.push({ type_id: tid, type_name: nm });
        }
    }
    var subRe = /\/index\.php\/vod\/show\/class\/([^/"']+)\/id\/(\d+)\.html/g;
    while ((m = subRe.exec(catHtml)) !== null) {
        var sn = decodeURIComponent(m[1]), sid = m[2];
        if (seen[sid] || !sn) continue;
        seen[sid] = 1;
        classes.push({ type_id: sid, type_name: sn });
    }
    if (!classes.length) classes = [
        { type_id: "1", type_name: "电影" }, { type_id: "2", type_name: "电视剧" },
        { type_id: "3", type_name: "综艺" }, { type_id: "4", type_name: "动漫" },
        { type_id: "46", type_name: "体育" }
    ];
    // 站方空分类（2026-12-30 实测 /show/id/49,50,51,52.html 均无卡片），先从分类栏隐藏
    var kept = [];
    for (var ci = 0; ci < classes.length; ci++) {
        if (!EMPTY_TIDS[classes[ci].type_id]) kept.push(classes[ci]);
    }
    classes = kept;
    var groups = parseFilters(catHtml || h);
    var filters = {};
    for (var i = 0; i < classes.length; i++) filters[classes[i].type_id] = groups;
    HOME_CACHE = { t: nowMs(), data: JSON.stringify({ class: classes, filters: filters }) };
    return HOME_CACHE.data;
}

function homeVod() {
    var h = httpGet("/");
    var list = parseCards(h);
    if (list.length > 12) list = list.slice(0, 12);
    return JSON.stringify({ list: list });
}

function buildCategoryUrl(tid, pg, ext) {
    var path = "/index.php/vod/show/";
    var by = ext.by || "";
    var area = ext.area || "";
    var cls = ext.sub || ext["class"] || "";
    var year = ext.year || "";
    if (by && /^(time|hits|score)$/.test(by)) path += "by/" + encodeURIComponent(by) + "/";
    if (area && area !== "全部") path += "area/" + encodeURIComponent(area) + "/";
    if (cls && cls !== "全部") {
        if (/^\d+$/.test(cls)) return "/index.php/vod/show/id/" + cls + "/page/" + pg + ".html";
        path += "class/" + encodeURIComponent(cls) + "/";
    }
    if (year && year !== "全部") path += "year/" + encodeURIComponent(year) + "/";
    path += "id/" + tid + "/page/" + pg + ".html";
    return path;
}

function category(tid, pg, filter, extend) {
    tid = str(tid).replace(/[^0-9]/g, "") || "1";
    pg = parseInt(str(pg).replace(/[^0-9]/g, ""), 10);
    if (!pg || pg < 1) pg = 1;
    var ext = extend || {};
    if (typeof ext === "string") ext = parseJson(ext) || {};
    var url = buildCategoryUrl(tid, pg, ext);
    var html = httpGet(url);
    var list = parseCards(html);
    if (!list.length && url !== "/index.php/vod/show/id/" + tid + "/page/" + pg + ".html") {
        html = httpGet("/index.php/vod/show/id/" + tid + "/page/" + pg + ".html");
        list = parseCards(html);
    }
    if (!list.length && pg > 1) {
        html = httpGet("/index.php/vod/show/id/" + tid + ".html");
        list = parseCards(html);
    }
    if (!list.length && (EMPTY_TIDS[tid] || pg > 1)) {
        html = httpGet("/index.php/vod/show/id/1.html");
        list = parseCards(html);
        tid = "1";
    }
    var total = parseInt(pick(html, /共<span[^>]*><\/span>(\d+)个筛选结果/, 1), 10);
    var pc = parseInt(pick(html, /(\d+)<\/div>\s*<\/div>\s*<div class="page-btn"/, 1), 10);
    if (!pc) pc = parseInt(pick(html, /\/&nbsp;(\d+)页/, 1), 10);
    return JSON.stringify(fixList(list, tid, total, pc));
}

function cleanLineName(s) {
    return decode(str(s).replace(/<span class="badge"[^>]*>[\s\S]*?<\/span>/gi, "")
        .replace(/<[^>]+>/g, "")).replace(/[|\$#]/g, " ").replace(/\s+/g, " ").trim();
}

function detail(ids) {
    var raw = Array.isArray(ids) ? ids[0] : ids;
    var id = str(raw).replace(/[^0-9]/g, "");
    if (!id) return JSON.stringify({ list: [] });
    if (VOD_CACHE[id] && RATE_UNTIL > nowMs()) return JSON.stringify({ list: [VOD_CACHE[id]] });
    var html = httpGet("/index.php/vod/detail/id/" + id + ".html");
    if (!html) {
        if (VOD_CACHE[id]) return JSON.stringify({ list: [VOD_CACHE[id]] });
        return JSON.stringify({ list: [] });
    }
    var title = pick(html, /<h1 class="slide-info-title[^"]*">([^<]+)<\/h1>/i)
             || pick(html, /<title>([^<]+?)\s*[-－]/i) || "未知";
    var pic = pick(html, /<meta property="og:image" content="([^"]+)"/i)
           || pick(html, /data-src="(https?:\/\/[^"]+)"/i);
    var des = pick(html, /<em class="cor4">简介：<\/em>&nbsp;([^<]+)<\/li>/i)
           || pick(html, /<meta name="description" content="([^"]+)"/i);
    var score = pick(html, /class="fraction">([^<]+)<\/div>/i);
    var sub = pick(html, /<div class="public-list-subtitle[^"]*">([^<]+)<\/div>/i);
    var year = pick(html, /<em class="cor4">年份：<\/em>([^<]+)<\/li>/i);
    var area = pick(html, /<em class="cor4">地区：<\/em>([^<]+)<\/li>/i);
    var cls = pick(html, /<em class="cor4">类型：<\/em>([^<]+)<\/li>/i);
    if (!year && sub) {
        var ym = sub.match(/(19|20)\d{2}/);
        if (ym) year = ym[0];
    }
    var v = {
        vod_id: id,
        vod_name: title,
        vod_pic: pic,
        vod_des: des,
        vod_play_from: "",
        vod_play_url: ""
    };
    if (score && /^\d+(\.\d+)?$/.test(score)) v.vod_score = score;
    if (year) v.vod_year = year;
    if (area) v.vod_area = area;
    if (cls) v.vod_class = cls;
    var tabHtml = pick(html, /<div class="anthology-tab[\s\S]*?<\/div>\s*<\/div>/i, 0);
    var tabs = [], tre = /<a[^>]+data-form="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, m;
    while ((m = tre.exec(tabHtml)) !== null) {
        tabs.push({ form: m[1], name: cleanLineName(m[2]).replace(/^\d+$/, "") || m[1] });
    }
    var boxes = html.split(/<div class="anthology-list-box/);
    var buckets = [[], [], [], []], used = {};
    for (var bi = 1; bi < boxes.length; bi++) {
        var eps = [], ere = /href="\/index\.php\/vod\/play\/id\/(\d+)\/sid\/(\d+)\/nid\/(\d+)\.html"[^>]*>([^<]+)<\/a>/gi;
        while ((m = ere.exec(boxes[bi])) !== null) {
            var epName = decode(m[4]) || ("第" + m[3] + "集");
            eps.push(epName + "$" + m[1] + "|" + m[2] + "|" + m[3]);
        }
        if (!eps.length) continue;
        var t = tabs[bi - 1] || { form: "line" + bi, name: "线路" + bi };
        var nm = t.name || t.form;
        if (used[nm]) nm = nm + bi;
        used[nm] = 1;
        var rank = t.form === "jsm3u8" ? 0
                 : (t.form === "xiguam3u8" || t.form === "dyttm3u8") ? 1
                 : (t.form === "yzxm3u8" ? 2 : 3);
        buckets[rank].push({ name: nm, eps: eps.join("#") });
    }
    var froms = [], urls = [];
    for (var r = 0; r < buckets.length; r++) {
        for (var k = 0; k < buckets[r].length; k++) {
            froms.push(buckets[r][k].name);
            urls.push(buckets[r][k].eps);
        }
    }
    v.vod_play_from = froms.join("$$$");
    v.vod_play_url = urls.join("$$$");
    VOD_CACHE[id] = v;
    return JSON.stringify({ list: [v] });
}

function resolvePlayUrl(meta) {
    var url = str(meta.url || "");
    var from = str(meta.from || "");
    var kky = str(meta.kky || "");
    if (/^https?:\/\//i.test(url)) return url;
    if (/^na:/i.test(url) || from === "xiguam3u8" || from === "dyttm3u8") {
        var j1 = parseJson(httpGet("/noad/parse.php?t=" + encodeURIComponent(url)));
        if (j1 && j1.code === 200 && /^https?:\/\//i.test(j1.url || "")) return str(j1.url);
    }
    if (/^2wmhhk/i.test(url) || from.indexOf("kky") >= 0) {
        var j2 = parseJson(httpGet("/noad/kky_play.php?vid=" + encodeURIComponent(url), {
            headers: kky ? { "X-Kky-Token": kky } : null
        }));
        if (j2 && j2.code === 200 && /^https?:\/\//i.test(j2.url || "")) return str(j2.url);
    }
    if (from === "yzxm3u8") {
        var j3 = parseJson(httpGet("/noad/yzx_play.php?t=" + encodeURIComponent(url)));
        if (j3 && j3.code === 200 && /^https?:\/\//i.test(j3.url || "")) return str(j3.url);
    }
    return "";
}

function play(flag, id, flags) {
    var raw = str(id);
    var parts = raw.split("|");
    var vid = parts[0], sid = parts[1] || "1", nid = parts[2] || "1";
    if (!/^\d+$/.test(vid)) {
        var m = raw.match(/id\/(\d+)\/sid\/(\d+)\/nid\/(\d+)/);
        if (m) { vid = m[1]; sid = m[2]; nid = m[3]; }
    }
    if (!/^\d+$/.test(vid)) return JSON.stringify({ url: "", parse: 0, msg: "播放标识无效" });
    var meta = parseJson(httpGet("/index.php/vod/play/id/" + vid + "/sid/" + sid + "/nid/" + nid + ".html?meta=1"));
    if (!meta) {
        if (RATE_UNTIL > nowMs() || nowMs() - LAST_429_AT < 20000)
            return JSON.stringify({ url: "", parse: 0, msg: "站点限流，请稍后再点" });
        return JSON.stringify({ url: "", parse: 0, msg: "未取到播放数据" });
    }
    if (!meta.url) return JSON.stringify({ url: "", parse: 0, msg: "未取到播放数据" });
    var finalUrl = resolvePlayUrl(meta);
    if (finalUrl) return JSON.stringify({ url: finalUrl, parse: 0 });
    // 频控期间不再连环试探其它线路，否则会把封禁窗口越滚越长
    if (RATE_UNTIL > nowMs() || nowMs() - LAST_429_AT < 20000) {
        return JSON.stringify({ url: "", parse: 0, msg: "站点限流，请稍后再点" });
    }
    // 换线补救：从播放页内联 fqPreheat.lines 里挑最多 2 条候选 sid 重试
    var ph = httpGet("/index.php/vod/play/id/" + vid + "/sid/" + sid + "/nid/" + nid + ".html");
    var linesRaw = pick(ph, /var fqPreheat=(\{[\s\S]*?\});/i, 1);
    var phObj = parseJson(linesRaw);
    if (phObj && phObj.lines) {
        for (var i = 0; i < phObj.lines.length && i < 2; i++) {
            var ln = phObj.lines[i];
            if (String(ln.sid) === String(sid)) continue;
            var m2 = parseJson(httpGet("/index.php/vod/play/id/" + vid + "/sid/" + ln.sid + "/nid/" + nid + ".html?meta=1"));
            if (m2 && /^https?:\/\//i.test(str(m2.url || ""))) {
                return JSON.stringify({ url: str(m2.url), parse: 0 });
            }
            if (m2) {
                var alt = resolvePlayUrl(m2);
                if (alt) return JSON.stringify({ url: alt, parse: 0 });
            }
        }
    }
    return JSON.stringify({ url: "", parse: 0, msg: "线路暂不可用" });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    pg = parseInt(str(pg).replace(/[^0-9]/g, ""), 10);
    if (!pg || pg < 1) pg = 1;
    var url = "/index.php/vod/search.html?wd=" + encodeURIComponent(key) + "&page=" + pg;
    var html = httpGet(url);
    var list = parseCards(html);
    if (!list.length && pg > 1) list = parseCards(httpGet("/index.php/vod/search.html?wd=" + encodeURIComponent(key)));
    var total = parseInt(pick(html, /共<span[^>]*><\/span>(\d+)个筛选结果/, 1), 10);
    var pc = parseInt(pick(html, /\/&nbsp;(\d+)页/, 1), 10);
    return JSON.stringify(fixList(list, "", total, pc));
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
