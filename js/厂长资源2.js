/**
 * 厂长资源 (https://www.4kcz.com/) —— csp_ / drpy2 QuickJS 生态
 *
 * WordPress + mibt 主题 SSR 站（无公开影视 JSON API），全站统一 UTF-8 HTML：
 *   /                                 首页推荐卡片
 *   /{slug}/page/{N}                  分类列表（25 条/页）
 *   /nimasile?q={wd}&f=_all&p={N}      搜索（20 条/页）
 *   /movie/{id}.html                  详情 + .paly_list_btn 选集（/v_play/{b64}.html）
 *   /v_play/{b64}.html                播放页 iframe（plaa.py1080p.com:8181/player/py.php?code=cs&if=1&url=...）
 *   py.php 返回的 const mysvg 即真实 MP4 / HLS 地址；url 参数含短期加密串，必须现取现用，
 *   失效时会回退成广告 BGM（bgm.mp4），需重新拉 v_play 重试。
 * 纯 ES5 语法（无 BigInt / crypto.subtle / TextEncoder），兼容 TVBox QuickJS。
 * 验证命令：python tvbox_skill.py test 4kcz
 */
var SITE_HOST = "https://www.4kcz.com";
var PROBE_HOST = "https://cz01.vip";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var WAF_DIAG = "";
var PROBE_DONE = false;

