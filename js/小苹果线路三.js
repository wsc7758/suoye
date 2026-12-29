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

export function __jsEvalReturn() {
    return { init: init, home: home, homeVod: homeVod, category: category,
             detail: detail, play: play, search: search };
}
//（注：内容由AI生成）
