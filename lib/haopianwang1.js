/**
 * haopianwang —— 好片严选（csp_ / drpy2 JS 生态）
 *
 * 契约：export function __jsEvalReturn() 返回
 * {init, home, homeVod, category, detail, play, search}，各接口返回 JSON 字符串。
 * 站点路由：/vodshow/{tid}[/area/{a}][/year/{y}][/page/{pg}].html
 *           /voddetail/{id}.html、/vodplay/{id}-{sid}-{nid}.html
 *           /vodsearch.html?wd={kw}&page={pg}
 * 播放地址：iframe /Player/ec?episode={id}-{sid}-{nid} 内联 HP_PLAYER_CONFIG；
 *           主 url 可能 502，需按 url + backupUrls 逐条验证返回含绝对 .ts 分片的 m3u8。
 * 验证命令：python tvbox_skill.py test haopianwang
 */
var SITE_HOST = "https://haopianwang.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var FILTER_CACHE = null;

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        if (e && e.ext) {
            var ext = typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext;
            if (ext && ext.site) SITE_HOST = String(ext.site).replace(/\/+$/, "");
        }
    } catch (ex) {}
}

function httpGet(url, referer) {
    try {
        var headers = { "User-Agent": UA };
        if (referer) headers["Referer"] = referer;
        var resp = req(url, { async: false, timeout: 12000, headers: headers });
        if (typeof resp === "string") return resp;
        if (resp && typeof resp === "object") return String(resp.content || resp.body || "");
        return resp == null ? "" : String(resp);
    } catch (ex) { return ""; }
}

function getPage(path) {
    return httpGet(/^https?:\/\//i.test(path) ? path : SITE_HOST + path, SITE_HOST + "/");
}

function clean(s) {
    return String(s == null ? "" : s)
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, "\"")
        .replace(/&#39;/g, "'")
        .replace(/&hellip;/g, "...")
        .replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
}

function urlDecode(s) {
    try { return decodeURIComponent(String(s || "")); } catch (e) { return String(s || ""); }
}

function parseCards(html) {
    var list = [], seen = {};
    var re = /<a class="hp-card-poster" href="\/voddetail\/(\d+)\.html"([^>]*)>([\s\S]*?)<\/a>/g;
    var m;
    while ((m = re.exec(html)) !== null) {
        var id = m[1], attrs = m[2], block = m[3];
        if (seen[id]) continue;
        seen[id] = 1;
        var pic = "", mb = block.match(/data-fallback="([^"]+)"/);
        if (!mb) mb = block.match(/<img[^>]*src="([^"]+)"/);
        if (mb) pic = /^https?:\/\//i.test(mb[1]) ? mb[1] : SITE_HOST + mb[1];
        var mt = block.match(/<div class="hp-card-title">([\s\S]*?)<\/div>/);
        var name = clean(mt ? mt[1] : (attrs.match(/title="([^"]*)"/) || ["", ""])[1]);
        var ms = block.match(/<div class="hp-card-sub">([\s\S]*?)<\/div>/);
        var sub = clean(ms ? ms[1] : "");
        var parts = sub.split("·");
        var year = parts.length > 1 ? clean(parts[0]) : "";
        var typeArea = parts.length > 1 ? clean(parts[1]) : clean(sub);
        var ma = block.match(/data-hp-score-badge="([^"]*)"/);
        var score = ma ? clean(ma[1]) : "";
        if (!/^\d/.test(score)) score = "";
        var ml = block.match(/<span class="hp-card-badge-left">([\s\S]*?)<\/span>/);
        var remarks = clean(ml ? ml[1] : "");
        if (score) remarks = remarks ? (remarks + " · 评分" + score) : ("评分" + score);
        if (!name) continue;
        var item = {
            vod_id: id,
            vod_name: name,
            vod_pic: pic,
            vod_type: typeArea,
            vod_year: year,
            vod_remarks: remarks
        };
        // 与真机已跑通的 qqys01.js 保持一致：空评分不输出 vod_score，
        // 防止 TVBox 反序列化空字符串到数值型字段时整批列表被判空
        if (score) item.vod_score = score;
        list.push(item);
    }
    return list;
}

