/**
 * 追剧兔影视 (https://zhuijutu.cc/) —— csp_ / drpy2 QuickJS 生态
 *
 * Spring Boot + Thymeleaf SSR 站，nginx 仅校验浏览器 UA（默认 curl UA 会 403）：
 *   /                                   首页区块卡片（精选推荐等）
 *   /filter?channel=N&type=&area=&year=&sort=hot&page=P
 *                                       分类/筛选（channel 1电视剧 2电影 3动漫 4综艺 5短剧，12 条/页）
 *   /detail/{id}.html                   详情 + JSON-LD（评分/简介/年份）+ source-tabs/source-panel 线路选集
 *   /vodplay/{id}-{playFrom}-{index}.html  播放页（服务端不预解析地址）
 *   GET /api/play-url?vodId=&playFrom=&index=
 *                                       返回 {"code":200,"mode":"native","url":"...m3u8","headers":{...}}
 *                                       该接口有短时频率限制，需尽量少调用；播放地址带 auth_key 须现取现用
 *   /search?keyword={encodeURIComponent(key)}  搜索（.search-item 横向卡片）
 * 纯 ES5 语法（无 BigInt / crypto.subtle / TextEncoder），兼容 TVBox QuickJS。
 * 验证命令：python tvbox_skill.py test zhuijutu
 */
var SITE_HOST = "https://zhuijutu.cc";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

var CLASSES = [
    ["1", "电视剧"],
    ["2", "电影"],
    ["3", "动漫"],
    ["4", "综艺"],
    ["5", "短剧"]
];

var FILTERS = {
    "1": [
        { "key": "type", "name": "类型", "value": [
            { "n": "全部", "v": "" }, { "n": "剧情", "v": "7" }, { "n": "古装", "v": "9" },
            { "n": "战争", "v": "10" }, { "n": "谍战", "v": "11" }, { "n": "爱情", "v": "12" },
            { "n": "悬疑", "v": "14" }, { "n": "家庭", "v": "15" }, { "n": "喜剧", "v": "17" },
            { "n": "都市", "v": "18" }, { "n": "武侠", "v": "19" }, { "n": "穿越", "v": "24" },
            { "n": "奇幻", "v": "25" }, { "n": "历史", "v": "26" }, { "n": "科幻", "v": "28" },
            { "n": "犯罪", "v": "34" }, { "n": "动作", "v": "40" }
        ]},
        { "key": "area", "name": "地区", "value": [
            { "n": "全部", "v": "" }, { "n": "大陆", "v": "大陆" }, { "n": "韩国", "v": "韩国" },
            { "n": "日本", "v": "日本" }, { "n": "美国", "v": "美国" }, { "n": "泰国", "v": "泰国" }
        ]},
        { "key": "year", "name": "年份", "value": yearValues() }
    ]
};
// 五个频道共用同一组类型/地区/年份筛选，避免 home 额外请求 5 次触发 429
FILTERS["2"] = FILTERS["1"];
FILTERS["3"] = FILTERS["1"];
FILTERS["4"] = FILTERS["1"];
FILTERS["5"] = FILTERS["1"];

function yearValues() {
    var a = [{ "n": "全部", "v": "" }];
    for (var y = 2026; y >= 2018; y--) a.push({ "n": String(y), "v": String(y) });
    a.push({ "n": "其他", "v": "-1" });
    return a;
}

var HOME_HTML = "";
var HOME_LIST = "";
var LAST_DIAG = "";

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var m = String(ext.site).match(/^(https?:\/\/[^/]+)/i);
            if (m) SITE_HOST = m[1].replace(/\/$/, "");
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

function enc(s) {
    try { return encodeURIComponent(str(s)); } catch (ex) { return str(s); }
}

