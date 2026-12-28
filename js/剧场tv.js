/**
 * 剧场tv (https://www.juchangtv.cc/) —— csp_ / drpy2 QuickJS 生态
 *
 * MACCMS + ewave/t17 SSR 站，前台自带 /api/v2 JSON 接口（直连优先）：
 *   /api/v2/page/detail?id={id}&ads=0      详情 + playlist（线路与选集）
 *   /api/v2/vods/{id}/play                 全线路目录（回退解析用）
 *   POST /api/v2/vods/{id}/play/ticket      {vod_id,line_id,url_id,source_vod_id} -> token
 *   POST /api/v2/play/resolve               {token} -> play_url（直链 m3u8/mp4）
 *   /api/v2/page/search?wd=&scope=all&...  搜索 JSON（替代 SSR /search）
 *   /t/{tid}/ 与 /t/{tid}/s/?...&page=N    分类/筛选 SSR 卡片列表
 * 纯 ES5 语法（无 BigInt / crypto.subtle / TextEncoder），兼容 TVBox QuickJS。
 * 验证命令：python tvbox_skill.py test juchangtv
 */
var SITE_HOST = "https://www.juchangtv.cc";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

var CHANNELS = [
    ["1", "电影"], ["2", "电视剧"], ["3", "综艺"], ["4", "动漫"],
    ["20", "纪录片"], ["36", "短剧"], ["38", "体育"]
];

/* 取自 /t/1/ 的筛选控件；每组首项必须是「全部」(v 为空) */
var FILTER_CLASS = ["喜剧", "爱情", "恐怖", "动作", "科幻", "剧情", "战争", "警匪", "犯罪",
    "动画", "奇幻", "武侠", "冒险", "枪战", "悬疑", "惊悚", "经典", "青春", "文艺",
    "微电影", "古装", "历史", "运动", "农村", "儿童", "网络电影"];
var FILTER_AREA = [["大陆", "大陆"], ["中国香港", "香港"], ["中国台湾", "台湾"],
    ["美国", "美国"], ["韩国", "韩国"], ["日本", "日本"], ["英国", "英国"], ["泰国", "泰国"]];
var FILTER_YEAR = ["2026", "2025", "2024", "2023", "2022", "2021", "2020"];

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var m = String(ext.site).match(/^(https?:\/\/[^/]+)/i);
            if (m) SITE_HOST = m[1];
        }
    } catch (ex) {}
}

/* ---------------- 基础工具（ES5 / QuickJS 安全） ---------------- */

function str(v) { return v == null ? "" : String(v); }

