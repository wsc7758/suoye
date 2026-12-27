/**
 * FongMi / Drpy CMS API 通用爬虫 v4 + ext.block 线路过滤
 * 基于 cms_spider_v4.js，仅新增详情播放线路屏蔽能力：
 *   - 读取 ext.block / ext.blockedFroms（数组或JSON字符串）
 *   - 在 detail() 返回前按线路名忽略大小写包含匹配，剔除命中的vod_play_from段及对应vod_play_url段
 * 其他行为与 v4 保持一致。
 */

var siteApi = "";
var siteHeaders = {};
var siteFilters = {};
var siteTimeout = 8000;
var siteBlock = [];

var cacheHomeData = null;
var CACHE_TTL = 60000;

var DEFAULT_UA = "Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.120 Mobile Safari/537.36";

var BAN_RE = /(博彩|棋牌|彩票|电玩|赌博|澳门|赌场|皇冠|六合彩|六和彩|时时彩|金沙|太阳城|姚记|开元|bbin|ag真人|pg电子|真人视讯|雷火|加微信|约妹|加qq|qq群|赞助|开户)/i;

function now() {
    return Date.now ? Date.now() : new Date().getTime();
}

function parseBlock(v) {
    var arr = [];
    if (!v) return arr;
    if (typeof v === "string") {
        try { v = JSON.parse(v); } catch (ex) { v = [v]; }
    }
    if (Object.prototype.toString.call(v) === "[object Array]") {
        for (var i = 0; i < v.length; i++) {
            if (v[i] == null) continue;
            var s = String(v[i]).toLowerCase();
            if (s && arr.indexOf(s) < 0) arr.push(s);
        }
    }
    return arr;
}

function init(cfg) {
    var e = cfg || {};
    if (e.ext) e = e.ext;
    if (typeof e === "string") {
        try { e = JSON.parse(e); } catch (ex) { e = { api: e }; }
    }
    siteApi = e.api || "";
    siteHeaders = e.headers || {};
    siteFilters = e.filters || {};
    siteBlock = parseBlock(e.block || e.blockedFroms);
    var t = Number(e.timeout || (cfg && cfg.timeout));
    siteTimeout = t > 0 ? t * 1000 : 8000;
    cacheHomeData = null;
}

function isBlockedLine(name) {
    if (!siteBlock.length) return false;
    var n = String(name || "").toLowerCase();
    if (!n) return false;
    for (var i = 0; i < siteBlock.length; i++) {
        if (n.indexOf(siteBlock[i]) >= 0) return true;
    }
    return false;
}

function applyBlock(v) {
    if (!v || !siteBlock.length) return v;
    var from = String(v.vod_play_from || "");
    var url = String(v.vod_play_url || "");
    if (!from) return v;
    var fromArr = from.split("$$$");
    var urlArr = url ? url.split("$$$") : [];
    var keepFrom = [], keepUrl = [];
    for (var i = 0; i < fromArr.length; i++) {
        if (isBlockedLine(fromArr[i])) continue;
        keepFrom.push(fromArr[i]);
        if (i < urlArr.length) keepUrl.push(urlArr[i]);
    }
    v.vod_play_from = keepFrom.join("$$$");
    v.vod_play_url = keepUrl.join("$$$");
    return v;
}

/**
 * 把"分享页"线路（/share/xxx）替换为同一影片里可用的 m3u8 直链。
 * CMS 详情通常同时给 liangzi(分享页) 与 lzm3u8(直链) / feifan 与 ffm3u8，
 * 两条线路的集数一一对应，逐集用直链替换分享页，避免播放器拿到 HTML 页面。
 * 找不到对应直链时，删除该分享页线路，只保留可用的直链线路。
 */
