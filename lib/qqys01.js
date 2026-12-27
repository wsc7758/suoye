/**
 * 千千影视 (https://qqys01.com/) —— FongMi / TVBox JS 爬虫（直连模式）
 *
 * 适配本套配置的 JS 引擎（与 lib/cms_spider_v4_live.js 相同的 __jsEvalReturn 契约）。
 * 站点为 MACCMS / AiVideo HTML 模板，播放页内联明文 player_aaaa（encrypt:0），
 * 其中 xg线路 直接给出 m3u8 地址，无需 Worker / WASM、无需 Python 环境。
 *
 * 配置示例（替换最新13.json 中原 qqys01 站点）：
 * {
 *   "key": "qqys01", "name": "千千影视", "type": 3,
 *   "api": "https://fastly.jsdelivr.net/gh/wsc7758/suoye@main/lib/qqys01.js",
 *   "searchable": 1, "quickSearch": 1, "filterable": 1, "changeable": 1,
 *   "ext": {"site": "https://qqys01.com"}, "timeout": 10, "playerType": 1
 * }
 */

var SITE_HOST = "https://qqys01.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var FILTER_SLOTS = { "类型": ["type", 0], "地区": ["area", 1], "剧情": ["plot", 3], "语言": ["lang", 4], "年份": ["year", 11] };
var cachedFilters = null;

function init(cfg) {
    SITE_HOST = "https://qqys01.com";
    cachedFilters = null;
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
        }
    } catch (ex) {}
}

function requestHeaders(referer) {
    return {
        "User-Agent": UA,
        "Referer": referer || (SITE_HOST + "/")
    };
}

function httpGet(url) {
    try {
        var resp = req(url, { async: false, timeout: 10000, headers: requestHeaders(url) });
        if (typeof resp === "string") return resp;
        if (resp && typeof resp === "object") {
            if (resp.content != null) return String(resp.content);
            if (resp.body != null) return String(resp.body);
        }
        return resp == null ? "" : String(resp);
    } catch (ex) {
        return "";
    }
}

function getPage(path) {
    var url = /^https?:\/\//i.test(path) ? path : SITE_HOST + path;
    return httpGet(url);
}

function clean(s) {
    return String(s == null ? "" : s).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
}

function escapeReg(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseCards(html) {
    var chunks = String(html || "").split('myui-vodbox-content');
    var out = [], seen = {};
    for (var i = 1; i < chunks.length; i++) {
        var seg = chunks[i];
        var m = seg.match(/href="\/voddetail\/(\d+)\.html"/);
        if (!m || seen[m[1]]) continue;
        seen[m[1]] = 1;
        var vod = { vod_id: m[1] };

        var tm = seg.match(/info-title-box[\s\S]*?<div class="title">([^<]*)<\/div>/) ||
                 seg.match(/card-info[\s\S]*?<div class="title">([^<]*)<\/div>/);
        if (tm && clean(tm[1])) vod.vod_name = clean(tm[1]);

        var im = seg.match(/<img[^>]+(?:src|data-original)="([^"]+)"/);
        if (im && im[1].indexOf("load.png") < 0) vod.vod_pic = im[1];

        var rm = seg.match(/<div class="tag-box">([\s\S]*?)<\/div>/);
        if (rm && clean(rm[1])) vod.vod_remarks = clean(rm[1]).substring(0, 60);

        var sm = seg.match(/info-title-box[\s\S]*?<div class="score">([^<]*)<\/div>/);
        if (sm && clean(sm[1])) vod.vod_score = clean(sm[1]);

        var am = seg.match(/<div class="info-roles">([^<]*)<\/div>/);
        if (am) vod.vod_actor = clean(am[1]).replace(/^主演[:：]\s*/, "");

        out.push(vod);
    }
    return out;
}

function parseFilters() {
    if (cachedFilters) return cachedFilters;
    var groups = {};
    var html = getPage("/vodshow/1-----------.html");
    var boxRe = /<div class="filter-title">([^<]*)<\/div>\s*<div class="filter-ul">([\s\S]*?)<\/div>/g;
    var box;
    while ((box = boxRe.exec(html)) !== null) {
        var label = clean(box[1]);
        var slot = FILTER_SLOTS[label];
        if (!slot) continue;
        var key = slot[0], idx = slot[1];
        var values = [{ n: "全部", v: "" }];
        var aRe = /<a[^>]*class="filter-li[^"]*"[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g;
        var a;
        while ((a = aRe.exec(box[2])) !== null) {
            var name = clean(a[2]);
            var hm = a[1].match(/\/vodshow\/([^.]+)\.html/);
            if (!hm || !name || name === "全部") continue;
            var parts = hm[1].split("-");
            if (idx >= parts.length || !parts[idx]) continue;
            var val = "";
            try { val = decodeURIComponent(parts[idx]); } catch (ex) { val = parts[idx]; }
            values.push({ n: name, v: val });
        }
        if (values.length > 1) groups[key] = { key: key, name: label, value: values };
    }

    var common = [];
    for (var k in groups) {
        if (k !== "type" && groups.hasOwnProperty(k)) common.push(groups[k]);
    }
    var classes = parseClasses(getPage("/"));
    var result = {};
    for (var i = 0; i < classes.length; i++) {
        var tid = String(classes[i].type_id);
        result[tid] = [];
        if (tid === "1" && groups["type"]) result[tid].push(groups["type"]);
        for (var j = 0; j < common.length; j++) result[tid].push(common[j]);
    }
    cachedFilters = result;
    return result;
}