function parseFiltersOne(html) {
    var box = html.match(/<section class="hp-filter-box"[\s\S]*?<\/section>/);
    if (!box) return [];
    var rows = box[0].split('<div class="hp-filter-row">');
    var groups = [];
    for (var i = 1; i < rows.length; i++) {
        var row = rows[i];
        var ml = row.match(/<span class="hp-filter-label">([\s\S]*?)<\/span>/);
        if (!ml) continue;
        var label = clean(ml[1]);
        var key = "";
        if (label === "子类") key = "sub";
        else if (label === "地区") key = "area";
        else if (label === "年份") key = "year";
        if (!key) continue;
        var values = [], re = /<a class="hp-filter-chip[^"]*" href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, m;
        while ((m = re.exec(row)) !== null) {
            var n = clean(m[2]), href = m[1], v = "";
            if (!n || n === "全部") continue;
            if (key === "sub") {
                var mtid = href.match(/\/vodshow\/(\d+)\.html/);
                if (mtid) v = mtid[1];
            } else if (key === "area") {
                var ma = href.match(/\/area\/([^/]+?)\.html/);
                if (ma) v = urlDecode(ma[1]);
            } else if (key === "year") {
                var my = href.match(/\/year\/(\d+)\.html/);
                if (my) v = my[1];
            }
            if (v) values.push({ n: n, v: v });
        }
        // 必须提供「全部」且置于首位，否则 TVBox 会默认选中第一项具体筛选值，
        // 导致分类首次加载就带上 sub/area/year 组合而返回空列表。
        values.unshift({ n: "全部", v: "" });
        groups.push({ key: key, name: label, value: values });
    }
    return groups;
}

function parseFiltersAll() {
    if (FILTER_CACHE) return FILTER_CACHE;
    var filters = {}, tids = ["1", "2", "3", "4", "5", "6"], base = [];
    for (var i = 0; i < tids.length; i++) {
        var tid = tids[i];
        var groups = parseFiltersOne(getPage("/vodshow/" + tid + ".html"));
        if (!groups.length && base.length) {
            groups = [];
            for (var bi = 0; bi < base.length; bi++) {
                if (base[bi].key !== "sub") groups.push(base[bi]);
            }
        }
        if (groups.length) {
            if (!base.length) base = groups;
            filters[tid] = groups;
        }
    }
    FILTER_CACHE = filters;
    return filters;
}

function home(filter) {
    var html = getPage("/");
    var classes = [], seen = {};
    var re = /<a href="\/vodshow\/(\d+)\.html"[^>]*>([\s\S]*?)<\/a>/g, m;
    while ((m = re.exec(html)) !== null) {
        var tid = m[1], name = clean(m[2]);
        if (seen[tid] || !name || name.length > 10) continue;
        seen[tid] = 1;
        classes.push({ type_id: tid, type_name: name });
    }
    if (!classes.length) {
        classes = [
            { type_id: "1", type_name: "电影" },
            { type_id: "2", type_name: "剧集" },
            { type_id: "3", type_name: "综艺" },
            { type_id: "4", type_name: "动漫" },
            { type_id: "5", type_name: "短剧" },
            { type_id: "6", type_name: "纪录片" }
        ];
    }
    var result = { class: classes };
    if (filter) result.filters = parseFiltersAll();
    return JSON.stringify(result);
}

function homeVod() {
    return JSON.stringify({ list: parseCards(getPage("/")) });
}

function normExtend(x) {
    if (x == null) return {};
    if (typeof x === "string") {
        try { x = JSON.parse(x); } catch (ex) { return {}; }
    }
    return (x && typeof x === "object") ? x : {};
}

function normalizePage(pg) {
    var s = String(pg == null ? "1" : pg).trim();
    return /^[1-9]\d*$/.test(s) ? s : "1";
}

function buildCategoryUrl(tid, pg, extend) {
    var e = normExtend(extend);
    var t = /^\d+$/.test(String(tid || "")) ? String(tid) : "1";
    var sub = e.sub != null ? String(e.sub).trim() : "";
    if (/^\d+$/.test(sub) && parseInt(sub, 10) >= 7) t = sub;
    var url = "/vodshow/" + t;
    var area = e.area != null ? clean(String(e.area)) : "";
    if (area && area.indexOf("全部") < 0) url += "/area/" + encodeURIComponent(area);
    var year = e.year != null ? String(e.year).trim() : "";
    if (/^(19|20)\d{2}$/.test(year)) url += "/year/" + year;
    if (pg && pg !== "1") url += "/page/" + pg;
    return url + ".html";
}