function replaceShareLines(v) {
    if (!v) return v;
    var from = String(v.vod_play_from || "");
    var url = String(v.vod_play_url || "");
    var fromArr = from.split("$$$");
    var urlArr = url ? url.split("$$$") : [];
    if (!fromArr.length) return v;

    // 找一条"直链"线路作为替换源：URL 以 .m3u8 结尾（或含 .m3u8），且不是 /share/
    var donorIdx = -1, donorSegs = [];
    for (var d = 0; d < urlArr.length; d++) {
        var segs = String(urlArr[d] || "").split("#");
        var m3u8Count = 0;
        for (var s = 0; s < segs.length; s++) {
            if (/\.m3u8/i.test(segs[s]) && segs[s].indexOf("/share/") < 0) m3u8Count++;
        }
        if (m3u8Count > 0 && /\.m3u8/i.test(String(urlArr[d]))) {
            donorIdx = d; donorSegs = segs; break;
        }
    }

    var keepFrom = [], keepUrl = [];
    for (var i = 0; i < fromArr.length; i++) {
        var seg = String(urlArr[i] || "");
        var isShare = seg.indexOf("/share/") >= 0;
        if (isShare) {
            if (donorIdx >= 0 && donorIdx !== i) {
                // 用直链线路的同集地址替换，集数名保留分享页线路的
                var shareSegs = seg.split("#");
                var rebuilt = [];
                for (var k = 0; k < shareSegs.length; k++) {
                    var one = shareSegs[k];
                    var dollar = one.indexOf("$");
                    var name = dollar >= 0 ? one.substring(0, dollar + 1) : "";
                    var donorOne = donorSegs[k] || donorSegs[donorSegs.length - 1] || "";
                    var dd = donorOne.indexOf("$");
                    var realUrl = dd >= 0 ? donorOne.substring(dd + 1) : donorOne;
                    rebuilt.push(name + realUrl);
                }
                keepFrom.push(fromArr[i]);
                keepUrl.push(rebuilt.join("#"));
            }
            // 找不到直链则跳过这条分享页线路
        } else {
            keepFrom.push(fromArr[i]);
            keepUrl.push(seg);
        }
    }
    // 去重：若两条线路最终指向同一批地址，只保留一条（保留原名，避免用户看到重复线路）
    var uniqFrom = [], uniqUrl = [];
    for (var u = 0; u < keepFrom.length; u++) {
        if (uniqUrl.indexOf(keepUrl[u]) >= 0) continue;
        uniqFrom.push(keepFrom[u]);
        uniqUrl.push(keepUrl[u]);
    }
    v.vod_play_from = uniqFrom.join("$$$");
    v.vod_play_url = uniqUrl.join("$$$");
    return v;
}

function requestHeaders() {
    var h = { "User-Agent": DEFAULT_UA };
    for (var k in siteHeaders) {
        if (siteHeaders.hasOwnProperty(k)) h[k] = siteHeaders[k];
    }
    return h;
}

function httpGet(url) {
    var resp = req(url, { async: false, timeout: siteTimeout, headers: requestHeaders() });
    if (typeof resp === "string") return resp;
    if (resp && typeof resp === "object") {
        if (resp.content) return resp.content;
        if (resp.body) return resp.body;
    }
    return resp == null ? "" : String(resp);
}

function ensureJsonApi(url) {
    return String(url || "").replace(/at\/xml/gi, "at/json");
}

/** 移除原有的 ac 参数，并修复 ?/& 拼接 */
function stripAc(url) {
    var u = String(url || "");
    u = u.replace(/([?&])ac=[^&]*/gi, "$1");
    u = u.replace(/\?&/g, "?").replace(/&&/g, "&");
    u = u.replace(/\?&+/g, "?");
    if (u.indexOf("?") < 0 && u.indexOf("&") >= 0) {
        var i = u.indexOf("&");
        u = u.substring(0, i) + "?" + u.substring(i + 1);
    }
    u = u.replace(/\?+/g, "?").replace(/[?&]+$/, "");
    return u;
}

function buildUrl(params) {
    var base = ensureJsonApi(siteApi);
    if (params && params.ac) base = stripAc(base);
    var sep = base.indexOf("?") >= 0 ? "&" : "?";
    var parts = [];
    for (var key in params) {
        if (!params.hasOwnProperty(key)) continue;
        var val = params[key];
        if (val !== undefined && val !== null && val !== "") {
            parts.push(key + "=" + encodeURIComponent(val));
        }
    }
    return parts.length ? base + sep + parts.join("&") : base;
}

function cleanText(s) {
    var v = String(s == null ? "" : s);
    v = v.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
    v = v.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
         .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
    return v.replace(/^\s+|\s+$/g, "");
}

function pick(o, names) {
    for (var i = 0; i < names.length; i++) {
        var v = o[names[i]];
        if (v !== undefined && v !== null && v !== "") return v;
    }
    return "";
}

