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
