/**
 * 爱电影 (https://www.gs4x7nq4.com/) —— csp_ / drpy2 QuickJS 生态
 *
 * 路由：
 *   /vod/show/id/{tid}[/page/{pg}][/class|area|year|lang/{v}]
 *   /detail/{id}、/vod/play/{id}/1/{nid}、/vod/search/{encodeURIComponent(wd)}
 * SSR HTML 内嵌 RSC 数据（含 vodPic、totalPage、episodeList）；
 * 播放地址接口 /mw-movie/anonymous/v2/video/episode/url 需双层签名 SHA1(MD5(sortedParams&key&t))。
 * 验证命令：python tvbox_skill.py test gs4x7nq4
 */
var SITE_HOST = "https://www.gs4x7nq4.com";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var SIGN_KEY = "cb808529bae6b6be45ecfab29a4889bc";
var DEVICE_ID = "11111111-1111-4111-8111-111111111111";
var FILTER_CACHE = null;

function init(cfg) {
    try {
        var e = typeof cfg === "string" ? JSON.parse(cfg) : (cfg || {});
        if (e && e.ext) {
            var ext = typeof e.ext === "string" ? JSON.parse(e.ext) : e.ext;
            if (ext && ext.site) SITE_HOST = String(ext.site).replace(/\/+$/, "");
        }
    } catch (ex) {}
}

function httpGet(url, headers) {
    try {
        var h = { "User-Agent": UA, "Referer": SITE_HOST + "/" };
        if (headers) for (var k in headers) if (headers.hasOwnProperty(k)) h[k] = headers[k];
        var resp = req(url, { async: false, timeout: 25000, headers: h });
        if (typeof resp === "string") return resp;
        if (resp && typeof resp === "object") return String(resp.content || resp.body || "");
        return resp == null ? "" : String(resp);
    } catch (ex) { return ""; }
}

