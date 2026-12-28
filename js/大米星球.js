/**
 * 大米星球 (https://www.dmxq2.cc/) —— csp_ / drpy2 QuickJS 生态
 *
 * 站点为苹果CMS v10 定制主题 standard_v1（t13 皮肤），路由改写为：
 *   分类  /tp/{tid}          首页，/tp/{tid}/{page} 第 N 页（1/2295 页）
 *   详情  /d/{vodId}
 *   播放  /p/{vodId}/{sid}/{nid}   页面内联 player_aaaa={...} 带明文 m3u8
 *   搜索  /search/{wd}--{page}-----------（苹果CMS 老式搜索路由）
 * 无 MACCMS /api.php/provide/vod 开放接口（404），全部走 SSR HTML 解析。
 * 播放地址多为 master playlist（相对子单），play() 内展开首个清晰度并绝对化。
 * 验证命令：python tvbox_skill.py test dmxq2
 */
var SITE_HOST = "https://www.dmxq2.cc";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var CATEGORIES = [
    { type_id: "1", type_name: "电影" },
    { type_id: "2", type_name: "电视剧" },
    { type_id: "3", type_name: "动漫" },
    { type_id: "4", type_name: "综艺" },
    { type_id: "5", type_name: "短剧" },
    { type_id: "42", type_name: "即将上映" }
];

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

function httpGet(url, referer) {
    try {
        var resp = req(url, {
            async: false,
            timeout: 12000,
            headers: { "User-Agent": UA, "Referer": referer || (SITE_HOST + "/") }
        });
        if (typeof resp === "string") return resp;
        if (resp && typeof resp === "object") return String(resp.content || resp.body || "");
        return resp == null ? "" : String(resp);
    } catch (ex) { return ""; }
}

function str(v) { return v == null ? "" : String(v); }

function htmlDecode(s) {
    return str(s).replace(/&nbsp;/g, " ")
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&");
}

