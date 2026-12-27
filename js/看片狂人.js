/**
 * 看片狂人 (https://kpkuang.fun) —— TVBox / FongMi JS 爬虫
 *
 * 契约：export function __jsEvalReturn() 返回
 * {init, home, homeVod, category, detail, play, search}；同步 HTTP 用全局 req。
 *
 * 站点要点：
 * - 分类页 /vodtype/{tid}/ 免 CF 挑战（/vodshow/ 与 /vodsearch.html 被 CF 403），一次返回约 160 条，
 *   卡片内嵌 data-video-card JSON（含名称、年份、地区、状态、海报列表）。
 * - 搜索走独立 JSONP 服务 https://kpdata.flixfiend.top/esearch/index?kw=&callback=&ts=，
 *   data.js 为 base64 编码的 JSON 数组（纯 JS 解码，不依赖 atob）。
 * - 详情 /voddetail/{id}.html 列出 20+ 线路；/vodplay/{vid}-{sid}-{nid}.html?embed=1
 *   内嵌 al-playback-config JSON，engine=hls 时 url 为明文 m3u8（优先排前，parse=0）。
 *
 * 配置示例：
 * {
 *   "key": "kpkuang", "name": "看片狂人", "type": 3,
 *   "api": "https://fastly.jsdelivr.net/gh/wsc7758/suoye@main/js/看片狂人.js",
 *   "searchable": 1, "quickSearch": 1, "filterable": 0, "changeable": 1,
 *   "ext": {"site": "https://kpkuang.fun"}, "timeout": 12, "playerType": 1
 * }
 */
var SITE_HOST = "https://kpkuang.fun";
var KPDATA = "https://kpdata.flixfiend.top";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var HLS_SIDS = [10, 7, 12, 13, 14, 17, 18, 19, 20, 15, 16, 11, 9, 8, 6, 5, 4, 3];
var TYPE_NAMES = { "10": "电影", "13": "连续剧", "4": "动漫", "3": "综艺", "37": "短剧" };

function init(cfg) {
    SITE_HOST = "https://kpkuang.fun";
    KPDATA = "https://kpdata.flixfiend.top";
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        if (e && e.ext) {
            var ext = typeof e.ext === "string" ? (function () { try { return JSON.parse(e.ext); } catch (x) { return {}; } })() : e.ext;
            if (ext && ext.site) {
                var s = String(ext.site).split(",")[0].replace(/\/+$/, "");
                if (s) SITE_HOST = s;
            }
            if (ext && ext.kpdata) KPDATA = String(ext.kpdata).replace(/\/+$/, "");
        }
    } catch (ex) {}
}