function parseClasses(html) {
    var re = /<a[^>]*href="\/vodtype\/(\d+)\.html"[^>]*>([\s\S]*?)<\/a>/g;
    var out = [], seen = {}, m;
    while ((m = re.exec(html || "")) !== null) {
        var tid = m[1], name = clean(m[2]);
        if (seen[tid] || !name || name.length > 10) continue;
        seen[tid] = 1;
        out.push({ type_id: tid, type_name: name });
    }
    return out;
}

function parsePageCount(html) {
    var re = /<a[^>]*href="[^"]*?-(\d+)---\.html"[^>]*class="page/g;
    var re2 = /<a[^>]*class="page[^"]*"[^>]*href="[^"]*?-(\d+)[^"]*\.html"/g;
    var max = 1, m;
    while ((m = re.exec(html || "")) !== null) max = Math.max(max, parseInt(m[1], 10) || 1);
    while ((m = re2.exec(html || "")) !== null) max = Math.max(max, parseInt(m[1], 10) || 1);
    return max;
}

function home(filter) {
    try {
        var classes = parseClasses(getPage("/"));
        return JSON.stringify({ class: classes, filters: filter ? parseFilters() : {} });
    } catch (ex) {
        return JSON.stringify({ class: [], filters: {} });
    }
}

function homeVod() {
    try {
        return JSON.stringify({ list: parseCards(getPage("/")) });
    } catch (ex) {
        return JSON.stringify({ list: [] });
    }
}

function category(tid, pg, filter, extend) {
    try {
        pg = pg || "1";
        var ex = extend || {};
        var parts = [];
        for (var i = 0; i < 12; i++) parts.push("");
        parts[0] = encodeURIComponent(String(ex.type || tid || "1"));
        var slots = [["area", 1], ["plot", 3], ["lang", 4], ["year", 11]];
        for (var s = 0; s < slots.length; s++) {
            if (ex[slots[s][0]]) parts[slots[s][1]] = encodeURIComponent(String(ex[slots[s][0]]));
        }
        parts[8] = encodeURIComponent(String(pg));
        var html = getPage("/vodshow/" + parts.join("-") + ".html");
        var list = parseCards(html);
        var pages = parsePageCount(html);
        return JSON.stringify({
            list: list,
            page: String(pg),
            pagecount: pages,
            limit: list.length || 24,
            total: pages * (list.length || 24)
        });
    } catch (ex) {
        return JSON.stringify({ list: [], page: "1", pagecount: 1, limit: 24, total: 0 });
    }
}

