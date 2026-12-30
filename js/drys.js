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