function normalizeItem(v) {
    if (!v) return null;
    return {
        vod_id: String(pick(v, ["vod_id", "id"]) || ""),
        vod_name: cleanText(pick(v, ["vod_name", "name"])),
        vod_pic: cleanText(pick(v, ["vod_pic", "pic"])),
        vod_remarks: cleanText(pick(v, ["vod_remarks", "note", "state"])),
        vod_year: cleanText(pick(v, ["vod_year", "year"])),
        vod_area: cleanText(pick(v, ["vod_area", "area"])),
        vod_director: cleanText(pick(v, ["vod_director", "director"])),
        vod_actor: cleanText(pick(v, ["vod_actor", "actor"])),
        vod_content: cleanText(pick(v, ["vod_content", "content", "desc"])),
        vod_type: cleanText(pick(v, ["vod_type", "type_name", "typename"])),
        vod_score: cleanText(pick(v, ["vod_score", "score"])),
        vod_play_from: cleanText(pick(v, ["vod_play_from", "play_from"])),
        vod_play_url: cleanText(pick(v, ["vod_play_url", "play_url"]))
    };
}

/** CMS XML 回退解析（仅用正则，不依赖 DOM / 第三方库） */
function parseXml(text) {
    var xml = String(text || "");
    if (xml.indexOf("<root") < 0 && xml.indexOf("<video") < 0) return null;
    var out = { class: [], list: [], page: 1, pagecount: 1, limit: 20, total: 0 };

    var cb = xml.match(/<class\b[^>]*>([\s\S]*?)<\/class>/i);
    if (cb) {
        var cre = /<ty\b([^>]*)>([\s\S]*?)<\/ty>/gi, cm;
        while ((cm = cre.exec(cb[1])) !== null) {
            var idm = cm[1].match(/id\s*=\s*["']?([^"'\s>]+)/i);
            out.class.push({ type_id: String(idm ? idm[1] : ""), type_name: cleanText(cm[2]) });
        }
    }

    var lb = xml.match(/<list\b([^>]*)>/i);
    if (lb) {
        var pg = lb[1].match(/page\s*=\s*["']?(\d+)/i);
        var pc = lb[1].match(/pagecount\s*=\s*["']?(\d+)/i);
        var li = lb[1].match(/limit\s*=\s*["']?(\d+)/i);
        var to = lb[1].match(/total\s*=\s*["']?(\d+)/i);
        if (pg) out.page = parseInt(pg[1], 10);
        if (pc) out.pagecount = parseInt(pc[1], 10);
        if (li) out.limit = parseInt(li[1], 10);
        if (to) out.total = parseInt(to[1], 10);
    }

    var vre = /<video\b[^>]*>([\s\S]*?)<\/video>/gi, vm;
    while ((vm = vre.exec(xml)) !== null) {
        var obj = {};
        var tre = /<([a-zA-Z_][\w-]*)\b[^>]*>([\s\S]*?)<\/\1>/gi, tm;
        while ((tm = tre.exec(vm[1])) !== null) obj[tm[1].toLowerCase()] = tm[2];
        var item = normalizeItem(obj);
        if (item && item.vod_id) out.list.push(item);
    }

    return (out.list.length || out.class.length) ? out : null;
}

function fetchApi(params) {
    var content = httpGet(buildUrl(params));
    if (!content) throw new Error("empty response");
    var data = null;
    try { data = JSON.parse(content); } catch (ex) { data = parseXml(content); }
    if (!data || typeof data !== "object") throw new Error("parse failed");
    return data;
}

/** 广告过滤 + 按 vod_id 去重 */
function filterList(list) {
    var seen = {}, out = [];
    var arr = list || [];
    for (var i = 0; i < arr.length; i++) {
        var v = normalizeItem(arr[i]);
        if (!v || !v.vod_id) continue;
        if (BAN_RE.test(v.vod_name)) continue;
        if (seen[v.vod_id]) continue;
        seen[v.vod_id] = 1;
        out.push(v);
    }
    return out;
}

function toBrief(v) {
    return {
        vod_id: v.vod_id,
        vod_name: v.vod_name,
        vod_pic: v.vod_pic,
        vod_remarks: v.vod_remarks
    };
}

function cached(store, key) {
    if (!store || store.key !== key) return null;
    if (now() - store.time > CACHE_TTL) return null;
    return store.data;
}

/** 首页分类与推荐共用一次请求，避免 home()/homeVod() 各请求一次 */
function loadHome() {
    var hit = cached(cacheHomeData, "home");
    if (hit) return hit;
    var data = fetchApi({ pg: 1 });
    var classes = [], list = [];
    var cls = data.class || [];
    for (var i = 0; i < cls.length; i++) {
        classes.push({
            type_id: String(pick(cls[i], ["type_id", "id", "typeId"])),
            type_name: cleanText(pick(cls[i], ["type_name", "name"]))
        });
    }
    var items = filterList(data.list);
    for (var j = 0; j < items.length; j++) list.push(toBrief(items[j]));
    var out = { class: classes, list: list };
    cacheHomeData = { key: "home", time: now(), data: out };
    return out;
}

function home(filter) {
    try {
        if (!siteApi) return JSON.stringify({ class: [], filters: {} });
        return JSON.stringify({ class: loadHome().class, filters: siteFilters });
    } catch (ex) {
        return JSON.stringify({ class: [], filters: siteFilters });
    }
}

function homeVod() {
    try {
        if (!siteApi) return JSON.stringify({ list: [] });
        return JSON.stringify({ list: loadHome().list });
    } catch (ex) {
        return JSON.stringify({ list: [] });
    }
}

function category(tid, pg, filter, extend) {
    try {
        if (!siteApi) return JSON.stringify({ list: [], page: 1, pagecount: 1 });
        pg = pg || "1";
        var params = { pg: pg };
        if (tid) params.t = tid;
        if (extend) {
            var map = { area: "area", year: "year", lang: "lang", by: "by", class: "class", tag: "tag" };
            for (var k in map) {
                if (extend[k]) params[k] = extend[k];
            }
        }
        var data = fetchApi(params);
        var items = filterList(data.list);
        var list = [];
        for (var i = 0; i < items.length; i++) list.push(toBrief(items[i]));
        return JSON.stringify({
            list: list,
            page: parseInt(pg, 10) || 1,
            pagecount: parseInt(data.pagecount || data.totalPage || data.page, 10) || 1,
            limit: parseInt(data.limit, 10) || 20,
            total: parseInt(data.total, 10) || 0
        });
    } catch (ex) {
        return JSON.stringify({ list: [], page: 1, pagecount: 1 });
    }
}

function detail(id) {
    try {
        if (!siteApi) return JSON.stringify({ list: [] });
        var data = fetchApi({ ac: "detail", ids: id });
        var items = data.list || [];
        if (!items.length) return JSON.stringify({ list: [] });
        var item = applyBlock(normalizeItem(items[0]));
        replaceShareLines(item);
        return JSON.stringify({ list: [item] });
    } catch (ex) {
        return JSON.stringify({ list: [] });
    }
}

/** 分享页 -> 真实 m3u8：把 /share/xxx 页面里的 main/url 变量解析成可播直链 */
function resolveShare(u) {
    try {
        var html = httpGet(u);
        if (!html || html.length > 200000) return u;
        var m = html.match(/(?:var\s+main|const\s+url|var\s+url|let\s+url)\s*=\s*["']([^"']+\.m3u8[^"']*)["']/i);
        if (!m || !m[1]) return u;
        var p = m[1];
        if (p.indexOf("//") === 0) p = "https:" + p;
        else if (p.charAt(0) === "/") {
            var hm = u.match(/^(https?:\/\/[^\/]+)/i);
            p = hm ? hm[1] + p : p;
        } else if (!/^https?:/i.test(p)) {
            var base = u.substring(0, u.lastIndexOf("/") + 1);
            p = base + p;
        }
        return p;
    } catch (ex) {
        return u;
    }
}

function play(flag, id, flags) {
    var u = String(id || "");
    if (u.indexOf("//") === 0) u = "https:" + u;
    // 兜底：万一仍拿到分享页，尝试解析；详情阶段通常已替换为直链
    if (/\/share\//i.test(u)) u = resolveShare(u);
    return JSON.stringify({ url: u, parse: 0, header: requestHeaders() });
}

function search(wd, quick, pg) {
    try {
        if (!siteApi) return JSON.stringify({ list: [] });
        var data = fetchApi({ ac: "search", wd: wd, pg: pg || "1" });
        var items = filterList(data.list);
        var key = String(wd || "").toLowerCase();
        var matched = [], fallback = [];
        for (var i = 0; i < items.length; i++) {
            var v = items[i];
            var hay = (v.vod_name + " " + v.vod_actor + " " + v.vod_director + " " + v.vod_content).toLowerCase();
            if (!key || hay.indexOf(key) >= 0) matched.push(v);
            else fallback.push(v);
        }
        var use = matched.length ? matched : fallback;
        var list = [];
        for (var j = 0; j < use.length; j++) list.push(toBrief(use[j]));
        return JSON.stringify({ list: list });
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
