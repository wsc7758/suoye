/**
 * 豆瓣榜单 (https://www.douban.com/) —— csp_ / drpy2 QuickJS 生态
 *
 * 原「分享douban」规则走微信小程序接口（frodo.douban.com + apikey），现已被拒（997），
 * 改为豆瓣 Web/App 仍在服务的三个公开接口：
 *   列表  https://movie.douban.com/j/search_subjects?type=&tag=&sort=&page_limit=&page_start=
 *   搜索  https://movie.douban.com/j/subject_suggest?q=
 *   详情  https://m.douban.com/rexxar/api/v2/movie/{id}（含 trailers[].video_url 可直接播）
 * 定位：搜索主站（只负责浏览与"点一下就去聚合搜索"）。
 * 列表条目的 vod_id 统一写成 "msearch:片名"，影视仓/TVBox 客户端识别该前缀后会直接用片名
 * 跳转到"所有开启搜索的站点"的聚合搜索结果页，而不是进入本条目自己的详情/播放。
 * 兜底：若客户端不认该前缀、仍按普通详情处理，detail() 会用片名回豆瓣联想搜索反查 id，
 * 照常展示资料与预告片，不至于点开是空白。
 * 验证命令：python tvbox_skill.py test douban
 */
var SITE_HOST = "https://movie.douban.com";
var REXXAR_HOST = "https://m.douban.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var PAGE_SIZE = 20;
// 客户端约定前缀：vod_id 以 msearch: 开头即触发全站聚合搜索（片名跟在冒号后）
var MSEARCH = "msearch:";

// tid -> 豆瓣 explore 的 type/tag 组合（12 个分类均已实测非空）
var CATS = {
    m_hot:  { type: "movie", tag: "热门",     name: "电影·热门" },
    m_new:  { type: "movie", tag: "最新",     name: "电影·最新" },
    m_top:  { type: "movie", tag: "豆瓣高分", name: "电影·豆瓣高分" },
    m_gem:  { type: "movie", tag: "冷门佳片", name: "电影·冷门佳片" },
    t_hot:  { type: "tv",    tag: "热门",     name: "剧集·热门" },
    t_us:   { type: "tv",    tag: "美剧",     name: "美剧" },
    t_uk:   { type: "tv",    tag: "英剧",     name: "英剧" },
    t_kr:   { type: "tv",    tag: "韩剧",     name: "韩剧" },
    t_jp:   { type: "tv",    tag: "日剧",     name: "日剧" },
    t_cn:   { type: "tv",    tag: "国产剧",   name: "国产剧" },
    t_show: { type: "tv",    tag: "综艺",     name: "综艺" },
    t_doc:  { type: "tv",    tag: "纪录片",   name: "纪录片" }
};
var CAT_LIST = [
    { type_id: "m_hot", type_name: "电影·热门" },
    { type_id: "m_new", type_name: "电影·最新" },
    { type_id: "m_top", type_name: "电影·豆瓣高分" },
    { type_id: "m_gem", type_name: "电影·冷门佳片" },
    { type_id: "t_hot", type_name: "剧集·热门" },
    { type_id: "t_us", type_name: "美剧" },
    { type_id: "t_uk", type_name: "英剧" },
    { type_id: "t_kr", type_name: "韩剧" },
    { type_id: "t_jp", type_name: "日剧" },
    { type_id: "t_cn", type_name: "国产剧" },
    { type_id: "t_show", type_name: "综艺" },
    { type_id: "t_doc", type_name: "纪录片" }
];

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        // 配置里的 ext.site 是 www.douban.com（站点首页），而接口在 movie./m. 两个子域，
        // 只允许用 ext.site 覆盖到 movie.douban.com 这类明确可用的接口域，避免把接口域改坏
        if (ext && ext.site) {
            var m = String(ext.site).match(/^(https?:\/\/movie\.douban\.com)/i);
            if (m) SITE_HOST = m[1];
        }
    } catch (ex) {}
}

function str(v) { return v == null ? "" : String(v); }

function httpGet(url, referer) {
    try {
        var resp = req(url, {
            async: false,
            timeout: 12000,
            headers: { "User-Agent": UA, "Referer": referer || (SITE_HOST + "/explore") }
        });
        if (typeof resp === "string") return resp;
        if (resp && typeof resp === "object") return String(resp.content || resp.body || "");
        return resp == null ? "" : String(resp);
    } catch (ex) { return ""; }
}