function clean(s) {
    return str(s)
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;|&#160;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&quot;/gi, "\"")
        .replace(/&#0?39;|&apos;/gi, "'")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/\s+/g, " ")
        .replace(/^\s+|\s+$/g, "");
}

/** 统一请求：同源 POST 必须带 Origin，否则 /api/v2 返回 code=20003 origin_denied */
function httpReq(path, method, body, referer) {
    try {
        var url = /^https?:\/\//i.test(path) ? path : SITE_HOST + path;
        var m = String(method || "GET").toUpperCase();
        var headers = {
            "User-Agent": UA,
            "Accept": "application/json, text/html, */*",
            "Accept-Language": "zh-CN,zh;q=0.9",
            "Origin": SITE_HOST,
            "Referer": referer || (SITE_HOST + "/")
        };
        var opt = { async: false, timeout: 15000, headers: headers };
        if (m === "POST") {
            opt.method = "POST";
            headers["Content-Type"] = "application/json";
            opt.body = typeof body === "string" ? body : JSON.stringify(body || {});
        }
        var resp = req(url, opt);
        return typeof resp === "string" ? resp
            : (resp && typeof resp === "object" ? String(resp.content || resp.body || "") : String(resp == null ? "" : resp));
    } catch (ex) { return ""; }
}

function httpGet(path, referer) { return httpReq(path, "GET", null, referer); }

function httpJson(path, method, body, referer) {
    var text = httpReq(path, method, body, referer);
    if (!text) return null;
    try { return JSON.parse(text); } catch (ex) { return null; }
}

function pageNum(pg) {
    var s = str(pg).replace(/[^0-9]/g, "");
    return /^[1-9]\d*$/.test(s) ? parseInt(s, 10) : 1;
}

function firstText(re, s) {
    var m = re.exec(s || "");
    return m ? m[1] : "";
}

/** 分类/首页 SSR 卡片解析（vod-item 块） */
function parseCards(html) {
    var list = [], seen = {}, blocks = str(html).split(/class="vod-item\s/i), i, b, o, name, pic, rk, ac;
    for (i = 1; i < blocks.length; i++) {
        b = blocks[i];
        // 普通影片 /v/{id}-v.html，体育赛事为 /v/{id}-...-vs.html
        var id = firstText(/\/v\/(\d+)(?:-[^"']*)?\.html/i, b);
        if (!id || seen[id]) continue;
        name = clean(firstText(/<h3[^>]*class="vod-item-title[^"]*"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i, b));
        if (!name) name = clean(firstText(/<a[^>]+href="\/v\/\d+-v\.html"[^>]*title="([^"]+)"/i, b));
        if (!name) continue;
        pic = firstText(/data-original=["']([^"']+)["']/i, b);
        if (!pic) pic = firstText(/<img[^>]*\bsrc=["']([^"']+)["']/i, b);
        o = { vod_id: id, vod_name: name, vod_pic: clean(pic) };
        rk = clean(firstText(/class="vod-item-status[^"]*"[^>]*>([\s\S]*?)<\/span>/i, b));
        if (rk) o.vod_remarks = rk;
        ac = clean(firstText(/class="vod-item-actor[^"]*"[^>]*>([\s\S]*?)<\/p>/i, b));
        if (ac && ac !== "false") o.vod_actor = ac;
        seen[id] = 1;
        list.push(o);
    }
    return list;
}

function totalFromHtml(html) {
    var t = firstText(/class="ewave-total"[^>]*>([\d,]+)/i, html).replace(/,/g, "");
    var n = parseInt(t, 10);
    return isFinite(n) && n > 0 ? n : 0;
}

function lastPageFromHtml(html) {
    var t = totalFromHtml(html);
    if (t > 0) return Math.max(1, Math.ceil(t / 24));
    var all = str(html).match(/[?&]page=(\d+)/g), max = 1, i, n;
    if (all) {
        for (i = 0; i < all.length; i++) {
            n = parseInt(all[i].replace(/\D/g, ""), 10);
            if (n > max) max = n;
        }
    }
    return max;
}

function filterGroup(key, name, items) {
    var vals = [{ n: "全部", v: "" }], i;
    for (i = 0; i < items.length; i++) {
        vals.push(Array.isArray(items[i])
            ? { n: items[i][0], v: key + "=" + encodeURIComponent(items[i][1]) }
            : { n: items[i], v: key + "=" + encodeURIComponent(items[i]) });
    }
    return { key: key, name: name, value: vals };
}

function buildFilters() {
    var groups = [
        filterGroup("class", "类型", FILTER_CLASS),
        filterGroup("area", "地区", FILTER_AREA),
        filterGroup("year", "年份", FILTER_YEAR),
        { key: "by", name: "排序", value: [
            { n: "全部", v: "" }, { n: "时间", v: "by=time" }, { n: "人气", v: "by=hits" }
        ] }
    ];
    var out = {}, i;
    for (i = 0; i < CHANNELS.length; i++) out[CHANNELS[i][0]] = groups;
    return out;
}

/** 与站点前端一致的选线打分：share 网盘源与已知坏 hosts 不可用，数值越小越优 */
function lineScore(line, ep) {
    var ut = str(ep && ep.url_type || "").toLowerCase();
    var pf = str(line && line.play_from || "").toLowerCase();
    var mode = str(line && line.resolve_mode || "").toLowerCase();
    if (ut === "share" || mode === "share" || pf.indexOf("share") >= 0 || pf.indexOf("yun") >= 0) return 999;
    var host = str((ep && ep.host) || (line && line.source_domain) || "").toLowerCase();
    var score = 100 - (Number(line && line.health_score) || 0);
    var tot = Number(ep && ep.domestic_total) || 0, ok = Number(ep && ep.domestic_ok) || 0;
    if (tot > 0) {
        if (ok === 0) score += 50;
        else score -= ok * 5;
    }
    if (/(?:^|\.)(?:lzv34|rstu6|gghijk)\.com$/i.test(host)) score += 50;
    return score;
}

/** 过滤不可在线直连的线路并按质量排序，返回 [{line, episodes, score}] */
function sortedUsableLines(lines) {
    var out = [], i, j, line, eps, ep, s, best, okEps;
    for (i = 0; i < (lines || []).length; i++) {
        line = lines[i];
        eps = Array.isArray(line.episodes) ? line.episodes : [];
        best = 999; okEps = [];
        for (j = 0; j < eps.length; j++) {
            ep = eps[j];
            s = lineScore(line, ep);
            if (s < 50) {
                okEps.push(ep);
                if (s < best) best = s;
            }
        }
        if (okEps.length) out.push({ line: line, episodes: okEps, score: best });
    }
    out.sort(function (a, b) { return a.score - b.score; });
    return out;
}

/** 实际走一次 ticket + resolve，确认该片确实能拿到直链（catalog 元数据可能虚报） */
function playableFirst(vodId) {
    var cat = httpJson("/api/v2/vods/" + encodeURIComponent(vodId) + "/play");
    var lines = cat && cat.code === 0 && cat.data && Array.isArray(cat.data.lines) ? cat.data.lines : [];
    var usable = sortedUsableLines(lines);
    if (!usable.length) return false;
    var l = usable[0].line, ep = usable[0].episodes[0];
    return !!resolveOne(vodId, l.line_id, ep.url_id, l.source_vod_id || vodId);
}

/* ---------------- TVBox 标准接口 ---------------- */

function home(filter) {
    var classes = [], i;
    for (i = 0; i < CHANNELS.length; i++) {
        classes.push({ type_id: CHANNELS[i][0], type_name: CHANNELS[i][1] });
    }
    return JSON.stringify({ class: classes, filters: buildFilters() });
}

function homeVod() {
    var all = parseCards(httpGet("/")), list = [], i, checked = 0;
    // 首页混有 share 网盘源与 30013 业务错误源，现取现验保证推荐位均可播
    for (i = 0; i < all.length && list.length < 4 && checked < 8; i++) {
        try { if (playableFirst(all[i].vod_id)) list.push(all[i]); } catch (ex) {}
        checked++;
    }
    if (!list.length) list = all.slice(0, 4);
    return JSON.stringify({ list: list });
}

function category(tid, pg, filter, extend) {
    var id = str(tid).trim();
    var e = extend && typeof extend === "object" ? extend : {};
    if (e.sub) id = str(e.sub);
    if (!/^\d+$/.test(id)) {
        var ci, found = "";
        for (ci = 0; ci < CHANNELS.length; ci++) {
            if (CHANNELS[ci][1] === id) { found = CHANNELS[ci][0]; break; }
        }
        id = found || "1";
    }
    var p = pageNum(pg);
    var q = [], fields = ["class", "area", "year", "by"], fi, fv;
    for (fi = 0; fi < fields.length; fi++) {
        fv = clean(e[fields[fi]]);
        if (fv && fv !== "全部" && fv !== "默认") {
            q.push(encodeURIComponent(fields[fi]) + "=" + encodeURIComponent(fv));
        }
    }
    var path;
    if (q.length) {
        q.push("page=" + p);
        path = "/t/" + id + "/s/?" + q.join("&");
    } else {
        path = "/t/" + id + "/" + (p > 1 ? "?page=" + p : "");
    }
    var html = httpGet(path);
    var list = parseCards(html);
    var pc = lastPageFromHtml(html);
    var total = pc * 24;
    return JSON.stringify({
        list: list,
        page: p,
        pagecount: pc,
        limit: list.length || 24,
        total: total
    });
}

function linesFromDetail(id) {
    var resp = httpJson("/api/v2/page/detail?id=" + encodeURIComponent(id) + "&ads=0");
    var data = resp && resp.code === 0 ? resp.data : null;
    var lines = data && Array.isArray(data.playlist) ? data.playlist : null;
    var vod = data && data.vod ? data.vod : null;
    if (!lines || !lines.length) {
        var cat = httpJson("/api/v2/vods/" + encodeURIComponent(id) + "/play");
        if (cat && cat.code === 0 && cat.data && Array.isArray(cat.data.lines)) lines = cat.data.lines;
    }
    return { vod: vod, lines: lines || [] };
}

function detail(ids) {
    var raw = str(Array.isArray(ids) ? ids[0] : ids);
    var m = /\/v\/(\d+)-v\.html/i.exec(raw);
    var id = m ? m[1] : raw.replace(/\D/g, "");
    if (!id) return JSON.stringify({ list: [] });
    var got = linesFromDetail(id);
    var v = got.vod || {}, lines = got.lines;
    var o = { vod_id: id, vod_name: str(v.vod_name || "") };
    if (v.vod_pic) o.vod_pic = str(v.vod_pic);
    if (v.vod_year) o.vod_year = str(v.vod_year);
    if (v.vod_class) o.vod_class = str(v.vod_class);
    if (v.vod_area) o.vod_area = str(v.vod_area);
    if (v.vod_lang) o.vod_lang = str(v.vod_lang);
    if (v.vod_director) o.vod_director = str(v.vod_director);
    if (v.vod_actor) o.vod_actor = str(v.vod_actor);
    if (v.vod_remarks) o.vod_remarks = str(v.vod_remarks);
    if (v.vod_content) o.vod_content = clean(str(v.vod_content));
    else if (v.vod_blurb) o.vod_content = clean(str(v.vod_blurb));
    var usable = sortedUsableLines(lines);
    var froms = [], urls = [], li, line, eps, ei, ep, label, seenName = {};
    for (li = 0; li < usable.length; li++) {
        line = usable[li].line;
        eps = usable[li].episodes;
        if (!eps.length) continue;
        label = clean(line.play_from || line.source_domain || ("线路" + (li + 1))) || ("线路" + (li + 1));
        seenName[label] = (seenName[label] || 0) + 1;
        if (seenName[label] > 1) label = label + "(" + seenName[label] + ")";
        var items = [];
        for (ei = 0; ei < eps.length; ei++) {
            ep = eps[ei];
            items.push(clean(ep.episode_name || ("第" + (ei + 1) + "集")) + "$" +
                id + "|" + line.line_id + "|" + ep.url_id + "|" +
                (line.source_vod_id || id) + "|" + (ep.episode_no || (ei + 1)));
        }
        froms.push(label);
        urls.push(items.join("#"));
    }
    if (froms.length) {
        o.vod_play_from = froms.join("$$$");
        o.vod_play_url = urls.join("$$$");
    }
    return JSON.stringify({ list: [o] });
}

function absUrl(base, ref) {
    if (/^https?:\/\//i.test(ref)) return ref;
    var m = /^(https?:\/\/[^/]+)/i.exec(base);
    if (!m) return ref;
    if (ref.charAt(0) === "/") return m[1] + ref;
    return base.replace(/[?#].*$/, "").replace(/\/[^/]*$/, "/") + ref;
}

/** master playlist 展开首个清晰度子单，避免 TVBox 内置播放器无法播多级 m3u8 */
function expandPlayUrl(u) {
    if (!/\.m3u8(?:[?#]|$)/i.test(u)) return u;
    var body = httpGet(u, SITE_HOST + "/");
    if (body.indexOf("#EXTM3U") < 0 || body.indexOf("#EXT-X-STREAM-INF") < 0) return u;
    var lines = body.split(/\r?\n/), i, j, line;
    for (i = 0; i < lines.length; i++) {
        if (/^#EXT-X-STREAM-INF/i.test(lines[i].trim())) {
            for (j = i + 1; j < lines.length; j++) {
                line = lines[j].trim();
                if (!line || line.charAt(0) === "#") continue;
                return absUrl(u, line);
            }
        }
    }
    return u;
}

/** 用一条线路尝试 ticket + resolve，成功返回 play_url */
function resolveOne(vodId, lineId, urlId, sourceId) {
    var ticket = httpJson("/api/v2/vods/" + vodId + "/play/ticket", "POST", {
        vod_id: Number(vodId) || 0,
        line_id: Number(lineId) || 0,
        url_id: Number(urlId) || 0,
        source_vod_id: Number(sourceId) || Number(vodId) || 0
    });
    var tok = ticket && ticket.code === 0 && ticket.data ? ticket.data.token : "";
    if (!tok) return "";
    var res = httpJson("/api/v2/play/resolve", "POST", { token: tok });
    var u = res && res.code === 0 && res.data ? res.data.play_url : "";
    if (!/^https?:\/\//i.test(str(u))) return "";
    try { return expandPlayUrl(str(u)); } catch (ex) { return str(u); }
}

function play(flag, id, vipFlags) {
    var parts = str(id).split("|");
    if (parts.length < 3) return JSON.stringify({ parse: 0, url: "", header: {} });
    var vodId = parts[0], lineId = parts[1], urlId = parts[2];
    var sourceId = parts[3] || vodId, epNo = parseInt(parts[4] || "1", 10) || 1;
    var u = resolveOne(vodId, lineId, urlId, sourceId);
    // 首线可能被站方标记 cors_blocked_media_host，遍历同集其它线路补救
    if (!u) {
        var cat = httpJson("/api/v2/vods/" + vodId + "/play");
        var lines = cat && cat.code === 0 && cat.data && Array.isArray(cat.data.lines) ? cat.data.lines : [];
        var usable = sortedUsableLines(lines);
        var tried = 0, li, line, eps, ei, ep;
        for (li = 0; li < usable.length && tried < 12; li++) {
            line = usable[li].line;
            eps = usable[li].episodes;
            ep = null;
            for (ei = 0; ei < eps.length; ei++) {
                if (Number(eps[ei].episode_no) === epNo) { ep = eps[ei]; break; }
            }
            if (!ep) ep = eps[0];
            if (!ep || (String(line.line_id) === String(lineId) && String(ep.url_id) === String(urlId))) continue;
            tried++;
            u = resolveOne(vodId, line.line_id, ep.url_id, line.source_vod_id || vodId);
            if (u) break;
        }
    }
    return JSON.stringify({
        parse: 0,
        url: u,
        header: { "User-Agent": UA, "Referer": SITE_HOST + "/" }
    });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var p = pageNum(pg);
    var path = "/api/v2/page/search?wd=" + encodeURIComponent(key) +
        "&scope=all&year=&type_id=0&page=" + p + "&ads=0";
    var resp = httpJson(path);
    var payload = resp && resp.code === 0 && resp.data ? resp.data.payload : null;
    var items = payload && Array.isArray(payload.items) ? payload.items : [];
    var list = [], i, it, o;
    for (i = 0; i < items.length; i++) {
        it = items[i];
        o = { vod_id: String(it.vod_id || ""), vod_name: str(it.vod_name || "") };
        if (it.vod_pic) o.vod_pic = str(it.vod_pic);
        if (it.vod_year) o.vod_year = str(it.vod_year);
        if (it.vod_area) o.vod_area = str(it.vod_area);
        if (it.vod_actor) o.vod_actor = str(it.vod_actor);
        if (it.vod_remarks) o.vod_remarks = str(it.vod_remarks);
        list.push(o);
    }
    return JSON.stringify({ list: list, page: p, pagecount: payload && payload.has_more ? p + 1 : p });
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
