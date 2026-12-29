#!/usr/bin/env python3
"""Build Android's searchable, offline ECDICT asset, using Python 3.11+.

The source and MIT notice are the same as data/cet_build.py (pinned + verified).
Rebuild using python3 tools/large_dict.py, or pass --cache <path> offline.
If replacing the bundled file in an update, bump the DB name in Lexicon.java.
"""
import argparse
from collections import defaultdict
import csv
import gzip
import json
from pathlib import Path
import re
import sqlite3
import sys
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'data'))
from cet_build import CJK, PART, fetch, sound

POS = {**PART, 'adj': 'adj', 'ad': 'adv', 'det': 'det', 'suff': 'suf', 'pref': 'pref'}
TAG = re.compile(r'([a-z]+)\.(?:vi\.|vt\.)?\s*(.*)')
WORD = re.compile(r"[a-zA-Z][a-zA-ZÀ-ſ0-9 ./'-]{0,89}")
SKIP = re.compile(r'\[(?:人名|男子名|女子名|地名|电影|电视|电视剧)\]|[\uFFFD]|www\.|http[:s]|<[^>]{5,}>|暂无释义')
CROSSREF = re.compile(r'^(?:同上|见|参见|参阅|详见|同|即)\s*[a-zA-Z(（]|的(?:复数|过去|现在分词|第三人称|比较级|最高级)')
EN_POS = {'n':'n', 'v':'v', 'a':'adj', 's':'adj', 'r':'adv'}
SPACE = re.compile(r'\s+')
# Selected clarifications and modern expressions; these are our own glosses,
# not imported commercial dictionary content.
FIXES = dict(line.split('|') for line in """
artificial intelligence|n. 人工智能
battery life|n. 电池续航时间、电池寿命
carbon footprint|n. 碳足迹
climate change|n. 气候变化
cloud computing|n. 云计算
coronavirus|n. 冠状病毒
deep learning|n. 深度学习
deforestation|n. 毁林、砍伐森林
elephant in the room|phr. 众人刻意回避的明显问题
entrepreneurship|n. 创业、创业精神、企业家精神
ephemeral|adj. 短暂的、转瞬即逝的
generative AI|n. 生成式人工智能
get away with|v. 做坏事而未受惩罚、逃过追究
global warming|n. 全球变暖
in light of|prep. 鉴于、考虑到
internet of things|n. 物联网
large language model|n. 大语言模型
machine learning|n. 机器学习
meme|n. 模因、网络流行梗
men|n. 男人（man 的复数）
natural language processing|n. 自然语言处理
neural network|n. 神经网络
petrichor|n. 久旱后雨水打湿泥土散发的气味
photosynthesis|n. 光合作用
put up with|v. 忍受、容忍
quantum computing|n. 量子计算
quantum entanglement|n. 量子纠缠
quantum mechanics|n. 量子力学
quinoa|n. 藜麦
renewable energy|n. 可再生能源
resilience|n. 韧性、复原力、适应力
run out of|v. 用完、耗尽
serendipity|n. 意外发现美好事物的机缘
social media|n. 社交媒体
sustainable development|n. 可持续发展
under the weather|phr. 身体不适
virtual reality|n. 虚拟现实
""".strip().splitlines())


def normalize(raw):
    return SPACE.sub(' ', unicodedata.normalize('NFKC', raw).strip().replace('’', "'").replace('‘', "'"))


def gloss(word, raw, en):
    # A bare specialist label or the spelling of a lemma is not a definition.
    # Only show a POS supported by the source. For untagged expressions use
    # phr. instead of guessing one of n./v./adj. for a collection of terms.
    explicit, other = {}, []
    for line in raw.replace(r'\r', '').split(r'\n'):
        line = line.strip()
        if not line or SKIP.search(line):
            continue
        line = re.sub(r'^[（(][^()（）]*的(?:过去式|过去分词|复数|第三人称单数|现在分词)[)）]\s*', '', line)
        tag = TAG.match(line)
        pos = POS.get(tag[1]) if tag else None
        if tag and (pos or tag[1] in ('na', 'un')):
            line = tag[2]
        line = re.sub(r'^(?:\[[^\]]+\]\s*|<[^>]+>\s*)+', '', line)
        text = (line.replace('...', '…').replace('(', '（').replace(')', '）')
                .replace('[', '（').replace(']', '）').replace('〈', '（').replace('〉', '）'))
        for item in re.split(r'[,;；，、。]', text):
            item = SPACE.sub(' ', item.strip(' .'))
            if not CJK.search(item) or len(item) > 40 or CROSSREF.search(item):
                continue
            if item.count('（') != item.count('）') or re.search(r'[\\<>{}=_#@?？]', item):
                continue
            bucket = explicit.setdefault(pos, []) if pos else other
            if item not in bucket:
                bucket.append(item)
    if not explicit and other:
        match = re.match(r'^([nvasr])\.? ', en)
        if ' ' in word:
            explicit['phr'] = other
        elif match:
            explicit[EN_POS[match[1]]] = other
    result = []
    for pos,items in list(explicit.items())[:3]:
        chosen = []
        for item in items[:3 if len(explicit) == 1 else 2]:
            if len('、'.join(chosen+[item])) > 42:
                break
            chosen.append(item)
        phrase = pos + '. ' + '、'.join(chosen)
        if len('；'.join(result + [phrase])) > 78:
            break
        result.append(phrase)
    return '；'.join(result)