function getJson(url, referer) {
    var body = httpGet(url, referer);
    if (!body) return null;
    try { return JSON.parse(body); } catch (ex) { return null; }
}

function encode(s) { return encodeURIComponent(str(s)); }

/** 榜单条目 -> TVBox vod（评分空串时不下发 vod_score，避免真机反序列化异常） */
function toVod(s) {
    if (!s || !s.id) return null;
    var o = {
        vod_id: MSEARCH + str(s.title),
        vod_name: str(s.title),
        vod_pic: str(s.cover || s.img),
        vod_remarks: s.rate ? (str(s.rate) + "分") : (s.episodes_info ? str(s.episodes_info) : "")
    };
    if (s.rate && /^[0-9.]+$/.test(str(s.rate))) o.vod_score = str(s.rate);
    if (!o.vod_name) o.vod_name = "豆瓣" + o.vod_id;
    return o;
}

function listByCat(type, tag, pg) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(pg, 10) : 1;
    var start = (p - 1) * PAGE_SIZE;
    var url = SITE_HOST + "/j/search_subjects?type=" + encode(type) +
        "&tag=" + encode(tag) + "&sort=recommend&page_limit=" + PAGE_SIZE + "&page_start=" + start;
    var j = getJson(url, SITE_HOST + "/explore");
    var subs = (j && j.subjects) ? j.subjects : [];
    var list = [], i, o;
    for (i = 0; i < subs.length; i++) {
        o = toVod(subs[i]);
        if (o) list.push(o);
    }
    // 该接口不返回总页数：满页即认为还有下一页，最后一页之后自动收敛
    var pc = p + (list.length >= PAGE_SIZE ? 1 : 0);
    return { list: list, page: p, pagecount: pc, limit: list.length || PAGE_SIZE, total: pc * PAGE_SIZE };
}

function home(filter) {
    return JSON.stringify({ class: CAT_LIST, filters: {} });
}