function absUrl(u) {
    var s = clean(u);
    if (!s) return "";
    if (/^https?:\/\//i.test(s)) return s;
    if (s.indexOf("//") === 0) return "https:" + s;
    return SITE_HOST + (s.charAt(0) === "/" ? "" : "/") + s;
}

function httpGet(path, referer, timeout) {
    try {
        var url = /^https?:\/\//i.test(path) ? path : SITE_HOST + path;
        var headers = {
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9",
            "Referer": referer || (SITE_HOST + "/")
        };
        var resp = req(url, { async: false, timeout: timeout || 12000, headers: headers });
        var text = typeof resp === "string" ? resp
            : (resp && typeof resp === "object" ? String(resp.content || resp.body || resp.data || "") : String(resp == null ? "" : resp));
        LAST_DIAG = "len=" + text.length + " head=" + text.substring(0, 120).replace(/[\r\n<>]/g, " ");
        return text;
    } catch (ex) {
        LAST_DIAG = "req exception: " + String(ex);
        return "";
    }
}

function jsonGet(path, referer) {
    var body = httpGet(path, referer, 12000);
    try { return JSON.parse(body); } catch (ex) { return {}; }
}

function jq(s, key) {
    try {
        var m = new RegExp('"' + key + '"\\s*:\\s*("(?:\\\\.|[^"\\\\])*"|\\d+(?:\\.\\d+)?|true|false|null)').exec(s);
        if (!m) return "";
        var v = m[1];
        if (v.charAt(0) === '"') {
            try { return JSON.parse(v); } catch (ex) { return v.substring(1, v.length - 1); }
        }
        return v;
    } catch (ex) { return ""; }
}

/* ---------------- 列表卡片解析 ---------------- */

// <a href="/detail/638.html"...> <div class="vod-card"> <img src="..." ...>
// <p class="vod-title mb-0">一瓯春</p> <p class="vod-subtitle mb-0">...</p>
function parseVodCards(html) {
    var list = [];
    var re = /<a\s[^>]*href=["']\/detail\/(\d+)\.html["'][^>]*>([\s\S]*?)<\/a>/gi;
    var m, seen = {};
    while ((m = re.exec(html)) !== null) {
        var block = m[2];
        var id = m[1];
        if (seen[id]) continue;
        var title = clean((block.match(/class=["'][^"']*vod-title[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) || [])[1]);
        if (!title) continue;
        seen[id] = 1;
        var pic = clean((block.match(/<img\s+src=["']([^"']+)["']/i) || [])[1]);
        var sub = clean((block.match(/class=["'][^"']*vod-subtitle[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) || [])[1]);
        var badge = clean((block.match(/class=["'][^"']*vod-badge[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) || [])[1]);
        var vod = { "vod_id": id, "vod_name": title, "vod_pic": absUrl(pic) };
        if (sub) {
            if (/^\d+(\.\d+)?$/.test(sub)) vod.vod_score = sub;
            else vod.vod_remarks = badge || sub.substring(0, 60);
        } else if (badge) {
            vod.vod_remarks = badge;
        }
        // 可选评分角标（如 vod-badge-score）
        var score = clean((block.match(/vod-badge-score[^>]*>([\s\S]*?)<\/span>/i) || [])[1]);
        if (score && /^\d+(\.\d+)?$/.test(score)) vod.vod_score = score;
        list.push(vod);
    }
    return list;
}

function limitList(list, n) {
    if (list.length <= n) return list;
    return list.slice(0, n);
}

function maxPage(html) {
    var mx = 1;
    var re = /data-page="(\d+)"|page=(\d+)/g;
    var m;
    while ((m = re.exec(html)) !== null) {
        var p = parseInt(m[1] || m[2] || "1", 10);
        if (p > mx && p < 100000) mx = p;
    }
    return mx;
}

/* ---------------- 7 个接口 ---------------- */

function diagCard() {
    return [{ "vod_id": "0", "vod_name": "首页抓取诊断", "vod_pic": "",
        "vod_remarks": LAST_DIAG || "无响应" }];
}

function loadHomeList() {
    var html = httpGet("/", "", 10000);
    var list = parseVodCards(html);
    if (!list.length) {
        // 首页区块模板变动或被拦时，退回频道 1 的 SSR 卡片列表
        html = httpGet("/filter?channel=1&sort=hot&page=1", "", 12000);
        list = parseVodCards(html);
    }
    HOME_HTML = html;
    var cards = list.length ? limitList(list, 30) : diagCard();
    HOME_LIST = JSON.stringify(cards);
    return cards;
}

function home(filter) {
    var cls = [];
    for (var i = 0; i < CLASSES.length; i++) {
        cls.push({ "type_id": CLASSES[i][0], "type_name": CLASSES[i][1] });
    }
    return JSON.stringify({ "class": cls, "filters": FILTERS, "list": HOME_LIST ? JSON.parse(HOME_LIST) : loadHomeList() });
}

function homeVod() {
    if (!HOME_LIST) {
        var list = (HOME_HTML && parseVodCards(HOME_HTML)) || [];
        HOME_LIST = JSON.stringify(limitList(list, 30));
        if (!list.length) HOME_LIST = JSON.stringify(loadHomeList());
    }
    return "{\"list\":" + (HOME_LIST || "[]") + "}";
}

function extendObj(extend) {
    if (!extend) return {};
    if (typeof extend === "object") return extend;
    try {
        var o = JSON.parse(str(extend));
        return (o && typeof o === "object") ? o : {};
    } catch (ex) { return {}; }
}

function category(tid, pg, filter, extend) {
    // 兼容三参调用 category(tid, '1', {}) 与字符串型 extend
    if (filter && typeof filter === "object" && extend === undefined) extend = filter;
    var ex = extendObj(extend);
    var id = str(ex.sub || ex.channel || tid || "1");
    if (!/^\d+$/.test(id)) id = "1";
    var p = parseInt(str(pg), 10);
    if (!p || p < 1) p = 1;
    var t = str(ex.type || "").replace(/[^\d]/g, "");
    var a = str(ex.area || "").replace(/[&?=]/g, "");
    var y = str(ex.year || "").replace(/[^\d-]/g, "");
    var sort = str(ex.sort || "hot");
    if (["hot", "time", "score"].indexOf(sort) < 0) sort = "hot";
    var path = "/filter?channel=" + enc(id)
        + "&type=" + enc(t) + "&area=" + enc(a) + "&year=" + enc(y)
        + "&sort=" + enc(sort) + "&page=" + p;
    var html = httpGet(path, "", 12000);
    var list = limitList(parseVodCards(html), 30);
    var pc = maxPage(html);
    return JSON.stringify({ "list": list, "pagecount": pc, "page": p, "limit": 12, "total": pc * 12 });
}

function detail(ids) {
    // 真机 csp_/drpy2 传入的 ids 可能是数组也可能是单个字符串；直接 ids[0] 会把 "702" 截成 "7"
    var raw = str(Array.isArray(ids) ? ids[0] : ids);
    var dm = raw.match(/\/detail\/(\d+)\.html/i);
    var id = dm ? dm[1] : raw.replace(/[^\d]/g, "");
    if (!id) return JSON.stringify({ "list": [] });
    var html = httpGet("/detail/" + id + ".html", "", 12000);
    if (!html) return JSON.stringify({ "list": [] });
    var title = clean((html.match(/<h1\s+class="detail-title"[^>]*>([\s\S]*?)<\/h1>/) || [])[1]);
    var pic = absUrl((html.match(/<div\s+class="detail-poster-wrapper"[^>]*>\s*<img\s+src="([^"]+)"/i) || [])[1]);
    var ld = "";
    var ldm = html.match(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i);
    if (ldm) ld = ldm[1];
    var desc = clean(jq(ld, "description"));
    var score = jq(ld, "ratingValue");
    var year = jq(ld, "datePublished");
    var actor = jq(ld, "actor");
    var genre = jq(ld, "genre");
    var country = "";
    var cm = ld.match(/"countryOfOrigin"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]+)"/);
    if (cm) country = clean(cm[1]);

    // 线路标签与 source-panel 内选集一一对应
    var tabNames = [];
    var tre = /class="source-tab[^"]*"[^>]*data-target="source-(\d+)"[^>]*>([\s\S]*?)<\/button>/g;
    var tm;
    while ((tm = tre.exec(html)) !== null) tabNames[parseInt(tm[1], 10)] = clean(tm[2]);

    var froms = [];
    var playUrls = [];
    var panelRe = /id="source-(\d+)"[\s\S]*?(?=id="source-\d+"|<div class="detail-card|<div class="vod-section-header)/g;
    var pm;
    while ((pm = panelRe.exec(html)) !== null) {
        var idx = parseInt(pm[1], 10);
        var seg = pm[0];
        var eps = [];
        var ere = /<a\s+href="\/vodplay\/(\d+)-([A-Za-z0-9_]+)-(\d+)\.html"[^>]*>([\s\S]*?)<\/a>/g;
        var em;
        while ((em = ere.exec(seg)) !== null) {
            eps.push(clean(em[4]) + "$" + em[1] + "|" + em[2] + "|" + em[3]);
        }
        if (!eps.length) continue;
        froms.push(tabNames[idx] || ("线路" + (froms.length + 1)));
        playUrls.push(eps.join("#"));
    }

    var vod = {
        "vod_id": id,
        "vod_name": title || "未知",
        "vod_pic": pic,
        "vod_play_from": froms.join("$$$"),
        "vod_play_url": playUrls.join("$$$")
    };
    if (desc && desc !== "未知") vod.vod_des = desc;
    if (score && /^\d+(\.\d+)?$/.test(score) && score !== "0") vod.vod_score = score;
    if (year && /^\d{4}$/.test(year)) vod.vod_year = year;
    if (actor && actor !== "未知") vod.vod_actor = actor;
    var tags = [];
    if (genre) tags.push(genre);
    if (country) tags.push(country);
    if (tags.length) vod.type_name = tags.join(",");
    return JSON.stringify({ "list": [vod] });
}

function play(flag, id) {
    var p = str(id).split("|");
    var vodId = p[0] || "";
    var pf = p[1] || str(flag || "");
    var idx = p[2] || "1";
    if (!/^\d+$/.test(vodId)) return JSON.stringify({ "parse": 0, "url": "", "msg": "无效播放标识" });
    var ref = SITE_HOST + "/vodplay/" + vodId + "-" + pf + "-" + idx + ".html";
    var data = jsonGet("/api/play-url?vodId=" + enc(vodId) + "&playFrom=" + enc(pf) + "&index=" + enc(idx), ref);
    var url = clean(data && data.url);
    var headers = { "User-Agent": UA, "Referer": SITE_HOST + "/" };
    if (data && data.headers && typeof data.headers === "object") {
        for (var k in data.headers) {
            if (Object.prototype.hasOwnProperty.call(data.headers, k)) headers[k] = str(data.headers[k]);
        }
    }
    if (data && data.code === 200 && url && /^https?:\/\//i.test(url)) {
        // iframe 模式的地址是嵌套网页而非媒体流，交给播放器无法直播
        if (data.mode === "iframe" || !/\.(?:m3u8|mp4)(?:\?|#|$)/i.test(url)) {
            return JSON.stringify({ "parse": 0, "url": "", "header": headers, "msg": "该线路为 iframe 嵌套页，请切换线路" });
        }
        return JSON.stringify({ "parse": 0, "url": url, "header": headers });
    }
    return JSON.stringify({ "parse": 0, "url": "", "header": headers, "msg": (data && data.msg) || "播放地址解析失败" });
}

function search(key, quick) {
    var kw = clean(key);
    if (!kw) return JSON.stringify({ "list": [] });
    var html = httpGet("/search?keyword=" + enc(kw), "", 12000);
    var list = [];
    var re = /<div\s+class="search-item">([\s\S]*?)<\/div>\s*(?=<div\s+class="search-item"|<\/div>\s*<\/div>\s*<\/main>|$)/g;
    var m;
    while ((m = re.exec(html)) !== null) {
        var block = m[1];
        var id = (block.match(/href="\/detail\/(\d+)\.html"/) || [])[1];
        if (!id) continue;
        var title = clean((block.match(/class="search-item-title[^"]*"[^>]*>([\s\S]*?)<\/a>/) || [])[1]);
        if (!title) continue;
        var pic = absUrl((block.match(/<img\s+src="([^"]+)"/i) || [])[1]);
        var type = clean((block.match(/class="search-item-type"[^>]*>([\s\S]*?)<\/span>/) || [])[1]);
        var meta = clean((block.match(/class="search-meta-item"[\s\S]*?search-meta-label">类型：<\/span>\s*<span class="search-meta-value">([\s\S]*?)<\/span>/) || [])[1]);
        var intro = clean((block.match(/search-meta-desc[\s\S]*?search-meta-value">([\s\S]*?)<\/span>/) || [])[1]);
        var vod = { "vod_id": id, "vod_name": title, "vod_pic": pic };
        if (type) vod.type_name = type;
        var ym = meta.match(/\b(19|20)\d{2}\b/);
        if (ym) vod.vod_year = ym[0];
        if (intro) vod.vod_des = intro;
        list.push(vod);
    }
    return JSON.stringify({ "list": limitList(list, 30) });
}

export function __jsEvalReturn() {
    return {
        "init": init,
        "home": home,
        "homeVod": homeVod,
        "category": category,
        "detail": detail,
        "play": play,
        "search": search
    };
}
