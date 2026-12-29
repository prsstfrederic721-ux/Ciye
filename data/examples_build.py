#!/usr/bin/env python3
"""Build Chinese-English cloze examples from CC BY 2.0 FR sentence pairs.

Dependencies: python3 -m pip install opencc-python-reimplemented==0.1.7
Run after cet_build.py with python3 data/examples_build.py
To rebuild offline, save the 2026-02-13 cmn-eng.zip in --cache.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
import urllib.request
import zipfile
from opencc import OpenCC

OUT = Path(__file__).resolve().parent
SOURCE = "https://www.manythings.org/anki/cmn-eng.zip"
CHECKSUM = "d606361aa7312dcdfb15ef4fc51cb1e7ed8bc2dc608a7b192626cd36e8403106"
TOKEN = re.compile("[A-Za-z]+(?:[-'][A-Za-z]+)*")
TOPIC = re.compile(
    r"\b(?:meth|conquer\w*|robbers?|addict\w*|black[s]|white[s]|riot\w*|enemy|soldier\w*|cancer|presiden\w*|democracy|politician\w*|steal|fool\w*|idiot\w*|stupid\w*|crazy|retard\w*|moron\w*|insane|idiocy|dumb|ass|idiotic|"
    r"ugly|fat|bitch\w*|damn\w*|hell|shit\w*|fuck\w*|sex\w*|naked|porn\w*|prostitut\w*|"
    r"strip\w*|nude|breast\w*|brutal\w*|genocide|violent|violence|murder\w*|kill\w*|"
    r"die\w*|dying|dead\w*|death\w*|terror\w*|torture\w*|hanged|stab\w*|corpse\w*|"
    r"gun\w*|pistol\w*|rifle\w*|shoot\w*|bullet\w*|weapon\w*|war|bloody|bloodshed|"
    r"execute\w*|bomb\w*|suicid\w*|rape|rapist\w*|molest\w*|racis\w*|kidnap\w*|"
    r"slave\w*|suppress\w*|propaganda|dictator\w*|communis\w*|poison\w*|religio\w*|"
    r"god\w*|preach\w*|bible|satan\w*|drug\w*|heroin|cocaine|marijuana|cigarette\w*|"
    r"tobacco|smok\w*|intoxica\w*|alcohol\w*|drunk\w*|booze|whisk\w*|liquor)\b",
    re.I)
BAD_ZH = re.compile(
    r"香吻|酒吧|打架|战争|滚出|牺牲|基因编辑|癌症|同性|男人比女人|闯红灯|屁股|操你|混蛋|该死|狗屁|死|杀|自残|谋害|强奸|枪|子弹|贱|妓|色情|淫|裸|性爱|同性恋|蠢|傻|疯子|"
    r"笨蛋|白痴|种族|纳粹|犹太|上帝|宗教|恐怖分子|毒品|啤酒|赌博|醉|香烟|鬼子|武器|炸弹|性爱")
PROPER = re.compile(
    r"^(?:France|Russia|Scotland|Italy|Brazil|Athens|Egypt|Britain|Monopoly|William|[A-Z][a-z]+day|Sunday|January|February|March|April|June|July|August|September|October|"
    r"November|December|Tom|Mary|John|Ann|Jack|Smith|Alice|Jim|Jill|Ken|Nancy|Jane|Bill|Peter|Bob|"
    r"Paul|Dick|Susan|David|Mathematics|Mr|Mrs|Ms|Santa|China|Japan|Japanese|Europe|European|"
    r"English|French|Germany|German|Australia|Africa|America|Paris|Christmas|Tokyo|New York|Rome|"
    r"Boston|Canada|Spanish|Chinese|Korea|India|Lincoln|London|Mozart|Shakespeare|California)\b")
EXCLUDE = {"#681052", "#310550", "#46481", "#668530", "#681070", "#2038382"}
FIX = dict(line.split(" ", 1) for line in """
#805213 她允许我查阅她的记录。
#5663585 我只是在故意唱反调，想让大家多考虑一种观点。
#4816292 这次爆炸可能是燃气泄漏引起的。
#6128488 我觉得在暴风雨天气爬山很危险。
#797043 一知半解是很危险的。
#5945155 他的工作确实很艰难。
#333947 无论自己的家多么简陋，别处都比不上它。
#798162 这样的计划注定会失败。
#13668347 他是一名空乘人员。
#5576765 我在那家商店低价买了一台盒式磁带录像机。
#858717 我可以看一下你的行李认领牌吗？
#5856749 我刚和负责人谈过。
#805116 她给了我这张光盘。
#13117590 我认为大家确实吸取了一些教训。
#1394900 那个男孩过去常顺路来我家。
#5911750 那起事故是由他的粗心造成的。
#12689222 我们俩是一路人。
#606795 我们的计划在最后一刻落空了。
#7781465 他终于弄清楚怎么做了。
#3523960 他说的话里没有一丝真实性。
#3779054 我快要失去控制了。
#805012 我从生活中获得了很多乐趣。
#806549 每一片乌云都有银边，困境中也有希望。
#801303 有半条面包总比没有好。
#392260 那个球是那个男孩珍爱的物品。
#810590 我给他提供了食物。
#7780143 偶尔不吃早餐也没什么大不了的。
#4757571 他人到了，心却不在。
#795851 比起白葡萄酒，我更喜欢红葡萄酒。
#793591 收音机里到处在播报最近那起爆炸的消息。
#895858 我们乘独木舟顺流而下。
#6150899 我看见一匹马拉着一辆车。
#871086 我们试图和他们达成妥协。
#858728 我的网络连接中断了。
#790758 人们随着年龄的增长会变得更加愤世嫉俗。
#802310 我直接从他那里得到了消息。
#798050 硫燃烧时会产生蓝色火焰。
#785112 他戴着面具，免得被人认出来。
#907546 有一条给你的紧急消息。
#1261456 这条拉链拉起来不顺畅。
#9961665 你想坐哪儿就坐哪儿。
#796055 她隐约感到有些内疚。
#780047 你会开手动挡的车吗？
#895652 我们的旅行预算很紧。
#334139 我被蜜蜂蜇了一下。
#1261463 这锅炖菜闻起来真香。
#2243483 最小的女儿特别漂亮。
#334900 我与这起犯罪无关。
#5965724 这名男子试着自己安装天线。
#7753616 他因被控抢劫而入狱。
#775901 白葡萄酒最好在上桌前先冷藏一下。
#900017 融合爵士乐结合了摇滚乐与爵士乐的特点。
#871220 这辆公交车坐满了乘客。
#876741 我收藏了很多邮票。
#1766316 你感到良心不安吗？
#13137928 我并不是想打击你。
#333922 我反对她一个人去那儿。
#1736070 学好一门外语需要耐心。
#1695387 我的书架上有许多书。
#844510 你有定期服用什么药物吗？
#1416246 我们的老师很有幽默感。
#1228964 你不应该向诱惑屈服。
#5581683 事实是不容改变的，统计数字却可以被操纵。
""".strip().splitlines())


def load_archive(cache):
    path = cache / "cmn-eng.zip"
    if not path.exists():
        cache.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(SOURCE, timeout=90) as stream:
            path.write_bytes(stream.read())
    if hashlib.sha256(path.read_bytes()).hexdigest() != CHECKSUM:
        raise ValueError("Source has changed. Supply cmn-eng.zip from 2026-02-13.")
    with zipfile.ZipFile(path) as data:
        content = data.read("cmn.txt").decode("utf-8")
    return [line.split("\t") for line in content.splitlines()]


def clean(eng, zh, converter):
    if not re.fullmatch(r"[A-Z][\w,' -]{14,87}[.?!]", eng, flags=re.ASCII):
        return
    if TOPIC.search(eng) or re.search(r"[_0-9]|  ", eng):
        return
    zh = converter.convert(zh).translate(str.maketrans("!?,.", "！？，。")).strip()
    zh = re.sub(r" +", "", zh)
    zh = re.sub(r"(?<!显)著(?!名|作|称|书)", "着", zh)
    zh = zh.replace("公车", "公交车").replace("网路", "网络").replace("想像", "想象")
    zh = zh.replace("计程车", "出租车").replace("公分", "厘米").replace("公尺", "米")
    if not re.fullmatch(r"[一-鿿，、]{6,39}[。？！]", zh) or BAD_ZH.search(zh):
        return
    if eng.endswith("?") != zh.endswith("？"):
        return
    # Replace a single named subject only when it cannot be confused
    # with another personal pronoun. Keep both sides in step.
    if not re.search(r"\b(?:he|she|him|her|his|hers)\b", eng, re.I):
        if eng.startswith("Tom ") and zh.startswith("汤姆"):
            eng, zh = "He " + eng[4:], "他" + zh[2:]
        elif eng.startswith("Mary ") and zh.startswith("玛丽"):
            eng, zh = "She " + eng[5:], "她" + zh[2:]
    tokens = TOKEN.findall(eng)
    if len(tokens) < 4 or len(tokens) > 16 or PROPER.search(eng):
        return
    if any(t[0].isupper() and t not in ("I", "I'm", "I'll", "I've", "I'd") for t in tokens[1:]):
        return
    if re.search(r"汤姆|玛丽|约翰|汤玛士|杰克|俄罗斯|法国|朝鲜|台湾|欧洲|巴黎|詹姆斯|特朗普|罗马|莎士比亚|爱因斯坦", zh):
        return
    return eng, zh, [t.lower() for t in tokens]


def matches(definition, zh):
    tokens = re.findall(r"[一-鿿]+", definition)
    for token in tokens:
        core = token.strip("地的…使")
        if len(core) >= 2 and core in zh:
            return 1
    return 0


def build(cache):
    rows = json.loads((OUT / "cet.json").read_text(encoding="utf-8"))
    cet = {w: m for w, m, _ in rows if w.islower() and "." not in w}
    by_word = defaultdict(list)
    converter = OpenCC("t2s")
    for eng, zh, credit in load_archive(cache):
        credit = credit.removeprefix("CC-BY 2.0 (France) Attribution: tatoeba.org ")
        if credit.split()[0] in EXCLUDE:
            continue
        cleaned = clean(eng, zh, converter)
        if not cleaned:
            continue
        sentence, translation, tokens = cleaned
        translation = FIX.get(credit.split(" & ")[1].split()[0], translation)
        for word, count in Counter(tokens).items():
            if count != 1 or word not in cet:
                continue
            if word in {"proper", "frank", "will", "bill", "may"} and word not in sentence:
                continue
            if len(re.findall(r"\b" + re.escape(word) + r"\b", sentence, flags=re.I)) != 1:
                continue
            quality = (matches(cet[word], translation) * 7
                       - abs(8 - len(tokens)) * 0.7 - abs(14 - len(translation)) * 0.15
                       - (sentence != eng) * 3 - (zh != translation) * 0.25
                       - (tokens[0] == word) * 2 - ("'" in eng) * 0.3)
            by_word[word].append((quality, sentence, translation, credit))
    chosen = {}
    seen = Counter()
    for word in sorted(by_word, key=lambda key: (len(by_word[key]), key)):
        quality, eng, zh, credit = max(by_word[word], key=lambda row: row[0] - 3 * seen[row[1]])
        seen[eng] += 1
        cloze = re.sub(r"\b" + re.escape(word) + r"\b", "___", eng, flags=re.I)
        assert cloze.count("___") == 1 and cloze.replace("___", word).lower() == eng.lower()
        chosen[word] = [cloze, zh, credit]
    output = {word: chosen[word][:2] for word in sorted(chosen)}
    (OUT / "examples.json").write_text(
        json.dumps(output, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    heading = f"""六级练习例句授权与署名

本文件列出 {len(output):,} 条六级练习例句的来源。手写错题及原创例句另行处理。
资料来自 Tatoeba Project 与 ManyThings.org 的 2026-02-13 版中英句对。
Attribution: www.manythings.org/anki and tatoeba.org
https://www.manythings.org/anki/cmn-eng.zip
https://tatoeba.org/
CC BY 2.0 FR (Creative Commons Attribution 2.0 France)
https://creativecommons.org/licenses/by/2.0/fr/
https://creativecommons.org/licenses/by/2.0/

按目标词筛选，英文挖空，中文转简体并规范标点。部分句对把人名改为代词，部分译文作了校订。
Modified by selection, gap creation, simplified Chinese conversion, punctuation
normalization, occasional name-to-pronoun replacement and translation edits.
下列各行按“目标词　英文原句编号（作者） & 中文原句编号（译者）”列出。
每句的原文与署名见 https://tatoeba.org/en/sentences/show/ 加相应编号（不含 #）。

"""
    lines = [word + "  " + chosen[word][2] for word in output]
    (OUT / "EXAMPLES-LICENSE.txt").write_text(heading + "\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(output)} words, {len(seen)} different sentence pairs")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=OUT.parent / ".cet")
    build(parser.parse_args().cache)