function homeVod() {
    // 首页推荐位用「豆瓣高分」：条目稳定、基本都带预告片，避免首屏全是无播放的冷门条目
    var r = listByCat("movie", "豆瓣高分", 1);
    return JSON.stringify({ list: r.list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    var key = str(tid);
    var c = CATS[key];
    if (!c) c = CATS.m_hot;
    var r = listByCat(c.type, c.tag, pg);
    return JSON.stringify(r);
}

/** "msearch:片名" -> 豆瓣 id（客户端不认前缀时的兜底：用联想搜索反查第一条影片） */
function suggestHit(kw) {
    var j = getJson(SITE_HOST + "/j/subject_suggest?q=" + encode(kw), SITE_HOST + "/");
    var arr = Array.isArray(j) ? j : [], i, any = "";
    for (i = 0; i < arr.length; i++) {
        if (!arr[i] || !arr[i].id) continue;
        if (arr[i].type !== "movie" && arr[i].type !== "tv") continue;
        if (!any) any = str(arr[i].id);
        if (str(arr[i].title) === kw) return str(arr[i].id);
    }
    return any;
}

function resolveSearchId(raw) {
    var kw = str(raw).substring(MSEARCH.length).trim();
    if (!kw) return "";
    // 片名常带“第X季/全X集”等后缀或空格，逐级放宽：原名 -> 去空格 -> 去季集后缀 -> 取前 6 字
    var noSeason = function (x) { return x.replace(/\s*(第[一二三四五六七八九十0-9]+[季部]).*$/, "").replace(/\s*(全\s*[0-9]+\s*集).*$/, ""); };
    var keys = [kw, kw.replace(/\s+/g, ""), noSeason(kw), noSeason(kw.replace(/\s+/g, "")), kw.substring(0, 6)];
    var i, id;
    for (i = 0; i < keys.length; i++) {
        if (!keys[i] || keys[i].length < 2) continue;
        id = suggestHit(keys[i]);
        if (id) return id;
    }
    return "";
}

function detail(ids) {
    var raw = str(Array.isArray(ids) ? ids[0] : ids);
    var id = raw.indexOf(MSEARCH) === 0 ? resolveSearchId(raw) : raw.replace(/\D/g, "");
    if (!id) return JSON.stringify({ list: [] });
    var d = getJson(REXXAR_HOST + "/rexxar/api/v2/movie/" + id, REXXAR_HOST + "/movie/subject/" + id + "/");
    if (!d || !d.title) return JSON.stringify({ list: [] });

    var o = {
        vod_id: id,
        vod_name: str(d.title),
        vod_pic: str((d.pic && d.pic.normal) || d.cover_url)
    };
    var r = d.rating && d.rating.value ? str(d.rating.value) : "";
    if (r) { o.vod_score = r; o.vod_remarks = r + "分"; }
    if (d.year) o.vod_year = str(d.year);
    else if (d.pubdate) o.vod_year = str(d.pubdate).substring(0, 4);
    if (d.genres && d.genres.length) o.vod_class = d.genres.join(",");
    if (d.countries && d.countries.length) o.vod_area = d.countries.join(",");
    if (d.directors && d.directors.length) o.vod_director = d.directors.map(function (x) { return x.name; }).join(",");
    if (d.actors && d.actors.length) o.vod_actor = d.actors.slice(0, 12).map(function (x) { return x.name; }).join(",");
    if (d.intro) o.vod_content = str(d.intro);

    // 豆瓣不提供正片，可播的是预告片/花絮（video_url 为直链 mp4）
    // 详情接口的 trailers 只给 1 条，完整预告片列表要单独拉一次 trailers 接口
    var tr = [], tj = getJson(REXXAR_HOST + "/rexxar/api/v2/movie/" + id + "/trailers?start=0&count=30",
        REXXAR_HOST + "/movie/subject/" + id + "/");
    if (tj && tj.trailers && tj.trailers.length) tr = tj.trailers;
    else if (d.trailers && d.trailers.length) tr = d.trailers;
    var eps = [], i, t, nm;
    for (i = 0; i < tr.length; i++) {
        t = tr[i];
        if (!t || !t.id) continue;
        nm = str(t.title) || ("预告片" + (i + 1));
        if (t.runtime) nm = nm + "(" + str(t.runtime) + ")";
        eps.push(nm + "$" + id + "_" + str(t.id));
    }
    if (eps.length) {
        o.vod_play_from = "豆瓣预告片";
        o.vod_play_url = eps.join("#");
    }
    return JSON.stringify({ list: [o] });
}

function play(flag, id, vipFlags) {
    var parts = str(id).split("_");
    var vid = parts[0].replace(/\D/g, "");
    var tid = parts.length > 1 ? parts[1].replace(/\D/g, "") : "";
    if (!vid) return JSON.stringify({ parse: 0, url: "", header: {} });
    // 预告片直链带时效，播放时现取一次，避免详情缓存里的旧地址失效
    var j = getJson(REXXAR_HOST + "/rexxar/api/v2/movie/" + vid + "/trailers?start=0&count=50",
        REXXAR_HOST + "/movie/subject/" + vid + "/");
    var arr = (j && j.trailers) ? j.trailers : [], i, url = "";
    for (i = 0; i < arr.length; i++) {
        if (str(arr[i].id) === tid) { url = str(arr[i].video_url); break; }
    }
    if (!url && arr.length) url = str(arr[0].video_url);
    if (!url) return JSON.stringify({ parse: 0, url: "", header: {} });
    return JSON.stringify({
        parse: 0,
        url: url,
        header: { "User-Agent": UA, "Referer": REXXAR_HOST + "/" }
    });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var j = getJson(SITE_HOST + "/j/subject_suggest?q=" + encode(key), SITE_HOST + "/");
    var arr = Array.isArray(j) ? j : [], list = [], i, it, o;
    for (i = 0; i < arr.length; i++) {
        it = arr[i];
        if (!it || !it.id) continue;
        if (it.type !== "movie" && it.type !== "tv") continue;
        o = toVod({ id: it.id, title: it.title, cover: it.img });
        if (!o) continue;
        var extra = [];
        if (it.year) extra.push(str(it.year));
        if (it.sub_title && it.sub_title !== it.title) extra.push(str(it.sub_title));
        if (extra.length) o.vod_remarks = extra.join(" · ");
        list.push(o);
    }
    return JSON.stringify({ list: list, page: 1, pagecount: 1, limit: list.length || 20, total: list.length });
}

export function __jsEvalReturn() {
    return { init: init, home: home, homeVod: homeVod, category: category,
             detail: detail, play: play, search: search };
}