var CATEGORIES = [
    ["zuixindianying", "最新电影"],
    ["dbtop250", "豆瓣Top250"],
    ["gaofenyingshi", "高分影视"],
    ["huayudianying", "华语电影"],
    ["oumeidianying", "欧美电影"],
    ["hanguodianying", "韩国电影"],
    ["ribendianying", "日本电影"],
    ["yindudianying", "印度电影"],
    ["eluosidianying", "俄罗斯电影"],
    ["jianadadianying", "加拿大电影"],
    ["dongmanjuchangban", "剧场版"],
    ["gcj", "国产剧"],
    ["meijutt", "美剧"],
    ["hanjutv", "韩剧"],
    ["riju", "日剧"],
    ["fanju", "番剧"],
    ["haiwaijuqita", "海外剧"],
    ["movie_bt", "厂长推荐"]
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

/* ---------------- 基础工具（ES5 / QuickJS 安全） ---------------- */

function str(v) { return v == null ? "" : String(v); }

function clean(s) {
    var t = str(s)
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;|&#160;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&quot;/gi, "\"")
        .replace(/&#0?39;|&apos;/gi, "'")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/\s+/g, " ");
    return t.replace(/^\s+|\s+$/g, "");
}

function rawGet(url, referer) {
    var headers = { "User-Agent": UA };
    if (referer) headers["Referer"] = referer;
    var resp = req(url, { async: false, timeout: 15000, headers: headers });
    return typeof resp === "string" ? resp
        : (resp && typeof resp === "object"
            ? String(resp.content || resp.body || resp.data || "")
            : String(resp == null ? "" : resp));
}

function isWafPage(text) {
    return text.indexOf(".safeline/") >= 0 || text.indexOf("访问已被拦截") >= 0
        || text.indexOf("Access Forbidden") >= 0 || text.indexOf("Protected By") >= 0;
}

/** 导航域 cz01.vip 走独立 IP 且无雷池，用作真机网络连通性探针 */
function netProbe() {
    if (PROBE_DONE) return;
    PROBE_DONE = true;
    try {
        var t = rawGet(PROBE_HOST + "/", "");
        if (!t) WAF_DIAG = "req返回空(导航探针也空,疑网络/DNS或req失败)";
    } catch (ex) { WAF_DIAG = "req异常(导航探针):" + String(ex); }
}

function httpGet(path, referer) {
    try {
        var url = /^https?:\/\//i.test(path) ? path : SITE_HOST + path;
        var ref = referer || (url.indexOf(SITE_HOST) === 0 ? SITE_HOST + "/" : "");
        var text = rawGet(url, ref);
        // 空响应去 Referer 重试一次：规避部分真机 req 带 Referer 时的握手/重定向异常
        if (!text) text = rawGet(url, "");
        if (isWafPage(text)) {
            WAF_DIAG = "雷池WAF拦截(ClientHello/TLS指纹), len=" + text.length;
        } else if (!text) {
            netProbe();
            if (WAF_DIAG.indexOf("导航探针") < 0 && WAF_DIAG.indexOf("req异常") < 0) {
                WAF_DIAG = "req返回空(导航可达,主站疑TLS指纹拦截)";
            }
        } else {
            WAF_DIAG = "";
        }
        return text;
    } catch (ex) {
        WAF_DIAG = "req异常:" + String(ex);
        return "";
    }
}

function pageNum(pg) {
    var s = str(pg).replace(/[^0-9]/g, "");
    return /^[1-9]\d*$/.test(s) ? parseInt(s, 10) : 1;
}

/** 通用卡片解析：同时兼容首页/分类懒加载 <li> 与搜索页直出 <li> */
function parseCards(html) {
    var list = [], seen = {}, blocks = str(html).split(/<li[\s>]/i), i, b, m, n, p, o, name, pic, rk, ac, vals;
    for (i = 0; i < blocks.length; i++) {
        b = blocks[i];
        m = /\/movie\/(\d+)\.html/i.exec(b);
        if (!m) continue;
        if (seen[m[1]]) continue;
        n = /<h3[^>]*class="dytit"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i.exec(b);
        if (!n) n = /<h3[^>]*class="dytit"[^>]*>([\s\S]*?)<\/h3>/i.exec(b);
        name = clean(n ? n[1] : "");
        if (!name) continue;
        p = /data-original=["']([^"']+)["']/i.exec(b);
        if (!p) p = /<img[^>]*\bsrc=["']([^"']+)["']/i.exec(b);
        pic = p ? p[1] : "";
        if (!pic || /blank\.gif/i.test(pic)) pic = "";
        o = { vod_id: m[1], vod_name: name, vod_pic: pic };
        rk = /class="furk"[^>]*>([\s\S]*?)<\/span>/i.exec(b);
        if (rk && clean(rk[1])) o.vod_remarks = clean(rk[1]);
        ac = /主演：([^<]*)/.exec(b);
        vals = clean(ac ? ac[1] : "");
        if (vals && vals !== "false") o.vod_actor = vals;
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

function diagCard() {
    return { vod_id: "0", vod_name: "厂长资源抓取诊断", vod_pic: "",
        vod_remarks: WAF_DIAG || "未解析到卡片" };
}

function homeVod() {
    var list = parseCards(httpGet("/"));
    return JSON.stringify({ list: list.length ? list : [diagCard()] });
}

function category(tid, pg, filter, extend) {
    var id = str(tid).trim();
    if (/^\d+$/.test(id)) {
        var idx = parseInt(id, 10) - 1;
        id = (idx >= 0 && idx < CATEGORIES.length) ? CATEGORIES[idx][0] : "zuixindianying";
    }
    id = id.replace(/[^a-zA-Z0-9_\/]/g, "").replace(/^\/+|\/+$/g, "");
    if (!id) id = "zuixindianying";
    var p = pageNum(pg);
    var path = "/" + id + (p > 1 ? "/page/" + p : "");
    var html = httpGet(path);
    var list = parseCards(html);
    var pc = lastPage(html);
    if (!list.length) list = [diagCard()];
    return JSON.stringify({
        list: list,
        page: p,
        pagecount: pc,
        limit: list.length || 25,
        total: pc * (list.length || 25)
    });
}

function detail(ids) {
    var raw = str(Array.isArray(ids) ? ids[0] : ids);
    var m = /\/movie\/(\d+)\.html/i.exec(raw);
    var id = m ? m[1] : raw.replace(/\D/g, "");
    if (!id) return JSON.stringify({ list: [] });
    var html = httpGet("/movie/" + id + ".html");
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
            ["vod_director", "导演："], ["vod_actor", "主演："], ["vod_lang", "语言："]
        ];
        for (f = 0; f < fields.length; f++) {
            li = new RegExp("<li>\\s*" + fields[f][1] + "([\\s\\S]*?)<\\/li>", "i").exec(blk);
            if (!li) continue;
            if (fields[f][0] === "vod_class" || fields[f][0] === "vod_area" || fields[f][0] === "vod_year") {
                vals = tagTexts(li[1]);
                if (vals.length) o[fields[f][0]] = vals.join(",");
            } else {
                vals = clean(li[1]);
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
            o.vod_play_from = "厂长资源";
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
    var url = "", attempt, vpath, vhtml, ifr, ph, ms, cand;
    for (attempt = 0; attempt < 3; attempt++) {
        vpath = "/v_play/" + seg + ".html";
        vhtml = httpGet(vpath);
        ifr = /<iframe[^>]+src=["']([^"']+)["']/i.exec(vhtml);
        if (!ifr) continue;
        ph = httpGet(ifr[1], SITE_HOST + vpath);
        ms = /const\s+mysvg\s*=\s*['"]([^'"]+)['"]/i.exec(ph);
        if (!ms) ms = /art\.url\s*=\s*['"]([^'"]+)['"]/i.exec(ph);
        cand = ms ? ms[1] : "";
        if (cand && /^https?:\/\//i.test(cand) && !/bgm\.mp4|yk544\.com/i.test(cand)) {
            url = cand;
            break;
        }
    }
    return JSON.stringify({ parse: 0, url: url, header: { "User-Agent": UA } });
}

function search(wd, quick, pg) {
    var key = str(wd).trim();
    if (!key) return JSON.stringify({ list: [] });
    var p = pageNum(pg);
    var path = "/nimasile?q=" + encodeURIComponent(key) + "&f=_all&p=" + p;
    var list = parseCards(httpGet(path));
    return JSON.stringify({ list: list, page: p });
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