function category(tid, pg, filter, extend) {
    // 兼容三参调用：category(tid, pg, extend)
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    pg = normalizePage(pg);
    var e = normExtend(extend);
    var t = /^\d+$/.test(String(tid || "")) ? String(tid) : "1";
    var candidates = [];
    function add(u) { if (candidates.indexOf(u) < 0) candidates.push(u); }
    add(buildCategoryUrl(t, pg, e));
    if (pg !== "1") add(buildCategoryUrl(t, "1", e));
    add("/vodshow/" + t + (pg !== "1" ? "/page/" + pg : "") + ".html");
    add("/vodshow/" + t + ".html");
    add("/vodshow/1.html");
    var html = "", finalUrl = "", list = [];
    for (var i = 0; i < candidates.length; i++) {
        var body = getPage(candidates[i]);
        var cards = parseCards(body);
        if (cards.length) { html = body; finalUrl = candidates[i]; list = cards; break; }
        if (!html) { html = body; finalUrl = candidates[i]; }
    }
    var pagecount = 1, mp = html.match(/当前第\s*\d+\s*\/\s*(\d+)\s*页/);
    if (mp) pagecount = parseInt(mp[1], 10) || 1;
    try {
        console.log("[haopianwang] category tid=" + tid + " pg=" + pg +
                    " ext=" + JSON.stringify(e) + " url=" + finalUrl + " list=" + list.length);
    } catch (ex) {}
    return JSON.stringify({
        list: list,
        page: pg,
        pagecount: pagecount,
        limit: list.length || 36,
        total: pagecount * (list.length || 36)
    });
}

function detail(id) {
    var html = getPage("/voddetail/" + id + ".html");
    var v = { vod_id: String(id) };
    var mt = html.match(/<h1 class="hp-detail-title">([\s\S]*?)<\/h1>/);
    if (mt) v.vod_name = clean(mt[1]);
    var mp = html.match(/<div class="hp-detail-poster">[\s\S]*?data-fallback="([^"]+)"/);
    if (mp) v.vod_pic = mp[1];
    else {
        var mp2 = html.match(/<div class="hp-detail-poster">[\s\S]*?<img[^>]*src="([^"]+)"/);
        if (mp2) v.vod_pic = /^https?:\/\//i.test(mp2[1]) ? mp2[1] : SITE_HOST + mp2[1];
    }
    var tagsBlock = html.match(/<div class="hp-detail-tags">([\s\S]*?)<\/div>/);
    if (tagsBlock) {
        var tags = [], re = /<[^>]*class="hp-detail-tag"[^>]*>([\s\S]*?)<\/[^>]+>/g, m;
        while ((m = re.exec(tagsBlock[1])) !== null) tags.push(clean(m[1]));
        if (tags.length >= 1) v.vod_year = tags[0];
        if (tags.length >= 2) v.vod_area = tags[1];
        if (tags.length >= 3) v.vod_type = tags[2];
        if (tags.length >= 4) v.vod_remarks = tags[3];
    }
    var li = html.indexOf('<div class="hp-detail-lines">');
    var le = html.indexOf('<div class="hp-detail-actions">', li);
    var lineSrc = li >= 0 ? html.substring(li, le > li ? le : li + 2000) : "";
    var md = lineSrc.match(/导演：<\/strong><span[^>]*>([\s\S]*?)<\/span>/);
    var ma = lineSrc.match(/主演：<\/strong><span[^>]*>([\s\S]*?)<\/span>/);
    if (md) v.vod_director = clean(md[1]);
    if (ma) v.vod_actor = clean(ma[1]);
    var mtype = lineSrc.match(/类型：<\/strong>([\s\S]*?)<\/div>/);
    if (mtype && !v.vod_type) v.vod_type = clean(mtype[1]);
    var ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    if (ld) {
        try {
            var j = JSON.parse(ld[1]);
            var graph = j["@graph"] || [];
            for (var gi = 0; gi < graph.length; gi++) {
                if (graph[gi].description) { v.vod_content = clean(graph[gi].description); break; }
            }
        } catch (ex) {}
    }
    if (!v.vod_content) {
        var desc = html.match(/<meta name="description" content="([^"]*)"/);
        if (desc) v.vod_content = clean(desc[1]);
    }
    var froms = [], urls = [];
    var tabRe = /<button type="button" class="hp-source-tab[^"]*"[^>]*>([\s\S]*?)<\/button>/g;
    var tb;
    while ((tb = tabRe.exec(html)) !== null) {
        var nm = tb[1].replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<span class="hp-source-count">[\s\S]*?<\/span>/g, "");
        nm = clean(nm);
        if (nm) froms.push(nm);
    }
    if (!froms.length) froms.push("默认");
    var segs = html.split('<div class="hp-ep-group');
    for (var si = 1; si < segs.length; si++) {
        var seg = segs[si].split('<div class="hp-ep-group')[0];
        var msid = seg.match(/data-sid="(\d+)"/);
        if (!msid) continue;
        var sid = msid[1];
        var mvid = seg.match(/data-vod-id="(\d+)"/);
        var vid = mvid ? mvid[1] : String(id);
        var eps = [], re = /<a class="hp-ep-btn" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, m;
        while ((m = re.exec(seg)) !== null) eps.push(clean(m[2]) + "$" + m[1]);
        if (!eps.length) {
            var mlazy = seg.match(/<script[^>]*hp-ep-lazy-data[^>]*>([\s\S]*?)<\/script>/);
            if (mlazy) {
                try {
                    var arr = JSON.parse(mlazy[1]);
                    for (var ai = 0; ai < arr.length; ai++) {
                        eps.push(clean(arr[ai].t) + "$/vodplay/" + vid + "-" + sid + "-" + arr[ai].n + ".html");
                    }
                } catch (ex) {}
            }
        }
        if (eps.length) urls.push(eps.join("#"));
    }
    if (!urls.length) {
        var any = [], re2 = /<a class="hp-ep-btn" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, m2;
        while ((m2 = re2.exec(html)) !== null) any.push(clean(m2[2]) + "$" + m2[1]);
        if (any.length) urls.push(any.join("#"));
    }
    while (froms.length < urls.length) froms.push("线路" + (froms.length + 1));
    v.vod_play_from = froms.slice(0, urls.length || 1).join("$$$");
    v.vod_play_url = urls.length ? urls.join("$$$") : "";
    return JSON.stringify({ list: [v] });
}

