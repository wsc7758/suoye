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
    {type_id: '23', type_name: '4K专区'},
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
        return req(url, opt);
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

function buildFilters(tid) {
    var def = [
        {key: 'class', name: '类型', value: [{n: '全部', v: ''}]},
        {key: 'area', name: '地区', value: [{n: '全部', v: ''}]},
        {key: 'year', name: '年份', value: [{n: '全部', v: ''}]},
        {key: 'sort', name: '排序', value: [{n: '全部', v: ''}, {n: '最新', v: '最新'}, {n: '最热', v: '最热'}, {n: '好评', v: '好评'}]}
    ];
    var map = {movieClass: 0, area: 1, year: 2};
    var d = getJson('/api/ex/v3/drama/typeExtend?cate=' + encodeURIComponent(tid));
    if (d && d.code === 200 && d.data) {
        for (var k in map) {
            var raw = d.data[k];
            if (!raw) continue;
            var arr = String(raw).split(',');
            var seen = {};
            for (var i = 0; i < arr.length; i++) {
                var v = arr[i].replace(/^\s+|\s+$/g, '');
                if (!v || seen[v]) continue;
                seen[v] = 1;
                def[map[k]].value.push({n: v, v: v});
            }
        }
    }
    return def;
}

function home(filter) {
    var candidates = [];
    var d = getJson('/api/v3/drama/treeCategory');
    if (d && d.code === 200 && d.data) {
        for (var i = 0; i < d.data.length; i++) {
            var t = d.data[i];
            if (String(t.typeId) === '20') continue;
            candidates.push({type_id: String(t.typeId), type_name: t.typeName});
        }
    }
    if (!candidates.length) candidates = DEFAULT_CLASS.slice(0);
    var classes = [], filters = {};
    for (var j = 0; j < candidates.length; j++) {
        var tid = candidates[j].type_id;
        if (!fetchList('/api/v3/debug/drama/list?pagesize=1&page=1&typeId=' + encodeURIComponent(tid)).length) continue;
        classes.push(candidates[j]);
        filters[tid] = buildFilters(tid);
    }
    if (!classes.length) {
        classes = DEFAULT_CLASS.slice(0, 2);
        for (var k = 0; k < classes.length; k++) filters[classes[k].type_id] = buildFilters(classes[k].type_id);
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

function absolutizeM3u8(body, m3u8Url) {
    var lines = String(body).split(/\r?\n/);
    var base = m3u8Url.substring(0, m3u8Url.lastIndexOf('/') + 1);
    var om = /^https?:\/\/[^/]+/.exec(m3u8Url);
    var origin = om ? om[0] : '';
    var out = [];
    for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        var t = line.replace(/^\s+|\s+$/g, '');
        if (!t || t.charAt(0) === '#') { out.push(line); continue; }
        if (/^https?:\/\//i.test(t)) { out.push(line); continue; }
        out.push(t.charAt(0) === '/' ? origin + t : base + t);
    }
    return out.join('\n');
}

function resolveHls(url) {
    var body = httpReq(url, 'GET', null, {'Accept': '*/*'});
    if (!body || body.indexOf('#EXTM3U') < 0) return '';
    if (body.indexOf('#EXT-X-STREAM-INF') >= 0 && !/\.(?:ts|tsfile)(?:\?|\s|$)/i.test(body)) {
        var lines = body.split(/\r?\n/);
        var om = /^https?:\/\/[^/]+/.exec(url);
        var origin = om ? om[0] : '';
        for (var i = 0; i < lines.length; i++) {
            var l = lines[i].replace(/^\s+|\s+$/g, '');
            if (!l || l.charAt(0) === '#') continue;
            var sub = /^https?:\/\//i.test(l) ? l : (l.charAt(0) === '/' ? origin + l : url.substring(0, url.lastIndexOf('/') + 1) + l);
            var sb = httpReq(sub, 'GET', null, {'Accept': '*/*'});
            if (sb && sb.indexOf('#EXTM3U') >= 0) { url = sub; body = sb; break; }
        }
    }
    return absolutizeM3u8(body, url);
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
    var hls = url ? resolveHls(url) : '';
    return JSON.stringify({parse: 0, url: hls || url, header: {'User-Agent': UA}});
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

export function __jsEvalReturn() {
    return {init: init, home: home, homeVod: homeVod, category: category, detail: detail, play: play, search: search};
}
//（注：内容由AI生成）
