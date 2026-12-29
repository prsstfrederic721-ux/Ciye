#!/usr/bin/env python3
"""Build the offline Chinese glossaries with Python 3.10+ (no dependencies).

Run python3 data/cet_build.py. For a fully offline rebuild point --cache at
a folder containing the original ecdict.csv and LICENSE. Both are verified
against the pinned upstream revision. See the resulting CET-LICENSE.txt.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import re
import shutil
import urllib.request

OUT = Path(__file__).resolve().parent
SHA = "39cfb9672c0906b63569e0453c2e6abfb9ab182a"
SOURCE = "https://raw.githubusercontent.com/skywind3000/ECDICT/" + SHA + "/"
CHECKSUMS = {
    "ecdict.csv": "d1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc",
    "LICENSE": "f8552dd246f61a4e064569eae6194a01c6b3d63b03bf27c6ca863593c549ed0f",
}


def fetch(directory, filename):
    local = directory / filename
    if not local.exists():
        directory.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(SOURCE + filename, timeout=120) as body, \
                local.open("wb") as output:
            shutil.copyfileobj(body, output)
    digest = hashlib.sha256()
    with local.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    if digest.hexdigest() != CHECKSUMS[filename]:
        raise ValueError(f"Unexpected source file {local}. Check the version and cache.")
    return local


# Keep the common-language use first. Replace incomplete, obscure and
# misleading senses rather than importing specialist and cross-reference text.
REVISED = dict(line.split("|") for line in """
a|art. 一个、某个
abide|v. 遵守（常与 by 连用）、忍受
abnormal|adj. 异常的、反常的
aboard|adv. 在船上、在车上；prep. 在（船、车、飞机）上
about|prep. 关于、在…周围；adv. 大约
absolute|adj. 完全的、绝对的
abstract|adj. 抽象的；n. 摘要；v. 提取、概括
access|n. 通道、使用权、接触机会；v. 访问、获取
accessible|adj. 易接近的、易理解的、可使用的
accommodation|n. 住处、住宿、调解
according to|prep. 根据、按照
account for|v. 占比、解释…的原因
achieve|v. 实现、取得、达到
actually|adv. 实际上、事实上
addition|n. 增加、加法、增添的人或物
advice|n. 建议、忠告
aesthetic|adj. 美学的、审美的；n. 美感、审美风格
affection|n. 喜爱、感情
all right|adj. 没问题的、健康的；adv. 顺利地
alphabet|n. 字母表
amends|n. 补偿、赔偿
an|art. 一个、某个（用于元音音素前）
antisocial|adj. 反社会的、不爱交际的
apple|n. 苹果
apply|v. 申请、应用、适用、涂抹
ass|n. 驴、傻瓜
assignment|n. 任务、作业、分配
association|n. 协会、联系、联想
at least|adv. 至少
attach|v. 附上、贴上、使依附
attendant|n. 服务员、随从；adj. 伴随的
attent|adj. 专心的、注意的（古语）
availability|n. 可用性、可获得性
available|adj. 可获得的、可使用的、有空的
awkward|adj. 尴尬的、笨拙的、棘手的
bacon|n. 培根、熏猪肉
bacteria|n. 细菌（复数）
belong to|v. 属于
bias|n. 偏见、偏向；v. 使有偏见
bizarre|adj. 奇异的、怪诞的
blouse|n. 女式衬衫、宽松上衣
bound|adj. 必然的、受约束的、开往…的；v. 跳跃、限制
bow|n. 弓、鞠躬、船头；v. 鞠躬、低头
break down|v. 出故障、分解、崩溃
bunch|n. 串、束、群；v. 聚集
capacity|n. 容量、能力、生产力
cartridge|n. 墨盒、弹药筒
cassette|n. 盒式磁带、暗盒
cat|n. 猫
catch up with|v. 赶上、追上
cell|n. 细胞、牢房、电池
cent|n. 分（货币单位）、美分
charge|n. 费用、指控、负责；v. 收费、指控、充电
chase|v. 追逐、追捕、追求；n. 追赶
chip|n. 芯片、碎片、炸薯条；v. 削下、使破损
cigaret|n. 香烟（通常拼作 cigarette）
claim|v. 声称、索取、认领；n. 主张、索赔
closet|n. 壁橱、衣柜；adj. 秘密的
clown|n. 小丑、爱逗乐的人
coincide|v. 同时发生、一致、相符
come across|v. 偶遇、偶然发现
commission|n. 委员会、佣金、委托；v. 委托制作
communicate|v. 交流、沟通、传达
communication|n. 交流、沟通、通信
commute|v. 通勤、减刑；n. 上下班路程
compact|adj. 紧凑的、小巧的；v. 压紧、压缩
compatible|adj. 兼容的、相容的、合得来的
compensate for|v. 弥补、补偿
conceive|v. 构思、想象、怀孕
conclusion|n. 结论、结束
concrete|adj. 具体的、实在的；n. 混凝土
conduct|v. 进行、指挥、传导；n. 行为、举止
conform to|v. 遵守、符合
confront|v. 面对、正视、与…对峙
connect|v. 连接、联系、沟通
consequently|adv. 因此、所以
considerable|adj. 相当大的、可观的
consideration|n. 考虑、体谅、考虑因素
consistently|adv. 始终如一地、一贯地
conspicuous|adj. 显眼的、引人注目的
consultancy|n. 咨询公司、咨询服务
conversely|adv. 相反地、反过来
convince|v. 使确信、说服
coordinate|v. 协调、配合；n. 坐标；adj. 同等的
cope|v. 应付、处理（常与 with 连用）
cope with|v. 应付、处理
cord|n. 绳索、电线
core|n. 核心、果核；adj. 核心的
correctly|adv. 正确地、恰当地
counter|n. 柜台、计数器；v. 反驳；adj. 相反的
crash|n. 碰撞、崩溃；v. 撞击、坠毁、崩溃
crawl|v. 爬行、缓慢移动；n. 爬行、爬泳
creature|n. 生物、动物
crippling|adj. 造成严重损害的、使人瘫痪的
criteria|n. 标准、准则（复数）
crucial|adj. 至关重要的、关键的
crush|v. 压碎、击溃；n. 迷恋、拥挤的人群
current|adj. 当前的、流行的；n. 水流、电流、潮流
customer|n. 顾客、客户
cycle|n. 周期、循环；v. 骑自行车、循环
decent|adj. 得体的、正派的、相当不错的
decidedly|adv. 明显地、确实、果断地
definitely|adv. 确实、肯定、明确地
deformation|n. 变形、形变
desert|n. 沙漠；v. 抛弃、擅离
desirable|adj. 令人向往的、可取的
despise|v. 鄙视、看不起
determined|adj. 坚定的、下定决心的
disagree|v. 不同意、不一致
disagreement|n. 分歧、争论
discourage|v. 使气馁、劝阻、打击
disposal|n. 处理、清除、支配
distil|v. 蒸馏、提取精华
distract|v. 使分心、转移注意力
do|v. 做、完成；aux. 用于疑问、否定或强调
dog|n. 狗；v. 纠缠、困扰
dramatically|adv. 显著地、戏剧性地
drawing|n. 图画、绘画、抽签
drop|v. 落下、下降、放弃；n. 滴、下降
due|adj. 到期的、预期的、应得的
ease|n. 舒适、自在；v. 缓解、减轻
edge|n. 边缘、刀刃、优势；v. 缓慢移动
edible|adj. 可食用的
efficient|adj. 高效的、有效率的
elementary|adj. 初级的、基本的、小学的
embarrass|v. 使尴尬、使难堪
ending|n. 结尾、结局
engineering|n. 工程学、工程技术
equipe|n. 运动队、团队（法语借词）
especially|adv. 尤其、特别
ethical|adj. 伦理的、合乎道德的
eventually|adv. 最终、终于
excessively|adv. 过度地、过分地
extraordinarily|adv. 格外、极其、异常地
fancy|v. 想象、想要；adj. 精致的、昂贵的；n. 想象力
fare|n. 车费、票价；v. 进展
farewell|n. 告别、欢送；interj. 再见
fell|v. 砍倒、击倒、落下（过去式）
figure|n. 数字、人物、图形；v. 认为、计算
firework|n. 烟花、焰火
flat|adj. 平坦的、没气的；n. 公寓
flush|v. 冲洗、脸红；n. 一阵红晕
follow up|v. 跟进、追查
following|adj. 接下来的、下列的；prep. 在…之后；n. 追随者
found|v. 建立、创立、发现（过去式）
fountain|n. 喷泉、源泉
fraud|n. 欺诈、骗子、造假
funding|n. 资金、资助
gather|v. 聚集、收集、推断
gay|adj. 同性恋的、快乐的；n. 同性恋者（尤指男性）
generate|v. 产生、生成、引起
gentle|adj. 温和的、轻柔的、平缓的
go|v. 去、走、进展
good|adj. 好的、优秀的、有益的；n. 好处、善行
grab|v. 抓住、抢夺、匆忙吃；n. 抢夺
grand|adj. 宏伟的、重大的、盛大的
grants|n. 补助金、拨款（复数）；v. 授予、准许（三单）
grip|v. 紧握、吸引；n. 紧握、掌控
hail|n. 冰雹；v. 欢呼、招呼、下冰雹
hamburger|n. 汉堡包、牛肉饼
handle|v. 处理、操作；n. 把手、柄
handy|adj. 方便的、有用的、手巧的
hang|v. 悬挂、垂下；n. 悬挂方式
hardly|adv. 几乎不、几乎没有
have|v. 有、拥有、经历；aux. 用于构成完成时
have to|v. 不得不、必须
hello|interj. 你好、喂
hit|v. 击打、撞击；n. 打击、热门作品
hospitality|n. 好客、款待
humble|adj. 谦逊的、卑微的；v. 使谦卑
hypotheses|n. 假设、假说（复数）
hypothesis|n. 假设、假说
i.e.|abbr. 即、换言之
image|n. 形象、图像、印象
imaginative|adj. 富有想象力的、有创意的
imagine|v. 想象、设想
in addition to|prep. 除…之外还
in order to|phr. 为了、以便
indifferent|adj. 漠不关心的、平庸的
indiscriminately|adv. 不加区别地、随意地
instant|adj. 立即的、速溶的；n. 瞬间
insufficient|adj. 不足的、不充分的
internet|n. 互联网、因特网
interrupt|v. 打断、中断、打扰
inversely|adv. 相反地、成反比地
involve|v. 涉及、包括、使参与
ironically|adv. 讽刺的是、出乎意料地
jar|n. 罐子、广口瓶；v. 使震动
jaw|n. 下巴、颌
junior|adj. 年少的、初级的；n. 年少者、下级
jupiter|n. 木星、朱庇特（罗马神话中的主神）
justify|v. 证明…正当、为…辩护
lead|v. 带领、引导、导致；n. 领先地位、铅
let alone|phr. 更不用说
look forward to|v. 期待、盼望
lunar|adj. 月球的、阴历的
mall|n. 购物中心、步行街
manage|v. 管理、设法做到、应付
manner|n. 方式、举止、态度
master|n. 大师、主人、硕士；v. 掌握、精通
mechanically|adv. 机械地、无意识地
meditate|v. 冥想、沉思
merely|adv. 仅仅、只不过
migrate|v. 迁移、移居、迁徙
miniature|adj. 微型的；n. 缩微模型
mobile|adj. 移动的、可移动的；n. 手机
murmur|n. 低语、轻柔的连续声；v. 低声说
native|adj. 本地的、母语的；n. 本地人
natural|adj. 自然的、天然的、天生的；n. 天生擅长某事的人
necessarily|adv. 必然地、一定地
nerve|n. 神经、勇气、胆量
newly|adv. 新近、最近、刚刚
normally|adv. 通常、正常地
notorious|adj. 臭名昭著的、声名狼藉的
observe|v. 观察、遵守、注意到
occasion|n. 场合、时机、特殊事件
occasionally|adv. 偶尔、有时
occupation|n. 职业、占领
on|prep. 在…上、关于；adv. 继续、接通
on behalf of|prep. 代表、为了…的利益
on the contrary|adv. 正相反
operator|n. 操作员、接线员、运营商
organize|v. 组织、安排、整理
overlook|v. 忽视、俯瞰、宽容
panel|n. 专家组、面板、仪表盘
paradoxically|adv. 看似矛盾地、反常地
patience|n. 耐心、忍耐
pattern|n. 模式、图案、样式；v. 仿效
perform|v. 执行、表演、表现
performance|n. 表现、表演、性能
permanently|adv. 永久地、长久地
persuade|v. 说服、劝服
phase|n. 阶段、时期；v. 分阶段进行
physically|adv. 身体上、物理上
pick up|v. 捡起、接人、学会
pineapple|n. 菠萝、凤梨
pitch|n. 音高、球场、沥青；v. 投掷、搭建
player|n. 运动员、演奏者、播放器
plot|n. 情节、阴谋、小块土地；v. 密谋、绘制
pole|n. 杆、极点、磁极
polish|v. 擦亮、润色；n. 抛光剂、光泽
pose|v. 提出、造成、摆姿势；n. 姿势
positively|adv. 积极地、肯定地
possession|n. 拥有、财物、所有物
press|v. 按、压、催促；n. 新闻界、出版社
previously|adv. 以前、先前
prey|n. 猎物、受害者；v. 捕食
program|n. 程序、节目、计划；v. 编程、安排
properly|adv. 正确地、适当地
provided|conj. 假如、只要；v. 提供（过去式）
provision|n. 供应、准备、条款；v. 供应
publication|n. 出版、出版物、发表
put up with|v. 忍受、容忍
rainforest|n. 雨林
range|n. 范围、系列、山脉；v. 在…范围内变化
rare|adj. 稀有的、罕见的、半熟的
reach|v. 到达、达到、伸手；n. 范围
realize|v. 意识到、实现
reflexion|n. 反射、沉思（通常拼作 reflection）
regardless|adv. 不顾、无论如何
regularly|adv. 定期地、经常、有规律地
relief|n. 缓解、宽慰、救济
rely on|v. 依靠、信赖
remove|v. 移除、拿走、脱下
reserve|v. 保留、预订；n. 储备、保护区
resort to|v. 诉诸、求助于
retrieve|v. 找回、取回、检索
rid|v. 使摆脱、消除
robbery|n. 抢劫、抢劫案
roll|v. 滚动、卷起；n. 卷、面包卷、名单
row|n. 排、行、争吵；v. 划船、争吵
ruin|v. 毁坏、毁掉；n. 毁灭、废墟
sack|n. 大袋子；v. 解雇、洗劫
save|v. 拯救、节省、保存；prep. 除…之外
scarcely|adv. 几乎不、勉强
schedule|n. 时间表、日程；v. 安排、预定
sense|n. 感觉、意义、判断力；v. 察觉
separately|adv. 分别地、单独地
set up|v. 建立、设立、搭建
severely|adv. 严重地、严厉地
shame|n. 羞耻、遗憾；v. 使羞愧
shed|n. 棚、小屋；v. 脱落、流出、摆脱
shot|n. 射击、镜头、注射
simultaneously|adv. 同时地
sink|v. 下沉、沉没；n. 水槽、洗涤池
skip|v. 跳过、略过、蹦跳
slightly|adv. 稍微、略微
somehow|adv. 不知为何、以某种方式
somewhat|adv. 有点、稍微
sow|v. 播种、散播；n. 母猪
span|n. 跨度、持续时间；v. 跨越
spoil|v. 破坏、宠坏、变质
spot|n. 地点、斑点；v. 发现、认出
stake|n. 桩、股份、利害关系；v. 拿…冒险
stem from|v. 源于、由…造成
stew|n. 炖菜；v. 炖、焖
stick|v. 粘贴、坚持、刺入；n. 棍、棒
stick to|v. 坚持、遵守
sting|v. 刺痛、蜇；n. 刺痛、蜇伤
stir|v. 搅拌、激起、移动；n. 骚动
stock|n. 存货、股票、原料；v. 储备、进货
string|n. 线、细绳、弦；v. 串起
stuff|n. 东西、材料；v. 填塞、塞满
subdivide|v. 细分、再划分
subject|n. 主题、学科、主语；adj. 受…影响的；v. 使遭受
subscribe|v. 订阅、赞同、认购
substantial|adj. 大量的、实质性的、结实的
successfully|adv. 成功地、顺利地
sufficiently|adv. 足够地、充分地
superficially|adv. 表面上、肤浅地
superior|adj. 更好的、优越的；n. 上级
surprisingly|adv. 令人惊讶地、出乎意料地
swift|adj. 迅速的；n. 雨燕
take advantage of|v. 利用、占…的便宜
take on|v. 承担、雇用、呈现
tear|n. 眼泪、裂口；v. 撕裂、扯破
temper|n. 脾气、怒气；v. 缓和、调节
tend|v. 倾向于、往往会、照料
term|n. 术语、学期、期限；v. 称作
terminate|v. 终止、结束
the|art. 定冠词，指特定的人或物
theatre|n. 剧院、戏剧、手术室
their|det. 他们的、她们的、它们的
this|pron. 这、这个；det. 这、这个
time|n. 时间、次数、时代；v. 计时
to|prep. 到、向、对于；part. 动词不定式标记
tolerate|v. 容忍、忍受、耐受
touch|v. 接触、触摸、感动；n. 接触、联系
tough|adj. 艰难的、坚韧的、强硬的
transfer|v. 转移、换乘、调动；n. 转让、转移
trick|n. 诡计、技巧；v. 欺骗、愚弄
trim|v. 修剪、削减；adj. 整齐的
trousers|n. 裤子、长裤
tube|n. 管子、软管、管状容器
turnover|n. 营业额、人员流动率、周转
uniformly|adv. 均匀地、一致地
universally|adv. 普遍地、全世界地
up-to-date|adj. 最新的、跟上时代的
upside-down|adj. 颠倒的、倒置的
utmost|adj. 最大的、极度的；n. 极限
vain|adj. 徒劳的、自负的
vary|v. 变化、不同、使多样化
virtually|adv. 几乎、实际上、以虚拟方式
vitamine|n. 维生素（旧拼法）
vividly|adv. 生动地、鲜明地
volume|n. 体积、音量、卷、数量
waiter|n. 服务员、侍者
whereby|adv. 借以、凭此
with|prep. 和…一起、带有、用
word|n. 单词、话语、消息；v. 措辞
work|n. 工作、作品；v. 工作、运转、奏效
yield|v. 产生、屈服、让步；n. 产量、收益
""".strip().splitlines())

# Missing or malformed pronunciations in the source. Phonemes are left
# unwrapped, so the UI chooses whether to display slash delimiters.
IPA = dict(line.split("|") for line in """
abuse|əˈbjuːs, əˈbjuːz
bow|bəʊ, baʊ
cigaret|ˌsɪɡəˈret
collaboration|kəˌlæbəˈreɪʃən
conduct|kənˈdʌkt, ˈkɒndʌkt
consistently|kənˈsɪstəntli
consultancy|kənˈsʌltənsi
conversely|ˈkɒnvɜːsli
disillusioned|ˌdɪsɪˈluːʒənd
distil|dɪˈstɪl
firework|ˈfaɪəwɜːk
first-rate|ˌfɜːst ˈreɪt
go|ɡəʊ
there|ðeə
since|sɪns
word|wɜːd
forthcoming|ˌfɔːθˈkʌmɪŋ
vacuum|ˈvækjuəm
worthwhile|ˌwɜːθˈwaɪl
grants|ɡrɑːnts
hypotheses|haɪˈpɒθəsiːz
extraordinarily|ɪkˈstrɔːdənərəli
unfortunately|ʌnˈfɔːtʃənətli
indiscriminately|ˌɪndɪˈskrɪmɪnətli
indefinitely|ɪnˈdefɪnətli
instinctively|ɪnˈstɪŋktɪvli
intellectually|ˌɪntəˈlektʃuəli
inversely|ɪnˈvɜːsli
ironically|aɪˈrɒnɪkli
lead|liːd, led
paradoxically|ˌpærəˈdɒksɪkli
permanently|ˈpɜːmənəntli
philanthropic|ˌfɪlənˈθrɒpɪk
polish|ˈpɒlɪʃ
positively|ˈpɒzətɪvli
predominantly|prɪˈdɒmɪnəntli
refute|rɪˈfjuːt
row|rəʊ, raʊ
simultaneously|ˌsɪməlˈteɪniəsli
sitting-room|ˈsɪtɪŋ ruːm
so-called|ˌsəʊ ˈkɔːld
sow|səʊ, saʊ
subject|ˈsʌbdʒɪkt, səbˈdʒekt
superficially|ˌsuːpəˈfɪʃəli
surprisingly|səˈpraɪzɪŋli
theatre|ˈθɪətə
universally|ˌjuːnɪˈvɜːsəli
vitamine|ˈvɪtəmɪn
vividly|ˈvɪvɪdli
waggon|ˈwæɡən
well-known|ˌwel ˈnəʊn
world-wide|ˌwɜːld ˈwaɪd
""".strip().splitlines())

def sound(word, raw):
    if word in IPA:
        return IPA[word]
    if not raw or len(raw) > 32:
        return ""
    # The original lexicon mostly uses an older ASCII-friendly British
    # transcription. Normalize stress marks, vowel length and schwa.
    raw = re.split(r"[,.;]\s+|;", raw.strip())[0]
    if any(c in raw for c in "ˈˌː"):
        return raw if re.fullmatch("[a-zɑ-ʒˈˌː ()]+", raw) else ""
    raw = raw.translate(str.maketrans("әє^", "əeɡ"))
    if raw.count("'") >= 2:
        raw = raw.replace("'", ".", raw.count("'") - 1)
    if re.search(r"[^abdefghijklmnprstuvwxyzəæɔɑɒʊʃʌɪðθŋɡʒ,.':() ]", raw):
        return ""
    raw = re.sub("(?<![aeɒɔ])i$", "ï", raw)
    raw = (raw.replace("ə:", "ɜ:").replace("ɒ:", "ɔ:").replace("ɒi", "ɔi")
           .replace("u:", "ü:").replace("i:", "ï:").replace("ɔi", "ɔɪ")
           .replace("i", "ɪ").replace("u", "ʊ")
           .replace("ü", "u").replace("ï", "i"))
    return raw.translate(str.maketrans("',.:g", "ˈˌˌːɡ"))


PART = {
    "n": "n", "pl": "n", "v": "v", "vt": "v", "vi": "v", "a": "adj",
    "adv": "adv", "prep": "prep", "pron": "pron", "conj": "conj",
    "interj": "interj", "int": "interj", "num": "num", "art": "art",
    "aux": "aux", "abbr": "abbr", "phr": "phr", "vbl": "v"
}
POS = re.compile(r"^([a-z]+)\.(?:vi\.|vt\.)?\s*(.*)$")
CJK = re.compile(r"[\u4e00-\u9fff]")


def gloss(word, raw):
    if word in REVISED:
        return REVISED[word]
    groups = {}
    for line in raw.replace(r"\r", "").split(r"\n"):
        match = POS.match(line.strip())
        if not match or match[1] not in PART:
            continue
        part = PART[match[1]]
        text = (match[2].replace("...", "…").replace("……", "…")
                .replace("(", "（").replace(")", "）"))
        pieces = re.split(r"[,;；，、。]", text)
        for item in pieces:
            item = item.strip(" .")
            if not CJK.search(item) or len(item) > 17 or item.count("（") != item.count("）"):
                continue
            if re.search(r"[a-zA-Z0-9\[【<>&/=\\\]{}]|过去分词|过去式|复数形式|第三人称|现在分词", item):
                continue
            if item in groups.get(part, ()):
                continue
            groups.setdefault(part, []).append(item)
    # Limit quiz answers to a readable size and merge transitive and
    # intransitive verb lines under v. without repeating the same sense.
    result = []
    for part, items in list(groups.items())[:3]:
        limit = 3 if len(groups) < 2 else 2
        entry = part + ". " + "、".join(items[:limit])
        if result and len("；".join(result + [entry])) > 36:
            break
        result.append(entry)
    return "；".join(result)


def keep_extra(word, tags, row):
    if not re.fullmatch("[a-zA-Z]+(?:[-' ][a-zA-Z]+){0,3}", word):
        return False
    if word.lower() in REVISED or tags:
        return True
    if len(word) == 1 or word.isupper() or (word[0].isupper() and not row["collins"]):
        return False
    # Keep frequent headwords, not a word-form table or arbitrary names.
    return bool(row["collins"] or row["oxford"] or
                0 < int(row["frq"] or 0) <= 45000 or
                0 < int(row["bnc"] or 0) <= 45000)


def build(cache):
    license_text = fetch(cache, "LICENSE").read_text(encoding="utf-8")
    exams, others = {}, {}
    with fetch(cache, "ecdict.csv").open("r", encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            tags = row["tag"].split()
            exam = "cet6" in tags
            word = row["word"].strip()
            if not exam and not keep_extra(word, tags, row):
                continue
            key = word.lower()
            definition = gloss(key, row["translation"])
            if not definition:
                if exam:
                    raise ValueError(f"Unrecognized gloss for {word}")
                continue
            if word in ("CORE", "Conservative", "Pole", "Polish", "Saint", "Mister", "FAX"):
                word = key
            target = exams if exam else others
            target[key] = [word, definition, sound(key, row["phonetic"])]
    assert len(exams) == 5407, len(exams)
    for key in exams:
        others.pop(key, None)
    for name, words in [("cet", exams), ("lexicon", others)]:
        rows = [words[key] for key in sorted(words)]
        for word, meaning, phonetic in rows:
            assert all(re.fullmatch(r"[a-z]+\. [^；]+", m) and CJK.search(m)
                       for m in meaning.split("；")), (word, meaning)
            assert not re.search(r"[\n\r\t\\<>]", phonetic), (word, phonetic)
        data = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
        (OUT / (name + ".json")).write_text(data, encoding="utf-8")
        print(f"{name}: {len(words)} entries, {len(data.encode('utf-8')):,} bytes")
    header = f"""离线词库来源与许可

原始数据 ECDICT (https://github.com/skywind3000/ECDICT)
版本 {SHA}
文件 ecdict.csv

六级词库选取全部带 cet6 标签的 {len(exams):,} 个词条，包含与四级重合的基础词。
分级依据为开源词典的标注，供学习参考，非考试机构发布的官方考纲。
常用离线词典另收录 {len(others):,} 个常用词及短语，不计入六级词数。
安卓版扩展词典共收录 566,408 个去重词条，含上述六级词汇、常用词、短语、变形及补充释义。
本应用合并部分词性、精简释义、规范音标并校订部分词条。义项及读音仅列举常见用法。
用户笔记按独立来源整理。以下为开源词典的许可声明。

"""
    (OUT / "CET-LICENSE.txt").write_text(header + license_text, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=OUT.parent / ".cet")
    build(parser.parse_args().cache)