function httpGet(url, referer) {
    try {
        var resp = req(url, {
            async: false,
            timeout: 15000,
            headers: { "User-Agent": UA, "Referer": referer || (SITE_HOST + "/") }
        });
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
    return httpGet(/^https?:\/\//i.test(path) ? path : SITE_HOST + path);
}

function clean(s) {
    return String(s == null ? "" : s).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
}

function unesc(s) {
    return String(s == null ? "" : s)
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&#x([0-9a-fA-F]+);/g, function (a, h) { return String.fromCharCode(parseInt(h, 16)); })
        .replace(/&#(\d+);/g, function (a, d) { return String.fromCharCode(parseInt(d, 10)); });
}

function absUrl(u) {
    u = String(u || "").replace(/\\\//g, "/").trim();
    if (!u) return "";
    if (/^https?:\/\//i.test(u)) return u;
    if (u.charAt(0) === "/") return SITE_HOST + u;
    return "";
}

function bestPic(images, fallback) {
    var arr = images || [];
    for (var i = 0; i < arr.length; i++) {
        var u = absUrl(arr[i]);
        if (/^https?:\/\//i.test(u) && u.indexOf("placeholder") < 0) return u;
    }
    return fallback || "";
}

function parseCards(html) {
    var out = [], seen = {};
    var re = /data-video-card="([^"]+)"/g, m;
    while ((m = re.exec(html)) !== null) {
        var d;
        try { d = JSON.parse(unesc(m[1])); } catch (ex) { continue; }
        var mu = String(d.url || "").match(/\/voddetail\/(\d+)/);
        if (!mu || seen[mu[1]]) continue;
        seen[mu[1]] = 1;
        var pic = bestPic(d.images, "");
        if (!pic && d.images && d.images.length) pic = absUrl(d.images[0]);
        var v = {
            vod_id: mu[1],
            vod_name: clean(d.name),
            vod_pic: pic,
            vod_year: clean(d.year),
            vod_area: clean(d.area)
        };
        var rm = clean(d.status);
        if (rm) v.vod_remarks = rm;
        out.push(v);
    }
    // 旧模板 /voddetail/{id}/ 回退
    if (!out.length) {
        var re2 = /href="\/voddetail\/(\d+)\/?[^"]*"[^>]*>[\s\S]{0,600}?<\/a>/g, m2;
        while ((m2 = re2.exec(html)) !== null) {
            if (seen[m2[1]]) continue;
            seen[m2[1]] = 1;
            var seg = m2[0];
            var pi = seg.match(/(?:data-original|src|data-src)="([^"]+)"/);
            var ti = seg.match(/cinema_title">([^<]+)</);
            var v2 = {
                vod_id: m2[1],
                vod_name: clean(ti ? ti[1] : ""),
                vod_pic: pi ? absUrl(unesc(pi[1])) : ""
            };
            if (v2.vod_name) out.push(v2);
        }
    }
    return out;
}

function home(filter) {
    var html = getPage("/");
    var cls = [], seenType = {};
    var re = /<li><a href="\/vodtype\/(\d+)\/"[^>]*>([^<]+)<\/a><\/li>/g, m;
    while ((m = re.exec(html)) !== null) {
        if (seenType[m[1]]) continue;
        seenType[m[1]] = 1;
        cls.push({ type_id: m[1], type_name: clean(m[2]) });
    }
    if (!cls.length) {
        cls = [
            { type_id: "1", type_name: "电影" },
            { type_id: "2", type_name: "连续剧" },
            { type_id: "4", type_name: "动漫" },
            { type_id: "3", type_name: "综艺" },
            { type_id: "37", type_name: "短剧" }
        ];
    }
    // 筛选链接 /vodshow/ 被 CF 拦截，固定关闭筛选组；首页单次请求直接带影片列表
    return JSON.stringify({ class: cls, filters: {}, list: parseCards(html) });
}

function homeVod() {
    return JSON.stringify({ list: parseCards(getPage("/")) });
}

function category(tid, pg, filter, extend) {
    tid = String(tid == null ? "1" : tid).replace(/[^0-9]/g, "") || "1";
    var page = parseInt(pg, 10);
    if (!isFinite(page) || page < 1) page = 1;
    var list = page === 1 ? parseCards(getPage("/vodtype/" + tid + "/")) : [];
    return JSON.stringify({
        list: list,
        page: page,
        pagecount: 1,
        limit: list.length,
        total: list.length
    });
}

function utf8Decode(bin) {
    var out = "", i = 0;
    while (i < bin.length) {
        var c = bin.charCodeAt(i);
        if (c < 0x80) { out += String.fromCharCode(c); i++; }
        else if (c >= 0xC0 && c < 0xE0) {
            out += String.fromCharCode(((c & 0x1F) << 6) | (bin.charCodeAt(i + 1) & 0x3F));
            i += 2;
        } else if (c >= 0xE0 && c < 0xF0) {
            out += String.fromCharCode(((c & 0x0F) << 12) | ((bin.charCodeAt(i + 1) & 0x3F) << 6) | (bin.charCodeAt(i + 2) & 0x3F));
            i += 3;
        } else {
            var cp = ((c & 0x07) << 18) | ((bin.charCodeAt(i + 1) & 0x3F) << 12) |
                     ((bin.charCodeAt(i + 2) & 0x3F) << 6) | (bin.charCodeAt(i + 3) & 0x3F);
            cp -= 0x10000;
            out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
            i += 4;
        }
    }
    return out;
}

function b64decode(s) {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var out = [];
    s = String(s || "").replace(/[\r\n=\s]/g, "");
    for (var i = 0; i < s.length; i += 4) {
        var c1 = chars.indexOf(s.charAt(i));
        var c2 = i + 1 < s.length ? chars.indexOf(s.charAt(i + 1)) : -1;
        // 注意：chars.indexOf("") === 0，末尾不足 4 字符时必须先判越界，否则多出 \0 导致 JSON.parse 失败
        var c3 = i + 2 < s.length ? chars.indexOf(s.charAt(i + 2)) : -1;
        var c4 = i + 3 < s.length ? chars.indexOf(s.charAt(i + 3)) : -1;
        if (c1 < 0 || c2 < 0) break;
        var n = (c1 << 18) | (c2 << 12) | (c3 < 0 ? 0 : c3 << 6) | (c4 < 0 ? 0 : c4);
        out.push(String.fromCharCode((n >> 16) & 255));
        if (c3 >= 0) out.push(String.fromCharCode((n >> 8) & 255));
        if (c4 >= 0) out.push(String.fromCharCode(n & 255));
    }
    return utf8Decode(out.join(""));
}

function detail(id) {
    var vid = String(id || "");
    if (vid.charAt(0) === "[") {
        try { vid = String(JSON.parse(vid)[0] || ""); } catch (ex) { vid = vid.replace(/[\[\]"]/g, ""); }
    }
    vid = vid.replace(/^.*\/voddetail\//, "").replace(/\.html.*$/, "").replace(/[^0-9]/g, "");
    var html = getPage("/voddetail/" + vid + ".html");
    var v = { vod_id: vid };
    var mt = html.match(/<h1[^>]*id="al-video-title"[^>]*>([\s\S]*?)<\/h1>/);
    if (mt) v.vod_name = clean(mt[1]);
    var mp = html.match(/<img[^>]*class="al-poster"[^>]*src="([^"]+)"/);
    if (!mp) mp = html.match(/<img[^>]*src="([^"]+)"[^>]*class="al-poster"/);
    if (mp) v.vod_pic = absUrl(unesc(mp[1]));
    if (!v.vod_pic) {
        var ms = html.match(/data-image-sources="([^"]+)"/);
        if (ms) v.vod_pic = bestPic((function () { try { return JSON.parse(unesc(ms[1])); } catch (e) { return []; } })(), "");
    }
    var facts = html.match(/<div class="al-detail-facts">([\s\S]*?)<\/div>/);
    if (facts) {
        var spans = facts[1].match(/<span[^>]*>([\s\S]*?)<\/span>/g) || [];
        var vals = [];
        for (var si = 0; si < spans.length; si++) {
            var t = clean(spans[si].replace(/<[^>]+>/g, ""));
            if (t && vals.indexOf(t) < 0) vals.push(t);
        }
        if (vals.length > 0) v.vod_year = vals[0];
        if (vals.length > 1) v.vod_area = vals[1];
        if (vals.length > 2) v.vod_type = vals[2];
        if (vals.length > 4) v.vod_remarks = vals[4];
    }
    var plot = html.match(/<p class="al-hero-plot">([\s\S]*?)<\/p>/);
    if (plot) v.vod_content = clean(plot[1]);
    if (!v.vod_content) {
        var md = html.match(/<meta name="description" content="([^"]*)"/);
        if (md) v.vod_content = clean(unesc(md[1]));
    }
    var ma = html.match(/<span title="[^"]*">([^<]*)<\/span>\s*<\/div><div><span title="[^"]*">([^<]*)<\/span>/);
    if (ma) { if (!v.vod_actor) v.vod_actor = clean(ma[2]); }

    var groups = html.split('<div class="al-episode-line"');
    var entries = [];
    for (var gi = 1; gi < groups.length; gi++) {
        var seg = groups[gi].split('<div class="al-episode-line"')[0];
        var ml = seg.match(/data-label="([^"]+)"/);
        var mp2 = seg.match(/data-provider="([^"]+)"/);
        var label = ml ? clean(unesc(ml[1])) : ("线路" + gi);
        var provider = mp2 ? mp2[1] : "";
        var eps = [], re = /<a class="al-episode" href="\/vodplay\/(\d+)-(\d+)-(\d+)\.html"[^>]*>([\s\S]*?)<\/a>/g, m;
        while ((m = re.exec(seg)) !== null) {
            var nm = clean(m[4]) || ("第" + m[3] + "集");
            eps.push(nm + "$" + m[1] + "-" + m[2] + "-" + m[3]);
        }
        if (!eps.length) continue;
        var hlsPriority = /m3u8/i.test(provider) ? 0 : 1;
        entries.push({ label: label.replace(/[$#]/g, ""), eps: eps, priority: hlsPriority, order: gi });
    }
    entries.sort(function (a, b) {
        if (a.priority !== b.priority) return a.priority - b.priority;
        return a.order - b.order;
    });
    var froms = [], urls = [];
    for (var ei = 0; ei < entries.length; ei++) {
        froms.push(entries[ei].label);
        urls.push(entries[ei].eps.join("#"));
    }
    v.vod_play_from = froms.join("$$$");
    v.vod_play_url = urls.join("$$$");
    return JSON.stringify({ list: [v] });
}

function parsePlayConfig(html) {
    var m = html.match(/<script id="al-playback-config" type="application\/json">([\s\S]*?)<\/script>/);
    if (!m) return null;
    try { return JSON.parse(m[1].replace(/\\\//g, "/")); } catch (ex) { return null; }
}

function play(flag, id, flags) {
    var m = String(id || "").match(/(\d+)-(\d+)-(\d+)/);
    if (!m) return JSON.stringify({ parse: 0, url: "", msg: "无效的选集 ID" });
    var vid = m[1], sid = parseInt(m[2], 10), nid = m[3];
    var candidates = [sid];
    for (var i = 0; i < HLS_SIDS.length; i++) {
        if (HLS_SIDS[i] !== sid) candidates.push(HLS_SIDS[i]);
    }
    var tried = [], firstHls = "";
    for (var ci = 0; ci < candidates.length; ci++) {
        var path = "/vodplay/" + vid + "-" + candidates[ci] + "-" + nid + ".html?embed=1";
        var cfg = parsePlayConfig(getPage(path));
        if (!cfg) continue;
        if (cfg.engine === "hls" && cfg.url) {
            var url = absUrl(cfg.url);
            if (!url) continue;
            if (!firstHls) firstHls = url;
            // 优先返回含 .ts 分片的子 m3u8；master playlist 尝试展开首个清晰度子单
            var body = httpGet(url, SITE_HOST + path);
            if (body.indexOf("#EXTM3U") >= 0 && /\.ts(?:\?|\s|$)/i.test(body)) {
                return JSON.stringify({ parse: 0, url: url, header: { "User-Agent": UA, "Referer": SITE_HOST + "/" } });
            }
            var sub = body.match(/^([^\s#]+\.m3u8[^\s]*)$/m);
            if (sub) {
                var origin = url.match(/^https?:\/\/[^/]+/);
                var subUrl = /^https?:\/\//i.test(sub[1]) ? sub[1] :
                    (sub[1].charAt(0) === "/" && origin ? origin[0] + sub[1] : url.replace(/[^/]*$/, "") + sub[1]);
                var subBody = httpGet(subUrl, SITE_HOST + path);
                if (subBody.indexOf("#EXTM3U") >= 0 && /\.ts(?:\?|\s|$)/i.test(subBody)) {
                    return JSON.stringify({ parse: 0, url: subUrl, header: { "User-Agent": UA, "Referer": SITE_HOST + "/" } });
                }
            }
        }
        if (tried.length < 2) tried.push(candidates[ci]);
    }
    if (firstHls) return JSON.stringify({ parse: 0, url: firstHls, header: { "User-Agent": UA, "Referer": SITE_HOST + "/" } });
    return JSON.stringify({ parse: 0, url: "", msg: "未找到可用 m3u8 线路 (sid=" + tried.join(",") + ")" });
}

function search(wd, quick, pg) {
    var kw = clean(wd);
    if (!kw) return JSON.stringify({ list: [], page: "1" });
    var ts = new Date().getTime();
    var url = KPDATA + "/esearch/index?kw=" + encodeURIComponent(kw) + "&callback=kpSearch&ts=" + ts;
    var body = httpGet(url, SITE_HOST + "/");
    var m = body.match(/kpSearch\s*\(([\s\S]*)\)\s*;?\s*$/);
    if (!m) return JSON.stringify({ list: [], page: "1" });
    var data;
    try { data = JSON.parse(m[1]); } catch (ex) { return JSON.stringify({ list: [], page: "1" }); }
    if (!data || Number(data.code) !== 1 || !data.js) return JSON.stringify({ list: [], page: "1" });
    var rows;
    try { rows = JSON.parse(b64decode(data.js)); } catch (ex) { return JSON.stringify({ list: [], page: "1" }); }
    var list = [], seen = {};
    for (var i = 0; i < rows.length; i++) {
        var row = rows[i], d = row && row.data ? row.data : {};
        var id = String(row && row.id ? row.id : "");
        if (!id || seen[id]) continue;
        seen[id] = 1;
        var v = {
            vod_id: id,
            vod_name: clean(d.vod_name),
            vod_pic: bestPic([d.vod_douban_cover, d.vod_imdb_poster, d.vod_pic], absUrl(d.vod_pic))
        };
        if (d.vod_year && String(d.vod_year) !== "0") v.vod_year = String(d.vod_year);
        if (d.vod_area) v.vod_area = clean(d.vod_area);
        if (TYPE_NAMES[String(d.type_id)]) v.vod_type = TYPE_NAMES[String(d.type_id)];
        if (d.aka) v.vod_remarks = clean(d.aka);
        list.push(v);
    }
    return JSON.stringify({ list: list, page: "1" });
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