function getPage(path) {
    return httpGet(/^https?:\/\//i.test(path) ? path : SITE_HOST + path);
}

function flatRsc(html) {
    return String(html || "").replace(/\\"/g, '"');
}

function clean(s) {
    return String(s == null ? "" : s)
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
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

function parseCards(html) {
    var flat = flatRsc(html), list = [], seen = {};
    var re = /<a class="content-card" href="\/detail\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g, m;
    while ((m = re.exec(html)) !== null) {
        var id = m[1], block = m[2];
        if (seen[id]) continue;
        seen[id] = 1;
        var name = clean((block.match(/<img[^>]+alt="([^"]*)"/) || ["", ""])[1] ||
                         (block.match(/<div class="title">([^<]*)<\/div>/) || ["", ""])[1]);
        var score = clean((block.match(/<div class="score[^"]*">([^<]*)<\/div>/) || ["", ""])[1]);
        var year = clean((block.match(/上映时间：<!-- -->(\d{4})/) || ["", ""])[1]);
        var actor = clean((block.match(/主演：<!-- -->([^<]*)/) || ["", ""])[1]).replace(/\//g, ",");
        var tags = [], tr = /<div class="info-tag">([^<]*)<\/div>/g, tm;
        while ((tm = tr.exec(block)) !== null) tags.push(clean(tm[1]));
        // 卡片 img src 是站点占位图，真实海报只在 RSC 内嵌 JSON 中，按 vodId 精确取回
        var pic = "";
        var pm = flat.match(new RegExp('"vodId":' + id + '[\\s\\S]{0,1400}?"vodPic":"([^"]+)"'));
        if (pm) pic = pm[1];
        else {
            var im = block.match(/<img[^>]+src="(https?:\/\/[^"]+)"/);
            if (im) pic = im[1];
        }
        if (!name) continue;
        var item = {
            vod_id: id,
            vod_name: name,
            vod_pic: pic,
            vod_type: tags.join(","),
            vod_year: year,
            vod_remarks: actor.substring(0, 60)
        };
        // 空评分不输出 vod_score，避免 TVBox 反序列化异常
        if (score) item.vod_score = score;
        list.push(item);
    }
    return list;
}

function parsePageCount(html) {
    var mp = flatRsc(html).match(/"totalPage":(\d+)/);
    return mp ? (parseInt(mp[1], 10) || 1) : 1;
}

function parseFiltersOne(html, tid) {
    var groups = [], boxRe = /<div class="filter-box">([\s\S]*?)<\/div><\/div>/g, bm;
    while ((bm = boxRe.exec(html)) !== null) {
        var links = [], aRe = /<a[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g, am;
        while ((am = aRe.exec(bm[1])) !== null) {
            var href = am[1], name = clean(am[2]);
            if (!name) continue;
            var km = href.match(/\/vod\/show\/id\/\d+\/(\w+)\/([^/]+)/);
            links.push({ n: name, v: km ? km[2] : "" });
        }
        if (links.length < 2) continue;
        var keyRe = bm[1].match(/\/vod\/show\/id\/\d+\/(\w+)\//);
        var key = keyRe ? keyRe[1] : "class";
        var label = { "class": "类型", "area": "地区", "year": "年份", "lang": "语言", "sort": "排序" }[key] || key;
        if (!links[0].v || links[0].n !== "全部") links.unshift({ n: "全部", v: "" });
        groups.push({ key: key, name: label, value: links });
    }
    return groups;
}

function parseFiltersAll(tids) {
    if (FILTER_CACHE) return FILTER_CACHE;
    var filters = {}, base = [];
    for (var i = 0; i < tids.length; i++) {
        var tid = String(tids[i]);
        var groups = parseFiltersOne(getPage("/vod/show/id/" + tid), tid);
        if (!groups.length && base.length) {
            groups = [];
            for (var bi = 0; bi < base.length; bi++) {
                if (base[bi].key !== "class") groups.push(base[bi]);
            }
        }
        if (groups.length) {
            if (!base.length) base = groups;
            filters[tid] = groups;
        }
    }
    FILTER_CACHE = filters;
    return filters;
}

function parseClasses(html) {
    var classes = [], seen = {};
    var re = /<a href="\/vod\/show\/id\/(\d+)"><div[^>]*><div[^>]*>([^<]+)<\/div>/g, m;
    while ((m = re.exec(html)) !== null) {
        var tid = m[1], name = clean(m[2]);
        if (seen[tid] || !name || name.length > 10) continue;
        seen[tid] = 1;
        classes.push({ type_id: tid, type_name: name });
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
    return classes;
}

function home(filter) {
    var html = getPage("/");
    var classes = parseClasses(html);
    var result = { class: classes };
    if (filter) {
        var tids = [];
        for (var i = 0; i < classes.length; i++) tids.push(classes[i].type_id);
        result.filters = parseFiltersAll(tids);
    }
    return JSON.stringify(result);
}

function homeVod() {
    return JSON.stringify({ list: parseCards(getPage("/")) });
}

function normExtend(x) {
    if (x == null) return {};
    if (typeof x === "string") { try { x = JSON.parse(x); } catch (ex) { return {}; } }
    return (x && typeof x === "object") ? x : {};
}

function normalizePage(pg) {
    var s = String(pg == null ? "1" : pg).trim();
    return /^[1-9]\d*$/.test(s) ? s : "1";
}

function buildCategoryUrl(tid, pg, extend) {
    var url = "/vod/show/id/" + (/^\d+$/.test(String(tid || "")) ? String(tid) : "1");
    var keys = ["class", "area", "year", "lang"];
    for (var i = 0; i < keys.length; i++) {
        var k = keys[i], v = extend[k] != null ? clean(String(extend[k])) : "";
        if (v && v.indexOf("全部") < 0) url += "/" + k + "/" + encodeURIComponent(v);
    }
    if (pg && pg !== "1") url += "/page/" + pg;
    return url;
}

function category(tid, pg, filter, extend) {
    if (extend == null && filter != null && typeof filter !== "boolean") extend = filter;
    pg = normalizePage(pg);
    var e = normExtend(extend);
    var t = /^\d+$/.test(String(tid || "")) ? String(tid) : "1";
    var candidates = [];
    function add(u) { if (candidates.indexOf(u) < 0) candidates.push(u); }
    add(buildCategoryUrl(t, pg, e));
    if (pg !== "1") add("/vod/show/id/" + t + "/page/" + pg);
    add("/vod/show/id/" + t);
    var html = "", list = [];
    for (var i = 0; i < candidates.length; i++) {
        for (var attempt = 0; attempt < 2; attempt++) {
            var body = getPage(candidates[i]);
            var cards = parseCards(body);
            if (cards.length) { html = body; list = cards; break; }
            if (!html) html = body;
        }
        if (list.length) break;
    }
    var pagecount = parsePageCount(html);
    return JSON.stringify({
        list: list,
        page: pg,
        pagecount: pagecount,
        limit: list.length || 48,
        total: pagecount * (list.length || 48)
    });
}

function jsonSlice(text, start) {
    var depth = 0, inStr = false, esc = false;
    for (var i = start; i < text.length; i++) {
        var c = text.charAt(i);
        if (inStr) {
            if (esc) esc = false;
            else if (c === "\\") esc = true;
            else if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') inStr = true;
        else if (c === "{") depth++;
        else if (c === "}") {
            depth--;
            if (depth === 0) return text.substring(start, i + 1);
        }
    }
    return "";
}

function detail(id) {
    var vid = String(id || "").replace(/\D/g, "");
    var html = getPage("/detail/" + vid);
    var v = { vod_id: vid };
    var mt = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    if (mt) v.vod_name = clean(mt[1]);
    var flat = flatRsc(html);
    var pi = flat.indexOf('"vodId":' + vid);
    var seg = pi >= 0 ? flat.substring(pi, pi + 6000) : flat;
    var pic = seg.match(/"vodPic":"([^"]+)"/);
    if (pic) v.vod_pic = pic[1];
    var cls = seg.match(/"vodClass":"([^"]*)"/);
    if (cls) v.vod_type = clean(cls[1]);
    var area = seg.match(/"vodArea":"([^"]*)"/);
    if (area) v.vod_area = clean(area[1]);
    var year = seg.match(/"vodYear":"([^"]*)"/);
    if (year) v.vod_year = clean(year[1]);
    var actor = seg.match(/"vodActor":"([^"]*)"/);
    if (actor) v.vod_actor = clean(actor[1]);
    var director = seg.match(/"vodDirector":"([^"]*)"/);
    if (director) v.vod_director = clean(director[1]);
    var content = seg.match(/"vodContent":"([^"]*)"/);
    if (content) v.vod_content = clean(content[1]);
    var remarks = seg.match(/"vodRemarks":"([^"]*)"/);
    if (remarks && clean(remarks[1])) v.vod_remarks = clean(remarks[1]);
    var epStart = flat.indexOf('"episodeList":[');
    if (epStart >= 0) {
        var arrStart = flat.indexOf("[", epStart);
        var arrEnd = flat.indexOf("]", arrStart);
        var arrText = arrEnd > arrStart ? flat.substring(arrStart, arrEnd + 1) : "";
        try {
            var eps = JSON.parse(arrText), urls = [];
            for (var ei = 0; ei < eps.length; ei++) {
                var ep = eps[ei];
                if (ep && ep.nid) urls.push(clean(ep.name || "正片") + "$" + vid + "-1-" + ep.nid);
            }
            if (urls.length) {
                v.vod_play_from = "默认";
                v.vod_play_url = urls.join("#");
            }
        } catch (ex) {}
    }
    return JSON.stringify({ list: [v] });
}

function play(flag, id, flags) {
    var m = String(id || "").match(/(\d+)-(\d+)-(\d+)/);
    if (!m) return JSON.stringify({ parse: 0, url: "", header: { "User-Agent": UA }, msg: "无效选集" });
    var vid = m[1], nid = m[3], params = "clientType=1&id=" + vid + "&nid=" + nid;
    var ts = String(Date.now());
    var raw = params + "&key=" + SIGN_KEY + "&t=" + ts;
    var sign = sha1Hex(md5Hex(raw));
    var headers = {
        "sign": sign,
        "t": ts,
        "deviceId": DEVICE_ID,
        "authorization": "",
        "Referer": SITE_HOST + "/"
    };
    var body = httpGet(SITE_HOST + "/mw-movie/anonymous/v2/video/episode/url?" + params, headers);
    var urls = [], j;
    try {
        j = JSON.parse(body);
        var items = (j && j.data && j.data.list) || [];
        for (var i = 0; i < items.length; i++) if (items[i] && items[i].url) urls.push(items[i].url);
    } catch (ex) {}
    for (var ui = 0; ui < urls.length; ui++) {
        var m3u8 = httpGet(urls[ui], { "Referer": SITE_HOST + "/" });
        if (m3u8.indexOf("#EXTM3U") >= 0) {
            return JSON.stringify({
                parse: 0,
                url: urls[ui],
                header: { "User-Agent": UA, "Referer": SITE_HOST + "/" }
            });
        }
    }
    if (urls.length) {
        return JSON.stringify({
            parse: 0,
            url: urls[0],
            header: { "User-Agent": UA, "Referer": SITE_HOST + "/" }
        });
    }
    return JSON.stringify({ parse: 0, url: "", header: { "User-Agent": UA }, msg: "未取到播放地址" });
}

function search(wd, quick, pg) {
    var html = getPage("/vod/search/" + encodeURIComponent(String(wd || "")));
    return JSON.stringify({
        list: parseCards(html),
        page: normalizePage(pg),
        pagecount: parsePageCount(html)
    });
}

export function __jsEvalReturn() {
    return { init: init, home: home, homeVod: homeVod, category: category,
             detail: detail, play: play, search: search };
}