def entries(cache):
    basic = {}
    for name in ('cet', 'lexicon'):
        for word,meaning,ipa in json.loads((ROOT/'data'/f'{name}.json').read_text()):
            basic[word.lower()] = (word,meaning,ipa)
    for w, gloss_text in FIXES.items():
        basic[w.lower()] = (w, gloss_text, basic.get(w.lower(), ('','',''))[2])
    # Keep a separate lookup for inflections without viable Chinese glosses.
    # Do not count these aliases as dictionary entries.
    forms, words = {}, {}
    with fetch(cache, 'ecdict.csv').open('r', encoding='utf-8', newline='') as stream:
        for row in csv.DictReader(stream):
            word = normalize(row['word'])
            if not WORD.fullmatch(word):
                continue
            key = word.lower()
            if key in ('constructor','tostring','valueof','hasownproperty') or len(key) < 2 and key not in basic:
                continue
            lemma = ''
            for pair in row['exchange'].split('/'):
                kind, _, form = pair.partition(':')
                form = normalize(form.lower())
                if form == key or not WORD.fullmatch(form):
                    continue
                if kind == '0':
                    lemma = form
                    forms[key] = form
                elif kind in ('p','d','i','s','3','r','t'):
                    forms.setdefault(form,key)
            if key in basic:
                word,meaning,ipa = basic[key]
                ipa = ipa or sound(key, row['phonetic'])
            else:
                meaning = gloss(word, row['translation'], row['definition'])
                if not meaning:
                    continue
                ipa = sound(key, row['phonetic'])
            freq = min(int(row[col] or '0') or 1000000 for col in ('bnc','frq'))
            rank = (0 if key in basic else 1 if row['tag'] else 2 if row['phonetic'] else 3, freq, key)
            if key not in words or words[key][0] > rank:
                words[key] = (rank, word,meaning,ipa,lemma)
    for key,(word,meaning,ipa) in basic.items():
        words.setdefault(key, ((0,1000000,key),word,meaning,ipa,''))
    return words, forms


def check(db):
    assert db.execute('PRAGMA integrity_check').fetchone() == ('ok',)
    assert db.execute('SELECT count(*) FROM entry').fetchone()[0] >= 500000
    for q, answer in [('Serendipity','机缘'),('put up with','忍受'),('petrichor','泥土'),('photosynthesis','光合作用')]:
        assert answer in db.execute('SELECT meaning FROM entry WHERE word=?',(q,)).fetchone()[0]
    for q, expected in [('running','run'),('children','child'),('went','go'),('happier','happy'),('written','write')]:
        actual = db.execute('SELECT lemma FROM entry WHERE word=? UNION ALL SELECT lemma FROM form WHERE word=?',(q,q)).fetchone()
        assert actual and expected == actual[0], (q,actual)
    for q in ('苹果','算法','光合作用','量子','电池','创业','光','理'):
        candidates = None
        for ch in set(q):
            ids = set()
            value = shift = at = 0
            for b in db.execute('SELECT posting FROM han WHERE code=?',(ord(ch),)).fetchone()[0]:
                value |= (b&127) << shift
                if b > 127:
                    shift += 7
                else:
                    at += value
                    value = shift = 0
                    ids.add(at)
            candidates = ids if candidates is None else candidates.intersection(ids)
        hits = set(x[0] for x in db.execute('SELECT rowid FROM entry WHERE instr(meaning, ?)>0',(q,)))
        assert hits and hits <= candidates
        print(q, len(hits), 'matches')


def build(cache):
    license_text = fetch(cache,'LICENSE').read_text()
    assert license_text in (ROOT/'data'/'CET-LICENSE.txt').read_text()
    words, forms = entries(cache)
    db = sqlite3.connect(':memory:')
    db.executescript("""
        PRAGMA temp_store=MEMORY;
        PRAGMA user_version=1;
        CREATE TABLE entry(word TEXT NOT NULL COLLATE NOCASE,meaning TEXT NOT NULL,ipa TEXT,lemma TEXT);
        CREATE TABLE form(word TEXT COLLATE NOCASE PRIMARY KEY,lemma TEXT NOT NULL) WITHOUT ROWID;
        CREATE TABLE han(code INTEGER PRIMARY KEY,posting BLOB NOT NULL);
    """)
    # SQLite rowids double as commonness ranks. Hanzi postings use positive
    # rowid deltas encoded as base-128 varints instead of millions of SQL rows.
    last, postings = defaultdict(int), defaultdict(bytearray)
    for index,(_,word,meaning,ipa,lemma) in enumerate(sorted(words.values()),1):
        assert WORD.fullmatch(word) and CJK.search(meaning) and re.match(r'^[a-z]+\. ',meaning), (word,meaning)
        if lemma not in words:
            lemma = ''
        db.execute('INSERT INTO entry VALUES (?,?,?,?)',(word,meaning,ipa or None,lemma or None))
        for ch in set(CJK.findall(meaning)):
            n = index - last[ch]
            last[ch] = index
            out = postings[ord(ch)]
            while n >= 128:
                out.append(128 | n & 127)
                n >>= 7
            out.append(n)
    db.execute('CREATE UNIQUE INDEX en ON entry(word)')
    db.executemany('INSERT INTO form VALUES (?,?)',sorted((k,v) for k,v in forms.items() if k not in words and v in words))
    db.executemany('INSERT INTO han VALUES (?,?)',sorted(postings.items()))
    db.commit()
    print('words / phrases / lemma links',db.execute("SELECT count(*), sum(instr(word,' ')>0), count(lemma) FROM entry").fetchone())
    print('additional aliases',db.execute('SELECT count(*) FROM form').fetchone()[0], 'glyphs', len(postings))
    check(db)
    target = ROOT/'app'/'src'/'main'/'assets'/'large.pack'
    target.parent.mkdir(parents=True, exist_ok=True)
    data = db.serialize()
    target.write_bytes(gzip.compress(data,compresslevel=8,mtime=0))
    print('size', len(data), 'compressed',target.stat().st_size)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=ROOT/'.cet')
    build(parser.parse_args().cache)
