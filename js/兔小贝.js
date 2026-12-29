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

export function __jsEvalReturn() {
    return { init: init, home: home, homeVod: homeVod, category: category,
             detail: detail, play: play, search: search };
}
//（注：内容由AI生成）