function absUrl(u) {
    u = String(u || "").replace(/\\u0026/g, "&");
    if (!u) return "";
    if (/^https?:\/\//i.test(u)) return u;
    if (u.charAt(0) === "/") return SITE_HOST + u;
    return "";
}

function usableM3U8(u) {
    var body = httpGet(u, SITE_HOST + "/");
    if (body.indexOf("#EXTM3U") < 0) return false;
    return /https?:\/\/[^\s"'<>]+?\.ts/i.test(body);
}

function play(flag, id, flags) {
    var m = String(id || "").match(/(\d+)-(\d+)-(\d+)/);
    if (!m) return JSON.stringify({ parse: 0, url: absUrl(id), header: { "User-Agent": UA } });
    var episode = m[1] + "-" + m[2] + "-" + m[3];
    var frame = httpGet(SITE_HOST + "/Player/ec?episode=" + episode, SITE_HOST + "/vodplay/" + episode + ".html");
    var cfg = frame.match(/window\.HP_PLAYER_CONFIG\s*=\s*(\{[\s\S]*?\});/);
    if (cfg) {
        try {
            var j = JSON.parse(cfg[1]);
            var cand = [], seen = {}, all = [j.url].concat(j.backupUrls || []);
            for (var i = 0; i < all.length && cand.length < 6; i++) {
                var u = absUrl(all[i]);
                if (u && !seen[u]) { seen[u] = 1; cand.push(u); }
            }
            for (var ci = 0; ci < cand.length; ci++) {
                if (usableM3U8(cand[ci])) {
                    return JSON.stringify({
                        parse: 0,
                        url: cand[ci],
                        header: { "User-Agent": UA, "Referer": SITE_HOST + "/" }
                    });
                }
            }
            if (cand.length) {
                return JSON.stringify({
                    parse: 0,
                    url: cand[0],
                    header: { "User-Agent": UA, "Referer": SITE_HOST + "/" }
                });
            }
        } catch (ex) {}
    }
    return JSON.stringify({ parse: 0, url: "", header: { "User-Agent": UA }, msg: "未取到播放地址" });
}

function search(wd, quick, pg) {
    var url = "/vodsearch.html?wd=" + encodeURIComponent(String(wd || ""));
    if (pg && String(pg) !== "1") url += "&page=" + pg;
    var html = getPage(url);
    var pagecount = 1, mp = html.match(/当前第\s*\d+\s*\/\s*(\d+)\s*页/);
    if (mp) pagecount = parseInt(mp[1], 10) || 1;
    return JSON.stringify({
        list: parseCards(html),
        page: String(pg || "1"),
        pagecount: pagecount
    });
}

export function __jsEvalReturn() {
    return { init: init, home: home, homeVod: homeVod, category: category,
             detail: detail, play: play, search: search };
}