function stripTags(s) {
    return htmlDecode(str(s).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function absUrl(u) {
    u = str(u).trim();
    if (!u) return "";
    if (/^https?:\/\//i.test(u)) return u;
    if (u.charAt(0) === "/") return SITE_HOST + u;
    return SITE_HOST + "/" + u;
}

/** 列表卡片解析：每张卡是 div.t13-card，含 /d/{id}、标题、封面、角标 */
function parseCards(html) {
    var list = [], seen = {}, i, seg, m, p, b, o;
    if (!html) return list;
    var parts = str(html).split('class="t13-card"');
    for (i = 1; i < parts.length; i++) {
        seg = parts[i].substring(0, 1600);
        m = seg.match(/href="\/d\/(\d+)"\s+title="([^"]*)"/);
        if (!m || seen[m[1]]) continue;
        seen[m[1]] = 1;
        o = { vod_id: m[1], vod_name: htmlDecode(m[2]) };
        p = seg.match(/<img[^>]+src="([^"]+)"/) || seg.match(/data-original="([^"]+)"/);
        if (p && p[1]) o.vod_pic = htmlDecode(p[1]);
        b = seg.match(/t13-badge">([^<]*)</);
        if (b && b[1]) o.vod_remarks = stripTags(b[1]);
        list.push(o);
    }
    return list;
}

/** 分页总数：移动端 pager 的 <span class="num">当前/总数</span> 最稳 */
function parsePagecount(html) {
    var m = str(html).match(/<span class="num">\s*\d+\s*\/\s*(\d+)/);
    if (m) {
        var n = parseInt(m[1], 10);
        if (n > 0) return n;
    }
    return 1;
}

function home(filter) {
    // 分类固定；站点分类页无服务端筛选组（筛选为前端动态），不生成 filters 以免真机默认选中空结果
    return JSON.stringify({ class: CATEGORIES, filters: {} });
}

function homeVod() {
    var list = parseCards(httpGet(SITE_HOST + "/"));
    return JSON.stringify({ list: list.slice(0, 60) });
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    var t = /^\d+$/.test(str(tid)) ? str(tid) : "1";
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? parseInt(s, 10) : 1;
    var url = SITE_HOST + "/tp/" + t + (p > 1 ? "/" + p : "");
    var html = httpGet(url, SITE_HOST + "/tp/" + t);
    var list = parseCards(html);
    var pc = parsePagecount(html);
    if (pc < p) pc = p;
    return JSON.stringify({
        list: list,
        page: p,
        pagecount: pc,
        limit: list.length || 60,
        total: pc * (list.length || 60)
    });
}

/** 从详情页 vod-info 区块（<div class="info">…<div class="btn-box">）里取「标签：值」 */
function field(info, label) {
    var m = str(info).match(new RegExp(label + "：([^<]*)<"));
    return m ? stripTags(m[1]) : "";
}

function detail(ids) {
    var id = str(Array.isArray(ids) ? ids[0] : ids).replace(/\D/g, "");
    if (!id) return JSON.stringify({ list: [] });
    var html = httpGet(SITE_HOST + "/d/" + id);
    if (!html) return JSON.stringify({ list: [] });

    var o = { vod_id: id };
    var m = html.match(/<h3><a href="\/d\/\d+">([^<]+)<\/a><\/h3>/);
    if (!m) m = html.match(/<h1 class="std-seo-title">([^<]*)</);
    o.vod_name = m ? stripTags(m[1]) : ("影片" + id);
    if (!o.vod_name) o.vod_name = "影片" + id;

    m = html.match(/<div class="pic"><img[^>]+src="([^"]+)"/);
    if (!m) m = html.match(/style="--t13-poster:url\(([^)]+)\)/);
    if (m && m[1]) o.vod_pic = absUrl(htmlDecode(m[1]));

    // 只在 vod-info 区块内取字段，避免匹配到 <meta description>（如「当前状态：已完结。」）
    var im = html.match(/<div class="info">([\s\S]*?)<div class="btn-box"/);
    var info = im ? im[1] : html;

    var cls = field(info, "分类") || field(info, "类型");
    if (cls) o.vod_class = cls;
    var area = field(info, "地区");
    if (area && area !== "未知") o.vod_area = area;
    var year = field(info, "年份");
    if (year && year !== "未知") o.vod_year = year;
    var dir = field(info, "导演");
    if (dir && dir !== "内详" && dir !== "未知") o.vod_director = dir;
    var am = info.match(/主演：([\s\S]*?)<\/span>/);
    var act = am ? stripTags(am[1]) : "";
    if (act && act !== "内详" && act !== "未知") o.vod_actor = act;
    var state = field(info, "状态");
    if (state) o.vod_remarks = state.replace(/[。.；;\s]+$/, "");

    m = info.match(/简介：([\s\S]*?)<\/div>/);
    if (!m) m = html.match(/<h2>内容简介<\/h2>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/);
    if (m) {
        var c = stripTags(m[1]);
        if (c && c.indexOf("剧情简介暂缺") < 0) o.vod_content = c;
    }

    // 线路 tab: <li class="swiper-slide ewave-tab ..." data-target="#ewave-playlist-{sid}">线路名<em></em></li>
    var tabs = [], tm, tabRe = /data-target="#ewave-playlist-(\d+)[^"]*"[^>]*>([^<]*)<em/g;
    while ((tm = tabRe.exec(html)) !== null) {
        tabs.push({ sid: tm[1], name: stripTags(tm[2]) || ("线路" + tm[1]) });
    }

    var froms = [], groups = [], i, j, nm, block, eps, epRe, em;
    for (i = 0; i < tabs.length; i++) {
        block = null;
        var bm = html.match(new RegExp('id="ewave-playlist-' + tabs[i].sid + '"[^>]*>([\\s\\S]*?)<\\/ul>'));
        if (bm) block = bm[1];
        if (!block) continue;
        eps = [];
        epRe = /<a class="text-overflow" href="(\/p\/\d+\/\d+\/\d+)">([^<]+)<\/a>/g;
        while ((em = epRe.exec(block)) !== null) {
            nm = stripTags(em[2]) || ("第" + (eps.length + 1) + "集");
            eps.push(nm + "$" + em[1]);
        }
        if (!eps.length) continue;
        froms.push(tabs[i].name);
        groups.push(eps.join("#"));
    }
    if (!froms.length) {
        // 兜底：直接从全页抓 /p/ 链接（单线路老页面）
        var all = [], are = /<a class="text-overflow" href="(\/p\/\d+\/\d+\/\d+)">([^<]+)<\/a>/g, am;
        while ((am = are.exec(html)) !== null) {
            all.push((stripTags(am[2]) || ("第" + (all.length + 1) + "集")) + "$" + am[1]);
        }
        if (all.length) { froms.push("线路"); groups.push(all.join("#")); }
    }
    if (froms.length) {
        o.vod_play_from = froms.join("$$$");
        o.vod_play_url = groups.join("$$$");
    }
    return JSON.stringify({ list: [o] });
}

/** m3u8 地址若是 master playlist，选出带宽最高的一路并绝对化（相对子单不能直给播放器） */
function expandMaster(url) {
    var u = str(url);
    if (u.indexOf(".m3u8") < 0 && u.indexOf("#EXTM3U") < 0) return u;
    var body = httpGet(u);
    if (!body || body.indexOf("#EXTM3U") < 0) return u;
    if (/\.(?:ts|tsfile)(?:\?|\s|$)/i.test(body)) return u;
    if (body.indexOf("#EXT-X-STREAM-INF") < 0) return u;
    var lines = body.split(/\r?\n/), i, line, best = "", bestBw = -1, bw = -1;
    for (i = 0; i < lines.length; i++) {
        line = str(lines[i]).trim();
        if (!line) continue;
        if (line.indexOf("#EXT-X-STREAM-INF") === 0) {
            var bm = line.match(/BANDWIDTH=(\d+)/i);
            bw = bm ? parseInt(bm[1], 10) : 0;
            continue;
        }
        if (line.charAt(0) === "#") continue;
        if (bw >= bestBw) { bestBw = bw; best = line; }
        bw = -1;
    }
    if (!best) return u;
    if (/^https?:\/\//i.test(best)) return best;
    return u.substring(0, u.lastIndexOf("/") + 1) + best;
}

function play(flag, id, vipFlags) {
    var path = str(id).trim();
    if (!path) return JSON.stringify({ parse: 0, url: "", header: {} });
    var url = /^https?:\/\//i.test(path) ? path : (SITE_HOST + (path.charAt(0) === "/" ? path : "/" + path));
    var html = httpGet(url, SITE_HOST + "/");
    var m = html.match(/player_aaaa=(\{[\s\S]*?\})<\/script>/);
    if (!m) return JSON.stringify({ parse: 0, url: "", header: { "User-Agent": UA } });
    var j;
    try { j = JSON.parse(m[1].replace(/\\\//g, "/")); } catch (ex) { return JSON.stringify({ parse: 0, url: "", header: { "User-Agent": UA } }); }
    var real = str(j.url);
    if (!real) return JSON.stringify({ parse: 0, url: "", header: { "User-Agent": UA }, msg: "该线路无播放地址" });
    real = expandMaster(real);
    return JSON.stringify({
        parse: 0,
        url: real,
        header: { "User-Agent": UA, "Referer": SITE_HOST + "/" }
    });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var s = str(pg).replace(/[^0-9]/g, "");
    var p = /^[1-9]\d*$/.test(s) ? s : "1";
    // 苹果CMS 老式搜索路由：/search/{关键词}--{页码}-----------（尾缀 11 个短横线）
    var url = SITE_HOST + "/search/" + encodeURIComponent(key) + "--" + p + "-----------";
    var html = httpGet(url, SITE_HOST + "/");
    var list = parseCards(html);
    // 站点搜索不支持空格分词：带空格搜不到时去掉空格重搜一次（如「流浪 地球」→「流浪地球」）
    if (!list.length && /\s/.test(key)) {
        var key2 = key.replace(/\s+/g, "");
        var url2 = SITE_HOST + "/search/" + encodeURIComponent(key2) + "--" + p + "-----------";
        var html2 = httpGet(url2, SITE_HOST + "/");
        var list2 = parseCards(html2);
        if (list2.length) { html = html2; list = list2; }
    }
    var pc = parsePagecount(html);
    return JSON.stringify({ list: list, page: parseInt(p, 10), pagecount: pc, limit: list.length || 60, total: pc * (list.length || 60) });
}

export function __jsEvalReturn() {
    return { init: init, home: home, homeVod: homeVod, category: category,
             detail: detail, play: play, search: search };
}
//（注：内容由AI生成）
