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

export function __jsEvalReturn() {
    return { init: init, home: home, homeVod: homeVod, category: category,
             detail: detail, play: play, search: search };
}
//（注：内容由AI生成）
