/**
 * TVBox / FongMi 聚合 Spider Bundle（纯 ES5，QuickJS/drpy2 契约）
 *
 * 由 build_remote_bundle.py 自动生成：所有源码均从远端 HTTP 拉取，未读取本地 js/。
 * 顶层仅暴露一个 __jsEvalReturn()，按站点 ext.pkg 路由到对应子模块。
 * 可用 pkg: douban, AppDramaPingguo, dubk, apprj, wencai, xiguatv, zhuijutu, kankanji, tvfans, crs84e, kpkuang, qinghe, gs4x7nq4, tuxiaobei, bili_kids, drys, fanqe
 */
var __TB_PKGS = {};
var __TB_CUR = null;
var __TB_NAME = "";
var __TB_ERR = "";

/* === pkg: douban | source: 豆瓣榜单.js === */
(function () {
/**
 * 豆瓣榜单 (https://www.douban.com/) —— csp_ / drpy2 QuickJS 生态
 *
 * 原「分享douban」规则走微信小程序接口（frodo.douban.com + apikey），现已被拒（997），
 * 改为豆瓣 Web/App 仍在服务的三个公开接口：
 *   列表  https://movie.douban.com/j/search_subjects?type=&tag=&sort=&page_limit=&page_start=
 *   搜索  https://movie.douban.com/j/subject_suggest?q=
 *   详情  https://m.douban.com/rexxar/api/v2/movie/{id}（含 trailers[].video_url 可直接播）
 * 说明：豆瓣本身不提供正片，播放源为影片预告片/花絮；无预告片的条目只有资料无播放。
 * 验证命令：python tvbox_skill.py test douban
 */
var SITE_HOST = "https://movie.douban.com";
var REXXAR_HOST = "https://m.douban.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var PAGE_SIZE = 20;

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
        vod_id: str(s.id),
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

function detail(ids) {
    var id = str(Array.isArray(ids) ? ids[0] : ids).replace(/\D/g, "");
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
  __TB_PKGS["douban"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: AppDramaPingguo | source: xpg_drama.js === */
(function () {
/* 小苹果短剧 · 自造站点接口
 * 上游：COS 配置 txt 给出 API 域名（默认 http://122.228.193.199:30399）
 * 分类 /api/v3/drama/treeCategory、筛选 /api/ex/v3/drama/typeExtend
 * 片库 /api/v3/debug/drama/list|search、播放 /api/proto/v4/videoUsableUrl
 * 纯 ES5 / QuickJS 兼容，不依赖 csp_AppDrama 内置 spider
 */
var HOST = 'http://122.228.193.199:30399';
var UA = 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
var VOD = {};
var DEFAULT_CLASS = [
    {type_id: '2', type_name: '电视剧'},
    {type_id: '1', type_name: '电影'},
    {type_id: '3', type_name: '综艺'},
    {type_id: '4', type_name: '动漫'},
    {type_id: '24', type_name: '漫剧'},
    {type_id: '5', type_name: '短剧'},
    {type_id: '25', type_name: '纪录片'}
];

function httpReq(url, method, body, extra) {
    var opt = {async: false, timeout: 12000, headers: {'User-Agent': UA, 'Accept': '*/*'}};
    if (method) opt.method = method;
    if (body !== undefined && body !== null) opt.body = body;
    if (extra) {
        for (var k in extra) opt.headers[k] = extra[k];
    }
    try {
        var resp = req(url, opt);
        if (typeof resp === 'string') return resp;
        if (resp && typeof resp === 'object') return String(resp.content || resp.body || resp.data || '');
        return resp == null ? '' : String(resp);
    } catch (e) {
        return '';
    }
}

function getJson(path) {
    var s = httpReq(HOST + path);
    if (!s) return null;
    try {
        return JSON.parse(s);
    } catch (e) {
        return null;
    }
}

function parseExt(e) {
    var o = {};
    if (!e) return o;
    if (typeof e === 'object') return e;
    var s = String(e).replace(/^\s+|\s+$/g, '');
    if (!s) return o;
    if (s.charAt(0) === '{') {
        try { return JSON.parse(s); } catch (ex) { return o; }
    }
    var ps = s.split('&');
    for (var i = 0; i < ps.length; i++) {
        var kv = ps[i].split('=');
        if (kv.length < 2) continue;
        var val = kv.slice(1).join('=').replace(/\+/g, ' ');
        try { o[decodeURIComponent(kv[0])] = decodeURIComponent(val); }
        catch (er) { o[kv[0]] = val; }
    }
    return o;
}

function init(extend) {
    var cfg = parseExt(extend);
    var site = cfg.site || '';
    if (site) {
        var raw = httpReq(site);
        if (raw) {
            try {
                var o = JSON.parse(raw);
                if (o.domain && /^https?:\/\//.test(o.domain) && o.enabled !== false) {
                    HOST = String(o.domain).replace(/\/$/, '');
                }
            } catch (e) {}
        }
    }
    if (cfg.domain && /^https?:\/\//.test(cfg.domain)) {
        HOST = String(cfg.domain).replace(/\/$/, '');
    }
}

function filterItems(values) {
    var out = [{n: '全部', v: ''}];
    for (var i = 0; i < values.length; i++) out.push({n: values[i], v: values[i]});
    return out;
}

var FILTER_DEFS = [
    {key: 'class', name: '类型', value: filterItems(['古装', '战争', '青春偶像', '喜剧', '家庭', '犯罪', '动作', '奇幻', '剧情', '历史', '经典', '乡村', '情景', '商战', '网剧', '科幻', '爱情', '悬疑', '都市', '其他'])},
    {key: 'area', name: '地区', value: filterItems(['内地', '韩国', '日本', '美国', '泰国', '英国', '新加坡', '越南', '其他'])},
    {key: 'year', name: '年份', value: filterItems(['2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2017', '2016', '2015'])},
    {key: 'sort', name: '排序', value: filterItems(['最新', '最热', '好评'])}
];

function buildFilters(tid) {
    // 真机 QuickJS 同步 req 串行发 15 次会超时退化到兜底，筛选改为零请求静态组
    return FILTER_DEFS;
}

function home(filter) {
    var candidates = [];
    var d = getJson('/api/v3/drama/treeCategory');
    if (d && d.code === 200 && d.data) {
        for (var i = 0; i < d.data.length; i++) {
            var t = d.data[i];
            if (String(t.typeId) === '20' || String(t.typeId) === '23') continue;
            candidates.push({type_id: String(t.typeId), type_name: t.typeName});
        }
    }
    if (!candidates.length) candidates = DEFAULT_CLASS.slice(0);
    var classes = [], filters = {};
    for (var j = 0; j < candidates.length; j++) {
        classes.push(candidates[j]);
        filters[candidates[j].type_id] = buildFilters(candidates[j].type_id);
    }
    return JSON.stringify({class: classes, filters: filters});
}

function cleanHtml(s) {
    return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
}

function makeVod(x) {
    var id = String(x.id);
    VOD[id] = x;
    var pic = (x.coverImage && (x.coverImage.path || x.coverImage.thumbnailPath)) || '';
    var v = {
        vod_id: id,
        vod_name: String(x.name || ''),
        vod_pic: pic,
        vod_remarks: x.remark || (x.year ? String(x.year) : ''),
        vod_year: String(x.year || ''),
        vod_area: x.area || '',
        vod_actor: x.actor || '',
        vod_director: x.director || '',
        vod_content: cleanHtml(x.intro || x.brief || ''),
        vod_class: x.clazz || ''
    };
    if (x.stars && parseFloat(x.stars) > 0) v.vod_score = String(x.stars);
    return v;
}

function fetchList(path) {
    var d = getJson(path);
    var out = [];
    if (d && d.code === 200 && d.data && d.data.list) {
        for (var i = 0; i < d.data.list.length; i++) out.push(d.data.list[i]);
    }
    return out;
}

function homeVod() {
    var arr = fetchList('/api/v3/debug/drama/list?pagesize=24&page=1');
    var list = [];
    for (var i = 0; i < arr.length; i++) list.push(makeVod(arr[i]));
    return JSON.stringify({list: list});
}

function extVal(ext, keys) {
    for (var i = 0; i < keys.length; i++) {
        if (ext[keys[i]]) return String(ext[keys[i]]);
    }
    return '';
}

function applyLocal(arr, ext) {
    var cls = extVal(ext, ['class', 'movieClass', 'clazz']);
    var area = extVal(ext, ['area']);
    var year = extVal(ext, ['year']);
    var sort = extVal(ext, ['sort', 'extendSort']);
    var out = [];
    for (var i = 0; i < arr.length; i++) {
        var x = arr[i];
        if (cls && String(x.clazz || '').indexOf(cls) < 0) continue;
        if (area && String(x.area || '').indexOf(area) < 0) continue;
        if (year && String(x.year || '') !== year) continue;
        out.push(x);
    }
    if (sort === '最热' || sort === '好评' || sort === '最新') {
        out.sort(function (a, b) {
            if (sort === '最热') return (b.hits || 0) - (a.hits || 0);
            if (sort === '好评') return (parseFloat(b.stars) || 0) - (parseFloat(a.stars) || 0);
            return (b.createTime || 0) - (a.createTime || 0);
        });
    }
    return out;
}

function category(tid, pg, filter, extend) {
    var page = parseInt(pg, 10);
    if (!page || page < 1) page = 1;
    var size = 40;
    var path = '/api/v3/debug/drama/list?pagesize=' + size + '&page=' + page;
    if (tid && tid !== '0') path += '&typeId=' + encodeURIComponent(tid);
    var raw = fetchList(path);
    var filtered = applyLocal(raw, parseExt(extend));
    if (!filtered.length && raw.length) filtered = raw;
    var list = [];
    for (var i = 0; i < filtered.length; i++) list.push(makeVod(filtered[i]));
    return JSON.stringify({list: list, page: page, pagecount: 5000, total: 200000, limit: size});
}

function detail(ids) {
    var id = String(ids);
    if (id.indexOf(',') >= 0) id = id.split(',')[0];
    var x = VOD[id];
    if (!x) {
        for (var p = 1; p <= 8 && !x; p++) {
            var arr = fetchList('/api/v3/debug/drama/list?pagesize=100&page=' + p);
            for (var i = 0; i < arr.length; i++) {
                VOD[String(arr[i].id)] = arr[i];
                if (String(arr[i].id) === id) x = arr[i];
            }
        }
    }
    if (!x) return JSON.stringify({list: []});
    var v = makeVod(x);
    var groups = {};
    var order = [];
    var vids = x.videos || [];
    for (var j = 0; j < vids.length; j++) {
        var yy = vids[j];
        var name = yy.sourceCn || yy.source || '默认';
        name = String(name).replace(/[\$#\|]/g, ' ');
        if (!groups[name]) { groups[name] = []; order.push(name); }
        var ep = yy.titleOld || ('第' + (yy.title || (j + 1)) + '集');
        var val = String(yy.source || 'Ksvideo') + '|' + String(yy.path || '');
        groups[name].push(String(ep).replace(/[\$#\|]/g, ' ') + '$' + val);
    }
    var froms = [], urls = [];
    for (var k = 0; k < order.length; k++) {
        froms.push(order[k]);
        urls.push(groups[order[k]].join('#'));
    }
    v.vod_play_from = froms.join('$$$');
    v.vod_play_url = urls.join('$$$');
    v.vod_name = String(x.name || '');
    v.type_name = x.clazz || '';
    return JSON.stringify({list: [v]});
}

function resolveMaster(url) {
    // 真机 TVBox 只识别 .m3u8 URL；直接返回 #EXTM3U 内联文本会被 OkHttp 报 Malformed URL。
    // 相对分片由播放器按 m3u8 的 base 自动解析（已实测 base + 分片 200 video/mp2t）。
    var body = httpReq(url, 'GET', null, {'Accept': '*/*'});
    if (!body || body.indexOf('#EXTM3U') < 0 || body.indexOf('#EXT-X-STREAM-INF') < 0) return url;
    if (/\.(?:ts|tsfile)(?:\?|\s|$)/i.test(body)) return url;
    var lines = body.split(/\r?\n/);
    var om = /^https?:\/\/[^/]+/.exec(url);
    var origin = om ? om[0] : '';
    for (var i = 0; i < lines.length; i++) {
        var l = lines[i].replace(/^\s+|\s+$/g, '');
        if (!l || l.charAt(0) === '#') continue;
        var sub = /^https?:\/\//i.test(l) ? l : (l.charAt(0) === '/' ? origin + l : url.substring(0, url.lastIndexOf('/') + 1) + l);
        var sb = httpReq(sub, 'GET', null, {'Accept': '*/*'});
        if (sb && sb.indexOf('#EXTM3U') >= 0) return sub;
    }
    return url;
}

function play(flag, id, flags) {
    var src = 'Ksvideo', path = '';
    var s = String(id || '');
    var idx = s.indexOf('|');
    if (idx > 0) { src = s.slice(0, idx); path = s.slice(idx + 1); }
    else path = s;
    if (!path) return JSON.stringify({parse: 0, url: ''});
    var u = HOST + '/api/proto/v4/videoUsableUrl?vodPlayFrom=' + encodeURIComponent(src) + '&playUrl=' + encodeURIComponent(path);
    var text = httpReq(u, 'GET', null, {'Accept': 'application/x-protobuf'});
    var m = /https?:\/\/[^\x00-\x1f\x7f"\\<>]+/.exec(text || '');
    var url = m ? m[0] : '';
    return JSON.stringify({parse: 0, url: url ? resolveMaster(url) : '', header: {'User-Agent': UA}});
}

function search(wd, quick, pg) {
    var key = String(wd || '').replace(/^\s+|\s+$/g, '');
    var page = parseInt(pg, 10);
    if (!page || page < 1) page = 1;
    var maxScan = quick ? 3 : 10;
    var list = [], seen = {};
    for (var p = 1; p <= maxScan; p++) {
        var arr = fetchList('/api/v3/debug/drama/search?pagesize=100&page=' + p);
        if (!arr.length) break;
        for (var i = 0; i < arr.length; i++) {
            var x = arr[i];
            var hay = String(x.name || '') + ' ' + String(x.actor || '') + ' ' + String(x.clazz || '');
            if (!key || hay.indexOf(key) >= 0) {
                var id = String(x.id);
                if (!seen[id]) { seen[id] = 1; list.push(makeVod(x)); }
            }
        }
        if (key && list.length >= 20) break;
    }
    if (!key) list = list.slice((page - 1) * 20, page * 20);
    return JSON.stringify({list: list, page: page, pagecount: 1, total: list.length});
}
  __TB_PKGS["AppDramaPingguo"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: dubk | source: 小苹果线路二.js === */
(function () {
/**
 * 🍎小苹果线路二（Dubk / api.dbokutv.com）—— csp_ / drpy2 QuickJS 生态
 *
 * 原始配置是第三方 jar 内的 spider `csp_Dubk`（无 ext，接口全内置）。反编译 dex 后拿到真实协议：
 *   - 接口域名 https://api.dbokutv.com，所有请求必须带三个固定身份参数：
 *     sign=<固定串>&ssid=<固定串>&token=<固定串>，UA 必须是 okhttp/4.9.0，
 *     换成浏览器 UA 会被挡（宝塔 WAF 403），这也是之前直接裸测一直探不到接口的原因
 *   - 分类 /vodshow/{tid}--------{页码}---            返回 Title/FilterList/VodList/PaginationList
 *   - 详情 /voddetail/{id}
 *   - 播放 /vodplay/{集id}                             返回 HId（加密的 m3u8 直链）
 *   - 搜索 /vodsearch/--------1---?wd={关键词}&page=N  返回 JSON 数组（缺 page 参数时永远空数组）
 *   - 条目里的封面 TnId、集数 VId、播放 HId 都是「自定义 base64」：
 *     原文每 10 个字符倒序一次，再把 '.' 还原成 '='，最后做标准 base64 解码
 * 说明：站点 7 个筛选维度的 PId 是逐分类加密串，跨分类不通用，抓全量代价大，
 *       故本站 filterable=0，只用固定 8 个分类。
 * 验证命令：python tvbox_skill.py test dubk
 */
var BASE = "https://api.dbokutv.com";
var UA = "okhttp/4.9.0";
var SIGN = "jCOxrFCgGpS39gHHt7TyLLNSaGoscC1ZELShvEnx8nktkA8sVwe3u4WxAVe8";
var SSID = "MzE0NzQ5NzIzMjAxNDE5MzUxNjg1NzUwMjA2OTUwNQ..";
var TOKEN = "s4fbBSsUJv40RabAeQB9ssJ5kNBnnkI33rOpFs";

var CAT_LIST = [
    { type_id: "1", type_name: "电影" },
    { type_id: "2", type_name: "连续剧" },
    { type_id: "13", type_name: "陆剧" },
    { type_id: "15", type_name: "日韩剧" },
    { type_id: "14", type_name: "台泰剧" },
    { type_id: "20", type_name: "港剧" },
    { type_id: "21", type_name: "短剧" },
    { type_id: "4", type_name: "动漫" }
];
var DUBK_NAME = "独播库";

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var m = String(ext.site).match(/^(https?:\/\/[^\/]+)/i);
            if (m && m[1].indexOf("dbokutv") >= 0) BASE = m[1];
        }
    } catch (ex) {}
}

function str(v) { return v == null ? "" : String(v); }

function get(url) {
    try {
        var resp = req(url, { async: false, timeout: 12000, headers: { "User-Agent": UA } });
        if (typeof resp === "string") return resp;
        if (resp && typeof resp === "object") return String(resp.content || resp.body || "");
        return resp == null ? "" : String(resp);
    } catch (ex) { return ""; }
}

/** sign/ssid/token 三件套，拼成 query（不带前导 ?） */
function auth() {
    return "sign=" + SIGN + "&ssid=" + encodeURIComponent(SSID) + "&token=" + TOKEN;
}

var B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** 标准 base64 -> 二进制字符串（每字符 0~255） */
function b64bin(s) {
    var out = "", buf = 0, bits = 0, i, idx;
    for (i = 0; i < s.length; i++) {
        idx = B64C.indexOf(s.charAt(i));
        if (idx < 0) continue;
        buf = (buf << 6) | idx;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out += String.fromCharCode((buf >> bits) & 0xFF);
        }
    }
    return out;
}

/** 二进制字符串 -> UTF-8 文本 */
function utf8(bin) {
    var out = "", i = 0, c, c2, c3, c4;
    while (i < bin.length) {
        c = bin.charCodeAt(i++);
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0xE0 && i < bin.length) {
            c2 = bin.charCodeAt(i++);
            out += String.fromCharCode(((c & 0x1F) << 6) | (c2 & 0x3F));
        } else if (c < 0xF0 && i + 1 < bin.length) {
            c2 = bin.charCodeAt(i++); c3 = bin.charCodeAt(i++);
            out += String.fromCharCode(((c & 0x0F) << 12) | ((c2 & 0x3F) << 6) | (c3 & 0x3F));
        } else if (i + 2 < bin.length) {
            c2 = bin.charCodeAt(i++); c3 = bin.charCodeAt(i++); c4 = bin.charCodeAt(i++);
            out += String.fromCharCode(0x10000 + (((c & 0x07) << 18) | ((c2 & 0x3F) << 12) | ((c3 & 0x3F) << 6) | (c4 & 0x3F)));
        }
    }
    return out;
}

/** 站点自定义 base64：每 10 字符倒序 -> '.' 换回 '=' -> 标准 base64 解码 */
function dbDec(v) {
    var s = str(v), t = "", i;
    for (i = 0; i < s.length; i += 10) t += s.substr(i, 10).split("").reverse().join("");
    t = t.replace(/\./g, "=");
    t = t.replace(/-/g, "+").replace(/_/g, "/");
    try { return utf8(b64bin(t)); } catch (ex) { return ""; }
}

function fixUrl(u) {
    var s = str(u).trim();
    if (!s) return "";
    if (s.indexOf("//") === 0) return "https:" + s;
    if (s.indexOf("/") === 0) return BASE + s;
    return s;
}

function toVod(it) {
    if (!it) return null;
    var id = str(it.Id);
    if (!id && it.DId) {
        // 搜索接口只给加密 DId，解出来是 /voddetail/{id} 之类的路径，取最后一段
        var d = dbDec(it.DId);
        id = d.substring(d.lastIndexOf("/") + 1);
    }
    if (!id) return null;
    var o = { vod_id: id, vod_name: str(it.Name) };
    var pic = dbDec(it.TnId);
    if (pic && pic.indexOf("http") === 0) o.vod_pic = fixUrl(pic);
    if (it.Tag) o.vod_remarks = str(it.Tag);
    var score = parseFloat(it.Rating);
    if (score > 0) o.vod_score = score;
    return o;
}

/** 解析 /vodshow/ 或 /vodsearch/ 的条目数组 */
function mapList(arr) {
    var list = [], i, o;
    for (i = 0; i < (arr ? arr.length : 0); i++) {
        o = toVod(arr[i]);
        if (o) list.push(o);
    }
    return list;
}

function pageCountOf(pagination, pg, size) {
    var i, m;
    for (i = 0; i < (pagination ? pagination.length : 0); i++) {
        m = str(pagination[i].Name).match(/(\d+)\s*\/\s*(\d+)/);
        if (m) return parseInt(m[2], 10);
    }
    return pg + (size > 0 ? 1 : 0);
}

function listByCat(tid, pg) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(pg, 10) : 1;
    var url = BASE + "/vodshow/" + str(tid || "1") + "--------" + p + "---?" + auth();
    var j = null;
    try { j = JSON.parse(get(url)); } catch (ex) { j = null; }
    var list = mapList(j && j.VodList);
    var pc = pageCountOf(j && j.PaginationList, p, list.length);
    return { list: list, page: p, pagecount: pc, limit: list.length || 48, total: pc * (list.length || 48) };
}

function listBySearch(wd, pg) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(pg, 10) : 1;
    var url = BASE + "/vodsearch/--------1---?wd=" + encodeURIComponent(str(wd)) + "&page=" + p + "&" + auth();
    var arr = null;
    try { arr = JSON.parse(get(url)); } catch (ex) { arr = null; }
    if (!arr || Object.prototype.toString.call(arr) !== "[object Array]") arr = [];
    var list = mapList(arr);
    var pc = p + (list.length >= 20 ? 1 : 0);
    return { list: list, page: p, pagecount: pc, limit: list.length || 20, total: pc * (list.length || 20) };
}

function home(filter) {
    return JSON.stringify({ class: CAT_LIST, filters: {} });
}

function homeVod() {
    return JSON.stringify({ list: listByCat("1", 1).list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    return JSON.stringify(listByCat(tid, pg));
}

function detail(ids) {
    var vid = str(Array.isArray(ids) ? ids[0] : ids);
    if (!vid) return JSON.stringify({ list: [] });
    var j = null;
    try { j = JSON.parse(get(BASE + "/voddetail/" + encodeURIComponent(vid) + "?" + auth())); } catch (ex) { j = null; }
    if (!j || !j.Id) return JSON.stringify({ list: [] });
    var o = {
        vod_id: str(j.Id),
        vod_name: str(j.Name),
        vod_remarks: str(j.UpdateTime),
        vod_year: str(j.ReleaseYear),
        vod_area: str(j.Region),
        vod_lang: str(j.Language),
        vod_actor: str(j.Actor),
        vod_director: str(j.Director),
        vod_class: str(j.Scenario || j.Genre),
        vod_content: str(j.Description)
    };
    var pic = dbDec(j.TnId);
    if (pic && pic.indexOf("http") === 0) o.vod_pic = fixUrl(pic);
    var score = parseFloat(j.Rating);
    if (score > 0) o.vod_score = score;
    var eps = [], pl = j.Playlist || [], i, path, epId;
    for (i = 0; i < pl.length; i++) {
        path = dbDec(pl[i].VId);
        epId = path.substring(path.lastIndexOf("/") + 1);
        if (!epId) continue;
        eps.push(str(pl[i].EpisodeName || ("第" + (i + 1) + "集")) + "$" + epId);
    }
    o.vod_play_from = DUBK_NAME;
    o.vod_play_url = eps.join("#");
    return JSON.stringify({ list: [o] });
}

function play(flag, id, vipFlags) {
    var epId = str(id).replace(/^.*\//, "");
    if (!epId) return JSON.stringify({ parse: 0, url: "", header: {} });
    var j = null;
    try { j = JSON.parse(get(BASE + "/vodplay/" + encodeURIComponent(epId) + "?" + auth())); } catch (ex) { j = null; }
    var url = j ? dbDec(j.HId) : "";
    if (!url || url.indexOf("http") !== 0) return JSON.stringify({ parse: 0, url: "", header: {} });
    return JSON.stringify({ parse: 0, url: url, header: { "User-Agent": UA } });
}

function search(wd, quick, pg) {
    return JSON.stringify(listBySearch(wd, pg));
}
  __TB_PKGS["dubk"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: apprj | source: 小苹果线路三.js === */
(function () {
/**
 * 🍎小苹果线路三（AppRJ / v.rbotv.cn）—— csp_ / drpy2 QuickJS 生态
 *
 * 原始配置是第三方 jar 内的 spider `csp_AppRJ`，ext 只有 {url:"http://v.rbotv.cn", block:"线路二/CO4K"}。
 * 反编译 dex 后确认的真实协议（全部实测可用）：
 *   - 全部接口是 POST 到 http://v.rbotv.cn 的 **multipart/form-data**，
 *     每次请求带 timestamp(秒) 和 sign = md5(KEY + timestamp)，KEY 为固定串；
 *     UA 必须是 okhttp-okgo/jeasonlzy，用浏览器 UA 会撞宝塔 WAF 403
 *   - 分类树 /v3/type/top_type    -> data.list[{type_id,type_name,extend,area,lang,year}]
 *   - 分类列表 /v3/home/type_search  {type_id,limit,page,class,area,lang,year}
 *   - 搜索    /v3/home/search      {keyword,limit,page}（仅返回首页结果）
 *   - 详情    /v3/home/vod_details  {vod_id} -> data.vod_play_list[{name,ua,parse_urls,urls}]
 *   - 播放    parse_urls[i] + 集 url + "&sign=...&timestamp=..."（GET，必须不带 Referer）
 *             返回 JSON 的 url 即真实 m3u8；一条解析线挂了就换下一条
 * 验证命令：python tvbox_skill.py test apprj
 */
var BASE = "http://v.rbotv.cn";
var UA = "okhttp-okgo/jeasonlzy";
var KEY = "7gp0bnd2sr85ydii2j32pcypscoc4w6c7g5spl";
var LIMIT = "12";
var SITE = "小苹果";

function _utf8(s) {
    var out = "", i, c, c2, u;
    for (i = 0; i < s.length; i++) {
        c = s.charCodeAt(i);
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0x800) out += String.fromCharCode(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
        else if (c < 0xD800 || c >= 0xE000) out += String.fromCharCode(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
        else { i++; c2 = s.charCodeAt(i); u = 0x10000 + (((c & 0x3FF) << 10) | (c2 & 0x3FF));
            out += String.fromCharCode(0xF0 | (u >> 18), 0x80 | ((u >> 12) & 0x3F), 0x80 | ((u >> 6) & 0x3F), 0x80 | (u & 0x3F)); }
    }
    return out;
}

function md5(input) {
    var s = _utf8(String(input));
    function add(x, y) { var l = (x & 0xFFFF) + (y & 0xFFFF); return (((x >> 16) + (y >> 16) + (l >> 16)) << 16) | (l & 0xFFFF); }
    function rol(n, c) { return (n << c) | (n >>> (32 - c)); }
    function cmn(q, a, b, x, s2, t) { return add(rol(add(add(a, q), add(x, t)), s2), b); }
    function F(a, b, c, d, x, s2, t) { return cmn((b & c) | (~b & d), a, b, x, s2, t); }
    function G(a, b, c, d, x, s2, t) { return cmn((b & d) | (c & ~d), a, b, x, s2, t); }
    function H(a, b, c, d, x, s2, t) { return cmn(b ^ c ^ d, a, b, x, s2, t); }
    function I(a, b, c, d, x, s2, t) { return cmn(c ^ (b | ~d), a, b, x, s2, t); }
    var n = s.length, nb = n * 8;
    var bl = ((nb + 64) >>> 9 << 4) + 16, x = new Array(bl), i;
    for (i = 0; i < bl; i++) x[i] = 0;
    for (i = 0; i < nb; i += 8) x[i >> 5] |= (s.charCodeAt(i / 8) & 0xFF) << (i % 32);
    x[nb >> 5] |= 0x80 << (nb % 32);
    x[bl - 2] = nb;
    var a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
    for (i = 0; i < bl; i += 16) {
        var oa = a, ob = b, oc = c, od = d;
        a = F(a, b, c, d, x[i], 7, -680876936); d = F(d, a, b, c, x[i + 1], 12, -389564586);
        c = F(c, d, a, b, x[i + 2], 17, 606105819); b = F(b, c, d, a, x[i + 3], 22, -1044525330);
        a = F(a, b, c, d, x[i + 4], 7, -176418897); d = F(d, a, b, c, x[i + 5], 12, 1200080426);
        c = F(c, d, a, b, x[i + 6], 17, -1473231341); b = F(b, c, d, a, x[i + 7], 22, -45705983);
        a = F(a, b, c, d, x[i + 8], 7, 1770035416); d = F(d, a, b, c, x[i + 9], 12, -1958414417);
        c = F(c, d, a, b, x[i + 10], 17, -42063); b = F(b, c, d, a, x[i + 11], 22, -1990404162);
        a = F(a, b, c, d, x[i + 12], 7, 1804603682); d = F(d, a, b, c, x[i + 13], 12, -40341101);
        c = F(c, d, a, b, x[i + 14], 17, -1502002290); b = F(b, c, d, a, x[i + 15], 22, 1236535329);
        a = G(a, b, c, d, x[i + 1], 5, -165796510); d = G(d, a, b, c, x[i + 6], 9, -1069501632);
        c = G(c, d, a, b, x[i + 11], 14, 643717713); b = G(b, c, d, a, x[i], 20, -373897302);
        a = G(a, b, c, d, x[i + 5], 5, -701558691); d = G(d, a, b, c, x[i + 10], 9, 38016083);
        c = G(c, d, a, b, x[i + 15], 14, -660478335); b = G(b, c, d, a, x[i + 4], 20, -405537848);
        a = G(a, b, c, d, x[i + 9], 5, 568446438); d = G(d, a, b, c, x[i + 14], 9, -1019803690);
        c = G(c, d, a, b, x[i + 3], 14, -187363961); b = G(b, c, d, a, x[i + 8], 20, 1163531501);
        a = G(a, b, c, d, x[i + 13], 5, -1444681467); d = G(d, a, b, c, x[i + 2], 9, -51403784);
        c = G(c, d, a, b, x[i + 7], 14, 1735328473); b = G(b, c, d, a, x[i + 12], 20, -1926607734);
        a = H(a, b, c, d, x[i + 5], 4, -378558); d = H(d, a, b, c, x[i + 8], 11, -2022574463);
        c = H(c, d, a, b, x[i + 11], 16, 1839030562); b = H(b, c, d, a, x[i + 14], 23, -35309556);
        a = H(a, b, c, d, x[i + 1], 4, -1530992060); d = H(d, a, b, c, x[i + 4], 11, 1272893353);
        c = H(c, d, a, b, x[i + 7], 16, -155497632); b = H(b, c, d, a, x[i + 10], 23, -1094730640);
        a = H(a, b, c, d, x[i + 13], 4, 681279174); d = H(d, a, b, c, x[i], 11, -358537222);
        c = H(c, d, a, b, x[i + 3], 16, -722521979); b = H(b, c, d, a, x[i + 6], 23, 76029189);
        a = H(a, b, c, d, x[i + 9], 4, -640364487); d = H(d, a, b, c, x[i + 12], 11, -421815835);
        c = H(c, d, a, b, x[i + 15], 16, 530742520); b = H(b, c, d, a, x[i + 2], 23, -995338651);
        a = I(a, b, c, d, x[i], 6, -198630844); d = I(d, a, b, c, x[i + 7], 10, 1126891415);
        c = I(c, d, a, b, x[i + 14], 15, -1416354905); b = I(b, c, d, a, x[i + 5], 21, -57434055);
        a = I(a, b, c, d, x[i + 12], 6, 1700485571); d = I(d, a, b, c, x[i + 3], 10, -1894986606);
        c = I(c, d, a, b, x[i + 10], 15, -1051523); b = I(b, c, d, a, x[i + 1], 21, -2054922799);
        a = I(a, b, c, d, x[i + 8], 6, 1873313359); d = I(d, a, b, c, x[i + 15], 10, -30611744);
        c = I(c, d, a, b, x[i + 6], 15, -1560198380); b = I(b, c, d, a, x[i + 13], 21, 1309151649);
        a = I(a, b, c, d, x[i + 4], 6, -145523070); d = I(d, a, b, c, x[i + 11], 10, -1120210379);
        c = I(c, d, a, b, x[i + 2], 15, 718787259); b = I(b, c, d, a, x[i + 9], 21, -343485551);
        a = add(a, oa); b = add(b, ob); c = add(c, oc); d = add(d, od);
    }
    var hex = "0123456789abcdef", out = "", j, g, k;
    var arr = [a, b, c, d];
    for (j = 0; j < 4; j++) for (k = 0; k < 4; k++) { g = (arr[j] >> (k * 8)) & 0xFF; out += hex.charAt((g >> 4) & 0xF) + hex.charAt(g & 0xF); }
    return out;
}

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var m = String(ext.site).match(/^(https?:\/\/[^\/]+)/i);
            if (m && m[1].indexOf("rbotv") >= 0) BASE = m[1];
        }
    } catch (ex) {}
}

function str(v) { return v == null ? "" : String(v); }

function tsNow() {
    var t = Math.floor(new Date().getTime() / 1000);
    return String(t);
}

function signOf(ts) { return md5(KEY + ts); }

/** POST multipart/form-data（站点 okgo 客户端约定） */
function post(path, params) {
    var bd = "----AppRJFormBoundary" + tsNow() + Math.floor(Math.random() * 100000);
    var body = "", k;
    for (k in params) {
        if (!Object.prototype.hasOwnProperty.call(params, k)) continue;
        if (params[k] === "" || params[k] == null) continue;
        body += "--" + bd + "\r\n";
        body += 'Content-Disposition: form-data; name="' + k + '"\r\n\r\n';
        body += str(params[k]) + "\r\n";
    }
    body += "--" + bd + "--\r\n";
    try {
        var resp = req(BASE + path, {
            async: false,
            method: "POST",
            timeout: 15000,
            body: body,
            headers: {
                "User-Agent": UA,
                "Content-Type": "multipart/form-data; boundary=" + bd
            }
        });
        return typeof resp === "string" ? resp : (resp && resp.content ? String(resp.content) : "");
    } catch (ex) { return ""; }
}

/** 带签名参数的调用：固定塞 timestamp + sign */
function api(path, params) {
    var ts = tsNow();
    var p = params || {};
    p.timestamp = ts;
    p.sign = signOf(ts);
    var body = post(path, p), j = null;
    try { j = JSON.parse(body); } catch (ex) { j = null; }
    return j;
}

function toVod(it) {
    if (!it || !it.vod_id) return null;
    var o = {
        vod_id: str(it.vod_id),
        vod_name: str(it.vod_name),
        vod_pic: str(it.vod_pic || it.vod_pic_thumb),
        vod_remarks: str(it.vod_remarks)
    };
    if (it.vod_year) o.vod_year = str(it.vod_year);
    if (it.vod_class) o.vod_class = str(it.vod_class);
    if (it.vod_area) o.vod_area = str(it.vod_area);
    var sc = parseFloat(it.vod_score);
    if (sc > 0) o.vod_score = sc;
    return o;
}

function mapList(arr) {
    var list = [], i, o;
    for (i = 0; i < (arr ? arr.length : 0); i++) {
        o = toVod(arr[i]);
        if (o) list.push(o);
    }
    return list;
}

function listByCat(tid, pg, extend) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(pg, 10) : 1;
    var q = { type_id: str(tid || "1"), limit: LIMIT, page: String(p) };
    var ext = extend || {}, keys = ["class", "area", "lang", "year"], i, v;
    for (i = 0; i < keys.length; i++) {
        v = str(ext[keys[i]]);
        if (v && v !== "全部") q[keys[i]] = v;
    }
    var j = api("/v3/home/type_search", q);
    var list = mapList(j && j.data && j.data.list);
    var pc = p + (list.length >= parseInt(LIMIT, 10) ? 1 : 0);
    return { list: list, page: p, pagecount: pc, limit: list.length || parseInt(LIMIT, 10), total: pc * (list.length || parseInt(LIMIT, 10)) };
}

/** 分类树 + 筛选组（地区/语言这两个维度多数分类只有「全部」，为空则不出这一组） */
var FILTERS = {};

function loadFilters() {
    var j = api("/v3/type/top_type", {});
    var arr = (j && j.data && j.data.list) || [];
    var out = {}, i, it, tid, groups, dims, d, k, vals, j2, v;
    dims = [["class", "类型", "extend"], ["area", "地区", "area"], ["lang", "语言", "lang"], ["year", "年份", "year"]];
    for (i = 0; i < arr.length; i++) {
        it = arr[i];
        tid = str(it.type_id);
        groups = [];
        for (d = 0; d < dims.length; d++) {
            vals = it[dims[d][2]] || [];
            var value = [{ n: "全部", v: "" }];
            for (j2 = 0; j2 < vals.length; j2++) {
                v = str(vals[j2]);
                if (!v || v === "全部") continue;
                value.push({ n: v, v: v });
            }
            if (value.length > 1) groups.push({ key: dims[d][0], name: dims[d][1], value: value });
        }
        if (groups.length) out[tid] = groups;
    }
    FILTERS = out;
    return arr;
}

var CLASS_CACHE = null;

function classList() {
    if (CLASS_CACHE) return CLASS_CACHE;
    var arr = loadFilters(), list = [], i, o;
    for (i = 0; i < arr.length; i++) {
        o = { type_id: str(arr[i].type_id), type_name: str(arr[i].type_name) };
        // 台剧（tid=9）服务端已无片，实测 type_search 恒返回空数组，留在首页会点出空白页
        if (o.type_id && o.type_name !== "台剧") list.push(o);
    }
    CLASS_CACHE = list;
    return list;
}

function home(filter) {
    var cls = classList();
    return JSON.stringify({ class: cls, filters: FILTERS });
}

function homeVod() {
    return JSON.stringify({ list: listByCat("1", 1, {}).list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    var ext = extend || {};
    if (typeof ext === "string") { try { ext = JSON.parse(ext); } catch (ex) { ext = {}; } }
    return JSON.stringify(listByCat(tid, pg, ext));
}

/** 播放条目编码：解析线列表@@集地址@@UA@@线路名 */
function packEps(item, eps) {
    var pu = (item.parse_urls && item.parse_urls.length) ? item.parse_urls.join("@") : "";
    var out = [], i, u;
    for (i = 0; i < eps.length; i++) {
        u = eps[i];
        if (!u || !u.url) continue;
        out.push(str(u.name || (i + 1)) + "$" + [encodeURIComponent(pu), encodeURIComponent(str(u.url)), encodeURIComponent(str(item.ua || "")), encodeURIComponent(str(item.name || item.title || ""))].join("@@"));
    }
    return out.join("#");
}

function detail(ids) {
    var vid = str(Array.isArray(ids) ? ids[0] : ids);
    if (!vid) return JSON.stringify({ list: [] });
    var j = api("/v3/home/vod_details", { vod_id: vid });
    var d = j && j.data;
    if (!d || !d.vod_id) return JSON.stringify({ list: [] });
    var o = {
        vod_id: str(d.vod_id),
        vod_name: str(d.vod_name),
        vod_pic: str(d.vod_pic || d.vod_pic_thumb),
        vod_remarks: str(d.vod_remarks)
    };
    if (d.vod_year) o.vod_year = str(d.vod_year);
    if (d.vod_class) o.vod_class = str(d.vod_class);
    if (d.vod_area) o.vod_area = str(d.vod_area);
    if (d.vod_lang) o.vod_lang = str(d.vod_lang);
    if (d.vod_actor) o.vod_actor = str(d.vod_actor);
    if (d.vod_director) o.vod_director = str(d.vod_director);
    if (d.vod_blurb) o.vod_content = str(d.vod_blurb);
    else if (d.vod_content) o.vod_content = str(d.vod_content).replace(/<[^>]+>/g, "");
    var sc = parseFloat(d.vod_score);
    if (sc > 0) o.vod_score = sc;
    var pl = d.vod_play_list || [], cands = [], i, blk, blockName, eps, sc;
    for (i = 0; i < pl.length; i++) {
        blk = pl[i];
        blockName = str(blk.name || blk.title || ("线路" + (i + 1)));
        eps = packEps(blk, blk.urls || []);
        if (!eps) continue;
        // 原 ext 的 block 点名要屏蔽「线路二 / CO4K」，但实测这两条恰是当前唯一稳定可播的线，
        // 屏蔽后只剩 ffzy 上游 503 的死线，故不屏蔽，改为按可用度排序（NBY/线路二 > 线路三 > 其它）
        sc = /线路二|NBY/i.test(blockName) ? 0 : (/线路三/i.test(blockName) ? 1 : 2);
        cands.push({ name: blockName, eps: eps, sc: sc, i: i });
    }
    cands.sort(function (a, b) { return a.sc - b.sc || a.i - b.i; });
    var froms = [], urls = [];
    for (i = 0; i < cands.length; i++) { froms.push(cands[i].name); urls.push(cands[i].eps); }
    if (!froms.length) return JSON.stringify({ list: [] });
    o.vod_play_from = froms.join("$$$");
    o.vod_play_url = urls.join("$$$");
    return JSON.stringify({ list: [o] });
}

function isMedia(u) { return /\.(m3u8|mp4|flv|mkv|ts)(\?|$)/i.test(str(u)) || /m3u8|\.mp4/i.test(str(u)); }

function play(flag, id, vipFlags) {
    var parts = str(id).split("@@"), i, pu, url, ua, cand, ts, sign, body, j, real;
    pu = parts.length > 0 ? decodeURIComponent(parts[0]) : "";
    url = parts.length > 1 ? decodeURIComponent(parts[1]) : "";
    ua = parts.length > 2 ? decodeURIComponent(parts[2]) : "";
    if (!url) return JSON.stringify({ parse: 0, url: "", header: {} });
    if (!ua) ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1";
    if (pu) {
        var list = pu.split("@");
        for (i = 0; i < list.length; i++) {
            ts = tsNow(); sign = signOf(ts);
            cand = list[i] + url + "&sign=" + sign + "&timestamp=" + ts;
            body = "";
            try {
                var resp = req(cand, { async: false, timeout: 15000, headers: { "User-Agent": ua } });
                body = typeof resp === "string" ? resp : (resp && resp.content ? String(resp.content) : "");
            } catch (ex) { body = ""; }
            j = null;
            try { j = JSON.parse(body); } catch (ex) { j = null; }
            real = j ? str(j.url || j.URL || "") : "";
            if (real && real.indexOf("http") === 0) {
                return JSON.stringify({ parse: 0, url: real, header: { "User-Agent": ua } });
            }
        }
    }
    // 没有解析线或全部失败：集地址本身可能就是直链
    if (url.indexOf("http") === 0) {
        return JSON.stringify({ parse: 0, url: url, header: { "User-Agent": ua } });
    }
    return JSON.stringify({ parse: 0, url: "", header: {} });
}

function search(wd, quick, pg) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(pg, 10) : 1;
    var j = api("/v3/home/search", { keyword: str(wd), limit: LIMIT, page: String(p) });
    var list = mapList(j && j.data && j.data.list);
    var pc = p + (list.length >= parseInt(LIMIT, 10) ? 1 : 0);
    return JSON.stringify({ list: list, page: p, pagecount: pc, limit: list.length || parseInt(LIMIT, 10), total: pc * (list.length || parseInt(LIMIT, 10)) });
}
  __TB_PKGS["apprj"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: wencai | source: wencai.js === */
(function () {
/**
 * 共享文采 (https://www.hellorlgzf7sn.com/) —— csp_JpysGuard 自造 QuickJS 实现
 *
 * 与金牌影院 (https://crs84e.com/) 同源镜像：同一套 /api/mw-movie/anonymous/* 接口、
 * 同一签名密钥与同一 10000 部片库；本站默认走文采当前有效域名 hellorlgzf7sn.com。
 *
 * 直连站点匿名 JSON API（不走 881KB SSR 首页），与历史 Python 版「金牌影视.py」同链路：
 *   /api/mw-movie/anonymous/get/filer/type
 *   /api/mw-movie/anonymous/v1/get/filer/list
 *   /api/mw-movie/anonymous/v1/home/all/list
 *   /api/mw-movie/anonymous/home/hotSearch
 *   /api/mw-movie/anonymous/video/list
 *   /api/mw-movie/anonymous/video/detail?id=ID
 *   /api/mw-movie/anonymous/video/searchByWord
 *   /api/mw-movie/anonymous/v2/video/episode/url
 * 签名（按业务参数固定出现顺序，空值参数必须保留，中文用未编码原文）：
 *   sign = SHA1( hex( MD5( k1=v1&k2=v2&...&key=SIGN_KEY&t=毫秒时间戳 ) ) )
 * 注意：本站业务参数必须按接口约定顺序拼接，key/t 放最后，不能整体字典序排序。
 * 验证命令：python tvbox_skill.py test wencai
 */
var SITE_HOST = "https://www.hellorlgzf7sn.com";
var API_BASE = SITE_HOST + "/api/mw-movie";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; ) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.61 Chrome/126.0.6478.61 Not/A)Brand/8  Safari/537.36";
var SIGN_KEY = "cb808529bae6b6be45ecfab29a4889bc";
var DEVICE_ID = "11111111-1111-4111-8111-111111111111";

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var m = String(ext.site).match(/^(https?:\/\/[^/]+)/i);
            if (m) {
                SITE_HOST = m[1];
                API_BASE = SITE_HOST + "/api/mw-movie";
            }
        }
        if (ext && ext.deviceId) DEVICE_ID = String(ext.deviceId);
    } catch (ex) {}
}

function utf8Bytes(str) {
    var out = [], c, i;
    for (i = 0; i < str.length; i++) {
        c = str.charCodeAt(i);
        if (c < 128) out.push(c);
        else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
        else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return out;
}

function toHexWords(words) {
    var out = [];
    for (var i = 0; i < words.length; i++) {
        out.push(("00000000" + ((words[i] >>> 0).toString(16))).slice(-8));
    }
    return out.join("");
}

function md5Hex(str) {
    var b = utf8Bytes(str), bitLen = b.length * 8, i, j;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var lo = bitLen >>> 0, hi = Math.floor(bitLen / 4294967296);
    for (i = 0; i < 4; i++) b.push((lo >>> (i * 8)) & 255);
    for (i = 0; i < 4; i++) b.push((hi >>> (i * 8)) & 255);
    var K = [], s1 = [7, 12, 17, 22], s2 = [5, 9, 14, 20], s3 = [4, 11, 16, 23], s4 = [6, 10, 15, 21];
    for (i = 0; i < 64; i++) K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (var off = 0; off < b.length; off += 64) {
        var M = [];
        for (j = 0; j < 16; j++) M.push(b[off + 4 * j] | (b[off + 4 * j + 1] << 8) | (b[off + 4 * j + 2] << 16) | (b[off + 4 * j + 3] << 24));
        var A = a0, B = b0, C = c0, D = d0;
        for (i = 0; i < 64; i++) {
            var F, G, s;
            if (i < 16) { F = (B & C) | (~B & D); G = i; s = s1[i % 4]; }
            else if (i < 32) { F = (D & B) | (~D & C); G = (5 * i + 1) % 16; s = s2[i % 4]; }
            else if (i < 48) { F = B ^ C ^ D; G = (3 * i + 5) % 16; s = s3[i % 4]; }
            else { F = C ^ (B | ~D); G = (7 * i) % 16; s = s4[i % 4]; }
            var tmp = (A + F + K[i] + M[G]) | 0;
            var rot = ((tmp << s) | (tmp >>> (32 - s))) | 0;
            var oldD = D; D = C; C = B; B = (B + rot) | 0; A = oldD;
        }
        a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    // MD5 摘要按小端字节序输出每个 32 位字（SHA1 则是大端字序）
    var out = "";
    var words = [a0, b0, c0, d0];
    for (var wi = 0; wi < words.length; wi++) {
        var w = words[wi] >>> 0;
        for (var bj = 0; bj < 4; bj++) {
            out += ("0" + ((w >>> (bj * 8)) & 255).toString(16)).slice(-2);
        }
    }
    return out;
}

function sha1Hex(str) {
    var b = utf8Bytes(str), bitLen = b.length * 8, i, j;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
    for (i = 3; i >= 0; i--) b.push((hi >>> (i * 8)) & 255);
    for (i = 3; i >= 0; i--) b.push((lo >>> (i * 8)) & 255);
    var h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    var W = new Array(80);
    for (var off = 0; off < b.length; off += 64) {
        for (j = 0; j < 16; j++) W[j] = (b[off + 4 * j] << 24) | (b[off + 4 * j + 1] << 16) | (b[off + 4 * j + 2] << 8) | b[off + 4 * j + 3];
        for (j = 16; j < 80; j++) { var v = W[j - 3] ^ W[j - 8] ^ W[j - 14] ^ W[j - 16]; W[j] = (v << 1) | (v >>> 31); }
        var A = h0, B = h1, C = h2, D = h3, E = h4;
        for (i = 0; i < 80; i++) {
            var f, k;
            if (i < 20) { f = (B & C) | (~B & D); k = 0x5a827999; }
            else if (i < 40) { f = B ^ C ^ D; k = 0x6ed9eba1; }
            else if (i < 60) { f = (B & C) | (B & D) | (C & D); k = 0x8f1bbcdc; }
            else { f = B ^ C ^ D; k = 0xca62c1d6; }
            var tmp = (((A << 5) | (A >>> 27)) + f + E + k + W[i]) | 0;
            E = D; D = C; C = (B << 30) | (B >>> 2); B = A; A = tmp;
        }
        h0 = (h0 + A) | 0; h1 = (h1 + B) | 0; h2 = (h2 + C) | 0; h3 = (h3 + D) | 0; h4 = (h4 + E) | 0;
    }
    return toHexWords([h0, h1, h2, h3, h4]);
}

/**
 * 带签名的同步 JSON API 调用。
 * pairs: [[key, value], ...]，必须按服务端约定的固定顺序给出，空值不可省略。
 */
function api(path, pairs) {
    try {
        var ps = pairs || [], t = String(Date.now()), i;
        var rawParts = [], qParts = [];
        for (i = 0; i < ps.length; i++) {
            var k = ps[i][0], v = ps[i][1] == null ? "" : String(ps[i][1]);
            rawParts.push(k + "=" + v);
            qParts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
        }
        rawParts.push("key=" + SIGN_KEY);
        rawParts.push("t=" + t);
        var sign = sha1Hex(md5Hex(rawParts.join("&")));
        var url = API_BASE + path + (qParts.length ? "?" + qParts.join("&") : "");
        var resp = req(url, {
            async: false,
            timeout: 15000,
            headers: {
                "User-Agent": UA,
                "Accept": "application/json, text/plain, */*",
                "Referer": SITE_HOST + "/",
                "sign": sign,
                "t": t,
                "deviceid": DEVICE_ID
            }
        });
        var text = typeof resp === "string" ? resp
            : (resp && typeof resp === "object" ? String(resp.content || resp.body || "") : String(resp == null ? "" : resp));
        return text ? JSON.parse(text) : {};
    } catch (ex) { return {}; }
}

function str(v) {
    return v == null ? "" : String(v);
}

function getExt(cfg, key) {
    if (!cfg || typeof cfg !== "object") return "";
    var e = cfg[key];
    return e == null ? "" : String(e).trim();
}

/** 站点 JSON 影片对象 → TVBox vod 字段（空评分省略，避免真机反序列化异常） */
function vodItem(v) {
    if (!v || typeof v !== "object") return null;
    var o = {
        vod_id: str(v.vodId),
        vod_name: str(v.vodName),
        vod_pic: str(v.vodPic)
    };
    var fieldMap = {
        vod_sub: "vodSub", vod_class: "vodClass", vod_remarks: "vodRemarks",
        vod_year: "vodPubdate", vod_area: "vodArea", vod_actor: "vodActor",
        vod_director: "vodDirector", vod_content: "vodBlurb"
    };
    for (var k in fieldMap) {
        if (fieldMap.hasOwnProperty(k)) {
            var val = str(v[fieldMap[k]]);
            if (val) o[k] = val;
        }
    }
    if (!o.vod_year && str(v.vodYear)) o.vod_year = str(v.vodYear);
    if (!o.vod_content && str(v.vodContent)) o.vod_content = str(v.vodContent);
    if (!o.vod_remarks && str(v.vodVersion)) o.vod_remarks = str(v.vodVersion);
    var score = str(v.vodScore);
    if (score && score !== "0" && score !== "0.0") o.vod_score = score;
    return o;
}

function appendVods(list, arr, seen) {
    for (var i = 0; i < (arr || []).length; i++) {
        var o = vodItem(arr[i]);
        if (o && o.vod_id && o.vod_name && !seen[o.vod_id]) {
            seen[o.vod_id] = 1;
            list.push(o);
        }
    }
}

function filterGroup(key, name, arr, withAll) {
    var value = [], i;
    if (withAll) value.push({ n: "全部", v: "" });
    for (i = 0; i < (arr || []).length; i++) {
        var d = arr[i];
        if (d && d.itemText) {
            value.push({ n: str(d.itemText), v: str(d.itemValue != null ? d.itemValue : d.itemText) });
        }
    }
    return value.length > (withAll ? 1 : 0) ? { key: key, name: name, value: value } : null;
}

function home(filter) {
    var ct = api("/anonymous/get/filer/type", []);
    var fl = api("/anonymous/v1/get/filer/list", []);
    var classes = [], filters = {};
    var types = ct && ct.data ? ct.data : [];
    for (var i = 0; i < types.length; i++) {
        var t = types[i];
        if (!t || t.typeJumpurl) continue; // 体育直播跳转 /sports，无影片分类
        var tid = str(t.typeId);
        classes.push({ type_id: tid, type_name: str(t.typeName) });
        var d = fl && fl.data ? fl.data[tid] : null;
        if (!d) continue;
        var sortValues = [
            { n: "全部", v: "" },
            { n: "最近更新", v: "2" },
            { n: "人气高低", v: "3" },
            { n: "评分高低", v: "4" }
        ];
        if (tid === "1") sortValues.splice(1, 1);
        var groups = [
            filterGroup("type", "类型", d.typeList, true),
            filterGroup("v_class", "剧情", d.plotList, true),
            filterGroup("area", "地区", d.districtList, true),
            filterGroup("year", "年份", d.yearList, true),
            filterGroup("lang", "语言", d.languageList, true),
            { key: "sort", name: "排序", value: sortValues }
        ];
        var out = [];
        for (var j = 0; j < groups.length; j++) if (groups[j]) out.push(groups[j]);
        if (out.length) filters[tid] = out;
    }
    if (!classes.length) {
        classes = [
            { type_id: "1", type_name: "电影" },
            { type_id: "2", type_name: "电视剧" },
            { type_id: "3", type_name: "综艺" },
            { type_id: "4", type_name: "动漫" },
            { type_id: "88", type_name: "短剧" }
        ];
    }
    return JSON.stringify({ class: classes, filters: filters });
}

function homeVod() {
    var r1 = api("/anonymous/v1/home/all/list", []);
    var r2 = api("/anonymous/home/hotSearch", []);
    var list = [], seen = {};
    var data1 = r1 && r1.data ? r1.data : null;
    if (data1) {
        for (var k in data1) {
            if (data1.hasOwnProperty(k) && data1[k] && data1[k].list) {
                appendVods(list, data1[k].list, seen);
            }
        }
    }
    var data2 = r2 && r2.data ? r2.data : [];
    appendVods(list, data2, seen);
    return JSON.stringify({ list: list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    var ext = (typeof extend === "string") ? (function () { try { return JSON.parse(extend); } catch (ex) { return {}; } })() : (extend || {});
    var t = /^\d+$/.test(str(tid)) ? str(tid) : "1";
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    // 字段顺序必须与服务端签名约定一致，空值保留
    var pairs = [
        ["area", getExt(ext, "area")],
        ["filterStatus", "1"],
        ["lang", getExt(ext, "lang")],
        ["pageNum", p],
        ["pageSize", "30"],
        ["sort", getExt(ext, "sort") || "1"],
        ["sortBy", "1"],
        ["type", getExt(ext, "type")],
        ["type1", t],
        ["v_class", getExt(ext, "v_class")],
        ["year", getExt(ext, "year")]
    ];
    var j = api("/anonymous/video/list", pairs);
    var d = j && j.data ? j.data : {};
    var list = [];
    appendVods(list, d.list, {});
    var totalPage = parseInt(d.totalPage, 10) || 1;
    var totalCount = parseInt(d.totalCount, 10) || list.length;
    return JSON.stringify({
        list: list,
        page: parseInt(p, 10),
        pagecount: totalPage,
        limit: 30,
        total: totalCount
    });
}

function detail(ids) {
    var id = str(Array.isArray(ids) ? ids[0] : ids).replace(/\D/g, "");
    var j = api("/anonymous/video/detail", [["id", id]]);
    var d = j && j.data ? j.data : null;
    var o = vodItem(d);
    if (!o) return JSON.stringify({ list: [] });
    var eps = d.episodeList || d.episodelist || [];
    var play = [];
    for (var i = 0; i < eps.length; i++) {
        var e = eps[i];
        if (!e) continue;
        var nid = str(e.nid);
        if (!nid) continue;
        var nm = str(e.name) || ("第" + (i + 1) + "集");
        play.push(nm + "$" + id + "@@" + nid);
    }
    if (play.length) {
        o.vod_play_from = "共享文采";
        o.vod_play_url = play.join("#");
    }
    return JSON.stringify({ list: [o] });
}

function play(flag, id, vipFlags) {
    var raw = str(id);
    var at = raw.indexOf("@@");
    var vid = at >= 0 ? raw.substring(0, at).split("$").pop() : raw.split("$").pop();
    var nid = at >= 0 ? raw.substring(at + 2) : "";
    if (!vid || !nid) return JSON.stringify({ parse: 0, url: "", header: {} });
    var j = api("/anonymous/v2/video/episode/url", [["clientType", "1"], ["id", vid], ["nid", nid]]);
    var d = j && j.data ? j.data : null;
    var arr = d && d.list ? d.list : [];
    var url = "";
    for (var i = 0; i < arr.length; i++) {
        if (arr[i] && str(arr[i].url)) { url = str(arr[i].url); break; }
    }
    return JSON.stringify({
        parse: 0,
        url: url,
        header: { "User-Agent": UA, "Referer": SITE_HOST + "/" }
    });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    var j = api("/anonymous/video/searchByWord", [
        ["keyword", key], ["pageNum", p], ["pageSize", "40"], ["sourceCode", "1"]
    ]);
    var d = j && j.data ? j.data : null;
    var list = [], seen = {};
    if (d) {
        appendVods(list, d.result && d.result.list, seen);
        appendVods(list, d.typeResult && d.typeResult.list, seen);
    }
    return JSON.stringify({ list: list, page: parseInt(p, 10) });
}
  __TB_PKGS["wencai"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: xiguatv | source: xiguatv.js === */
(function () {
/** 西瓜TV（zhu3.xiguatv.xyz）TVBox 自造爬虫，纯 ES5。
 *  - 全站 POST /api/* 为 AES-256-CTR 加密 JSON（{data,iv}），GET /api/home 同样加密；
 *    前端内置密钥 wK05tMq7sH2aP1cQ6eB9rV3fG4hL8nDx，?lang=zh_cn 必须小写，否则搜索返回 0。
 *  - 详情 /api/video/detail 带 episodeNo 即返回对应集官方播放页 playUrl；
 *    playerUrl 指向 jx.lxyy.club 公开解析器：index.php?url= -> public.php -> 真实 m3u8。
 */
var SITE_HOST = "https://zhu3.xiguatv.xyz";
var LX_HOST = "https://jx.lxyy.club";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var AES_KEY = "wK05tMq7sH2aP1cQ6eB9rV3fG4hL8nDx";
var DEVICE_ID = "0123456789abcdef0123456789abcdef";
var PAGE_SIZE = 24;
var CHANNELS = [
    { id: "1", name: "电影" },
    { id: "2", name: "剧集" },
    { id: "3", name: "动漫" },
    { id: "4", name: "综艺" },
    { id: "5", name: "港台剧" },
    { id: "6", name: "日韩剧" },
    { id: "latest", name: "最新" },
    { id: "popular", name: "热门" }
];
var HOME_CACHE = null;
var BROWSER_SECRET = "";
var DIAG = "";

function init(cfg) {
    SITE_HOST = "https://zhu3.xiguatv.xyz";
    LX_HOST = "https://jx.lxyy.club";
    HOME_CACHE = null;
    DIAG = "";
    var e = cfg;
    try {
        if (typeof e === "string") e = JSON.parse(e);
        if (e && e.ext) {
            var ext = e.ext;
            if (typeof ext === "string") {
                try { ext = JSON.parse(ext); } catch (ex) { ext = { site: ext }; }
            }
            if (ext && ext.site) SITE_HOST = String(ext.site).split(",")[0].replace(/\/+$/, "");
            if (ext && ext.lx_host) LX_HOST = String(ext.lx_host).replace(/\/+$/, "");
        }
    } catch (ex) {}
}

/* ---------- 纯 ES5 Base64 / UTF-8 ---------- */
var B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function b64enc(bytes) {
    var out = "", i, c1, c2, c3;
    for (i = 0; i < bytes.length; i += 3) {
        c1 = bytes[i];
        c2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
        c3 = i + 2 < bytes.length ? bytes[i + 2] : 0;
        out += B64_CHARS.charAt(c1 >> 2);
        out += B64_CHARS.charAt(((c1 & 3) << 4) | (c2 >> 4));
        out += i + 1 < bytes.length ? B64_CHARS.charAt(((c2 & 15) << 2) | (c3 >> 6)) : "=";
        out += i + 2 < bytes.length ? B64_CHARS.charAt(c3 & 63) : "=";
    }
    return out;
}

function b64dec(str) {
    var s = String(str || "").replace(/[^A-Za-z0-9+/=]/g, ""), out = [], i, a, b, c, d;
    for (i = 0; i < s.length; i += 4) {
        a = B64_CHARS.indexOf(s.charAt(i));
        b = B64_CHARS.indexOf(s.charAt(i + 1));
        c = B64_CHARS.indexOf(s.charAt(i + 2));
        d = B64_CHARS.indexOf(s.charAt(i + 3));
        if (a < 0 || b < 0) break;
        out.push((a << 2) | (b >> 4));
        if (c >= 0) out.push(((b & 15) << 4) | (c >> 2));
        if (d >= 0) out.push(((c & 3) << 6) | d);
    }
    return out;
}

function utf8Encode(str) {
    var s = String(str), out = [], i, c;
    for (i = 0; i < s.length; i++) {
        c = s.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) {
            out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        } else {
            out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        }
    }
    return out;
}

function utf8Decode(bytes) {
    var out = "", i = 0, c, c2, c3;
    while (i < bytes.length) {
        c = bytes[i++];
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0xe0) {
            c2 = bytes[i++] || 0;
            out += String.fromCharCode(((c & 31) << 6) | (c2 & 63));
        } else {
            c2 = bytes[i++] || 0;
            c3 = bytes[i++] || 0;
            out += String.fromCharCode(((c & 15) << 12) | ((c2 & 63) << 6) | (c3 & 63));
        }
    }
    return out;
}

/* ---------- 纯 ES5 AES-256-CTR（QuickJS 无 crypto.subtle / BigInt） ---------- */
var AES_SBOX = [
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
    0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
    0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
    0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
    0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
    0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
    0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
    0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
    0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
];
var AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80];

function aesExpandKey(key) {
    var w = [], i, j, t, tmp, p;
    for (i = 0; i < 8; i++) w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
    for (i = 8; i < 60; i++) {
        t = w[i - 1].slice();
        if (i % 8 === 0) {
            tmp = t[0];
            t = [t[1], t[2], t[3], tmp];
            for (j = 0; j < 4; j++) t[j] = AES_SBOX[t[j]];
            t[0] ^= AES_RCON[(i / 8) - 1];
        } else if (i % 8 === 4) {
            for (j = 0; j < 4; j++) t[j] = AES_SBOX[t[j]];
        }
        p = w[i - 8];
        w.push([p[0] ^ t[0], p[1] ^ t[1], p[2] ^ t[2], p[3] ^ t[3]]);
    }
    return w;
}

function aesXtime(x) { return ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 255; }

function aesEncryptBlock(w, blk) {
    var s = blk.slice(), r, c, i, a0, a1, a2, a3, t;
    for (i = 0; i < 16; i++) s[i] ^= w[(i >> 2)][i % 4];
    for (r = 1; r <= 14; r++) {
        for (i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];
        t = [s[0], s[5], s[10], s[15], s[4], s[9], s[14], s[3], s[8], s[13], s[2], s[7], s[12], s[1], s[6], s[11]];
        s = t;
        if (r < 14) {
            for (c = 0; c < 4; c++) {
                i = 4 * c;
                a0 = s[i]; a1 = s[i + 1]; a2 = s[i + 2]; a3 = s[i + 3];
                s[i] = aesXtime(a0) ^ (aesXtime(a1) ^ a1) ^ a2 ^ a3;
                s[i + 1] = a0 ^ aesXtime(a1) ^ (aesXtime(a2) ^ a2) ^ a3;
                s[i + 2] = a0 ^ a1 ^ aesXtime(a2) ^ (aesXtime(a3) ^ a3);
                s[i + 3] = (aesXtime(a0) ^ a0) ^ a1 ^ a2 ^ aesXtime(a3);
            }
        }
        for (i = 0; i < 16; i++) s[i] ^= w[4 * r + (i >> 2)][i % 4];
    }
    return s;
}

function aesCtr(keyBytes, ivBytes, dataBytes) {
    var w = aesExpandKey(keyBytes), ctr = ivBytes.slice(), out = [], i, j, ks;
    for (i = 0; i < dataBytes.length; i += 16) {
        ks = aesEncryptBlock(w, ctr);
        for (j = 0; j < 16 && i + j < dataBytes.length; j++) out.push(dataBytes[i + j] ^ ks[j]);
        for (j = 15; j >= 0; j--) { ctr[j] = (ctr[j] + 1) & 255; if (ctr[j]) break; }
    }
    return out;
}

function randomHex(len) {
    var s = "", i;
    for (i = 0; i < len; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
}

/* ---------- HTTP 封装 ---------- */
function asText(resp) {
    if (typeof resp === "string") return resp;
    if (resp && typeof resp === "object") return String(resp.content || resp.body || resp.data || "");
    return String(resp == null ? "" : resp);
}

function httpReq(url, opt) {
    var o = opt || {}, headers = { "User-Agent": UA };
    if (o.headers) {
        for (var k in o.headers) if (Object.prototype.hasOwnProperty.call(o.headers, k)) headers[k] = o.headers[k];
    }
    return asText(req(url, {
        async: false,
        timeout: o.timeout || 15000,
        method: o.method || "GET",
        headers: headers,
        body: o.body
    }));
}

function decryptEnvelope(text) {
    var env, plain;
    try { env = JSON.parse(text); } catch (ex) { return null; }
    if (!env || typeof env !== "object") return null;
    if (env.data && env.iv) {
        try {
            plain = utf8Decode(aesCtr(utf8Encode(AES_KEY), b64dec(env.iv), b64dec(env.data)));
            return JSON.parse(plain);
        } catch (ex) { DIAG = "AES解密失败:" + ex.message; return null; }
    }
    return env;
}

function postApi(path, obj) {
    var iv = utf8Encode(randomHex(16));
    var plain = utf8Encode(JSON.stringify(obj || {}));
    var body = JSON.stringify({
        data: b64enc(aesCtr(utf8Encode(AES_KEY), iv, plain)),
        iv: b64enc(iv)
    });
    var text = httpReq(SITE_HOST + path + "?lang=zh_cn", {
        method: "POST", body: body, timeout: 15000,
        headers: {
            "Content-Type": "application/json;charset=utf-8",
            "Referer": SITE_HOST + "/index",
            "Origin": SITE_HOST
        }
    });
    return decryptEnvelope(text);
}

function getApi(path) {
    return decryptEnvelope(httpReq(SITE_HOST + path + "?lang=zh_cn", {
        timeout: 15000, headers: { "Referer": SITE_HOST + "/index" }
    }));
}

/* ---------- 卡片映射 ---------- */
function toVod(x, tid) {
    var v = {
        vod_id: String(x.id),
        vod_name: String(x.title || ""),
        vod_pic: String(x.coverUrl || x.thumbnailUrl || ""),
        vod_play_from: "西瓜TV",
        type_id: String(tid == null ? "" : tid)
    };
    var ep = Number(x.episodeCount) || 0;
    if (ep > 1) v.vod_remarks = "共" + ep + "集";
    else if (x.createdAt) v.vod_remarks = String(x.createdAt).slice(0, 10);
    if (x.year) v.vod_year = String(x.year);
    if (x.categoryName) v.vod_area = String(x.categoryName);
    return v;
}

function listResult(res, tid, page) {
    var d = (res && res.data) || {}, list = d.list || [], out = [], i;
    for (i = 0; i < list.length; i++) out.push(toVod(list[i], tid));
    var total = Number(d.total) || out.length;
    return {
        list: out,
        page: page,
        limit: PAGE_SIZE,
        total: total,
        pagecount: total > 0 ? Math.ceil(total / PAGE_SIZE) : 1
    };
}

/* ---------- 接口 ---------- */
function home(isFilter) {
    var classList = [], filters = {}, i, c;
    for (i = 0; i < CHANNELS.length; i++) {
        c = CHANNELS[i];
        classList.push({ type_id: c.id, type_name: c.name });
        filters[c.id] = [{
            key: "sort", name: "排序",
            value: [
                { n: "全部", v: "" },
                { n: "最新", v: "created_at-desc" },
                { n: "最多播放", v: "views_count-desc" },
                { n: "最多点赞", v: "like_count-desc" }
            ]
        }];
    }
    var res = getApi("/api/home");
    var secs = (res && res.data && res.data.sections) || [];
    var list = [], seen = {}, s, rows, j, it, o;
    for (i = 0; i < secs.length; i++) {
        s = secs[i];
        if (s.type !== "video_list" || !s.data || typeof s.data.length !== "number") continue;
        rows = s.data;
        for (j = 0; j < rows.length; j++) {
            it = rows[j];
            if (!it || !it.id || seen[it.id]) continue;
            seen[it.id] = 1;
            o = toVod(it, "1");
            if (!o.vod_remarks && it.createdAt) o.vod_remarks = String(it.createdAt).slice(0, 10);
            list.push(o);
        }
    }
    if (!list.length) {
        var lr = postApi("/api/video/latest", { page: 1, pageSize: PAGE_SIZE });
        list = listResult(lr, "latest", 1).list;
    }
    HOME_CACHE = list;
    return JSON.stringify({ class: classList, filters: isFilter ? filters : {}, list: list });
}

function homeVod() {
    var list = HOME_CACHE || [];
    if (!list.length) {
        var lr = postApi("/api/video/latest", { page: 1, pageSize: PAGE_SIZE });
        list = listResult(lr, "latest", 1).list;
        HOME_CACHE = list;
    }
    return JSON.stringify({ list: list, page: 1, limit: PAGE_SIZE, total: list.length, pagecount: 1 });
}

function parseExtend(extend) {
    var e = extend || {};
    if (typeof e === "string") {
        try { e = JSON.parse(e); } catch (ex) { e = {}; }
    }
    return e && typeof e === "object" ? e : {};
}

function category(tid, pg, filter, extend) {
    var id = String(tid == null ? "1" : tid).replace(/[^a-z0-9_]/gi, "");
    var page = parseInt(pg, 10) || 1;
    if (page < 1) page = 1;
    var ext = parseExtend(extend);
    var sortBy = "created_at", sortOrder = "desc";
    var sv = ext.sort || "";
    if (typeof sv === "string" && sv.indexOf("-") > 0) {
        var parts = sv.split("-");
        if (/^(created_at|views_count|like_count|updated_at)$/.test(parts[0])) sortBy = parts[0];
        if (/^(asc|desc)$/i.test(parts[1])) sortOrder = parts[1].toLowerCase();
    }
    var res = null, catId = id;
    if (/^\d+$/.test(id) && ext.sub && /^\d+$/.test(String(ext.sub))) {
        catId = String(ext.sub);
        res = postApi("/api/category/list", {
            categoryId: Number(catId), sortBy: sortBy, sortOrder: sortOrder,
            page: page, pageSize: PAGE_SIZE
        });
    } else if (/^\d+$/.test(id)) {
        res = postApi("/api/category-type/list", {
            categoryTypeId: Number(id), sortBy: sortBy, sortOrder: sortOrder,
            page: page, pageSize: PAGE_SIZE
        });
    } else if (id === "popular") {
        res = postApi("/api/video/popular", { page: page, pageSize: PAGE_SIZE });
    } else {
        res = postApi("/api/video/latest", { page: page, pageSize: PAGE_SIZE });
    }
    return JSON.stringify(listResult(res, id, page));
}

function detail(ids) {
    var raw = String(Array.isArray(ids) ? ids[0] : ids);
    var m = /(\d+)/.exec(raw);
    var vid = m ? m[1] : "";
    if (!vid) return JSON.stringify({ list: [] });
    var res = postApi("/api/video/detail", {
        videoId: Number(vid), episodeNo: 1, deviceId: DEVICE_ID
    });
    var d = res && res.data;
    if (!d || !d.id) return JSON.stringify({ list: [] });
    var eps = d.episodes || [], items = [], i, no;
    for (i = 0; i < eps.length; i++) {
        no = Number(eps[i].episodeNo) || (i + 1);
        items.push("第" + no + "集$" + vid + "|" + no);
    }
    if (!items.length) items.push("正片$" + vid + "|1");
    var v = {
        vod_id: String(d.id),
        vod_name: String(d.title || ""),
        vod_pic: String(d.coverUrl || ""),
        vod_des: String(d.description || ""),
        vod_content: String(d.description || ""),
        vod_year: d.year ? String(d.year) : "",
        vod_area: d.area ? String(d.area) : "",
        vod_remarks: (Number(d.episodeCount) || eps.length) > 1 ? "共" + (d.episodeCount || eps.length) + "集" : "",
        vod_play_from: "LX解析",
        vod_play_url: items.join("#")
    };
    if (d.categories && d.categories.length) v.type_id = String(d.categories[0].id || "");
    return JSON.stringify({ list: [v] });
}

function unescapeAttr(s) {
    return String(s || "")
        .replace(/&#34;|&quot;/g, "\"")
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">");
}

function attr(html, name) {
    var re = new RegExp("\\b" + name + "=\"([^\"]*)\"", "i");
    var m = re.exec(html || "");
    return m ? unescapeAttr(m[1]) : "";
}

function lxPublicParse(playUrl, vid, routes) {
    if (!BROWSER_SECRET) BROWSER_SECRET = randomHex(32);
    var pageUrl = LX_HOST + "/index.php?url=" + encodeURIComponent(playUrl);
    var html = httpReq(pageUrl, { timeout: 15000, headers: { "Referer": SITE_HOST + "/" } });
    if (html.indexOf("LX解析播放器") < 0) return "";
    var code = attr(html, "data-code");
    var video = attr(html, "data-video") || playUrl;
    var playerPage = attr(html, "data-player-page");
    if (attr(html, "data-public") !== "1") return "";
    var rts = routes || [];
    if (!rts.length) {
        var m = /data-initial-routes="([^"]*)"/i.exec(html);
        if (m) {
            try { rts = JSON.parse(unescapeAttr(m[1]) || "[]"); } catch (ex) { rts = []; }
        }
    }
    var attempts = [""], i;
    for (i = 0; i < rts.length; i++) if (rts[i] && rts[i].id) attempts.push(String(rts[i].id));
    for (i = 0; i < attempts.length; i++) {
        var body = JSON.stringify({
            url: video, code: code, browser: BROWSER_SECRET,
            player_page: playerPage, interface: attempts[i], excluded: [],
            caller: SITE_HOST + "/video/" + vid
        });
        var text = httpReq(LX_HOST + "/public.php", {
            method: "POST", body: body, timeout: 15000,
            headers: {
                "Content-Type": "application/json",
                "Referer": LX_HOST + "/",
                "Origin": LX_HOST
            }
        });
        var d;
        try { d = JSON.parse(text); } catch (ex) { continue; }
        if (d && d.success && /^https?:\/\//i.test(String(d.url || ""))) return String(d.url);
    }
    return "";
}

function play(flag, id, flags) {
    try {
        var raw = String(id || "");
        var parts = raw.split("|");
        var vid = /^\d+$/.test(parts[0]) ? parts[0] : "";
        var ep = parts.length > 1 ? (parseInt(parts[1], 10) || 1) : 1;
        if (!vid) return JSON.stringify({ parse: 0, url: "", msg: "无效播放标识" });
        var res = postApi("/api/video/detail", {
            videoId: Number(vid), episodeNo: ep, deviceId: DEVICE_ID
        });
        var d = res && res.data, ce = d && d.currentEpisode;
        var playUrl = ce ? String(ce.playUrl || "") : "";
        if (!playUrl) {
            var sw = postApi("/api/video/switch-episode", {
                videoId: Number(vid), episodeNo: ep, deviceId: DEVICE_ID
            });
            playUrl = (sw && sw.data && sw.data.currentEpisode && sw.data.currentEpisode.playUrl) || "";
        }
        if (!playUrl) return JSON.stringify({ parse: 0, url: "", msg: "该集暂无播放地址" });
        if (/\.m3u8(?:\?|$)/i.test(playUrl) || /\.mp4(?:\?|$)/i.test(playUrl)) {
            return JSON.stringify({ parse: 0, url: playUrl, header: { "User-Agent": UA } });
        }
        var parsed = lxPublicParse(playUrl, vid, []);
        if (parsed) return JSON.stringify({ parse: 0, url: parsed, header: { "User-Agent": UA } });
        return JSON.stringify({ parse: 0, url: "", msg: "LX公开解析失败，请换一集重试" });
    } catch (ex) {
        DIAG = "play:" + ex.message;
        return JSON.stringify({ parse: 0, url: "", msg: "播放异常: " + ex.message });
    }
}

function search(keyword, quick, pg) {
    var page = parseInt(pg, 10) || 1;
    if (page < 1) page = 1;
    var res = postApi("/api/search", {
        keyword: String(keyword || ""), page: page, pageSize: PAGE_SIZE,
        sortBy: "created_at", sortOrder: "desc"
    });
    return JSON.stringify(listResult(res, "", page));
}
  __TB_PKGS["xiguatv"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: zhuijutu | source: zhuijutu.js === */
(function () {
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
  __TB_PKGS["zhuijutu"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: kankanji | source: 看看记.js === */
(function () {
/**
 * 看看记 (https://www.kankanji.pro) —— TVBox / FongMi JS 爬虫
 *
 * 契约：export function __jsEvalReturn() 返回
 * {init, home, homeVod, category, detail, play, search}；同步 HTTP 用全局 req。
 *
 * 站点要点：
 * - 自建 PHP 人机验证：首次访问返回「人机验证」页，需 POST /robot.php 提交
 *   value=encrypt(location.href)、token=encrypt(页面内 base64 时间戳) 换取会话放行。
 *   本爬虫自维护固定 PHPSESSID 并在所有请求带 Cookie，纯 JS 实现 encrypt/base64，
 *   不依赖 btoa/Buffer/cookie jar。
 * - MACCMS (mxtheme) 页面：/type/{tid}.html 分类（1 电影 / 2 剧集 / 3 综艺 / 4 动漫）、
 *   /search/{kw}----------{pg}---.html 搜索、/video/{id}.html 详情与线路集数。
 *   分类页服务端分页失效（第 N 页返回同一批约 90 条），故缓存后本地 24 条/页切片。
 * - 播放：/play/{id}-{sid}-{nid}.html 内 var player_aaaa={...} 给出加密 vid；
 *   POST /kkjplay/api.php (vid=...) 返回 {code:200,data:{url,urlmode:2}}；
 *   urlmode=2 时用 Decode2 还原：base64 解码后从第 1 字节起每 3 取 1，
 *   落在 SC 字符表内的按 (idx+59)%62（即 -3）回退，得到明文 m3u8。
 *
 * 配置示例：
 * {
 *   "key": "kankanji", "name": "看看记", "type": 3,
 *   "api": "https://cdn.jsdelivr.net/gh/wsc7758/suoye@main/js/看看记.js",
 *   "searchable": 1, "quickSearch": 1, "filterable": 0, "changeable": 1,
 *   "ext": {"site": "https://www.kankanji.pro"}, "timeout": 12, "playerType": 1
 * }
 */
var SITE_HOST = "https://www.kankanji.pro";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var SC = "PXhw7UT1B0a9kQDKZsjIASmOezxYG4CHo5Jyfg2b8FLpEvRr3WtVnlqMidu6cN";
var B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var SESSION_ID = "k8a1c3e5b7d9f02468ace02468ace0246";
var COOKIE = "PHPSESSID=" + SESSION_ID;
var CAT_TYPES = [["1", "电影"], ["2", "剧集"], ["3", "综艺"], ["4", "动漫"]];
var PAGE_SIZE = 24;
var CAT_CACHE = {};

function init(cfg) {
    SITE_HOST = "https://www.kankanji.pro";
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        if (e && e.ext) {
            var ext = typeof e.ext === "string" ? (function () { try { return JSON.parse(e.ext); } catch (x) { return {}; } })() : e.ext;
            if (ext && ext.site) {
                var s = String(ext.site).split(",")[0].replace(/\/+$/, "");
                if (s) SITE_HOST = s;
            }
        }
    } catch (ex) {}
}

/* ---------- 纯 JS base64（不依赖 btoa / Buffer / TextEncoder） ---------- */
function b64encode(str) {
    var out = "", i = 0, len = str.length, c1, c2, c3;
    while (i < len) {
        c1 = str.charCodeAt(i++) & 255;
        if (i === len) { out += B64C.charAt(c1 >> 2) + B64C.charAt((c1 & 3) << 4) + "=="; break; }
        c2 = str.charCodeAt(i++);
        if (i === len) {
            out += B64C.charAt(c1 >> 2) + B64C.charAt(((c1 & 3) << 4) | (c2 >> 4)) + B64C.charAt((c2 & 15) << 2) + "=";
            break;
        }
        c3 = str.charCodeAt(i++);
        out += B64C.charAt(c1 >> 2) + B64C.charAt(((c1 & 3) << 4) | (c2 >> 4)) +
            B64C.charAt(((c2 & 15) << 2) | (c3 >> 6)) + B64C.charAt(c3 & 63);
    }
    return out;
}

function b64decode(str) {
    var s = String(str == null ? "" : str).replace(/[^A-Za-z0-9+/=]/g, "");
    var out = [], i = 0, c1, c2, c3, c4;
    while (i < s.length) {
        c1 = B64C.indexOf(s.charAt(i++)); if (c1 < 0) break;
        c2 = i < s.length ? B64C.indexOf(s.charAt(i++)) : -1; if (c2 < 0) break;
        out.push(((c1 << 2) | (c2 >> 4)) & 255);
        if (i >= s.length || s.charAt(i) === "=") break;
        c3 = B64C.indexOf(s.charAt(i++)); if (c3 < 0) break;
        out.push((((c2 & 15) << 4) | (c3 >> 2)) & 255);
        if (i >= s.length || s.charAt(i) === "=") break;
        c4 = B64C.indexOf(s.charAt(i++)); if (c4 < 0) break;
        out.push((((c3 & 3) << 6) | c4) & 255);
    }
    return out;
}

/* ---------- 防火墙人机验证：robot.php 握手 ---------- */
function robotEncrypt(s) {
    var out = "", i, idx, code, r1, r2, ts = (new Date()).getTime();
    for (i = 0; i < s.length; i++) {
        idx = SC.indexOf(s.charAt(i));
        code = idx >= 0 ? SC.charAt((idx + 3) % 62) : s.charAt(i);
        r1 = SC.charAt((i * 7 + ts) % 62);
        r2 = SC.charAt((i * 11 + ts + 7) % 62);
        out += r1 + code + r2;
    }
    return b64encode(out);
}

function rawReq(url, opt) {
    var o = opt || {}, hd = {
        "User-Agent": UA,
        "Cookie": COOKIE,
        "Referer": o.referer || (SITE_HOST + "/")
    };
    if (o.headers) {
        for (var k in o.headers) if (Object.prototype.hasOwnProperty.call(o.headers, k)) hd[k] = o.headers[k];
    }
    var r = req(url, {
        async: false,
        timeout: 15000,
        method: o.method || "GET",
        body: o.body || "",
        headers: hd
    });
    if (typeof r === "string") return r;
    if (r && typeof r === "object") {
        if (r.content != null) return String(r.content);
        if (r.body != null) return String(r.body);
    }
    return r == null ? "" : String(r);
}

function httpGet(path, referer, depth) {
    var url = /^https?:\/\//i.test(path) ? path : SITE_HOST + path;
    var body = rawReq(url, { referer: referer });
    if (body && body.indexOf("/robot.php") >= 0 && body.indexOf("人机验证") >= 0 && (depth || 0) < 2) {
        var m = body.match(/encrypt\("([^"]+)"\)/);
        if (m) {
            var data = "value=" + encodeURIComponent(robotEncrypt(encodeURI(url))) +
                "&token=" + encodeURIComponent(robotEncrypt(m[1]));
            rawReq(SITE_HOST + "/robot.php", {
                method: "POST",
                body: data,
                headers: { "Content-Type": "application/x-www-form-urlencoded" }
            });
            return httpGet(path, referer, (depth || 0) + 1);
        }
    }
    return body;
}

function httpPost(path, body, depth) {
    var url = /^https?:\/\//i.test(path) ? path : SITE_HOST + path;
    var res = rawReq(url, {
        method: "POST",
        body: body,
        headers: { "Content-Type": "application/x-www-form-urlencoded" }
    });
    if (res && res.indexOf("/robot.php") >= 0 && res.indexOf("人机验证") >= 0 && (depth || 0) < 2) {
        httpGet(SITE_HOST + "/", "", 0);
        return httpPost(path, body, (depth || 0) + 1);
    }
    return res;
}

/* ---------- Decode2：/kkjplay/api.php 返回的 urlmode=2 密文 ---------- */
function decode2(s) {
    var raw = b64decode(s), out = [], i, ch, idx;
    for (i = 1; i < raw.length; i += 3) {
        ch = String.fromCharCode(raw[i]);
        idx = SC.indexOf(ch);
        out.push(idx >= 0 ? SC.charAt((idx + 59) % 62) : ch);
    }
    return out.join("");
}

function clean(s) {
    return String(s == null ? "" : s)
        .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
        .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")
        .replace(/^\s+|\s+$/g, "");
}

/* ---------- 卡片解析 ---------- */
function parsePosterItems(html) {
    var list = [], re = /<a\s+href="\/video\/(\d+)\.html"[^>]*class="module-poster-item[^"]*"[^>]*>([\s\S]*?)<\/a>/g, m, blk, img, note, title;
    while ((m = re.exec(html)) !== null) {
        blk = m[2];
        img = blk.match(/data-original="([^"]+)"/);
        note = blk.match(/class="module-item-note">([^<]*)</);
        title = blk.match(/class="module-poster-item-title">([^<]*)</);
        var name = clean(title ? title[1] : "");
        if (!name) {
            var alt = blk.match(/alt="([^"]+)"/);
            name = clean(alt ? alt[1] : "");
        }
        if (!name) continue;
        var item = { vod_id: m[1], vod_name: name, vod_pic: img ? img[1] : "" };
        if (note && clean(note[1])) item.vod_remarks = clean(note[1]);
        list.push(item);
    }
    return list;
}

function parseCardItems(html) {
    var list = [], re = /<div class="module-card-item module-item">([\s\S]*?)<div class="module-card-item-footer">/g, m, blk, hid, img, tit, info;
    while ((m = re.exec(html)) !== null) {
        blk = m[1];
        hid = blk.match(/href="\/video\/(\d+)\.html"/);
        img = blk.match(/data-original="([^"]+)"/);
        tit = blk.match(/class="module-card-item-title">[\s\S]*?<strong>([^<]*)<\/strong>/);
        info = blk.match(/class="module-info-item-content">([^<]*)/);
        var name = clean(tit ? tit[1] : "");
        if (!hid || !name) continue;
        var item = { vod_id: hid[1], vod_name: name, vod_pic: img ? img[1] : "" };
        if (info && clean(info[1])) item.vod_remarks = clean(info[1]);
        list.push(item);
    }
    return list;
}

function getTypes(html) {
    // 首页各分类模块按「有影片卡片」判定有效分类（源站综艺模块为空，不展示空分类）
    var out = [], re = /class="module-title"><a href="\/type\/(\d+)\.html"[^>]*>([^<]+)/g, m;
    while ((m = re.exec(html)) !== null) {
        var next = html.indexOf('class="module-heading"', m.index + 20);
        var blk = html.slice(m.index, next > 0 ? next : m.index + 40000);
        if (blk.indexOf('/video/') < 0) continue;
        out.push({ type_id: m[1], type_name: clean(m[2]) });
    }
    return out.length ? out : (function () {
        var r = [];
        for (var i = 0; i < CAT_TYPES.length; i++) r.push({ type_id: CAT_TYPES[i][0], type_name: CAT_TYPES[i][1] });
        return r;
    })();
}

/* ---------- 接口实现 ---------- */
function home(refresh) {
    var html = httpGet("/");
    var cls = getTypes(html);
    return JSON.stringify({ class: cls, filters: {} });
}

function homeVod() {
    var html = httpGet("/");
    var list = parsePosterItems(html);
    var out = [], i, n = Math.min(list.length, 40);
    for (i = 0; i < n; i++) out.push(list[i]);
    return JSON.stringify({ list: out });
}

function category(tid, pg, filter, extend) {
    var id = String(tid || "1"), page = parseInt(pg, 10);
    if (!page || page < 1) page = 1;
    if (!CAT_CACHE[id]) {
        var html = httpGet("/type/" + encodeURIComponent(id) + ".html");
        CAT_CACHE[id] = parsePosterItems(html);
    }
    var all = CAT_CACHE[id] || [], start = (page - 1) * PAGE_SIZE;
    return JSON.stringify({
        page: page,
        pagecount: Math.max(1, Math.ceil(all.length / PAGE_SIZE)),
        total: all.length,
        list: all.slice(start, start + PAGE_SIZE)
    });
}

function detail(id) {
    var vid = String(id || "").match(/(\d+)/);
    vid = vid ? vid[1] : "";
    var html = httpGet("/video/" + vid + ".html");
    var t = html.match(/<title[^>]*>([^<]*)<\/title>/);
    var name = t ? clean(t[1].split("详情介绍")[0]) : "";
    var pic = html.match(/data-original="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
    var intro = html.match(/class="module-info-introduction-content">([\s\S]*?)<\/div>/);

    var froms = [], urls = [], seen = {};
    var tabRe = /<div class="module-tab-item tab-item" data-dropdown-value="([^"]*)"><span>([^<]*)<\/span>/g, tm;
    while ((tm = tabRe.exec(html)) !== null) {
        froms.push(clean(tm[2]) || clean(tm[1]) || ("线路" + (froms.length + 1)));
    }
    var epRe = /<a\s+class="module-play-list-link"\s+href="\/play\/(\d+)-(\d+)-(\d+)\.html"[^>]*title="([^"]*)"><span>([^<]*)<\/span><\/a>/g, em;
    while ((em = epRe.exec(html)) !== null) {
        var sid = parseInt(em[2], 10), key = String(sid);
        if (!seen[key]) { seen[key] = []; }
        var epName = clean(em[5]) || clean(em[4]) || ("第" + (seen[key].length + 1) + "集");
        seen[key].push(epName + "$" + "/play/" + em[1] + "-" + em[2] + "-" + em[3] + ".html");
    }
    var sids = Object.keys(seen).sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); });
    for (var i = 0; i < sids.length; i++) {
        froms[i] = froms[i] || ("线路" + (i + 1));
        urls.push(seen[sids[i]].join("#"));
    }
    var vod = { vod_id: vid, vod_name: name, vod_pic: pic ? pic[1] : "" };
    if (intro && clean(intro[1])) vod.vod_content = clean(intro[1]);
    if (froms.length && urls.length) {
        vod.vod_play_from = froms.slice(0, urls.length).join("$$$");
        vod.vod_play_url = urls.join("$$$");
    }
    return JSON.stringify({ list: [vod] });
}

function play(flag, play_url) {
    var input = String(play_url || flag || "");
    var url = parsePlayUrl(input);
    return JSON.stringify({ url: url, parse: 0 });
}

function parsePlayUrl(input) {
    var m = input.match(/\/play\/(\d+)-(\d+)-(\d+)\.html/);
    var path;
    if (m) {
        path = "/play/" + m[1] + "-" + m[2] + "-" + m[3] + ".html";
    } else {
        var idm = input.match(/(\d+)/);
        if (!idm) return "";
        path = "/play/" + idm[1] + "-1-1.html";
    }
    var html = httpGet(path);
    var p = html.indexOf("var player_aaaa=");
    if (p < 0) return "";
    var e = html.indexOf("</script>", p);
    if (e < 0) return "";
    var data;
    try {
        data = JSON.parse(html.slice(p + 16, e).replace(/;\s*$/, "").trim());
    } catch (ex) { return ""; }
    var vid = data && data.url;
    if (!vid) return "";
    // api.php 对同一 vid 随机返回 urlmode=1/2（约 3:1 偏向 2）；
    // urlmode=2 可用纯 JS Decode2 直解明文，urlmode=1 为混淆分支，重试取 urlmode=2
    for (var attempt = 0; attempt < 6; attempt++) {
        var resp = httpPost("/kkjplay/api.php", "vid=" + encodeURIComponent(vid));
        var j;
        try { j = JSON.parse(resp); } catch (ex2) { continue; }
        var d2 = j && j.data;
        if (!d2 || !d2.url) continue;
        if (d2.urlmode === 1 || d2.urlmode === "1") continue;
        var url = decode2(d2.url);
        if (/^https?:\/\//i.test(url)) return url;
    }
    return "";
}

function search(wd, st) {
    var kw = String(wd == null ? "" : wd).trim();
    if (!kw) return JSON.stringify({ page: 1, pagecount: 1, total: 0, list: [] });
    var pg = parseInt(st, 10);
    if (!pg || pg < 1) pg = 1;
    var path = pg === 1
        ? "/search/" + encodeURIComponent(kw) + "-------------.html"
        : "/search/" + encodeURIComponent(kw) + "----------" + pg + "---.html";
    var html = httpGet(path);
    var list = parseCardItems(html);
    return JSON.stringify({ page: pg, pagecount: Math.max(1, pg), total: list.length, list: list });
}
  __TB_PKGS["kankanji"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: tvfans | source: DestinyTV.js === */
(function () {
/**
 * Destiny TV (https://www.tvfans.top/) —— csp_ / drpy2 QuickJS 生态
 *
 * React Router v7 SSR 站点（首页 HTML 416KB），全部走轻量 .data / /api 端点：
 *   /vod/type/1.data?...          分类、筛选器、导航树
 *   /_.data?_routes=routes/home   首页最新/热播
 *   /vod/type/{tid}.data?page=N   分类列表（支持 page/year/class/area/lang/letter/by）
 *   /vod/detail/{id}.data         详情与 playList（线路 + 集数 sid/nid）
 *   /search.data?wd=X&page=N      搜索
 *   /api/crypto/public-key        RSA 公钥（v1 响应解密钥）
 *   /api/vod/{id}/play            AES-256-GCM 加密的明文 m3u8 播放表
 * 加密响应协议（x-enc: 1, x-enc-v: 1）：
 *   key = RSAES-PKCS1-v1_5_PublicDecrypt(k, pubKey(n,e))  // 32 字节 AES-256 密钥
 *   plaintext = AES-256-GCM-Decrypt(key, iv, d || t, AAD="")
 * 纯 JS 实现（16 位分组大整数模幂 + AES-256 加密块 + 字节数组 GHASH），不使用 BigInt / crypto.subtle / TextEncoder，兼容 TVBox QuickJS。
 * 验证命令：python tvbox_skill.py test tvfans
 */
var SITE_HOST = "https://www.tvfans.top";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var HOME_CACHE = null;
var PUBKEY_CACHE = null;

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

/* ---------------- 基础工具（不依赖 TextEncoder/atob） ---------------- */

function utf8Bytes(str) {
    var out = [], c, i;
    for (i = 0; i < str.length; i++) {
        c = str.charCodeAt(i);
        if (c < 128) out.push(c);
        else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
        else if ((c & 0xfc00) === 0xd800 && i + 1 < str.length) {
            var c2 = str.charCodeAt(i + 1);
            var cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
            i++;
            out.push(240 | (cp >> 18), 128 | ((cp >> 12) & 63), 128 | ((cp >> 6) & 63), 128 | (cp & 63));
        } else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return out;
}

function utf8Str(bytes) {
    var out = "", i = 0, c, c2, c3, cp;
    while (i < bytes.length) {
        c = bytes[i++];
        if (c < 128) { out += String.fromCharCode(c); continue; }
        if (c < 224 && i < bytes.length) {
            c2 = bytes[i++];
            out += String.fromCharCode(((c & 31) << 6) | (c2 & 63));
        } else if (c < 240 && i + 1 < bytes.length) {
            c2 = bytes[i++]; c3 = bytes[i++];
            out += String.fromCharCode(((c & 15) << 12) | ((c2 & 63) << 6) | (c3 & 63));
        } else if (i + 2 < bytes.length) {
            c2 = bytes[i++]; c3 = bytes[i++];
            var c4 = bytes[i++];
            cp = (((c & 7) << 18) | ((c2 & 63) << 12) | ((c3 & 63) << 6) | (c4 & 63)) - 0x10000;
            out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
        }
    }
    return out;
}

function b64decode(s) {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var out = [], i = 0, n, c1, c2, c3, c4;
    s = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "");
    while (i < s.length) {
        c1 = chars.indexOf(s.charAt(i++)); if (c1 < 0) break;
        c2 = i < s.length ? chars.indexOf(s.charAt(i++)) : -1; if (c2 < 0) break;
        out.push((c1 << 2) | (c2 >> 4));
        c3 = i < s.length ? chars.indexOf(s.charAt(i++)) : -1; if (c3 < 0) break;
        out.push(((c2 & 15) << 4) | (c3 >> 2));
        c4 = i < s.length ? chars.indexOf(s.charAt(i++)) : -1; if (c4 < 0) break;
        out.push(((c3 & 3) << 6) | c4);
    }
    return out;
}

/* ---------------- 纯 16 位分组大整数（不使用 BigInt，兼容 TVBox QuickJS） ----------------
 * TVBox 内置 QuickJS 通常未编译 CONFIG_BIGNUM，0n / BigInt() 会直接 SyntaxError 导致整站空白。
 * 全部运算用 Number 整数完成：16 位 limb 相乘最大 65535*65535+65535+65535 = 2^32-1 < 2^53，精确无溢出。
 */
function bytesToLimbs(b) {
    var out = [], i, lo, hi;
    for (i = b.length - 1; i >= 0; i -= 2) {
        lo = b[i];
        hi = i - 1 >= 0 ? b[i - 1] : 0;
        out.push(hi * 256 + lo);
    }
    return out.length ? out : [0];
}

function limbsToBytes(limbs, len) {
    var out = [], i, k, v, p;
    for (i = 0; i < len; i++) out.push(0);
    for (k = 0; k < limbs.length; k++) {
        v = limbs[k];
        p = len - 1 - 2 * k;
        if (p >= 0) out[p] = v % 256;
        if (p - 1 >= 0) out[p - 1] = Math.floor(v / 256);
    }
    return out;
}

function bytesToSmallInt(b) {
    var v = 0, i;
    for (i = 0; i < b.length; i++) v = v * 256 + b[i];
    return v;
}

function trimLimbs(a) {
    var n = a.length;
    while (n > 1 && a[n - 1] === 0) n--;
    return n === a.length ? a : a.slice(0, n);
}

function cmpLimbs(a, b) {
    var x = trimLimbs(a), y = trimLimbs(b), i;
    if (x.length !== y.length) return x.length < y.length ? -1 : 1;
    for (i = x.length - 1; i >= 0; i--) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
}

function subLimbs(a, b) {
    var out = [], borrow = 0, i, v;
    for (i = 0; i < a.length; i++) {
        v = a[i] - borrow - (i < b.length ? b[i] : 0);
        if (v < 0) { v += 65536; borrow = 1; } else borrow = 0;
        out.push(v);
    }
    return trimLimbs(out);
}

function mulLimbs(a, b) {
    var out = [], i, j, t, carry, k;
    for (i = 0; i < a.length + b.length; i++) out.push(0);
    for (i = 0; i < a.length; i++) {
        carry = 0;
        for (j = 0; j < b.length; j++) {
            t = a[i] * b[j] + out[i + j] + carry;
            out[i + j] = t % 65536;
            carry = Math.floor(t / 65536);
        }
        k = i + b.length;
        while (carry > 0) {
            t = out[k] + carry;
            out[k] = t % 65536;
            carry = Math.floor(t / 65536);
            k++;
        }
    }
    return trimLimbs(out);
}

function modLimbs(a, n) {
    var r = [0], i, j, k, bit, carry, v;
    a = trimLimbs(a);
    n = trimLimbs(n);
    if (cmpLimbs(a, n) < 0) return a;
    for (i = a.length - 1; i >= 0; i--) {
        for (j = 15; j >= 0; j--) {
            bit = (a[i] >> j) & 1;
            carry = bit;
            for (k = 0; k < r.length; k++) {
                v = r[k] * 2 + carry;
                r[k] = v % 65536;
                carry = Math.floor(v / 65536);
            }
            if (carry > 0) r.push(carry);
            r = trimLimbs(r);
            if (cmpLimbs(r, n) >= 0) r = subLimbs(r, n);
        }
    }
    return r;
}

/** RSA 公钥小指数模幂：c^e mod n */
function modPowSmallExp(base, exp, n) {
    var res = [1];
    base = modLimbs(base, n);
    while (exp > 0) {
        if (exp % 2 === 1) res = modLimbs(mulLimbs(res, base), n);
        base = modLimbs(mulLimbs(base, base), n);
        exp = Math.floor(exp / 2);
    }
    return res;
}

function str(v) { return v == null ? "" : String(v); }
function getExt(cfg, key) {
    if (!cfg || typeof cfg !== "object") return "";
    return cfg[key] == null ? "" : String(cfg[key]).trim();
}

/* ---------------- HTTP + Turbo-Stream 解码 ---------------- */

function httpJson(path, qs) {
    try {
        var url = SITE_HOST + path + (qs && qs.length ? "?" + qs.join("&") : "");
        var resp = req(url, {
            async: false,
            timeout: 15000,
            headers: {
                "User-Agent": UA,
                "Accept": "application/json, text/plain, */*",
                "Referer": SITE_HOST + "/"
            }
        });
        var text = typeof resp === "string" ? resp
            : (resp && typeof resp === "object" ? String(resp.content || resp.body || "") : String(resp == null ? "" : resp));
        return text ? JSON.parse(text) : {};
    } catch (ex) { return {}; }
}

/** React Router / turbo-stream 扁平数组解码：{"_keyIdx": valIdx} 为引用，整数 chunk 为字面值 */
function decodeStream(arr) {
    if (!Array.isArray(arr) || !arr.length) return {};
    function resolve(i) {
        if (typeof i !== "number" || i < 0 || i >= arr.length) return null;
        var v = arr[i], o, k, vi;
        if (Array.isArray(v)) {
            o = [];
            for (vi = 0; vi < v.length; vi++) o.push(typeof v[vi] === "number" ? resolve(v[vi]) : v[vi]);
            return o;
        }
        if (v && typeof v === "object") {
            o = {};
            for (k in v) {
                if (v.hasOwnProperty(k)) {
                    var m = /^_(\d+)$/.exec(k);
                    if (m) o[arr[parseInt(m[1], 10)]] = resolve(v[k]);
                    else o[k] = typeof v[k] === "number" ? resolve(v[k]) : v[k];
                }
            }
            return o;
        }
        return v;
    }
    return resolve(0);
}

/* ---------------- 纯 JS RSA(PKCS#1 v1.5 公钥解密) + AES-256-GCM ---------------- */

function derTLV(b, i) {
    var tag = b[i++], len = b[i++], n;
    if (len & 128) {
        n = len & 127;
        len = 0;
        while (n-- > 0) len = len * 256 + b[i++];
    }
    return { tag: tag, start: i, end: i + len };
}

function parseSpki(bytes) {
    var t = derTLV(bytes, 0);
    if (t.tag !== 48) return null;
    var i = derTLV(bytes, t.start);       // AlgorithmIdentifier SEQUENCE
    if (i.tag !== 48) return null;
    var bs = derTLV(bytes, i.end);        // BIT STRING
    if (bs.tag !== 3) return null;
    var rsa = derTLV(bytes, bs.start + 1);
    if (rsa.tag !== 48) return null;
    var p1 = derTLV(bytes, rsa.start);
    var p2 = derTLV(bytes, p1.end);
    if (p1.tag !== 2 || p2.tag !== 2) return null;
    return {
        n: bytesToLimbs(bytes.slice(p1.start, p1.end)),
        e: bytesToSmallInt(bytes.slice(p2.start, p2.end))
    };
}

function rsaPublicDecryptKey(cipherBytes, pub) {
    var c = bytesToLimbs(cipherBytes);
    if (cmpLimbs(c, pub.n) >= 0) return null;
    var plain = limbsToBytes(modPowSmallExp(c, pub.e, pub.n), 256);
    if (plain[0] !== 0 || (plain[1] !== 1 && plain[1] !== 2)) return null;
    var idx = -1, i;
    for (i = 2; i < plain.length; i++) if (plain[i] === 0) { idx = i; break; }
    if (idx < 10) return null;
    var key = plain.slice(idx + 1);
    return key.length >= 16 ? key.slice(key.length - 32) : null;
}

var AES_SBOX = [
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
    0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
    0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
    0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
    0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
    0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
    0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
    0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
    0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
];
var AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80];

function aesExpandKey(key) {
    var w = [], i, j, t;
    for (i = 0; i < 8; i++) w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
    for (i = 8; i < 60; i++) {
        t = w[i - 1].slice();
        if (i % 8 === 0) {
            var tmp = t[0];
            t = [t[1], t[2], t[3], tmp];
            for (j = 0; j < 4; j++) t[j] = AES_SBOX[t[j]];
            t[0] ^= AES_RCON[(i / 8) - 1];
        } else if (i % 8 === 4) {
            for (j = 0; j < 4; j++) t[j] = AES_SBOX[t[j]];
        }
        var p = w[i - 8];
        w.push([p[0] ^ t[0], p[1] ^ t[1], p[2] ^ t[2], p[3] ^ t[3]]);
    }
    return w;
}

function xtime(x) { return ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 255; }

/** AES-256 加密单个 16 字节块（GCM 只需加密方向） */
function aesEncryptBlock(w, blk) {
    var s = blk.slice(), r, c, i, a0, a1, a2, a3, t;
    for (i = 0; i < 16; i++) s[i] ^= w[(i >> 2)][i % 4];
    for (r = 1; r <= 14; r++) {
        for (i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];
        t = [s[0], s[5], s[10], s[15], s[4], s[9], s[14], s[3], s[8], s[13], s[2], s[7], s[12], s[1], s[6], s[11]];
        s = t;
        if (r < 14) {
            for (c = 0; c < 4; c++) {
                i = 4 * c;
                a0 = s[i]; a1 = s[i + 1]; a2 = s[i + 2]; a3 = s[i + 3];
                s[i] = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;
                s[i + 1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3;
                s[i + 2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3);
                s[i + 3] = (xtime(a0) ^ a0) ^ a1 ^ a2 ^ xtime(a3);
            }
        }
        for (i = 0; i < 16; i++) s[i] ^= w[4 * r + (i >> 2)][i % 4];
    }
    return s;
}

function zero16() {
    var a = [], i;
    for (i = 0; i < 16; i++) a.push(0);
    return a;
}

/** GHASH 有限域乘法（16 字节数组，MSB 优先，模 x^128+x^7+x^2+x+1；不依赖 BigInt） */
function gfMul(y, x) {
    var z = zero16(), a = x.slice(), i, j, bit, lsb, carry, tmp;
    for (i = 0; i < 128; i++) {
        bit = (y[i >> 3] >> (7 - (i & 7))) & 1;
        if (bit) for (j = 0; j < 16; j++) z[j] ^= a[j];
        lsb = a[15] & 1;
        carry = 0;
        for (j = 0; j < 16; j++) {
            tmp = a[j];
            a[j] = (tmp >> 1) | (carry << 7);
            carry = tmp & 1;
        }
        if (lsb) a[0] ^= 0xe1;
    }
    return z;
}

/** GHASH：密文按 16 字节分块（末块右侧补零），最后一块为 64 位大端密文比特长度 */
function ghashBlocks(h, cipher, lenBlk) {
    var y = zero16(), i, j, blk;
    for (i = 0; i + 16 <= cipher.length; i += 16) {
        for (j = 0; j < 16; j++) y[j] ^= cipher[i + j];
        y = gfMul(y, h);
    }
    if (i < cipher.length) {
        blk = zero16();
        for (j = 0; i + j < cipher.length; j++) blk[j] = cipher[i + j];
        for (j = 0; j < 16; j++) y[j] ^= blk[j];
        y = gfMul(y, h);
    }
    for (j = 0; j < 16; j++) y[j] ^= lenBlk[j];
    return gfMul(y, h);
}

/** AES-256-GCM 解密（iv 12 字节，无 AAD；tag 16 字节） */
function aesGcmDecrypt(key, iv, cipher, tag) {
    if (key.length !== 32 || iv.length !== 12 || tag.length !== 16) return null;
    var w = aesExpandKey(key), i, j, ctr, ks, out = [], j0, h, y, lenBlk, s, ok;
    j0 = iv.concat([0, 0, 0, 1]);
    h = aesEncryptBlock(w, zero16());
    lenBlk = zero16();
    var bits = cipher.length * 8;
    for (i = 0; i < 8; i++) lenBlk[15 - i] = Math.floor(bits / Math.pow(256, i)) % 256;
    y = ghashBlocks(h, cipher, lenBlk);
    s = aesEncryptBlock(w, j0);
    ok = true;
    for (i = 0; i < 16; i++) if ((y[i] ^ s[i]) !== tag[i]) { ok = false; break; }
    if (!ok) return null;
    ctr = j0.slice();
    for (i = 0; i < cipher.length; i += 16) {
        var carry = 1;
        for (j = 15; j >= 12; j--) { ctr[j] = (ctr[j] + carry) & 255; carry = ctr[j] === 0 ? 1 : 0; if (!carry) break; }
        ks = aesEncryptBlock(w, ctr);
        for (j = 0; j < 16 && i + j < cipher.length; j++) out.push(cipher[i + j] ^ ks[j]);
    }
    return utf8Str(out);
}

function getPubKey() {
    if (PUBKEY_CACHE) return PUBKEY_CACHE;
    var j = httpJson("/api/crypto/public-key", []);
    if (j && j.publicKey) {
        var der = b64decode(String(j.publicKey).replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""));
        PUBKEY_CACHE = parseSpki(der);
    }
    return PUBKEY_CACHE;
}

function fetchPlayList(vodId) {
    var pub = getPubKey();
    if (!pub) return {};
    var j = httpJson("/api/vod/" + encodeURIComponent(vodId) + "/play", []);
    if (!j || !j.k || !j.d || !j.iv) return {};
    var aesKey = rsaPublicDecryptKey(b64decode(j.k), pub);
    if (!aesKey) return {};
    var plain = aesGcmDecrypt(aesKey, b64decode(j.iv), b64decode(j.d), b64decode(j.t || ""));
    if (!plain) return {};
    try { return JSON.parse(plain); } catch (ex) { return {}; }
}

/* ---------------- TVBox 数据映射 ---------------- */

function vodItem(v) {
    if (!v || typeof v !== "object") return null;
    var o = {
        vod_id: str(v.id),
        vod_name: str(v.name),
        vod_pic: str(v.pic)
    };
    var map = {
        vod_sub: "sub", vod_class: "class", vod_remarks: "remarks",
        vod_year: "year", vod_area: "area", vod_actor: "actor",
        vod_director: "director", vod_content: "blurb"
    };
    for (var k in map) {
        if (map.hasOwnProperty(k)) {
            var val = str(v[map[k]]);
            if (val) o[k] = val;
        }
    }
    var score = str(v.score);
    if (score && score !== "0" && score !== "0.0") o.vod_score = score;
    return o;
}

function appendVods(list, arr, seen) {
    for (var i = 0; i < (arr || []).length; i++) {
        var o = vodItem(arr[i]);
        if (o && o.vod_id && o.vod_name && !seen[o.vod_id]) {
            seen[o.vod_id] = 1;
            list.push(o);
        }
    }
}

function getHomeCache() {
    if (HOME_CACHE) return HOME_CACHE;
    var d = decodeStream(httpJson("/vod/type/1.data", []));
    var rt = d["routes/vod-type"];
    var root = d["root"];
    HOME_CACHE = {
        nav: root && root.data && root.data.site ? (root.data.site.nav || {}) : {},
        filters: rt && rt.data ? (rt.data.filters || {}) : {}
    };
    return HOME_CACHE;
}

function filterValues(arr) {
    var out = [{ n: "全部", v: "" }], i;
    for (i = 0; i < (arr || []).length; i++) {
        var s = str(arr[i]).trim();
        if (s && s !== "全部") out.push({ n: s, v: s });
    }
    return out;
}

function home(filter) {
    var hc = getHomeCache();
    var classes = [], filters = {};
    var nav = hc.nav.vod || [];
    var f = hc.filters;
    var fld = [
        ["class", "类型", f.classes],
        ["year", "年份", f.years],
        ["area", "地区", f.areas],
        ["lang", "语言", f.langs],
        ["letter", "首字母", f.letters]
    ];
    var i, j, groups, tid;
    for (i = 0; i < nav.length; i++) {
        var g = nav[i];
        tid = str(g.id);
        classes.push({ type_id: tid, type_name: str(g.name).trim() });
        groups = [];
        for (j = 0; j < fld.length; j++) {
            if (fld[j][2] && fld[j][2].length) {
                groups.push({ key: fld[j][0], name: fld[j][1], value: filterValues(fld[j][2]) });
            }
        }
        if (groups.length) filters[tid] = groups;
    }
    if (!classes.length) {
        classes = [
            { type_id: "1", type_name: "电影" },
            { type_id: "6", type_name: "电视剧" },
            { type_id: "11", type_name: "综艺" },
            { type_id: "15", type_name: "动漫" },
            { type_id: "34", type_name: "短剧" }
        ];
    }
    return JSON.stringify({ class: classes, filters: filters });
}

function homeVod() {
    var d = decodeStream(httpJson("/_.data", ["_routes=routes/home"]));
    var rt = d["routes/home"];
    var h = rt && rt.data ? rt.data.home : null;
    var list = [], seen = {};
    if (h) {
        appendVods(list, h.latest, seen);
        appendVods(list, h.hot, seen);
        appendVods(list, h.today, seen);
    }
    return JSON.stringify({ list: list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    var ext = (typeof extend === "string") ? (function () { try { return JSON.parse(extend); } catch (ex) { return {}; } })() : (extend || {});
    var t = /^\d+$/.test(str(tid)) ? str(tid) : "1";
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    var qs = ["page=" + p];
    var keys = ["year", "class", "area", "lang", "letter", "by"];
    for (var i = 0; i < keys.length; i++) {
        var v = getExt(ext, keys[i]);
        if (v && v !== "全部") qs.push(keys[i] + "=" + encodeURIComponent(v));
    }
    var d = decodeStream(httpJson("/vod/type/" + t + ".data", qs));
    var rt = d["routes/vod-type"];
    var ld = rt && rt.data ? rt.data.list : null;
    var list = [];
    appendVods(list, ld && ld.list, {});
    var total = parseInt(ld && ld.total, 10) || list.length;
    var pagecount = parseInt(ld && ld.pageCount, 10) || 1;
    return JSON.stringify({
        list: list,
        page: parseInt(p, 10),
        pagecount: pagecount,
        limit: parseInt(ld && ld.pageSize, 10) || 30,
        total: total
    });
}

function detail(ids) {
    var id = str(Array.isArray(ids) ? ids[0] : ids).replace(/\D/g, "");
    var d = decodeStream(httpJson("/vod/detail/" + id + ".data", []));
    var rt = d["routes/vod-detail"];
    var v = rt && rt.data ? rt.data.vod : null;
    var o = vodItem(v);
    if (!o) return JSON.stringify({ list: [] });
    var pl = v.playList || [];
    var froms = [], urls = [], f, eps, j, ep, sid, nid;
    for (f = 0; f < pl.length; f++) {
        if (!pl[f]) continue;
        sid = str(pl[f].sid);
        eps = pl[f].episodes || [];
        if (!eps.length) continue;
        var fname = (pl[f].player && str(pl[f].player.name)) || str(pl[f].from) || ("线路" + (f + 1));
        fname = fname.replace(/[\$#]/g, "");
        froms.push(fname);
        var line = [];
        for (j = 0; j < eps.length; j++) {
            ep = eps[j];
            nid = str(ep.nid);
            if (!nid) continue;
            line.push(str(ep.name || ("第" + (j + 1) + "集")) + "$" + id + "|" + sid + "|" + nid);
        }
        urls.push(line.join("#"));
    }
    if (urls.length) {
        o.vod_play_from = froms.join("$$$");
        o.vod_play_url = urls.join("$$$");
    }
    return JSON.stringify({ list: [o] });
}

function play(flag, id, vipFlags) {
    var parts = str(id).split("|");
    if (parts.length < 3) return JSON.stringify({ parse: 0, url: "", header: {} });
    var vid = parts[0], sid = parts[1], nid = parts[2];
    var j = fetchPlayList(vid);
    var pl = j && j.playList ? j.playList : [];
    var url = "", f, eps, i;
    for (f = 0; f < pl.length; f++) {
        if (!pl[f] || (sid && str(pl[f].sid) !== sid)) continue;
        eps = pl[f].episodes || [];
        for (i = 0; i < eps.length; i++) {
            if (eps[i] && str(eps[i].nid) === nid && str(eps[i].url)) {
                url = str(eps[i].url);
                break;
            }
        }
        if (url) break;
    }
    return JSON.stringify({ parse: 0, url: url, header: { "User-Agent": UA } });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    var d = decodeStream(httpJson("/search.data", ["wd=" + encodeURIComponent(key), "page=" + p]));
    var rt = d["search"];
    var res = rt && rt.data ? rt.data.result : null;
    var arr = res && res.vod ? res.vod.list : [];
    var list = [];
    appendVods(list, arr, {});
    return JSON.stringify({ list: list, page: parseInt(p, 10) });
}
  __TB_PKGS["tvfans"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: crs84e | source: 金牌影院.js === */
(function () {
/**
 * 金牌影院 (https://crs84e.com/) —— csp_ / drpy2 QuickJS 生态
 *
 * 直连站点匿名 JSON API（不走 881KB SSR 首页），与历史 Python 版「金牌影视.py」同链路：
 *   /api/mw-movie/anonymous/get/filer/type
 *   /api/mw-movie/anonymous/v1/get/filer/list
 *   /api/mw-movie/anonymous/v1/home/all/list
 *   /api/mw-movie/anonymous/home/hotSearch
 *   /api/mw-movie/anonymous/video/list
 *   /api/mw-movie/anonymous/video/detail?id=ID
 *   /api/mw-movie/anonymous/video/searchByWord
 *   /api/mw-movie/anonymous/v2/video/episode/url
 * 签名（按业务参数固定出现顺序，空值参数必须保留，中文用未编码原文）：
 *   sign = SHA1( hex( MD5( k1=v1&k2=v2&...&key=SIGN_KEY&t=毫秒时间戳 ) ) )
 * 注意：本站业务参数必须按接口约定顺序拼接，key/t 放最后，不能整体字典序排序。
 * 验证命令：python tvbox_skill.py test crs84e
 */
var SITE_HOST = "https://crs84e.com";
var API_BASE = SITE_HOST + "/api/mw-movie";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; ) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.61 Chrome/126.0.6478.61 Not/A)Brand/8  Safari/537.36";
var SIGN_KEY = "cb808529bae6b6be45ecfab29a4889bc";
var DEVICE_ID = "11111111-1111-4111-8111-111111111111";

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var m = String(ext.site).match(/^(https?:\/\/[^/]+)/i);
            if (m) {
                SITE_HOST = m[1];
                API_BASE = SITE_HOST + "/api/mw-movie";
            }
        }
        if (ext && ext.deviceId) DEVICE_ID = String(ext.deviceId);
    } catch (ex) {}
}

function utf8Bytes(str) {
    var out = [], c, i;
    for (i = 0; i < str.length; i++) {
        c = str.charCodeAt(i);
        if (c < 128) out.push(c);
        else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
        else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return out;
}

function toHexWords(words) {
    var out = [];
    for (var i = 0; i < words.length; i++) {
        out.push(("00000000" + ((words[i] >>> 0).toString(16))).slice(-8));
    }
    return out.join("");
}

function md5Hex(str) {
    var b = utf8Bytes(str), bitLen = b.length * 8, i, j;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var lo = bitLen >>> 0, hi = Math.floor(bitLen / 4294967296);
    for (i = 0; i < 4; i++) b.push((lo >>> (i * 8)) & 255);
    for (i = 0; i < 4; i++) b.push((hi >>> (i * 8)) & 255);
    var K = [], s1 = [7, 12, 17, 22], s2 = [5, 9, 14, 20], s3 = [4, 11, 16, 23], s4 = [6, 10, 15, 21];
    for (i = 0; i < 64; i++) K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (var off = 0; off < b.length; off += 64) {
        var M = [];
        for (j = 0; j < 16; j++) M.push(b[off + 4 * j] | (b[off + 4 * j + 1] << 8) | (b[off + 4 * j + 2] << 16) | (b[off + 4 * j + 3] << 24));
        var A = a0, B = b0, C = c0, D = d0;
        for (i = 0; i < 64; i++) {
            var F, G, s;
            if (i < 16) { F = (B & C) | (~B & D); G = i; s = s1[i % 4]; }
            else if (i < 32) { F = (D & B) | (~D & C); G = (5 * i + 1) % 16; s = s2[i % 4]; }
            else if (i < 48) { F = B ^ C ^ D; G = (3 * i + 5) % 16; s = s3[i % 4]; }
            else { F = C ^ (B | ~D); G = (7 * i) % 16; s = s4[i % 4]; }
            var tmp = (A + F + K[i] + M[G]) | 0;
            var rot = ((tmp << s) | (tmp >>> (32 - s))) | 0;
            var oldD = D; D = C; C = B; B = (B + rot) | 0; A = oldD;
        }
        a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    // MD5 摘要按小端字节序输出每个 32 位字（SHA1 则是大端字序）
    var out = "";
    var words = [a0, b0, c0, d0];
    for (var wi = 0; wi < words.length; wi++) {
        var w = words[wi] >>> 0;
        for (var bj = 0; bj < 4; bj++) {
            out += ("0" + ((w >>> (bj * 8)) & 255).toString(16)).slice(-2);
        }
    }
    return out;
}

function sha1Hex(str) {
    var b = utf8Bytes(str), bitLen = b.length * 8, i, j;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
    for (i = 3; i >= 0; i--) b.push((hi >>> (i * 8)) & 255);
    for (i = 3; i >= 0; i--) b.push((lo >>> (i * 8)) & 255);
    var h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    var W = new Array(80);
    for (var off = 0; off < b.length; off += 64) {
        for (j = 0; j < 16; j++) W[j] = (b[off + 4 * j] << 24) | (b[off + 4 * j + 1] << 16) | (b[off + 4 * j + 2] << 8) | b[off + 4 * j + 3];
        for (j = 16; j < 80; j++) { var v = W[j - 3] ^ W[j - 8] ^ W[j - 14] ^ W[j - 16]; W[j] = (v << 1) | (v >>> 31); }
        var A = h0, B = h1, C = h2, D = h3, E = h4;
        for (i = 0; i < 80; i++) {
            var f, k;
            if (i < 20) { f = (B & C) | (~B & D); k = 0x5a827999; }
            else if (i < 40) { f = B ^ C ^ D; k = 0x6ed9eba1; }
            else if (i < 60) { f = (B & C) | (B & D) | (C & D); k = 0x8f1bbcdc; }
            else { f = B ^ C ^ D; k = 0xca62c1d6; }
            var tmp = (((A << 5) | (A >>> 27)) + f + E + k + W[i]) | 0;
            E = D; D = C; C = (B << 30) | (B >>> 2); B = A; A = tmp;
        }
        h0 = (h0 + A) | 0; h1 = (h1 + B) | 0; h2 = (h2 + C) | 0; h3 = (h3 + D) | 0; h4 = (h4 + E) | 0;
    }
    return toHexWords([h0, h1, h2, h3, h4]);
}

/**
 * 带签名的同步 JSON API 调用。
 * pairs: [[key, value], ...]，必须按服务端约定的固定顺序给出，空值不可省略。
 */
function api(path, pairs) {
    try {
        var ps = pairs || [], t = String(Date.now()), i;
        var rawParts = [], qParts = [];
        for (i = 0; i < ps.length; i++) {
            var k = ps[i][0], v = ps[i][1] == null ? "" : String(ps[i][1]);
            rawParts.push(k + "=" + v);
            qParts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
        }
        rawParts.push("key=" + SIGN_KEY);
        rawParts.push("t=" + t);
        var sign = sha1Hex(md5Hex(rawParts.join("&")));
        var url = API_BASE + path + (qParts.length ? "?" + qParts.join("&") : "");
        var resp = req(url, {
            async: false,
            timeout: 15000,
            headers: {
                "User-Agent": UA,
                "Accept": "application/json, text/plain, */*",
                "Referer": SITE_HOST + "/",
                "sign": sign,
                "t": t,
                "deviceid": DEVICE_ID
            }
        });
        var text = typeof resp === "string" ? resp
            : (resp && typeof resp === "object" ? String(resp.content || resp.body || "") : String(resp == null ? "" : resp));
        return text ? JSON.parse(text) : {};
    } catch (ex) { return {}; }
}

function str(v) {
    return v == null ? "" : String(v);
}

function getExt(cfg, key) {
    if (!cfg || typeof cfg !== "object") return "";
    var e = cfg[key];
    return e == null ? "" : String(e).trim();
}

/** 站点 JSON 影片对象 → TVBox vod 字段（空评分省略，避免真机反序列化异常） */
function vodItem(v) {
    if (!v || typeof v !== "object") return null;
    var o = {
        vod_id: str(v.vodId),
        vod_name: str(v.vodName),
        vod_pic: str(v.vodPic)
    };
    var fieldMap = {
        vod_sub: "vodSub", vod_class: "vodClass", vod_remarks: "vodRemarks",
        vod_year: "vodPubdate", vod_area: "vodArea", vod_actor: "vodActor",
        vod_director: "vodDirector", vod_content: "vodBlurb"
    };
    for (var k in fieldMap) {
        if (fieldMap.hasOwnProperty(k)) {
            var val = str(v[fieldMap[k]]);
            if (val) o[k] = val;
        }
    }
    if (!o.vod_year && str(v.vodYear)) o.vod_year = str(v.vodYear);
    if (!o.vod_content && str(v.vodContent)) o.vod_content = str(v.vodContent);
    if (!o.vod_remarks && str(v.vodVersion)) o.vod_remarks = str(v.vodVersion);
    var score = str(v.vodScore);
    if (score && score !== "0" && score !== "0.0") o.vod_score = score;
    return o;
}

function appendVods(list, arr, seen) {
    for (var i = 0; i < (arr || []).length; i++) {
        var o = vodItem(arr[i]);
        if (o && o.vod_id && o.vod_name && !seen[o.vod_id]) {
            seen[o.vod_id] = 1;
            list.push(o);
        }
    }
}

function filterGroup(key, name, arr, withAll) {
    var value = [], i;
    if (withAll) value.push({ n: "全部", v: "" });
    for (i = 0; i < (arr || []).length; i++) {
        var d = arr[i];
        if (d && d.itemText) {
            value.push({ n: str(d.itemText), v: str(d.itemValue != null ? d.itemValue : d.itemText) });
        }
    }
    return value.length > (withAll ? 1 : 0) ? { key: key, name: name, value: value } : null;
}

function home(filter) {
    var ct = api("/anonymous/get/filer/type", []);
    var fl = api("/anonymous/v1/get/filer/list", []);
    var classes = [], filters = {};
    var types = ct && ct.data ? ct.data : [];
    for (var i = 0; i < types.length; i++) {
        var t = types[i];
        if (!t || t.typeJumpurl) continue; // 体育直播跳转 /sports，无影片分类
        var tid = str(t.typeId);
        classes.push({ type_id: tid, type_name: str(t.typeName) });
        var d = fl && fl.data ? fl.data[tid] : null;
        if (!d) continue;
        var sortValues = [
            { n: "全部", v: "" },
            { n: "最近更新", v: "2" },
            { n: "人气高低", v: "3" },
            { n: "评分高低", v: "4" }
        ];
        if (tid === "1") sortValues.splice(1, 1);
        var groups = [
            filterGroup("type", "类型", d.typeList, true),
            filterGroup("v_class", "剧情", d.plotList, true),
            filterGroup("area", "地区", d.districtList, true),
            filterGroup("year", "年份", d.yearList, true),
            filterGroup("lang", "语言", d.languageList, true),
            { key: "sort", name: "排序", value: sortValues }
        ];
        var out = [];
        for (var j = 0; j < groups.length; j++) if (groups[j]) out.push(groups[j]);
        if (out.length) filters[tid] = out;
    }
    if (!classes.length) {
        classes = [
            { type_id: "1", type_name: "电影" },
            { type_id: "2", type_name: "电视剧" },
            { type_id: "3", type_name: "综艺" },
            { type_id: "4", type_name: "动漫" },
            { type_id: "88", type_name: "短剧" }
        ];
    }
    return JSON.stringify({ class: classes, filters: filters });
}

function homeVod() {
    var r1 = api("/anonymous/v1/home/all/list", []);
    var r2 = api("/anonymous/home/hotSearch", []);
    var list = [], seen = {};
    var data1 = r1 && r1.data ? r1.data : null;
    if (data1) {
        for (var k in data1) {
            if (data1.hasOwnProperty(k) && data1[k] && data1[k].list) {
                appendVods(list, data1[k].list, seen);
            }
        }
    }
    var data2 = r2 && r2.data ? r2.data : [];
    appendVods(list, data2, seen);
    return JSON.stringify({ list: list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    var ext = (typeof extend === "string") ? (function () { try { return JSON.parse(extend); } catch (ex) { return {}; } })() : (extend || {});
    var t = /^\d+$/.test(str(tid)) ? str(tid) : "1";
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    // 字段顺序必须与服务端签名约定一致，空值保留
    var pairs = [
        ["area", getExt(ext, "area")],
        ["filterStatus", "1"],
        ["lang", getExt(ext, "lang")],
        ["pageNum", p],
        ["pageSize", "30"],
        ["sort", getExt(ext, "sort") || "1"],
        ["sortBy", "1"],
        ["type", getExt(ext, "type")],
        ["type1", t],
        ["v_class", getExt(ext, "v_class")],
        ["year", getExt(ext, "year")]
    ];
    var j = api("/anonymous/video/list", pairs);
    var d = j && j.data ? j.data : {};
    var list = [];
    appendVods(list, d.list, {});
    var totalPage = parseInt(d.totalPage, 10) || 1;
    var totalCount = parseInt(d.totalCount, 10) || list.length;
    return JSON.stringify({
        list: list,
        page: parseInt(p, 10),
        pagecount: totalPage,
        limit: 30,
        total: totalCount
    });
}

function detail(ids) {
    var id = str(Array.isArray(ids) ? ids[0] : ids).replace(/\D/g, "");
    var j = api("/anonymous/video/detail", [["id", id]]);
    var d = j && j.data ? j.data : null;
    var o = vodItem(d);
    if (!o) return JSON.stringify({ list: [] });
    var eps = d.episodeList || d.episodelist || [];
    var play = [];
    for (var i = 0; i < eps.length; i++) {
        var e = eps[i];
        if (!e) continue;
        var nid = str(e.nid);
        if (!nid) continue;
        var nm = str(e.name) || ("第" + (i + 1) + "集");
        play.push(nm + "$" + id + "@@" + nid);
    }
    if (play.length) {
        o.vod_play_from = "金牌影院";
        o.vod_play_url = play.join("#");
    }
    return JSON.stringify({ list: [o] });
}

function play(flag, id, vipFlags) {
    var raw = str(id);
    var at = raw.indexOf("@@");
    var vid = at >= 0 ? raw.substring(0, at).split("$").pop() : raw.split("$").pop();
    var nid = at >= 0 ? raw.substring(at + 2) : "";
    if (!vid || !nid) return JSON.stringify({ parse: 0, url: "", header: {} });
    var j = api("/anonymous/v2/video/episode/url", [["clientType", "1"], ["id", vid], ["nid", nid]]);
    var d = j && j.data ? j.data : null;
    var arr = d && d.list ? d.list : [];
    var url = "";
    for (var i = 0; i < arr.length; i++) {
        if (arr[i] && str(arr[i].url)) { url = str(arr[i].url); break; }
    }
    return JSON.stringify({
        parse: 0,
        url: url,
        header: { "User-Agent": UA, "Referer": SITE_HOST + "/" }
    });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    var j = api("/anonymous/video/searchByWord", [
        ["keyword", key], ["pageNum", p], ["pageSize", "40"], ["sourceCode", "1"]
    ]);
    var d = j && j.data ? j.data : null;
    var list = [], seen = {};
    if (d) {
        appendVods(list, d.result && d.result.list, seen);
        appendVods(list, d.typeResult && d.typeResult.list, seen);
    }
    return JSON.stringify({ list: list, page: parseInt(p, 10) });
}
  __TB_PKGS["crs84e"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: kpkuang | source: 看片狂人.js === */
(function () {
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
  __TB_PKGS["kpkuang"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: qinghe | source: qinghe.js === */
(function () {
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
  __TB_PKGS["qinghe"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: gs4x7nq4 | source: 爱电影.js === */
(function () {
/**
 * 爱电影 (https://www.gs4x7nq4.com/) —— csp_ / drpy2 QuickJS 生态
 *
 * 直连站点匿名 JSON API（与历史 Java jar 版 AiDianYing 同链路，速度快一个量级）：
 *   /mw-movie/anonymous/v1/home/newest/list?typeId=N&pageNum=N
 *   /mw-movie/anonymous/video/detail?id=ID
 *   /mw-movie/anonymous/video/searchByWord?keyword=X&pageNum=1&pageSize=40
 *   /mw-movie/anonymous/v2/video/episode/url?id=ID&nid=NID&clientType=1
 * 所有请求需自定义头 sign/t/deviceId/authorization：
 *   sign = SHA1( hex( MD5( 参数按 key 排序拼成 k=v&...&key=SIGNKEY&t=毫秒时间戳 ) ) )
 * 验证命令：python tvbox_skill.py test gs4x7nq4
 */
var SITE_HOST = "https://www.gs4x7nq4.com";
var API_BASE = SITE_HOST + "/mw-movie";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var SIGN_KEY = "cb808529bae6b6be45ecfab29a4889bc";
var DEVICE_ID = "11111111-1111-4111-8111-111111111111";
var CATEGORIES = [
    { type_id: "1", type_name: "电影" },
    { type_id: "2", type_name: "电视剧" },
    { type_id: "3", type_name: "综艺" },
    { type_id: "4", type_name: "动漫" },
    { type_id: "88", type_name: "短剧" }
];

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var u = String(ext.site);
            var m = u.match(/^(https?:\/\/[^/]+)/i);
            if (m) {
                SITE_HOST = m[1];
                API_BASE = SITE_HOST + "/mw-movie";
            }
        }
        if (ext && ext.deviceId) DEVICE_ID = String(ext.deviceId);
    } catch (ex) {}
}

function utf8Bytes(str) {
    var out = [], c, i;
    for (i = 0; i < str.length; i++) {
        c = str.charCodeAt(i);
        if (c < 128) out.push(c);
        else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
        else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return out;
}

function toHexWords(words) {
    var out = [];
    for (var i = 0; i < words.length; i++) {
        out.push(("00000000" + ((words[i] >>> 0).toString(16))).slice(-8));
    }
    return out.join("");
}

function md5Hex(str) {
    var b = utf8Bytes(str), bitLen = b.length * 8, i, j;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var lo = bitLen >>> 0, hi = Math.floor(bitLen / 4294967296);
    for (i = 0; i < 4; i++) b.push((lo >>> (i * 8)) & 255);
    for (i = 0; i < 4; i++) b.push((hi >>> (i * 8)) & 255);
    var K = [], s1 = [7, 12, 17, 22], s2 = [5, 9, 14, 20], s3 = [4, 11, 16, 23], s4 = [6, 10, 15, 21];
    for (i = 0; i < 64; i++) K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (var off = 0; off < b.length; off += 64) {
        var M = [];
        for (j = 0; j < 16; j++) M.push(b[off + 4 * j] | (b[off + 4 * j + 1] << 8) | (b[off + 4 * j + 2] << 16) | (b[off + 4 * j + 3] << 24));
        var A = a0, B = b0, C = c0, D = d0;
        for (i = 0; i < 64; i++) {
            var F, G, s;
            if (i < 16) { F = (B & C) | (~B & D); G = i; s = s1[i % 4]; }
            else if (i < 32) { F = (D & B) | (~D & C); G = (5 * i + 1) % 16; s = s2[i % 4]; }
            else if (i < 48) { F = B ^ C ^ D; G = (3 * i + 5) % 16; s = s3[i % 4]; }
            else { F = C ^ (B | ~D); G = (7 * i) % 16; s = s4[i % 4]; }
            var tmp = (A + F + K[i] + M[G]) | 0;
            var rot = ((tmp << s) | (tmp >>> (32 - s))) | 0;
            var oldD = D; D = C; C = B; B = (B + rot) | 0; A = oldD;
        }
        a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    // MD5 摘要按小端字节序输出每个 32 位字（SHA1 则是大端字序）
    var out = "";
    var words = [a0, b0, c0, d0];
    for (var wi = 0; wi < words.length; wi++) {
        var w = words[wi] >>> 0;
        for (var bj = 0; bj < 4; bj++) {
            out += ("0" + ((w >>> (bj * 8)) & 255).toString(16)).slice(-2);
        }
    }
    return out;
}

function sha1Hex(str) {
    var b = utf8Bytes(str), bitLen = b.length * 8, i, j;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
    for (i = 3; i >= 0; i--) b.push((hi >>> (i * 8)) & 255);
    for (i = 3; i >= 0; i--) b.push((lo >>> (i * 8)) & 255);
    var h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    var W = new Array(80);
    for (var off = 0; off < b.length; off += 64) {
        for (j = 0; j < 16; j++) W[j] = (b[off + 4 * j] << 24) | (b[off + 4 * j + 1] << 16) | (b[off + 4 * j + 2] << 8) | b[off + 4 * j + 3];
        for (j = 16; j < 80; j++) { var v = W[j - 3] ^ W[j - 8] ^ W[j - 14] ^ W[j - 16]; W[j] = (v << 1) | (v >>> 31); }
        var A = h0, B = h1, C = h2, D = h3, E = h4;
        for (i = 0; i < 80; i++) {
            var f, k;
            if (i < 20) { f = (B & C) | (~B & D); k = 0x5a827999; }
            else if (i < 40) { f = B ^ C ^ D; k = 0x6ed9eba1; }
            else if (i < 60) { f = (B & C) | (B & D) | (C & D); k = 0x8f1bbcdc; }
            else { f = B ^ C ^ D; k = 0xca62c1d6; }
            var tmp = (((A << 5) | (A >>> 27)) + f + E + k + W[i]) | 0;
            E = D; D = C; C = (B << 30) | (B >>> 2); B = A; A = tmp;
        }
        h0 = (h0 + A) | 0; h1 = (h1 + B) | 0; h2 = (h2 + C) | 0; h3 = (h3 + D) | 0; h4 = (h4 + E) | 0;
    }
    return toHexWords([h0, h1, h2, h3, h4]);
}

/** 带双层签名的同步 JSON API 调用 */
function api(path, params) {
    try {
        var p = {}, k;
        if (params) {
            for (k in params) {
                if (params.hasOwnProperty(k) && params[k] != null && String(params[k]) !== "") {
                    p[k] = String(params[k]);
                }
            }
        }
        var t = String(Date.now());
        var keys = [];
        for (k in p) if (p.hasOwnProperty(k)) keys.push(k);
        keys.sort();
        var sorted = [], i;
        for (i = 0; i < keys.length; i++) sorted.push(keys[i] + "=" + p[keys[i]]);
        var signStr = (sorted.length ? sorted.join("&") + "&" : "") + "key=" + SIGN_KEY + "&t=" + t;
        var sign = sha1Hex(md5Hex(signStr));

        var q = [];
        for (k in p) if (p.hasOwnProperty(k)) q.push(encodeURIComponent(k) + "=" + encodeURIComponent(p[k]));
        var url = API_BASE + path + (q.length ? "?" + q.join("&") : "");
        var resp = req(url, {
            async: false,
            timeout: 15000,
            headers: {
                "User-Agent": UA,
                "Referer": SITE_HOST + "/",
                "sign": sign,
                "t": t,
                "deviceId": DEVICE_ID,
                "authorization": "",
                "Content-Type": "application/json"
            }
        });
        var text = typeof resp === "string" ? resp
            : (resp && typeof resp === "object" ? String(resp.content || resp.body || "") : String(resp == null ? "" : resp));
        return text ? JSON.parse(text) : {};
    } catch (ex) { return {}; }
}

function str(v) {
    return v == null ? "" : String(v);
}

/** 站点 JSON 影片对象 → TVBox vod 字段（空评分省略，避免真机反序列化异常） */
function vodItem(v) {
    if (!v || typeof v !== "object") return null;
    var o = {
        vod_id: str(v.vodId),
        vod_name: str(v.vodName),
        vod_pic: str(v.vodPic)
    };
    var fieldMap = {
        vod_sub: "vodSub", vod_class: "vodClass", vod_remarks: "vodRemarks",
        vod_year: "vodPubdate", vod_area: "vodArea", vod_actor: "vodActor",
        vod_director: "vodDirector", vod_content: "vodBlurb"
    };
    for (var k in fieldMap) {
        if (fieldMap.hasOwnProperty(k)) {
            var val = str(v[fieldMap[k]]);
            if (val) o[k] = val;
        }
    }
    if (!o.vod_remarks && str(v.vodVersion)) o.vod_remarks = str(v.vodVersion);
    if (!o.vod_content && str(v.vodContent)) o.vod_content = str(v.vodContent);
    var score = str(v.vodScore);
    if (score && score !== "0" && score !== "0.0") o.vod_score = score;
    return o;
}

/** 解析 /v1/home/newest/list 的 data.allList[].vodList */
function parseNewest(j) {
    var out = { list: [], pagecount: 1 };
    var data = j && j.data ? j.data : null;
    if (!data) return out;
    var all = data.allList || data.list;
    if (!all) return out;
    for (var i = 0; i < all.length; i++) {
        var grp = all[i];
        if (!grp) continue;
        var vl = grp.vodList || grp;
        if (vl.totalPage) out.pagecount = Math.max(out.pagecount, parseInt(vl.totalPage, 10) || 1);
        var items = vl.list || [];
        for (var k = 0; k < items.length; k++) {
            var item = vodItem(items[k]);
            if (item && item.vod_id && item.vod_name) out.list.push(item);
        }
    }
    return out;
}

function home(filter) {
    // 分类固定、无筛选组：避免为生成筛选器额外请求 5 个大页面
    return JSON.stringify({ class: CATEGORIES });
}

function homeVod() {
    var r = parseNewest(api("/anonymous/v1/home/newest/list", { typeId: "1", pageNum: "1" }));
    return JSON.stringify({ list: r.list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    var t = /^\d+$/.test(str(tid)) ? str(tid) : "1";
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    var r = parseNewest(api("/anonymous/v1/home/newest/list", { typeId: t, pageNum: p }));
    return JSON.stringify({
        list: r.list,
        page: parseInt(p, 10),
        pagecount: r.pagecount,
        limit: r.list.length || 48,
        total: r.pagecount * (r.list.length || 48)
    });
}

function detail(ids) {
    var id = str(Array.isArray(ids) ? ids[0] : ids).replace(/\D/g, "");
    var j = api("/anonymous/video/detail", { id: id });
    var d = j && j.data ? j.data : null;
    if (!d) return JSON.stringify({ list: [] });
    var o = vodItem(d);
    if (!o) return JSON.stringify({ list: [] });
    var eps = d.episodeList || [];
    var play = [], from = "";
    for (var i = 0; i < eps.length; i++) {
        var e = eps[i];
        if (!e) continue;
        var nid = str(e.nid);
        if (!nid) continue;
        var nm = str(e.name) || ("第" + (i + 1) + "集");
        play.push(nm + "$" + id + "_" + nid);
    }
    if (play.length) {
        from = "爱电影";
        o.vod_play_from = from;
        o.vod_play_url = play.join("#");
    }
    return JSON.stringify({ list: [o] });
}

function play(flag, id, vipFlags) {
    var parts = str(id).split("_");
    if (parts.length < 2) return JSON.stringify({ parse: 0, url: "", header: {} });
    var vid = parts[0], nid = parts.slice(1).join("_");
    var j = api("/anonymous/v2/video/episode/url", { id: vid, nid: nid, clientType: "1" });
    var data = j && j.data ? j.data : null;
    var arr = data && data.list ? data.list : [];
    var best = null, bestRes = -1, fallback = null;
    for (var i = 0; i < arr.length; i++) {
        var e = arr[i];
        if (!e || !str(e.url)) continue;
        if (!fallback) fallback = e;
        if (e.needLogin) continue;
        var res = parseInt(e.resolution, 10) || 0;
        if (res > bestRes) { bestRes = res; best = e; }
    }
    if (!best) best = fallback;
    return JSON.stringify({ parse: 0, url: best ? str(best.url) : "", header: {} });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var p = /^[1-9]\d*$/.test(str(pg)) ? str(pg) : "1";
    var j = api("/anonymous/video/searchByWord", { keyword: key, pageNum: p, pageSize: "40" });
    var data = j && j.data ? j.data : null;
    var arr = [];
    if (data) {
        var r1 = data.result, r2 = data.typeResult;
        if (r1 && r1.list && r1.list.length) arr = r1.list;
        else if (r2 && r2.list && r2.list.length) arr = r2.list;
    }
    var list = [];
    for (var i = 0; i < arr.length; i++) {
        var o = vodItem(arr[i]);
        if (o && o.vod_id && o.vod_name) list.push(o);
    }
    return JSON.stringify({ list: list });
}
  __TB_PKGS["gs4x7nq4"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: tuxiaobei | source: 兔小贝.js === */
(function () {
/**
 * 兔小贝 (https://www.tuxiaobei.com/) —— csp_ / drpy2 QuickJS 生态
 *
 * 原规则（fantaiying7/EXT 的 兔小贝.js）走 mip 老模板：
 *   /list/mip-data?typeId=fyclass&page=fypage&callback=
 *   /play/fyid
 * 站点已改版到 v2024，实测结论：
 *   - mip-data 必须带非空 callback 才回数据（空 callback 返回 0 字节，缺 page 返回 404），
 *     所以这里固定 callback=cb，再剥掉 JSONP 外壳取 data.items
 *   - 分类仍为 4 个：儿歌 2 / 故事 3 / 国学 4 / 启蒙 25，每页 30 条
 *   - 详情 /play/{video_id} 的 <mip-search-video> 上就是 video-src 明文 mp4，
 *     无需解析、无需嗅探，直接可播（带 Range 请求实测 206 video/mp4）
 *   - 站内没有可用的服务端搜索：/search/{词} 只回空壳，/search/index?key= 只回空壳，
 *     mip-data 的 keyword 参数被忽略，故本站点 searchable=0
 * 验证命令：python tvbox_skill.py test tuxiaobei
 */
var SITE_HOST = "https://www.tuxiaobei.com";
var UA = "Mozilla/5.0 (Linux; Android 12; AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
var PAGE_SIZE = 30;

var CATS = {
    erge:  { tid: "2",  name: "儿歌" },
    gushi: { tid: "3",  name: "故事" },
    guoxue:{ tid: "4",  name: "国学" },
    qimeng:{ tid: "25", name: "启蒙" }
};
var CAT_LIST = [
    { type_id: "erge",   type_name: "儿歌" },
    { type_id: "gushi",  type_name: "故事" },
    { type_id: "guoxue", type_name: "国学" },
    { type_id: "qimeng", type_name: "启蒙" }
];

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.site) {
            var m = String(ext.site).match(/^(https?:\/\/[^\/]*tuxiaobei\.com)/i);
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
            headers: {
                "User-Agent": UA,
                "Referer": referer || (SITE_HOST + "/"),
                "X-Requested-With": "XMLHttpRequest"
            }
        });
        if (typeof resp === "string") return resp;
        if (resp && typeof resp === "object") return String(resp.content || resp.body || "");
        return resp == null ? "" : String(resp);
    } catch (ex) { return ""; }
}

/** JSONP -> JSON：剥掉 cb(...) 外壳 */
function unwrapJsonp(body) {
    if (!body) return null;
    var s = str(body).trim();
    var a = s.indexOf("("), b = s.lastIndexOf(")");
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(s.substring(a + 1, b)); } catch (ex) { return null; }
}

function decodeEnt(s) {
    return str(s).replace(/<[^>]+>/g, "")
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function fixUrl(u) {
    var s = str(u).trim();
    if (!s) return "";
    if (s.indexOf("//") === 0) return "https:" + s;
    if (s.indexOf("/") === 0) return SITE_HOST + s;
    return s;
}

/** 列表条目 -> TVBox vod（不写空串 vod_score，避免真机反序列化异常） */
function toVod(it) {
    if (!it || !it.video_id) return null;
    return {
        vod_id: str(it.video_id),
        vod_name: decodeEnt(it.name),
        vod_pic: fixUrl(it.image || it.erge_image || it.hot_image),
        vod_remarks: str(it.duration_string),
        vod_area: str(it.category_name || it.root_category_name)
    };
}

function listByCat(tid, pg) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(pg, 10) : 1;
    var c = CATS[str(tid)] || CATS.erge;
    var url = SITE_HOST + "/list/mip-data?typeId=" + c.tid + "&page=" + p + "&callback=cb";
    var j = unwrapJsonp(httpGet(url, SITE_HOST + "/"));
    var items = (j && j.data && j.data.items) ? j.data.items : [];
    var list = [], i, o;
    for (i = 0; i < items.length; i++) {
        o = toVod(items[i]);
        if (o) list.push(o);
    }
    // 该接口不返回总数；实测分页到 20 多页后开始返回空，满页即认为还有下一页
    var pc = p + (list.length >= PAGE_SIZE ? 1 : 0);
    return { list: list, page: p, pagecount: pc, limit: list.length || PAGE_SIZE, total: pc * PAGE_SIZE };
}

function home(filter) {
    return JSON.stringify({ class: CAT_LIST, filters: {} });
}

function homeVod() {
    return JSON.stringify({ list: listByCat("erge", 1).list });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    return JSON.stringify(listByCat(tid, pg));
}

/** 从播放页 HTML 里取 h1 标题、时长、播放量、封面、video-src */
function parsePlayPage(html) {
    var s = str(html), r = {};
    var m = s.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (m) r.name = decodeEnt(m[1]).trim();
    m = s.match(/<span\s+class="sort"[^>]*>([\s\S]*?)<\/span>/i);
    if (m) r.sort = decodeEnt(m[1]).trim();
    m = s.match(/<span\s+class="time"[^>]*>([\s\S]*?)<\/span>/i);
    if (m) r.time = decodeEnt(m[1]).trim();
    m = s.match(/<span\s+class="number"[^>]*>([\s\S]*?)<\/span>/i);
    if (m) r.play = decodeEnt(m[1]).trim();
    m = s.match(/video-src="([^"]+)"/i);
    if (m) r.video = fixUrl(m[1]);
    return r;
}

/** 详情页封面：播放页的「热门经典」列表里首条就是自己，按 /play/{id} 定位再取 mip-img */
function coverOf(html, vid) {
    var s = str(html);
    var key = "/play/" + vid;
    var i = s.indexOf('href="' + key + '"');
    if (i < 0) i = 0;
    var m = s.substring(i).match(/<mip-img\s+src="([^"]+)"/i);
    return m ? fixUrl(m[1]) : "";
}

function detail(ids) {
    var vid = str(Array.isArray(ids) ? ids[0] : ids).replace(/[^\d]/g, "");
    if (!vid) return JSON.stringify({ list: [] });
    var html = httpGet(SITE_HOST + "/play/" + vid, SITE_HOST + "/");
    if (!html) return JSON.stringify({ list: [] });
    var p = parsePlayPage(html);
    var o = {
        vod_id: vid,
        vod_name: p.name || ("兔小贝 " + vid)
    };
    var pic = coverOf(html, vid);
    if (pic) o.vod_pic = pic;
    var rem = [];
    if (p.time) rem.push(p.time);
    if (p.play) rem.push(p.play);
    if (rem.length) o.vod_remarks = rem.join(" · ");
    if (p.sort) o.vod_class = p.sort;
    // 单个视频只有一集，播放 id 就是 video_id
    o.vod_play_from = "兔小贝";
    o.vod_play_url = "正片$" + vid;
    return JSON.stringify({ list: [o] });
}

function play(flag, id, vipFlags) {
    var vid = str(id).replace(/[^\d]/g, "");
    if (!vid) return JSON.stringify({ parse: 0, url: "", header: {} });
    // video-src 直链无时效，但仍现取一次，避免详情缓存太旧
    var html = httpGet(SITE_HOST + "/play/" + vid, SITE_HOST + "/");
    var p = parsePlayPage(html);
    if (!p.video) return JSON.stringify({ parse: 0, url: "", header: {} });
    return JSON.stringify({
        parse: 0,
        url: p.video,
        header: { "User-Agent": UA, "Referer": SITE_HOST + "/" }
    });
}

function search(wd, quick, pg) {
    // 站点无服务端搜索（候选接口全部实测为空壳/参数被忽略），配置里已置 searchable=0
    return JSON.stringify({ list: [], page: 1, pagecount: 1, limit: 20, total: 0 });
}
  __TB_PKGS["tuxiaobei"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: bili_kids | source: B站教育.js === */
(function () {
/**
 * B站教育频道 (https://www.bilibili.com/) —— csp_ / drpy2 QuickJS 生态
 *
 * 背景：原配置里 `少儿教育 / 小学课堂 / 初中课堂 / 高中课堂` 四条走第三方 jar 内蜘蛛
 * csp_BiliGuard，数据是 nos.netease.com 上的四份 json（只有 class + filters，没有片单），
 * 实质就是「按 class/筛选关键词去 B 站搜视频 + 按时长过滤」，播放走 B 站官方 playurl。
 * 这里把该行为整个搬进我们自己的仓库 JS，不再依赖第三方 jar 与第三方 json 托管：
 *   - class / filters 已按四份 json 原样内置（去掉无用的「登陆配置」项，重名去重），
 *     ext 只需给一个 preset 就能生成对应站点，无需再联网取配置
 *   - 分类 = B 站视频搜索 /x/web-interface/wbi/search/type
 *     duration 参数 1=10分钟内 2=10~30 3=30~60 4=60分钟以上，与原始筛选一一对应
 *   - 详情 = /x/web-interface/wbi/view 取合集分 P 做剧集列表（wbi 签名后不再 412）
 *   - 播放 = /x/player/playurl 的 durl 明文 mp4，未登录可拿 720P（qn=64）；
 *     720P 直链校验 Referer，故随播放结果下发 header
 * 说明：B 站接口对高频/数据中心 IP 会返 412 风控页，所以搜索与详情全部走 wbi 签名
 * （wts + w_rid，密钥取 /x/web-interface/nav 的 wbi_img，缓存 1 小时），
 * 被拦时清缓存重签一次；room 页面与移动端实测同一套签名通用。
 * 四个条目共用本文件，用 ext.preset 区分：kids / primary / junior / senior
 * 验证命令：python tvbox_skill.py test bili_kids
 */
var API = "https://api.bilibili.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
// 无 buvid3 时 B 站接口更容易被风控挡；内置的这枚实测可用（wbi 签名 + 该 cookie 双保险）
var COOKIE = "buvid3=362E850E-4F89-65E3-3F56-E261E6A8EA5094966infoc";
var REF = "https://www.bilibili.com/";
var PAGE_SIZE = 20;
var MAX_EP = 300;
var PRESET = "kids";

var PRESETS = {"kids":{"name":"少儿教育","cls":[["儿童早教","儿童早教"],["儿童启蒙故事","儿童启蒙故事"],["儿童英语启蒙","儿童英语启蒙"],["儿童歌曲","儿童歌曲"],["儿童绘画","儿童绘画"],["睡前故事","睡前故事"],["儿童动画","儿童动画"],["儿童音乐","儿童音乐"],["儿童安全教育","儿童安全教育"],["贝瓦儿歌","贝瓦儿歌"],["悟空识字","悟空识字"],["宝宝巴士","宝宝巴士"],["儿歌多多","儿歌多多"],["学而思","学而思"]],"flt":{"儿童早教":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"儿童启蒙故事":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"儿童英语启蒙":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"儿童歌曲":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"儿童绘画":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"睡前故事":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"儿童动画":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"儿童音乐":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"儿童安全教育":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"贝瓦儿歌":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"悟空识字":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"宝宝巴士":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"儿歌多多":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"学而思":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}]}},"primary":{"name":"小学课堂","cls":[["1年级语文","1年级语文"],["1年级数学","1年级数学"],["1年级英语","1年级英语"],["2年级语文","2年级语文"],["2年级数学","2年级数学"],["2年级英语","2年级英语"],["3年级语文","3年级语文"],["3年级数学","3年级数学"],["3年级英语","3年级英语"],["4年级语文","4年级语文"],["4年级数学","4年级数学"],["4年级英语","4年级英语"],["5年级语文","5年级语文"],["5年级数学","5年级数学"],["5年级英语","5年级英语"],["6年级语文","6年级语文"],["6年级数学","6年级数学"],["6年级英语","6年级英语"]],"flt":{"1年级语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版1年级语文"},{"n":"人教版","v":"人教版1年级语文"},{"n":"北师大版","v":"北师大版1年级语文"},{"n":"苏教版","v":"苏教版1年级语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"1年级数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版1年级数学"},{"n":"人教版","v":"人教版1年级数学"},{"n":"北师大版","v":"北师大版1年级数学"},{"n":"苏教版","v":"苏教版1年级数学"},{"n":"青岛版","v":"青岛版1年级数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"1年级英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版1年级英语"},{"n":"人教版","v":"人教版1年级英语"},{"n":"北师大版","v":"北师大版1年级英语"},{"n":"苏教版","v":"苏教版1年级英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"2年级语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版2年级语文"},{"n":"人教版","v":"人教版2年级语文"},{"n":"北师大版","v":"北师大版2年级语文"},{"n":"苏教版","v":"苏教版2年级语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"2年级数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版2年级数学"},{"n":"人教版","v":"人教版2年级数学"},{"n":"北师大版","v":"北师大版2年级数学"},{"n":"苏教版","v":"苏教版2年级数学"},{"n":"青岛版","v":"青岛版2年级数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"2年级英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版2年级英语"},{"n":"人教版","v":"人教版2年级英语"},{"n":"北师大版","v":"北师大版2年级英语"},{"n":"苏教版","v":"苏教版2年级英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"3年级语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版3年级语文"},{"n":"人教版","v":"人教版3年级语文"},{"n":"北师大版","v":"北师大版3年级语文"},{"n":"苏教版","v":"苏教版3年级语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"3年级数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版3年级数学"},{"n":"人教版","v":"人教版3年级数学"},{"n":"北师大版","v":"北师大版3年级数学"},{"n":"苏教版","v":"苏教版3年级数学"},{"n":"青岛版","v":"青岛版3年级数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"3年级英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版3年级英语"},{"n":"人教版","v":"人教版3年级英语"},{"n":"北师大版","v":"北师大版3年级英语"},{"n":"苏教版","v":"苏教版3年级英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"4年级语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版4年级语文"},{"n":"人教版","v":"人教版4年级语文"},{"n":"北师大版","v":"北师大版4年级语文"},{"n":"苏教版","v":"苏教版4年级语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"4年级数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版4年级数学"},{"n":"人教版","v":"人教版4年级数学"},{"n":"北师大版","v":"北师大版4年级数学"},{"n":"苏教版","v":"苏教版4年级数学"},{"n":"青岛版","v":"青岛版4年级数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"4年级英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版4年级英语"},{"n":"人教版","v":"人教版4年级英语"},{"n":"北师大版","v":"北师大版4年级英语"},{"n":"苏教版","v":"苏教版4年级英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"5年级语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版5年级语文"},{"n":"人教版","v":"人教版5年级语文"},{"n":"北师大版","v":"北师大版5年级语文"},{"n":"苏教版","v":"苏教版5年级语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"5年级数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版5年级数学"},{"n":"人教版","v":"人教版5年级数学"},{"n":"北师大版","v":"北师大版5年级数学"},{"n":"苏教版","v":"苏教版5年级数学"},{"n":"青岛版","v":"青岛版5年级数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"5年级英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版5年级英语"},{"n":"人教版","v":"人教版5年级英语"},{"n":"北师大版","v":"北师大版5年级英语"},{"n":"苏教版","v":"苏教版5年级英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"6年级语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版6年级语文"},{"n":"人教版","v":"人教版6年级语文"},{"n":"北师大版","v":"北师大版6年级语文"},{"n":"苏教版","v":"苏教版6年级语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"6年级数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版6年级数学"},{"n":"人教版","v":"人教版6年级数学"},{"n":"北师大版","v":"北师大版6年级数学"},{"n":"苏教版","v":"苏教版6年级数学"},{"n":"青岛版","v":"青岛版6年级数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"6年级英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版6年级英语"},{"n":"人教版","v":"人教版6年级英语"},{"n":"北师大版","v":"北师大版6年级英语"},{"n":"苏教版","v":"苏教版6年级英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}]}},"junior":{"name":"初中课堂","cls":[["7年级语文","7年级语文"],["7年级数学","7年级数学"],["7年级英语","7年级英语"],["7年级历史","7年级历史"],["7年级地理","7年级地理"],["7年级生物","7年级生物"],["7年级物理","7年级物理"],["7年级化学","7年级化学"],["8年级语文","8年级语文"],["8年级数学","8年级数学"],["8年级英语","8年级英语"],["8年级历史","8年级历史"],["8年级地理","8年级地理"],["8年级生物","8年级生物"],["8年级物理","8年级物理"],["8年级化学","8年级化学"],["9年级语文","9年级语文"],["9年级数学","9年级数学"],["9年级英语","9年级英语"],["9年级历史","9年级历史"],["9年级地理","9年级地理"],["9年级生物","9年级生物"],["9年级物理","9年级物理"],["9年级化学","9年级化学"]],"flt":{"7年级语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版7年级语文"},{"n":"人教版","v":"人教版7年级语文"},{"n":"北师大版","v":"北师大版7年级语文"},{"n":"苏教版","v":"苏教版7年级语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"7年级数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版7年级数学"},{"n":"人教版","v":"人教版7年级数学"},{"n":"北师大版","v":"北师大版7年级数学"},{"n":"苏教版","v":"苏教版7年级数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"7年级英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版7年级英语"},{"n":"人教版","v":"人教版7年级英语"},{"n":"北师大版","v":"北师大版7年级英语"},{"n":"苏教版","v":"苏教版7年级英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"7年级历史":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版7年级历史"},{"n":"人教版","v":"人教版7年级历史"},{"n":"北师大版","v":"北师大版7年级历史"},{"n":"苏教版","v":"苏教版7年级历史"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"7年级地理":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"10分钟以下","v":"1"},{"n":"10~30分钟","v":"2"},{"n":"30~60分钟","v":"3"},{"n":"60分钟以上","v":"4"}]}],"7年级生物":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版7年级生物"},{"n":"人教版","v":"人教版7年级生物"},{"n":"北师大版","v":"北师大版7年级生物"},{"n":"苏教版","v":"苏教版7年级生物"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"7年级物理":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版7年级物理"},{"n":"人教版","v":"人教版7年级物理"},{"n":"北师大版","v":"北师大版7年级物理"},{"n":"苏教版","v":"苏教版7年级物理"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"7年级化学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版7年级化学"},{"n":"人教版","v":"人教版7年级化学"},{"n":"北师大版","v":"北师大版7年级化学"},{"n":"苏教版","v":"苏教版7年级化学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"8年级语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版8年级语文"},{"n":"人教版","v":"人教版8年级语文"},{"n":"北师大版","v":"北师大版8年级语文"},{"n":"苏教版","v":"苏教版8年级语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"8年级数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版8年级数学"},{"n":"人教版","v":"人教版8年级数学"},{"n":"北师大版","v":"北师大版8年级数学"},{"n":"苏教版","v":"苏教版8年级数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"8年级英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版8年级英语"},{"n":"人教版","v":"人教版8年级英语"},{"n":"北师大版","v":"北师大版8年级英语"},{"n":"苏教版","v":"苏教版8年级英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"8年级历史":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版8年级历史"},{"n":"人教版","v":"人教版8年级历史"},{"n":"北师大版","v":"北师大版8年级历史"},{"n":"苏教版","v":"苏教版8年级历史"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"8年级地理":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"10分钟以下","v":"1"},{"n":"10~30分钟","v":"2"},{"n":"30~60分钟","v":"3"},{"n":"60分钟以上","v":"4"}]}],"8年级生物":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版8年级生物"},{"n":"人教版","v":"人教版8年级生物"},{"n":"北师大版","v":"北师大版8年级生物"},{"n":"苏教版","v":"苏教版8年级生物"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"8年级物理":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版8年级物理"},{"n":"人教版","v":"人教版8年级物理"},{"n":"北师大版","v":"北师大版8年级物理"},{"n":"苏教版","v":"苏教版8年级物理"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"8年级化学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版8年级化学"},{"n":"人教版","v":"人教版8年级化学"},{"n":"北师大版","v":"北师大版8年级化学"},{"n":"苏教版","v":"苏教版8年级化学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"9年级语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版9年级语文"},{"n":"人教版","v":"人教版9年级语文"},{"n":"北师大版","v":"北师大版9年级语文"},{"n":"苏教版","v":"苏教版9年级语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"9年级数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版9年级数学"},{"n":"人教版","v":"人教版9年级数学"},{"n":"北师大版","v":"北师大版9年级数学"},{"n":"苏教版","v":"苏教版9年级数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"9年级英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版9年级英语"},{"n":"人教版","v":"人教版9年级英语"},{"n":"北师大版","v":"北师大版9年级英语"},{"n":"苏教版","v":"苏教版9年级英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"9年级历史":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版9年级历史"},{"n":"人教版","v":"人教版9年级历史"},{"n":"北师大版","v":"北师大版9年级历史"},{"n":"苏教版","v":"苏教版9年级历史"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"9年级地理":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"10分钟以下","v":"1"},{"n":"10~30分钟","v":"2"},{"n":"30~60分钟","v":"3"},{"n":"60分钟以上","v":"4"}]}],"9年级生物":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版9年级生物"},{"n":"人教版","v":"人教版9年级生物"},{"n":"北师大版","v":"北师大版9年级生物"},{"n":"苏教版","v":"苏教版9年级生物"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"9年级物理":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版9年级物理"},{"n":"人教版","v":"人教版9年级物理"},{"n":"北师大版","v":"北师大版9年级物理"},{"n":"苏教版","v":"苏教版9年级物理"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"9年级化学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版9年级化学"},{"n":"人教版","v":"人教版9年级化学"},{"n":"北师大版","v":"北师大版9年级化学"},{"n":"苏教版","v":"苏教版9年级化学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}]}},"senior":{"name":"高中课堂","cls":[["高一语文","高一语文"],["高一数学","高一数学"],["高一英语","高一英语"],["高一历史","高一历史"],["高一地理","高一地理"],["高一生物","高一生物"],["高一思想政治","高一思想政治"],["高一物理","高一物理"],["高一化学","高一化学"],["高二语文","高二语文"],["高二数学","高二数学"],["高二英语","高二英语"],["高二历史","高二历史"],["高二地理","高二地理"],["高二生物","高二生物"],["高二思想政治","高二思想政治"],["高二物理","高二物理"],["高二化学","高二化学"],["高三语文","高三语文"],["高三数学","高三数学"],["高三英语","高三英语"],["高三历史","高三历史"],["高三地理","高三地理"],["高三生物","高三生物"],["高三思想政治","高三思想政治"],["高三物理","高三物理"],["高三化学","高三化学"],["高中信息技术","高中信息技术"]],"flt":{"高一语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高一语文"},{"n":"人教版","v":"人教版高一语文"},{"n":"北师大版","v":"北师大版高一语文"},{"n":"苏教版","v":"苏教版高一语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高一数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高一数学"},{"n":"人教版","v":"人教版高一数学"},{"n":"北师大版","v":"北师大版高一数学"},{"n":"苏教版","v":"苏教版高一数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高一英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高一英语"},{"n":"人教版","v":"人教版高一英语"},{"n":"北师大版","v":"北师大版高一英语"},{"n":"苏教版","v":"苏教版高一英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高一历史":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高一历史"},{"n":"人教版","v":"人教版高一历史"},{"n":"北师大版","v":"北师大版高一历史"},{"n":"苏教版","v":"苏教版高一历史"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高一地理":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高一地理"},{"n":"人教版","v":"人教版高一地理"},{"n":"北师大版","v":"北师大版高一地理"},{"n":"苏教版","v":"苏教版高一地理"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高一生物":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高一生物"},{"n":"人教版","v":"人教版高一生物"},{"n":"北师大版","v":"北师大版高一生物"},{"n":"苏教版","v":"苏教版高一生物"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高一思想政治":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高一思想政治"},{"n":"人教版","v":"人教版高一思想政治"},{"n":"北师大版","v":"北师大版高一思想政治"},{"n":"苏教版","v":"苏教版高一思想政治"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高一物理":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高一物理"},{"n":"人教版","v":"人教版高一物理"},{"n":"北师大版","v":"北师大版高一物理"},{"n":"苏教版","v":"苏教版高一物理"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高一化学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高一化学"},{"n":"人教版","v":"人教版高一化学"},{"n":"北师大版","v":"北师大版高一化学"},{"n":"苏教版","v":"苏教版高一化学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高二语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高二语文"},{"n":"人教版","v":"人教版高二语文"},{"n":"北师大版","v":"北师大版高二语文"},{"n":"苏教版","v":"苏教版高二语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高二数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高二数学"},{"n":"人教版","v":"人教版高二数学"},{"n":"北师大版","v":"北师大版高二数学"},{"n":"苏教版","v":"苏教版高二数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高二英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高二英语"},{"n":"人教版","v":"人教版高二英语"},{"n":"北师大版","v":"北师大版高二英语"},{"n":"苏教版","v":"苏教版高二英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高二历史":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高二历史"},{"n":"人教版","v":"人教版高二历史"},{"n":"北师大版","v":"北师大版高二历史"},{"n":"苏教版","v":"苏教版高二历史"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高二地理":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高二地理"},{"n":"人教版","v":"人教版高二地理"},{"n":"北师大版","v":"北师大版高二地理"},{"n":"苏教版","v":"苏教版高二地理"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高二生物":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高二生物"},{"n":"人教版","v":"人教版高二生物"},{"n":"北师大版","v":"北师大版高二生物"},{"n":"苏教版","v":"苏教版高二生物"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高二思想政治":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高二思想政治"},{"n":"人教版","v":"人教版高二思想政治"},{"n":"北师大版","v":"北师大版高二思想政治"},{"n":"苏教版","v":"苏教版高二思想政治"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高二物理":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高二物理"},{"n":"人教版","v":"人教版高二物理"},{"n":"北师大版","v":"北师大版高二物理"},{"n":"苏教版","v":"苏教版高二物理"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高二化学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高二化学"},{"n":"人教版","v":"人教版高二化学"},{"n":"北师大版","v":"北师大版高二化学"},{"n":"苏教版","v":"苏教版高二化学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高三语文":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高三语文"},{"n":"人教版","v":"人教版高三语文"},{"n":"北师大版","v":"北师大版高三语文"},{"n":"苏教版","v":"苏教版高三语文"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高三数学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高三数学"},{"n":"人教版","v":"人教版高三数学"},{"n":"北师大版","v":"北师大版高三数学"},{"n":"苏教版","v":"苏教版高三数学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高三英语":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高三英语"},{"n":"人教版","v":"人教版高三英语"},{"n":"北师大版","v":"北师大版高三英语"},{"n":"苏教版","v":"苏教版高三英语"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高三历史":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高三历史"},{"n":"人教版","v":"人教版高三历史"},{"n":"北师大版","v":"北师大版高三历史"},{"n":"苏教版","v":"苏教版高三历史"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高三地理":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高三地理"},{"n":"人教版","v":"人教版高三地理"},{"n":"北师大版","v":"北师大版高三地理"},{"n":"苏教版","v":"苏教版高三地理"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高三生物":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高三生物"},{"n":"人教版","v":"人教版高三生物"},{"n":"北师大版","v":"北师大版高三生物"},{"n":"苏教版","v":"苏教版高三生物"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高三思想政治":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高三思想政治"},{"n":"人教版","v":"人教版高三思想政治"},{"n":"北师大版","v":"北师大版高三思想政治"},{"n":"苏教版","v":"苏教版高三思想政治"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高三物理":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高三物理"},{"n":"人教版","v":"人教版高三物理"},{"n":"北师大版","v":"北师大版高三物理"},{"n":"苏教版","v":"苏教版高三物理"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高三化学":[{"key":"tid","name":"分类","value":[{"n":"全部","v":""},{"n":"沪教版","v":"沪教版高三化学"},{"n":"人教版","v":"人教版高三化学"},{"n":"北师大版","v":"北师大版高三化学"},{"n":"苏教版","v":"苏教版高三化学"}]},{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"60分钟以上","v":"4"},{"n":"30~60分钟","v":"3"},{"n":"10~30分钟","v":"2"},{"n":"10分钟以下","v":"1"}]}],"高中信息技术":[{"key":"duration","name":"时长","value":[{"n":"全部","v":""},{"n":"10分钟以下","v":"1"},{"n":"10~30分钟","v":"2"},{"n":"30~60分钟","v":"3"},{"n":"60分钟以上","v":"4"}]}]}}};

// wbi 混排表（官方前端固定常量）
var MIXIN = [46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
    33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61,
    26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36,
    20, 34, 44, 52];
var WBI_KEY = "", WBI_EXPIRE = 0;

function _utf8(s) {
    var out = "", i, c, c2, u;
    for (i = 0; i < s.length; i++) {
        c = s.charCodeAt(i);
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0x800) out += String.fromCharCode(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
        else if (c < 0xD800 || c >= 0xE000) out += String.fromCharCode(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
        else { i++; c2 = s.charCodeAt(i); u = 0x10000 + (((c & 0x3FF) << 10) | (c2 & 0x3FF));
            out += String.fromCharCode(0xF0 | (u >> 18), 0x80 | ((u >> 12) & 0x3F), 0x80 | ((u >> 6) & 0x3F), 0x80 | (u & 0x3F)); }
    }
    return out;
}
function md5(input) {
    var s = _utf8(String(input));
    function add(x, y) { var l = (x & 0xFFFF) + (y & 0xFFFF); return (((x >> 16) + (y >> 16) + (l >> 16)) << 16) | (l & 0xFFFF); }
    function rol(n, c) { return (n << c) | (n >>> (32 - c)); }
    function cmn(q, a, b, x, s2, t) { return add(rol(add(add(a, q), add(x, t)), s2), b); }
    function F(a, b, c, d, x, s2, t) { return cmn((b & c) | (~b & d), a, b, x, s2, t); }
    function G(a, b, c, d, x, s2, t) { return cmn((b & d) | (c & ~d), a, b, x, s2, t); }
    function H(a, b, c, d, x, s2, t) { return cmn(b ^ c ^ d, a, b, x, s2, t); }
    function I(a, b, c, d, x, s2, t) { return cmn(c ^ (b | ~d), a, b, x, s2, t); }
    var n = s.length, nb = n * 8;
    var bl = ((nb + 64) >>> 9 << 4) + 16, x = new Array(bl), i;
    for (i = 0; i < bl; i++) x[i] = 0;
    for (i = 0; i < nb; i += 8) x[i >> 5] |= (s.charCodeAt(i / 8) & 0xFF) << (i % 32);
    x[nb >> 5] |= 0x80 << (nb % 32);
    x[bl - 2] = nb;
    var a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
    for (i = 0; i < bl; i += 16) {
        var oa = a, ob = b, oc = c, od = d;
        a = F(a, b, c, d, x[i], 7, -680876936); d = F(d, a, b, c, x[i + 1], 12, -389564586);
        c = F(c, d, a, b, x[i + 2], 17, 606105819); b = F(b, c, d, a, x[i + 3], 22, -1044525330);
        a = F(a, b, c, d, x[i + 4], 7, -176418897); d = F(d, a, b, c, x[i + 5], 12, 1200080426);
        c = F(c, d, a, b, x[i + 6], 17, -1473231341); b = F(b, c, d, a, x[i + 7], 22, -45705983);
        a = F(a, b, c, d, x[i + 8], 7, 1770035416); d = F(d, a, b, c, x[i + 9], 12, -1958414417);
        c = F(c, d, a, b, x[i + 10], 17, -42063); b = F(b, c, d, a, x[i + 11], 22, -1990404162);
        a = F(a, b, c, d, x[i + 12], 7, 1804603682); d = F(d, a, b, c, x[i + 13], 12, -40341101);
        c = F(c, d, a, b, x[i + 14], 17, -1502002290); b = F(b, c, d, a, x[i + 15], 22, 1236535329);
        a = G(a, b, c, d, x[i + 1], 5, -165796510); d = G(d, a, b, c, x[i + 6], 9, -1069501632);
        c = G(c, d, a, b, x[i + 11], 14, 643717713); b = G(b, c, d, a, x[i], 20, -373897302);
        a = G(a, b, c, d, x[i + 5], 5, -701558691); d = G(d, a, b, c, x[i + 10], 9, 38016083);
        c = G(c, d, a, b, x[i + 15], 14, -660478335); b = G(b, c, d, a, x[i + 4], 20, -405537848);
        a = G(a, b, c, d, x[i + 9], 5, 568446438); d = G(d, a, b, c, x[i + 14], 9, -1019803690);
        c = G(c, d, a, b, x[i + 3], 14, -187363961); b = G(b, c, d, a, x[i + 8], 20, 1163531501);
        a = G(a, b, c, d, x[i + 13], 5, -1444681467); d = G(d, a, b, c, x[i + 2], 9, -51403784);
        c = G(c, d, a, b, x[i + 7], 14, 1735328473); b = G(b, c, d, a, x[i + 12], 20, -1926607734);
        a = H(a, b, c, d, x[i + 5], 4, -378558); d = H(d, a, b, c, x[i + 8], 11, -2022574463);
        c = H(c, d, a, b, x[i + 11], 16, 1839030562); b = H(b, c, d, a, x[i + 14], 23, -35309556);
        a = H(a, b, c, d, x[i + 1], 4, -1530992060); d = H(d, a, b, c, x[i + 4], 11, 1272893353);
        c = H(c, d, a, b, x[i + 7], 16, -155497632); b = H(b, c, d, a, x[i + 10], 23, -1094730640);
        a = H(a, b, c, d, x[i + 13], 4, 681279174); d = H(d, a, b, c, x[i], 11, -358537222);
        c = H(c, d, a, b, x[i + 3], 16, -722521979); b = H(b, c, d, a, x[i + 6], 23, 76029189);
        a = H(a, b, c, d, x[i + 9], 4, -640364487); d = H(d, a, b, c, x[i + 12], 11, -421815835);
        c = H(c, d, a, b, x[i + 15], 16, 530742520); b = H(b, c, d, a, x[i + 2], 23, -995338651);
        a = I(a, b, c, d, x[i], 6, -198630844); d = I(d, a, b, c, x[i + 7], 10, 1126891415);
        c = I(c, d, a, b, x[i + 14], 15, -1416354905); b = I(b, c, d, a, x[i + 5], 21, -57434055);
        a = I(a, b, c, d, x[i + 12], 6, 1700485571); d = I(d, a, b, c, x[i + 3], 10, -1894986606);
        c = I(c, d, a, b, x[i + 10], 15, -1051523); b = I(b, c, d, a, x[i + 1], 21, -2054922799);
        a = I(a, b, c, d, x[i + 8], 6, 1873313359); d = I(d, a, b, c, x[i + 15], 10, -30611744);
        c = I(c, d, a, b, x[i + 6], 15, -1560198380); b = I(b, c, d, a, x[i + 13], 21, 1309151649);
        a = I(a, b, c, d, x[i + 4], 6, -145523070); d = I(d, a, b, c, x[i + 11], 10, -1120210379);
        c = I(c, d, a, b, x[i + 2], 15, 718787259); b = I(b, c, d, a, x[i + 9], 21, -343485551);
        a = add(a, oa); b = add(b, ob); c = add(c, oc); d = add(d, od);
    }
    var hex = "0123456789abcdef", out = "", j, g, k;
    var arr = [a, b, c, d];
    for (j = 0; j < 4; j++) for (k = 0; k < 4; k++) { g = (arr[j] >> (k * 8)) & 0xFF; out += hex.charAt((g >> 4) & 0xF) + hex.charAt(g & 0xF); }
    return out;
}


function str(v) { return v == null ? "" : String(v); }

function cur() { return PRESETS[PRESET] || PRESETS.kids; }

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        var ext = e && e.ext ? (typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext) : {};
        if (ext && ext.preset && PRESETS[str(ext.preset)]) PRESET = str(ext.preset);
    } catch (ex) {}
}

function httpGet(url, referer) {
    try {
        var resp = req(url, {
            async: false,
            timeout: 12000,
            headers: {
                "User-Agent": UA,
                "Referer": referer || REF,
                "Cookie": COOKIE
            }
        });
        if (typeof resp === "string") return resp;
        if (resp && typeof resp === "object") return String(resp.content || resp.body || "");
        return resp == null ? "" : String(resp);
    } catch (ex) { return ""; }
}

function getJson(url, referer) {
    var body = httpGet(url, referer);
    if (!body || body.charAt(0) !== "{") return null;  // 风控时回的是 HTML 页
    try { return JSON.parse(body); } catch (ex) { return null; }
}

function enc(s) { return encodeURIComponent(str(s)); }

function stripBad(s) { return str(s).replace(/[!'()*]/g, ""); }

/** 取并缓存 wbi 密钥（img_key + sub_key 混排后取前 32 位） */
function wbiKey() {
    var now = Date.now();
    if (WBI_KEY && now < WBI_EXPIRE) return WBI_KEY;
    var j = getJson(API + "/x/web-interface/nav", REF);
    var img = "", sub = "";
    if (j && j.data && j.data.wbi_img) {
        img = str(j.data.wbi_img.img_url);
        sub = str(j.data.wbi_img.sub_url);
    }
    img = img.substring(img.lastIndexOf("/") + 1).split(".")[0];
    sub = sub.substring(sub.lastIndexOf("/") + 1).split(".")[0];
    if (!img || !sub) return "";
    var raw = img + sub, out = "", i;
    for (i = 0; i < MIXIN.length; i++) out += raw.charAt(MIXIN[i]);
    WBI_KEY = out.substring(0, 32);
    WBI_EXPIRE = now + 3600000;
    return WBI_KEY;
}

/** 生成 wbi 签名 URL：参数排序 -> 拼接 -> md5(q + key) 作 w_rid */
function wbiUrl(path, params) {
    var p = {}, k;
    for (k in params) {
        if (!params.hasOwnProperty(k)) continue;
        if (params[k] === undefined || params[k] === null) continue;
        p[k] = stripBad(params[k]);
    }
    p.wts = String(Math.floor(Date.now() / 1000));
    var keys = [], i;
    for (k in p) { if (p.hasOwnProperty(k)) keys.push(k); }
    keys.sort();
    var parts = [];
    for (i = 0; i < keys.length; i++) parts.push(enc(keys[i]) + "=" + enc(p[keys[i]]));
    var q = parts.join("&");
    var key = wbiKey();
    if (!key) return API + path + "?" + q;
    return API + path + "?" + q + "&w_rid=" + md5(q + key);
}

function busyWait(ms) {
    var t0 = Date.now();
    while (Date.now() - t0 < ms) { /* 同步引擎没有 sleep，短的忙等即可 */ }
}

/**
 * 带 wbi 签名的 GET，带风控退避：
 * B 站对高频请求会回 412 风控页（返回 HTML 而非 JSON），此时依次
 *   1) 清密钥重签（密钥可能已轮换） 2) 换等价路径（wbi / 明文） 3) 稍等再试
 * paths 为等价路径数组，命中即返回
 */
function apiJson(paths, params, referer) {
    var i, j, p, rounds = [0, 1, 0, 1], k;
    for (k = 0; k < rounds.length; k++) {
        p = paths[rounds[k]] || paths[0];
        j = getJson(wbiUrl(p, params), referer);
        if (j && j.code === 0) return j;
        WBI_KEY = "";
        if (k === 1) busyWait(300);
        if (k === 2) busyWait(500);
    }
    return null;
}

function decodeEnt(s) {
    return str(s).replace(/<em[^>]*>/gi, "").replace(/<\/em>/gi, "")
        .replace(/<[^>]+>/g, "")
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function httpsUrl(u) {
    var s = str(u).trim();
    if (!s) return "";
    if (s.indexOf("//") === 0) return "https:" + s;
    if (s.indexOf("http://") === 0) return "https://" + s.substring(7);
    return s;
}

function yearOf(ts) {
    var n = parseInt(ts, 10);
    if (!n || n < 100000000) return "";
    var d = new Date(n * 1000);
    var y = d.getFullYear ? d.getFullYear() : 0;
    return y ? String(y) : "";
}

function views(n) {
    var v = parseInt(n, 10);
    if (!v) return "";
    if (v >= 100000000) return (v / 100000000).toFixed(1) + "亿";
    if (v >= 10000) return (v / 10000).toFixed(1) + "万";
    return String(v);
}

/** 搜索条目 -> TVBox vod；bvid 为空的混杂结果一律丢弃，否则点开详情 404 */
function toVod(it) {
    if (!it) return null;
    var bv = str(it.bvid);
    if (!/^BV[0-9A-Za-z]{8,}$/.test(bv)) return null;
    var o = { vod_id: bv, vod_name: decodeEnt(it.title) };
    var pic = httpsUrl(it.pic);
    if (pic) o.vod_pic = pic;
    var rem = [];
    if (it.duration) rem.push(str(it.duration));
    var vw = views(it.play);
    if (vw) rem.push(vw + "播放");
    if (rem.length) o.vod_remarks = rem.join(" · ");
    if (it.author) o.vod_actor = decodeEnt(it.author);
    var y = yearOf(it.pubdate);
    if (y) o.vod_year = y;
    if (!o.vod_name) o.vod_name = "B站 " + bv;
    return o;
}

/** B 站视频搜索，返回 TVBox category 结构；失败返回 null 交给上层兜底 */
function biliList(kw, pg, dur) {
    var p = /^[1-9]\d*$/.test(str(pg)) ? parseInt(pg, 10) : 1;
    var params = { search_type: "video", keyword: kw, page: String(p), page_size: String(PAGE_SIZE) };
    if (str(dur) && str(dur) !== "0") params.duration = str(dur);
    var j = apiJson(["/x/web-interface/wbi/search/type", "/x/web-interface/search/type"], params, REF);
    if (!j || j.code !== 0 || !j.data) return null;
    var arr = j.data.result || [], list = [], i, o;
    for (i = 0; i < arr.length; i++) {
        o = toVod(arr[i]);
        if (o) list.push(o);
    }
    var total = parseInt(j.data.numResults, 10);
    var pc = parseInt(j.data.numPages, 10);
    if (!pc || pc < p) pc = p;
    if (pc > 50) pc = 50;  // 该接口上限 50 页 / 1000 条
    if (!total || total < 0) total = pc * PAGE_SIZE;
    return { list: list, page: p, pagecount: pc, limit: PAGE_SIZE, total: total };
}

function home(filter) {
    var c = cur(), cls = [], i, flt = {};
    for (i = 0; i < c.cls.length; i++) cls.push({ type_id: c.cls[i][0], type_name: c.cls[i][1] });
    for (i = 0; i < c.cls.length; i++) {
        var tid = c.cls[i][0];
        if (c.flt[tid]) flt[tid] = c.flt[tid];
    }
    return JSON.stringify({ class: cls, filters: flt });
}

function homeVod() {
    var c = cur();
    var r = c.cls.length ? biliList(c.cls[0][0], 1, "0") : null;
    return JSON.stringify({ list: r ? r.list : [] });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    if (!extend || typeof extend !== "object") {
        try { extend = typeof extend === "string" && extend ? JSON.parse(extend) : {}; } catch (ex) { extend = {}; }
    }
    var c = cur(), name = str(tid), i;
    for (i = 0; i < c.cls.length; i++) { if (str(c.cls[i][0]) === name) { name = c.cls[i][1]; break; } }
    var kw = str(extend.tid);
    if (!kw || kw === "0") kw = name;
    var dur = str(extend.duration);
    var r = biliList(kw, pg, dur);
    // 教材版本关键词（如「人教版7年级地理」）可能搜不到，退回年级科目名再搜一次
    if ((!r || !r.list.length) && kw !== name) r = biliList(name, pg, dur);
    // 时长筛选过窄（冷门词 + 60分钟以上）再放宽为全部时长
    if ((!r || !r.list.length) && dur && dur !== "0") r = biliList(kw, pg, "0");
    if (!r) r = { list: [], page: 1, pagecount: 1, limit: PAGE_SIZE, total: 0 };
    return JSON.stringify(r);
}

function pagesOf(arr) {
    var i, list = [];
    if (!arr || !arr.length) return list;
    for (i = 0; i < arr.length; i++) {
        var p = arr[i];
        if (!p || !p.cid) continue;
        list.push({ cid: str(p.cid), page: p.page || (i + 1), part: str(p.part) });
    }
    return list;
}

function detail(ids) {
    var bvid = str(Array.isArray(ids) ? ids[0] : ids).split("|")[0].trim();
    if (!/^BV[0-9A-Za-z]{8,}$/.test(bvid)) return JSON.stringify({ list: [] });
    var ref = REF + "video/" + bvid;
    // 主用 view/detail（明文接口，实测不带签名也不被 412），失败再走 wbi view
    var j = getJson(API + "/x/web-interface/view/detail?bvid=" + bvid, ref);
    var d = (j && j.code === 0 && j.data && j.data.View) ? j.data.View : null;
    if (!d) {
        j = apiJson(["/x/web-interface/wbi/view", "/x/web-interface/view"], { bvid: bvid }, ref);
        d = (j && j.code === 0 && j.data) ? j.data : null;
    }
    var pages = d ? pagesOf(d.pages) : [];
    if (!pages.length) {
        // view 被拦时退回 pagelist（免签名），至少保住剧集列表与播放
        var pl = getJson(API + "/x/player/pagelist?bvid=" + bvid, ref);
        pages = pagesOf(pl && pl.code === 0 ? pl.data : null);
    }
    if (!pages.length) return JSON.stringify({ list: [] });

    var o = { vod_id: bvid };
    if (d) {
        o.vod_name = decodeEnt(d.title);
        var pic = httpsUrl(d.pic);
        if (pic) o.vod_pic = pic;
        var rem = [];
        var vw = views(d.stat ? d.stat.view : 0);
        if (vw) rem.push(vw + "播放");
        if (d.videos > 1) rem.push(d.videos + "P");
        if (rem.length) o.vod_remarks = rem.join(" · ");
        var y = yearOf(d.pubdate);
        if (y) o.vod_year = y;
        if (d.owner && d.owner.name) o.vod_actor = str(d.owner.name);
        if (d.tname) o.vod_class = str(d.tname);
        if (d.desc) o.vod_content = str(d.desc);
    } else {
        o.vod_name = "B站 " + bvid;
    }

    var eps = [], i, nm;
    var total = pages.length > MAX_EP ? MAX_EP : pages.length;
    for (i = 0; i < total; i++) {
        nm = pages[i].part || ("P" + pages[i].page);
        eps.push(nm + "$" + bvid + "|" + pages[i].cid);
    }
    o.vod_play_from = "B站";
    o.vod_play_url = eps.join("#");
    return JSON.stringify({ list: [o] });
}

function playUrl(bvid, cid, qn) {
    var ref = REF + "video/" + bvid;
    var j = getJson(API + "/x/player/playurl?bvid=" + bvid + "&cid=" + cid + "&qn=" + qn + "&fnval=0&fnver=0&fourk=1", ref);
    if (!(j && j.code === 0)) {
        // 明文接口被拦时用签名版
        j = apiJson(["/x/player/wbi/playurl", "/x/player/playurl"],
            { bvid: bvid, cid: cid, qn: String(qn), fnval: "0", fnver: "0", fourk: "1" }, ref);
    }
    if (j && j.code === 0 && j.data && j.data.durl && j.data.durl.length) {
        return str(j.data.durl[0].url);
    }
    return "";
}

function play(flag, id, vipFlags) {
    var parts = str(id).split("|");
    var bvid = parts[0].trim();
    var cid = parts.length > 1 ? parts[1].replace(/\D/g, "") : "";
    var hd = { "User-Agent": UA, "Referer": REF, "Cookie": COOKIE };
    if (!/^BV[0-9A-Za-z]{8,}$/.test(bvid) || !cid) return JSON.stringify({ parse: 0, url: "", header: hd });
    // qn=64 未登录即可拿 720P mp4；个别视频只给 360P，逐个降级
    var qs = [64, 32, 16], i, url = "";
    for (i = 0; i < qs.length; i++) {
        url = playUrl(bvid, cid, qs[i]);
        if (url) break;
    }
    if (!url) return JSON.stringify({ parse: 0, url: "", header: hd });
    return JSON.stringify({ parse: 0, url: url, header: hd });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [], page: 1, pagecount: 1, limit: PAGE_SIZE, total: 0 });
    var r = biliList(key, pg, "0");
    if (!r) r = { list: [], page: 1, pagecount: 1, limit: PAGE_SIZE, total: 0 };
    return JSON.stringify(r);
}
  __TB_PKGS["bili_kids"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();
__TB_PKGS["bili_primary"] = __TB_PKGS["bili_kids"]; /* 同 B站教育.js，独立实例 */
__TB_PKGS["bili_junior"] = __TB_PKGS["bili_kids"]; /* 同 B站教育.js，独立实例 */
__TB_PKGS["bili_senior"] = __TB_PKGS["bili_kids"]; /* 同 B站教育.js，独立实例 */


/* === pkg: drys | source: drys.js === */
(function () {
/**
 * 多乐影院 (https://www.drys.top/) —— csp_ / drpy2 QuickJS 生态
 *
 * WordPress + mibt 主题 SSR 站（与厂长资源同主题，无公开影视 JSON API）：
 *   /                                 首页推荐卡片
 *   /{slug}/[page/{N}/]               分类列表（30 条/页）
 *   /?s={wd}                          搜索（20 条，无分页）
 *   /movie/{id}.html/                 详情 + .paly_list_btn 选集（/v_play/{b64}.html）
 *   /v_play/{b64}.html                播放页，iframe 指向 jdys.neonets.cc/v_play_iframe/{b64}.html
 *   iframe 内联 var <随机名>="<base64>" + eval(fn(var))；
 *   AES-128-CBC（key "56d9c70bdd17b75e"，iv "1234567890983456"）解出
 *   DPlayer 的 video.url（多为 master m3u8，需展开首个清晰度子单）。
 * 纯 ES5（无 BigInt / crypto.subtle / TextEncoder），兼容 TVBox QuickJS。
 * 验证命令：python tvbox_skill.py test drys
 */
var SITE_HOST = "https://www.drys.top";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var DEFAULT_AES_KEY = "56d9c70bdd17b75e";
var DEFAULT_AES_IV = "1234567890983456";

var CATEGORIES = [
    ["movies", "电影"],
    ["tv-series", "剧集"],
    ["ainmes", "动画"],
    ["variety-show", "综艺"],
    ["ainmes/new-animes", "当季新番"],
    ["classic", "高分经典"],
    ["documentary", "纪录片"],
    ["movies/animemovie", "动画电影"],
    ["tv-series/chinese-series", "华语剧"],
    ["tv-series/western-series", "欧美剧"],
    ["tv-series/eastasia-series", "日韩剧"],
    ["ainmes/chinese-animes", "国产动画"],
    ["ainmes/eastasia-animes", "日韩动画"],
    ["ainmes/western-animes", "欧美动画"],
    ["action", "动作"],
    ["adventure", "冒险"],
    ["drama", "剧情"],
    ["sci-fi", "科幻"],
    ["mystery", "悬疑"],
    ["thriller", "惊悚"],
    ["fantasy", "奇幻"],
    ["crime", "犯罪"],
    ["comedy", "喜剧"],
    ["horror", "恐怖"],
    ["romance", "爱情"]
];

function init(cfg) {
    SITE_HOST = "https://www.drys.top";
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

function rawGet(url, referer) {
    var headers = { "User-Agent": UA };
    if (referer) headers["Referer"] = referer;
    var resp = req(url, { async: false, timeout: 12000, headers: headers });
    return typeof resp === "string" ? resp
        : (resp && typeof resp === "object"
            ? String(resp.content || resp.body || resp.data || "")
            : String(resp == null ? "" : resp));
}

function httpGet(path, referer) {
    var url = /^https?:\/\//i.test(path) ? path : SITE_HOST + path;
    var ref = referer || (url.indexOf(SITE_HOST) === 0 ? SITE_HOST + "/" : "");
    try {
        var t = rawGet(url, ref);
        if (!t) t = rawGet(url, "");
        return t;
    } catch (ex) { return ""; }
}

function pageNum(pg) {
    var s = str(pg).replace(/[^0-9]/g, "");
    return /^[1-9]\d*$/.test(s) ? parseInt(s, 10) : 1;
}

/* ---------------- 纯 ES5 AES-128-CBC 解密 ---------------- */

var AES_SBOX = [
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
    0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
    0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
    0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
    0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
    0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
    0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
    0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
    0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
];
var AES_RCON = [0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80,0x1b,0x36];
var AES_INV = [];
(function () {
    var i;
    for (i = 0; i < 256; i++) AES_INV[AES_SBOX[i]] = i;
})();

var B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function b64ToBytes(b64) {
    var s = String(b64 || "").replace(/[^A-Za-z0-9+/=]/g, ""), out = [], i, c1, c2, c3, c4;
    for (i = 0; i < s.length; i += 4) {
        c1 = B64_CHARS.indexOf(s.charAt(i));
        c2 = B64_CHARS.indexOf(s.charAt(i + 1));
        if (c1 < 0 || c2 < 0) break;
        c3 = s.charAt(i + 2) === "=" ? -1 : B64_CHARS.indexOf(s.charAt(i + 2));
        c4 = s.charAt(i + 3) === "=" ? -1 : B64_CHARS.indexOf(s.charAt(i + 3));
        out.push((c1 << 2) | (c2 >> 4));
        if (c3 >= 0) out.push(((c2 & 15) << 4) | (c3 >> 2));
        if (c4 >= 0) out.push(((c3 & 3) << 6) | c4);
    }
    return out;
}

function utf8Bytes(s) {
    var out = [], i, c;
    for (i = 0; i < s.length; i++) {
        c = s.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
}

function utf8Text(a) {
    var s = "", i, c, c2, c3;
    for (i = 0; i < a.length; i++) {
        c = a[i];
        if (c < 128) s += String.fromCharCode(c);
        else if ((c & 224) === 192) {
            c2 = a[++i] || 0;
            s += String.fromCharCode(((c & 31) << 6) | (c2 & 63));
        } else if ((c & 240) === 224) {
            c2 = a[++i] || 0;
            c3 = a[++i] || 0;
            s += String.fromCharCode(((c & 15) << 12) | ((c2 & 63) << 6) | (c3 & 63));
        }
    }
    return s;
}

function aes128ExpandKey(key) {
    var w = [], i, j, t, p;
    for (i = 0; i < 4; i++) w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
    for (i = 4; i < 44; i++) {
        t = w[i - 1].slice();
        if (i % 4 === 0) {
            t = [t[1], t[2], t[3], t[0]];
            for (j = 0; j < 4; j++) t[j] = AES_SBOX[t[j]];
            t[0] ^= AES_RCON[(i / 4) - 1];
        }
        p = w[i - 4];
        w.push([p[0] ^ t[0], p[1] ^ t[1], p[2] ^ t[2], p[3] ^ t[3]]);
    }
    return w;
}

function gfMul(x, y) {
    var z = 0, i;
    for (i = 0; i < 8; i++) {
        if (y & 1) z ^= x;
        x = ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 255;
        y >>= 1;
    }
    return z;
}

function invShiftRows(s) {
    var t = [], c, r;
    for (c = 0; c < 4; c++) {
        for (r = 0; r < 4; r++) t[4 * ((c + r) % 4) + r] = s[4 * c + r];
    }
    return t;
}

function aes128DecryptBlock(w, blk) {
    var s = blk.slice(), r, c, i, a0, a1, a2, a3;
    for (i = 0; i < 16; i++) s[i] ^= w[40 + (i >> 2)][i % 4];
    for (r = 9; r >= 1; r--) {
        s = invShiftRows(s);
        for (i = 0; i < 16; i++) s[i] = AES_INV[s[i]];
        for (i = 0; i < 16; i++) s[i] ^= w[4 * r + (i >> 2)][i % 4];
        for (c = 0; c < 4; c++) {
            i = 4 * c;
            a0 = s[i]; a1 = s[i + 1]; a2 = s[i + 2]; a3 = s[i + 3];
            s[i]     = gfMul(a0, 14) ^ gfMul(a1, 11) ^ gfMul(a2, 13) ^ gfMul(a3, 9);
            s[i + 1] = gfMul(a0, 9)  ^ gfMul(a1, 14) ^ gfMul(a2, 11) ^ gfMul(a3, 13);
            s[i + 2] = gfMul(a0, 13) ^ gfMul(a1, 9)  ^ gfMul(a2, 14) ^ gfMul(a3, 11);
            s[i + 3] = gfMul(a0, 11) ^ gfMul(a1, 13) ^ gfMul(a2, 9)  ^ gfMul(a3, 14);
        }
    }
    s = invShiftRows(s);
    for (i = 0; i < 16; i++) s[i] = AES_INV[s[i]];
    for (i = 0; i < 16; i++) s[i] ^= w[(i >> 2)][i % 4];
    return s;
}

function aes128CbcDecrypt(b64, keyStr, ivStr) {
    var data = b64ToBytes(b64), key = utf8Bytes(keyStr), iv = utf8Bytes(ivStr);
    var w = aes128ExpandKey(key), prev = iv.slice(), out = [], i, j, blk, dec, pad;
    for (i = 0; i + 16 <= data.length; i += 16) {
        blk = data.slice(i, i + 16);
        dec = aes128DecryptBlock(w, blk);
        for (j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
        prev = blk;
    }
    pad = out.length ? out[out.length - 1] : 0;
    if (pad > 0 && pad <= 16) out.length = out.length - pad;
    return utf8Text(out);
}

/* ---------------- 卡片 / 详情解析 ---------------- */

function parseCards(html) {
    var list = [], seen = {}, blocks = str(html).split(/<li[\s>]/i), i, b, m, n, p, o, rk, ac, sc;
    for (i = 0; i < blocks.length; i++) {
        b = blocks[i];
        n = /<h3[^>]*class="dytit"[^>]*>([\s\S]*?)<\/h3>/i.exec(b);
        if (!n) continue;
        m = /\/movie\/(\d+)\.html/i.exec(n[1]);
        if (!m || seen[m[1]]) continue;
        var nm = /<a[^>]+href="[^"]*\/movie\/\d+\.html[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(n[1]);
        var name = clean(nm ? nm[1] : "");
        if (!name) continue;
        p = /<img[^>]*\bdata-original=["']([^"']+)["']/i.exec(b);
        if (!p) p = /<img[^>]*\bsrc=["']([^"']+)["']/i.exec(b);
        var pic = p ? p[1] : "";
        if (!pic || /blank\.gif/i.test(pic)) pic = "";
        o = { vod_id: m[1], vod_name: name, vod_pic: pic };
        rk = /class="dyplayinfo"[^>]*>([\s\S]*?)<\/span>/i.exec(n[1]);
        if (rk && clean(rk[1])) o.vod_remarks = clean(rk[1]);
        ac = /主演：([^<]*)/.exec(b);
        var vals = clean(ac ? ac[1] : "");
        if (vals && vals !== "false") o.vod_actor = vals;
        sc = /class="rating"[^>]*>([\s\S]*?)<\/div>/i.exec(b);
        if (sc) {
            var score = clean(sc[1]);
            if (/^\d+(\.\d+)?$/.test(score) && parseFloat(score) > 0) o.vod_score = score;
        }
        seen[m[1]] = 1;
        list.push(o);
    }
    return list;
}

function lastPage(html) {
    var all = str(html).match(/\/page\/(\d+)/g), max = 1, i, m, n;
    if (!all) return 1;
    for (i = 0; i < all.length; i++) {
        m = /(\d+)$/.exec(all[i]);
        if (m) {
            n = parseInt(m[1], 10);
            if (n > max) max = n;
        }
    }
    return max;
}

function tagTexts(block) {
    var out = [], ms = str(block).match(/<a[^>]*>([\s\S]*?)<\/a>/g), i, t;
    if (!ms) return out;
    for (i = 0; i < ms.length; i++) {
        t = clean(ms[i]);
        if (t) out.push(t);
    }
    return out;
}

/* ---------------- TVBox 标准接口 ---------------- */

function home(filter) {
    var classes = [], i;
    for (i = 0; i < CATEGORIES.length; i++) {
        classes.push({ type_id: CATEGORIES[i][0], type_name: CATEGORIES[i][1] });
    }
    return JSON.stringify({ class: classes });
}

function homeVod() {
    var list = parseCards(httpGet("/"));
    return JSON.stringify({ list: list.slice(0, 12) });
}

function category(tid, pg, filter, extend) {
    var slug = str(tid).trim();
    var valid = false, i;
    for (i = 0; i < CATEGORIES.length; i++) {
        if (CATEGORIES[i][0] === slug) { valid = true; break; }
    }
    if (!valid) slug = CATEGORIES[0][0];
    var p = pageNum(pg);
    var html = httpGet("/" + slug + (p > 1 ? "/page/" + p + "/" : "/"));
    var list = parseCards(html);
    if (!list.length && p > 1) {
        html = httpGet("/" + slug + "/");
        list = parseCards(html);
    }
    var pc = lastPage(html);
    if (pc < p) pc = p;
    return JSON.stringify({
        list: list,
        page: p,
        pagecount: pc,
        limit: list.length || 30,
        total: pc * (list.length || 30)
    });
}

function detail(ids) {
    var raw = str(Array.isArray(ids) ? ids[0] : ids);
    var m = /\/movie\/(\d+)\.html/i.exec(raw);
    var id = m ? m[1] : raw.replace(/\D/g, "");
    if (!id) return JSON.stringify({ list: [] });
    var html = httpGet("/movie/" + id + ".html/");
    if (!html) return JSON.stringify({ list: [] });
    var o = { vod_id: id };
    var t = /<h3[^>]*class="dy_tit_big[^"]*"[^>]*>([\s\S]*?)<\/h3>/i.exec(html);
    if (t) {
        var tm = /^([\s\S]*?)<var>/i.exec(t[1]);
        o.vod_name = clean(tm ? tm[1] : t[1]);
        var yr = /<span>\s*(\d{4})\s*<\/span>/i.exec(t[1]);
        if (yr) o.vod_year = yr[1];
    }
    var pic = /<div[^>]*class="dyimg[^"]*"[^>]*>[\s\S]*?<img[^>]*\bsrc=["']([^"']+)["']/i.exec(html);
    if (pic && !/blank\.gif/i.test(pic[1])) o.vod_pic = pic[1];
    var info = /<ul[^>]*class="moviedteail_list"[^>]*>([\s\S]*?)<\/ul>/i.exec(html);
    if (info) {
        var blk = info[1], li, vals, f;
        var fields = [
            ["vod_class", "类型："], ["vod_area", "地区："], ["vod_year", "年份："],
            ["vod_director", "导演："], ["vod_actor", "主演："]
        ];
        for (f = 0; f < fields.length; f++) {
            li = new RegExp("<li>\\s*" + fields[f][1] + "([\\s\\S]*?)<\\/li>", "i").exec(blk);
            if (!li) continue;
            if (fields[f][0] === "vod_class" || fields[f][0] === "vod_area" || fields[f][0] === "vod_year") {
                vals = tagTexts(li[1]);
                if (vals.length) o[fields[f][0]] = vals.join(",");
            } else {
                vals = tagTexts(li[1]).join(",") || clean(li[1]);
                if (vals && vals !== "false") o[fields[f][0]] = vals;
            }
        }
    }
    var ct = /<div[^>]*class="yp_context"[^>]*>([\s\S]*?)<\/div>/i.exec(html);
    if (ct && clean(ct[1])) o.vod_content = clean(ct[1]);
    var pl = /<div[^>]*class="paly_list_btn"[^>]*>([\s\S]*?)<\/div>/i.exec(html);
    if (pl) {
        var re = /<a[^>]*href=["'][^"']*\/v_play\/([^"'\/.]+)\.html["'][^>]*>([\s\S]*?)<\/a>/gi, mm, eps = [];
        while ((mm = re.exec(pl[1])) !== null) {
            var ename = clean(mm[2]) || ("第" + (eps.length + 1) + "集");
            eps.push(ename + "$" + mm[1]);
        }
        if (eps.length) {
            o.vod_play_from = "多乐影院";
            o.vod_play_url = eps.join("#");
        }
    }
    if (!o.vod_name) o.vod_name = "";
    if (!o.vod_pic) o.vod_pic = "";
    return JSON.stringify({ list: [o] });
}

function play(flag, id, vipFlags) {
    var seg = str(id).replace(/^.*\/v_play\//, "").replace(/\.html$/i, "").replace(/[^A-Za-z0-9_=\-]/g, "");
    if (!seg) return JSON.stringify({ parse: 0, url: "", header: {} });
    var vpath = "/v_play/" + seg + ".html";
    var vhtml = httpGet(vpath);
    var ifr = /<iframe[^>]+class="viframe"[^>]+src=["']([^"']+)["']/i.exec(vhtml);
    if (!ifr) ifr = /<iframe[^>]+src=["']([^"']*v_play_iframe[^"']*)["']/i.exec(vhtml);
    if (!ifr) return JSON.stringify({ parse: 0, url: "", header: {} });
    var fhtml = httpGet(ifr[1], SITE_HOST + vpath);
    if (!fhtml) return JSON.stringify({ parse: 0, url: "", header: {} });
    // eval(fn(varName)) -> var varName="<base64>"
    var ev = /eval\((\w+)\((\w+)\)\)/.exec(fhtml);
    var b64 = "";
    if (ev) {
        var bm = new RegExp("var\\s+" + ev[2] + "\\s*=\\s*\"([^\"]+)\"").exec(fhtml);
        if (bm) b64 = bm[1];
    }
    if (!b64) {
        var any = /var\s+\w+\s*=\s*"([A-Za-z0-9+/=]{100,})"/.exec(fhtml);
        if (any) b64 = any[1];
    }
    var key = DEFAULT_AES_KEY, iv = DEFAULT_AES_IV;
    var km = /md5\.enc\.Utf8\.parse\("([^"]+)"\)/.exec(fhtml);
    var im = /md5\.enc\.Utf8\.parse\((\d+)\)/.exec(fhtml);
    if (km && km[1].length === 16) key = km[1];
    if (im && String(im[1]).length === 16) iv = String(im[1]);
    var plain = b64 ? aes128CbcDecrypt(b64, key, iv) : "";
    var um = /video:\s*\{\s*url:\s*"([^"]+)"/i.exec(plain);
    var url = um ? um[1] : "";
    // master m3u8 -> 展开首个清晰度子单
    if (url && /\.m3u8(?:[?#]|$)/i.test(url)) {
        var body = httpGet(url);
        if (body && body.indexOf("#EXT-X-STREAM-INF") >= 0) {
            var lines = body.split(/\r?\n/), j, line, sub = "";
            for (j = 0; j < lines.length; j++) {
                line = str(lines[j]).replace(/^\s+|\s+$/g, "");
                if (!line || line.charAt(0) === "#") continue;
                sub = line;
                break;
            }
            if (sub) {
                if (/^https?:\/\//i.test(sub)) url = sub;
                else {
                    var base = url.replace(/[^\/]*$/, "");
                    url = (sub.charAt(0) === "/" ? url.replace(/^(https?:\/\/[^/]+).*$/, "$1") : base) + sub;
                }
            }
        }
    }
    return JSON.stringify({ parse: 0, url: url, header: { "User-Agent": UA } });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var list = parseCards(httpGet("/?s=" + encodeURIComponent(key)));
    return JSON.stringify({ list: list });
}

  __TB_PKGS["drys"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();

/* === pkg: fanqe | source: fanqe.js === */
(function () {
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
    var txt = "";
    try { txt = bodyText(req(url, opt)); } catch (ex) {}
    if (!txt || txt.indexOf("<html") < 0 && txt.charAt(0) !== "{") {
        try { txt = bodyText(req(url, opt)); } catch (ex2) {}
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
    return JSON.stringify({ class: classes, filters: filters });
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
    var html = httpGet("/index.php/vod/detail/id/" + id + ".html");
    if (!html) return JSON.stringify({ list: [] });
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
    if (!meta || !meta.url) return JSON.stringify({ url: "", parse: 0, msg: "未取到播放数据" });
    var finalUrl = resolvePlayUrl(meta);
    if (finalUrl) return JSON.stringify({ url: finalUrl, parse: 0 });
    // 换线补救：从播放页内联 fqPreheat.lines 里挑几条候选 sid 重试
    var ph = httpGet("/index.php/vod/play/id/" + vid + "/sid/" + sid + "/nid/" + nid + ".html");
    var linesRaw = pick(ph, /var fqPreheat=(\{[\s\S]*?\});/i, 1);
    var phObj = parseJson(linesRaw);
    if (phObj && phObj.lines) {
        for (var i = 0; i < phObj.lines.length && i < 5; i++) {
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

  __TB_PKGS["fanqe"] = function () {
    return { init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search };
  };
})();
/* ---------- 路由层 ---------- */
function __tbParseExt(e) {
    if (e && typeof e === "object") return e;
    if (typeof e === "string") {
        try {
            var o = JSON.parse(e);
            if (o && typeof o === "object") return o;
        } catch (ex) {}
        return { raw: e };
    }
    return {};
}

function __tbPkgList() {
    var arr = [];
    for (var k in __TB_PKGS) arr.push(k);
    return arr.join(",");
}

function __tbFail(tag) {
    var msg = "bundle[" + (__TB_NAME || "未初始化") + "] " + tag + "失败：" +
        (__TB_ERR || "请先调用 init(ext) 并指定正确 pkg");
    return JSON.stringify({ list: [], page: "1", pagecount: 1, total: 0, msg: msg });
}

function init(cfg) {
    var c = __tbParseExt(cfg);
    var isSite = (c.ext !== undefined || !!c.key || !!c.api);
    var e = isSite ? __tbParseExt(c.ext) : c;
    var id = String(e.pkg || e.id || c.pkg || c.id || "");
    __TB_NAME = id;
    __TB_ERR = "";
    __TB_CUR = null;
    if (!__TB_PKGS[id]) {
        __TB_ERR = "未知 pkg=" + (id || "(空)") + "，可用: " + __tbPkgList();
        return;
    }
    __TB_CUR = __TB_PKGS[id]();
    // 子脚本 init 统一读取 cfg.ext，因此透传完整 site 对象；若宿主只传 ext 则包一层
    var pass = isSite ? cfg : { ext: cfg };
    if (typeof __TB_CUR.init === "function") return __TB_CUR.init(pass);
}

function home(filter) { return __TB_CUR ? __TB_CUR.home(filter) : __tbFail("home"); }
function homeVod() { return __TB_CUR ? __TB_CUR.homeVod() : __tbFail("homeVod"); }
function category(tid, pg, filter, extend) {
    return __TB_CUR ? __TB_CUR.category(tid, pg, filter, extend) : __tbFail("category");
}
function detail(ids) { return __TB_CUR ? __TB_CUR.detail(ids) : __tbFail("detail"); }
function play(flag, id, flags) {
    return __TB_CUR ? __TB_CUR.play(flag, id, flags) : __tbFail("play");
}
/* 搜索相关性过滤：站点搜索接口普遍按单字模糊匹配，
   如搜「欢迎来到龙餐馆」会返回大量「欢迎来北方」「欢迎来做客」。
   这里统一要求严格连续子串命中：标题必须一字不差、连续包含完整关键词，
   不允许少字、插字或换序（标点/空格不计入，仅作归一化）。 */
function __tbNorm(s) {
    return String(s || "").toLowerCase()
        .replace(/[\s\u3000\u00a0·・\-—_:：()（）\[\]【】《》<>「」『』.,，。!！?？'’"“”\/\\|｜+&*#~`@$%^=]/g, "");
}

function __tbScore(name, key) {
    var n = __tbNorm(name), k = __tbNorm(key);
    if (!n || !k) return 0;
    var idx = n.indexOf(k);
    return idx >= 0 ? (1000 - idx) : 0;
}

function __tbFilterSearch(raw, key) {
    if (!raw || !key) return raw;
    var d;
    try { d = JSON.parse(raw); } catch (ex) { return raw; }
    if (!d || Object.prototype.toString.call(d.list) !== "[object Array]" || !d.list.length) return raw;
    var scored = [];
    for (var i = 0; i < d.list.length; i++) {
        var v = d.list[i];
        if (!v) continue;
        var sc = __tbScore(v.vod_name || v.name || "", key);
        if (sc > 0) scored.push({ v: v, s: sc });
    }
    scored.sort(function (a, b) { return b.s - a.s; });
    d.list = [];
    for (var j = 0; j < scored.length; j++) d.list.push(scored[j].v);
    if (typeof d.total === "number") d.total = scored.length;
    return JSON.stringify(d);
}

function search(key, quick, pg) {
    if (!__TB_CUR) return __tbFail("search");
    return __tbFilterSearch(__TB_CUR.search(key, quick, pg), key);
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
