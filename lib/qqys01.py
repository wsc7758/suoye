# -*- coding: utf-8 -*-
"""千千影视 (https://qqys01.com/) TVBox 爬虫 —— 直连模式。

站点为 MACCMS / AiVideo 模板，播放页内联明文 `var player_aaaa={...}`（encrypt:0），
其中 xg线路 直接给出 m3u8 地址，无需 Cloudflare Worker 或 WASM 解密。

配置示例：
{
    "key": "qqys01",
    "name": "千千影视",
    "type": 3,
    "api": ".所在路径/qqys01.py",
    "searchable": 1,
    "quickSearch": 1,
    "filterable": 1,
    "changeable": 1,
    "ext": {"site": "https://qqys01.com"}
}

验证命令：python tvbox_skill.py test qqys01
"""

import json
import re
from urllib.parse import quote, unquote

from base.spider import Spider


class Spider(Spider):
    siteKey = "qqys01"

    UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
          "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")

    # MACCMS vodshow 的 12 个槽位中，本模板实际使用的位置
    FILTER_SLOTS = {
        "类型": ("type", 0),
        "地区": ("area", 1),
        "剧情": ("plot", 3),
        "语言": ("lang", 4),
        "年份": ("year", 11),
    }

    def init(self, extend=""):
        self.host = "https://qqys01.com"
        if extend:
            try:
                site = json.loads(extend).get("site", "").split(",")[0].strip()
                if site:
                    self.host = site.rstrip("/")
            except Exception:
                pass
        self._filters = None

    def getName(self):
        return "千千影视"

    def getDependence(self):
        return []

    # ------------------------------ 通用工具 ------------------------------

    def headers(self, referer=None):
        h = {"User-Agent": self.UA, "Referer": referer or (self.host + "/")}
        return h

    def getpage(self, path, timeout=10):
        url = path if path.startswith("http") else self.host + path
        return self.fetch(url, headers=self.headers(url), timeout=timeout).text

    def parse_cards(self, content):
        """解析列表/搜索页卡片：div.myui-vodbox-content。"""
        doc = self.html(content)
        vods = []
        for card in doc.xpath('//div[contains(@class,"myui-vodbox-content")]'):
            a = card.xpath('.//a[contains(@href,"/voddetail/")]')
            if not a:
                continue
            m = re.search(r"/voddetail/(\d+)\.html", a[0].get("href", ""))
            if not m:
                continue
            vod = {"vod_id": m.group(1)}
            name = card.xpath('.//div[contains(@class,"info-title-box")]//div[contains(@class,"title")]/text()')
            if not name:
                name = card.xpath('.//div[contains(@class,"card-info")]//div[contains(@class,"title")]/text()')
            if name:
                vod["vod_name"] = name[0].strip()
            img = card.xpath('.//img/@src | .//img/@data-original')
            if img and img[0].strip():
                vod["vod_pic"] = img[0].strip()
            remark = card.xpath('.//div[contains(@class,"tag-box")]//text()')
            if remark:
                vod["vod_remarks"] = " ".join(t.strip() for t in remark if t.strip())[:60]
            score = card.xpath('.//div[contains(@class,"info-title-box")]//div[contains(@class,"score")]/text()')
            if score:
                vod["vod_score"] = score[0].strip()
            role = card.xpath('.//div[contains(@class,"role")]/text()')
            if role:
                vod["vod_actor"] = re.sub(r"^主演[:：]\s*", "", role[0].strip())
            vods.append(vod)
        return vods

    def parse_filters(self, tids):
        """按 TVBox 规范返回 {type_id: [筛选组, ...]}；只请求一次电影列表页。"""
        if self._filters is not None:
            return self._filters
        groups = {}
        try:
            doc = self.html(self.getpage("/vodshow/1-----------.html"))
            for title in doc.xpath('//*[contains(@class,"filter-title")]'):
                label = "".join(title.itertext()).strip()
                if label not in self.FILTER_SLOTS:
                    continue
                key, slot = self.FILTER_SLOTS[label]
                box = title.getparent()
                values = [{"n": "全部", "v": ""}]
                for a in box.xpath('.//a[contains(@class,"filter-li")]'):
                    name = "".join(a.itertext()).strip()
                    href = a.get("href", "")
                    m = re.search(r"/vodshow/([^.]+)\.html", href)
                    if not m or name in ("全部", ""):
                        continue
                    parts = m.group(1).split("-")
                    if slot >= len(parts) or not parts[slot]:
                        continue
                    values.append({"n": name, "v": unquote(parts[slot])})
                if len(values) > 1:
                    groups[key] = {"key": key, "name": label, "value": values}
        except Exception as e:
            print("parse_filters error:", e)
        common = [g for k, g in groups.items() if k != "type"]
        filters = {}
        for tid in tids:
            tid = str(tid)
            # “类型”选项为电影子分类 tid（6~12/20~24），仅挂在电影分类下
            filters[tid] = ([groups["type"]] if tid == "1" and "type" in groups else []) + common
        self._filters = filters
        return filters

    def pagecount(self, content):
        """从分页控件取最大页码。"""
        nums = [int(n) for n in re.findall(r'class="page[^"]*"\s+href="[^"]*?(\d+)[^"]*\.html"', content)]
        nums += [int(n) for n in re.findall(r'href="[^"]*?(?:-{8})(\d+)---\.html"', content)]
        return max(nums) if nums else 1

    # ------------------------------ 核心接口 ------------------------------

    def homeContent(self, filter):
        doc = self.html(self.getpage("/"))
        classes = []
        seen = set()
        for a in doc.xpath('//a[contains(@href,"/vodtype/")]'):
            m = re.search(r"/vodtype/(\d+)\.html", a.get("href", ""))
            name = "".join(a.itertext()).strip()
            if m and name and m.group(1) not in seen and len(name) <= 10:
                seen.add(m.group(1))
                classes.append({"type_id": m.group(1), "type_name": name})
        result = {"class": classes}
        if filter:
            result["filters"] = self.parse_filters([c["type_id"] for c in classes])
        return result

    def homeVideoContent(self):
        return {"list": self.parse_cards(self.getpage("/"))}

    def categoryContent(self, tid, pg, filter, extend):
        extend = extend or {}
        parts = [""] * 12
        parts[0] = quote(str(extend.get("type") or tid or "1"), safe="")
        for key, slot in (("area", 1), ("plot", 3), ("lang", 4), ("year", 11)):
            val = extend.get(key, "")
            if val:
                parts[slot] = quote(str(val), safe="")
        parts[8] = quote(str(pg or "1"), safe="")
        path = "/vodshow/" + "-".join(parts) + ".html"
        content = self.getpage(path)
        vods = self.parse_cards(content)
        pages = self.pagecount(content)
        return {
            "list": vods,
            "page": str(pg or "1"),
            "pagecount": pages,
            "limit": len(vods) or 24,
            "total": pages * (len(vods) or 24),
        }

    def detailContent(self, ids):
        raw = str(ids[0]) if ids else ""
        m = re.search(r"/voddetail/(\d+)\.html", raw)
        vid = m.group(1) if m else re.sub(r"\D", "", raw)
        doc = self.html(self.getpage("/voddetail/%s.html" % vid))
        vod = {"vod_id": vid}

        h1 = doc.xpath('//h1[contains(@class,"title")]/text()')
        if h1:
            vod["vod_name"] = h1[0].strip()
        pic = doc.xpath('//img[@data-original]/@data-original')
        if not pic:
            pic = doc.xpath('//div[contains(@class,"detail-box")]//img/@src')
        if pic:
            vod["vod_pic"] = pic[0].strip()

        # 导演 / 主演
        for div in doc.xpath('//div[contains(@class,"director") or contains(@class,"roles")]'):
            label = div.xpath('./div[contains(@class,"name")]/text()')
            label = label[0].strip() if label else ""
            text = re.sub(r"\s+", " ", "".join(div.itertext())).strip()
            text = re.sub(r"^(导演|主演|别名)\s*[:：]\s*", "", text)
            if "导演" in label:
                vod["vod_director"] = text
            elif "主演" in label:
                vod["vod_actor"] = text
            elif "别名" in label:
                vod["vod_sub"] = text

        tags = ["".join(a.itertext()).strip() for a in doc.xpath('//div[contains(@class,"tags")]/a[contains(@class,"tag")]')]
        tags = [t for t in tags if t]
        if tags:
            vod["vod_type"] = ",".join(tags)

        # 语言 / 上映时间 / 片长
        for item in doc.xpath('//div[contains(@class,"other-box")]//div[contains(@class,"item")]'):
            top = item.xpath('./div[contains(@class,"item-top")]/text()')
            bot = item.xpath('./div[contains(@class,"item-bottom")]/text()')
            if not top or not bot:
                continue
            val, label = top[0].strip(), bot[0].strip()
            if label == "语言":
                vod["vod_lang"] = val
            elif label == "上映时间":
                ym = re.match(r"(\d{4})", val)
                if ym:
                    vod["vod_year"] = ym.group(1)
                vod["vod_remarks"] = val
            elif label == "片长":
                vod["vod_duration"] = val

        intro = doc.xpath('//div[contains(@class,"vod-content")]//div[contains(@class,"intro")]')
        if intro:
            vod["vod_content"] = re.sub(r"\s+", " ", "".join(intro[0].itertext())).replace("简介:", "").strip()

        # 播放源与集数：#playlistN 对应一个线路
        play_from, play_url = [], []
        for tab in doc.xpath('//li[contains(@class,"player_name")]/a[@data-toggle="tab"]'):
            pid = (tab.get("href") or "").lstrip("#")
            pname = "".join(tab.itertext()).strip()
            if not pid:
                continue
            links = doc.xpath('//div[@id="%s"]//a[contains(@href,"/vodplay/")]' % pid)
            eps = []
            for a in links:
                ep_name = re.sub(r"\s+", " ", "".join(a.itertext())).strip() or "正片"
                ep_id = a.get("href", "").strip()
                if ep_id:
                    eps.append("%s$%s" % (ep_name, ep_id))
            if eps:
                play_from.append(pname or pid)
                play_url.append("#".join(eps))
        if not play_from:
            links = doc.xpath('//a[contains(@href,"/vodplay/")]')
            eps = []
            for a in links:
                ep_name = re.sub(r"\s+", " ", "".join(a.itertext())).strip() or "正片"
                eps.append("%s$%s" % (ep_name, a.get("href", "")))
            if eps:
                play_from.append("默认")
                play_url.append("#".join(eps))
        vod["vod_play_from"] = "$$$".join(play_from)
        vod["vod_play_url"] = "$$$".join(play_url)
        return {"list": [vod]}

    def searchContent(self, key, quick, pg="1"):
        # /vodsearch/{kw}----------{pg}---.html  (14 槽位，pg 在 slot10)
        parts = [""] * 14
        parts[0] = quote(str(key))
        parts[10] = str(pg or "1")
        path = "/vodsearch/" + "-".join(parts) + ".html"
        content = self.getpage(path)
        return {"list": self.parse_cards(content), "page": str(pg or "1")}

    def playerContent(self, flag, id, vipFlags):
        path = id if str(id).startswith("/") else self.regStr(r"(/vodplay/[^'\"\s]+)", str(id))
        if not path:
            return {"parse": 0, "url": "", "msg": "无效播放地址"}
        play_url = self.host + path
        content = self.getpage(path)
        m = re.search(r"var\s+player_aaaa\s*=\s*(\{.*?\})\s*;?", content, re.S)
        if not m:
            return {"parse": 0, "url": "", "msg": "未找到 player_aaaa"}
        try:
            data = json.loads(m.group(1))
        except Exception as e:
            return {"parse": 0, "url": "", "msg": "player_aaaa 解析失败: %s" % e}
        url = (data.get("url") or "").strip()
        source = (data.get("from") or "").lower()
        direct = (".m3u8" in url.lower() or ".mp4" in url.lower()
                  or "m3u8" in source or "mp4" in source)
        return {
            "parse": 0 if direct else 1,
            "url": url,
            "header": self.headers(play_url),
        }