function parseDetailFields(html) {
    var vod = {};
    var m = html.match(/<h1 class="title">([^<]*)<\/h1>/);
    if (m) vod.vod_name = clean(m[1]);

    m = html.match(/data-original="([^"]+)"/) || html.match(/<div class="detail-box">[\s\S]*?<img[^>]+src="([^"]+)"/);
    if (m && m[1].indexOf("load.png") < 0) vod.vod_pic = m[1];

    var roleRe = /<div class="(director|roles)">\s*<div class="name">([^<]*)<\/div>([\s\S]*?)<\/div>/g;
    var r;
    while ((r = roleRe.exec(html)) !== null) {
        var text = clean(r[3]).replace(/^(导演|主演|别名)\s*[:：]\s*/, "");
        if (r[2].indexOf("导演") >= 0) vod.vod_director = text;
        else if (r[2].indexOf("主演") >= 0) vod.vod_actor = text;
        else if (r[2].indexOf("别名") >= 0) vod.vod_sub = text;
    }

    var tags = [];
    var tagRe = /<div class="tags[^"]*">([\s\S]*?)<\/div>/g;
    var tr;
    while ((tr = tagRe.exec(html)) !== null) {
        var ta = /<a class="tag"[^>]*>([^<]*)<\/a>/g, tm;
        while ((tm = ta.exec(tr[1])) !== null) if (clean(tm[1])) tags.push(clean(tm[1]));
    }
    if (tags.length) vod.vod_type = tags.join(",");

    var itemRe = /<div class="item">\s*<div class="item-top">([\s\S]*?)<\/div>\s*<div class="item-bottom">([\s\S]*?)<\/div>/g;
    var it;
    while ((it = itemRe.exec(html)) !== null) {
        var val = clean(it[1]), label = clean(it[2]);
        if (label === "语言") vod.vod_lang = val;
        else if (label === "上映时间") {
            var ym = val.match(/(\d{4})/);
            if (ym) vod.vod_year = ym[1];
            vod.vod_remarks = val;
        } else if (label === "片长") vod.vod_duration = val;
    }

    var intro = html.match(/<div class="vod-content">[\s\S]*?<div class="intro">([\s\S]*?)<\/div>/);
    if (intro) vod.vod_content = clean(intro[1]).replace(/^简介[:：]\s*/, "");

    var from = [], urls = [];
    var tabRe = /<li class="swiper-slide player_name[^"]*">\s*<a href="#(playlist\d+)"[^>]*>([\s\S]*?)<\/a>\s*<\/li>/g;
    var tab;
    while ((tab = tabRe.exec(html)) !== null) {
        var pid = tab[1], pname = clean(tab[2]) || pid;
        var start = html.indexOf('id="' + pid + '"');
        if (start < 0) continue;
        var next = html.indexOf('<div id="playlist', start + 4);
        var block = next > 0 ? html.substring(start, next) : html.substring(start, start + 120000);
        var epRe = /<a href="(\/vodplay\/[^"]+)">([\s\S]*?)<\/a>/g, ep;
        var eps = [];
        while ((ep = epRe.exec(block)) !== null) {
            eps.push((clean(ep[2]) || "正片") + "$" + ep[1]);
        }
        if (eps.length) {
            from.push(pname);
            urls.push(eps.join("#"));
        }
    }
    if (!from.length) {
        var fb = [], fRe = /<a href="(\/vodplay\/[^"]+)">([\s\S]*?)<\/a>/g, fm;
        while ((fm = fRe.exec(html)) !== null) fb.push((clean(fm[2]) || "正片") + "$" + fm[1]);
        if (fb.length) { from.push("默认"); urls.push(fb.join("#")); }
    }
    vod.vod_play_from = from.join("$$$");
    vod.vod_play_url = urls.join("$$$");
    return vod;
}

function detail(id) {
    try {
        var raw = String(id || "");
        var m = raw.match(/\/voddetail\/(\d+)\.html/);
        var vid = m ? m[1] : raw.replace(/\D/g, "");
        var html = getPage("/voddetail/" + vid + ".html");
        var vod = parseDetailFields(html);
        vod.vod_id = vid;
        return JSON.stringify({ list: [vod] });
    } catch (ex) {
        return JSON.stringify({ list: [] });
    }
}

function play(flag, id, flags) {
    try {
        var raw = String(id || "");
        var m = raw.match(/\/vodplay\/[^'"\s]+/);
        var path = raw.charAt(0) === "/" ? raw : (m ? m[0] : "");
        if (!path) return JSON.stringify({ parse: 0, url: "", msg: "无效播放地址" });
        var playUrl = SITE_HOST + path;
        var html = getPage(path);
        var pm = html.match(/var\s+player_aaaa\s*=\s*(\{[\s\S]*?\})\s*;?/);
        if (!pm) return JSON.stringify({ parse: 0, url: "", msg: "未找到 player_aaaa" });
        var data = JSON.parse(pm[1]);
        var url = String(data.url || "").replace(/\\\//g, "/");
        var from = String(data.from || "").toLowerCase();
        var direct = url.toLowerCase().indexOf(".m3u8") >= 0 || url.toLowerCase().indexOf(".mp4") >= 0 ||
                     from.indexOf("m3u8") >= 0 || from.indexOf("mp4") >= 0;
        return JSON.stringify({ parse: direct ? 0 : 1, url: url, header: requestHeaders(playUrl) });
    } catch (ex) {
        return JSON.stringify({ parse: 0, url: "", msg: "player_aaaa 解析失败: " + ex.message });
    }
}

function search(wd, quick, pg) {
    try {
        pg = pg || "1";
        var parts = [];
        for (var i = 0; i < 14; i++) parts.push("");
        parts[0] = encodeURIComponent(String(wd || ""));
        parts[10] = String(pg);
        var html = getPage("/vodsearch/" + parts.join("-") + ".html");
        return JSON.stringify({ list: parseCards(html), page: String(pg) });
    } catch (ex) {
        return JSON.stringify({ list: [] });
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
