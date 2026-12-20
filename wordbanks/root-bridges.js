/* 钟日 - 英语词根语义桥（仅随英语词库加载） */
(function (root) {
  'use strict';
  const EN_ROOT_BRIDGES = {
  "abandon": {
    "kind": "opaque",
    "roots": "a(去)-ban(禁止)-don(给予)",
    "bridge": "助记拆解，非真词源；源自古法语，直接记「放弃」"
  },
  "ability": {
    "kind": "derived",
    "roots": "abil(能力)-ity(名词后缀)"
  },
  "abnormal": {
    "kind": "derived",
    "roots": "ab(偏离)-normal(正常的)"
  },
  "abortion": {
    "kind": "extended",
    "roots": "ab(偏离，脱离)-ort(出生)-ion(行为，结果)",
    "bridge": "脱离出来未出生→中止孕育→流产"
  },
  "abroad": {
    "kind": "extended",
    "roots": "a(在...)-broad(宽阔)",
    "bridge": "在宽阔处 → 走出家门到海外"
  },
  "abrupt": {
    "kind": "extended",
    "roots": "ab(离开)-rupt(断裂)",
    "bridge": "话语像突然断裂→毫无过渡→唐突的"
  },
  "absence": {
    "kind": "derived",
    "roots": "ab(离去)-sence(存在)"
  },
  "absent": {
    "kind": "derived",
    "roots": "ab(离开)-sent(存在)"
  },
  "absolute": {
    "kind": "extended",
    "roots": "ab(离去)-solute(松开)",
    "bridge": "彻底松开束缚 → 不受任何限制 → 绝对的"
  },
  "absorb": {
    "kind": "derived",
    "roots": "ab(离去)-sorb(吸收)"
  },
  "abstract": {
    "kind": "extended",
    "roots": "abs(离去)-tract(拉扯)",
    "bridge": "从具体中被拉走 → 抽离概括 → 抽象的"
  },
  "abundant": {
    "kind": "extended",
    "roots": "ab(加强)-und(波浪)-ant(形容词后缀)",
    "bridge": "波浪不断涌出 → 满溢 → 丰富的"
  },
  "abuse": {
    "kind": "extended",
    "roots": "ab(偏离)-use(使用)",
    "bridge": "偏离正确方式去用→滥用、虐待"
  },
  "academic": {
    "kind": "opaque",
    "roots": "academy(学院)-ic(形容词后缀)",
    "bridge": "词素拼不回原词，别硬推，直接记「学术的」"
  },
  "accelerate": {
    "kind": "derived",
    "roots": "ac(加强)-celer(速度)-ate(动词后缀)"
  },
  "acceptance": {
    "kind": "derived",
    "roots": "accept(接受)-ance(名词后缀)"
  },
  "access": {
    "kind": "derived",
    "roots": "ac(加强)-cess(走)"
  },
  "accessory": {
    "kind": "extended",
    "roots": "ac(朝向)-cess(走)-ory(…的)",
    "bridge": "走向旁侧 → 附在旁边的东西 → 配件"
  },
  "accommodate": {
    "kind": "extended",
    "roots": "ac(加强)-com(共同)-mod(模式)-ate(动词后缀)",
    "bridge": "调整得彼此相合 → 容得下"
  },
  "accompany": {
    "kind": "derived",
    "roots": "ac(加强)-company(同伴)"
  },
  "accomplish": {
    "kind": "extended",
    "roots": "ac(加强)-com(共同)-pli(填满)-sh(动词后缀)",
    "bridge": "彻底填满 → 全部做完 → 完成"
  },
  "accord": {
    "kind": "extended",
    "roots": "ac(朝向)-cord(心)",
    "bridge": "心朝一处 → 想法相同 → 一致"
  },
  "accordance": {
    "kind": "derived",
    "roots": "accord(一致)-ance(状态)"
  },
  "accordingly": {
    "kind": "extended",
    "roots": "ac(向)-cord(心)-ing(形容词后缀)-ly(副词后缀)",
    "bridge": "心念随之而动 → 依照而行 → 因此"
  },
  "account": {
    "kind": "extended",
    "roots": "ac(向)-count(计算)",
    "bridge": "一笔笔算清 → 账目 → 说明"
  },
  "accountancy": {
    "kind": "derived",
    "roots": "account(账户)-ancy(状态、性质)"
  },
  "accountant": {
    "kind": "derived",
    "roots": "account(账目)-ant(人)"
  },
  "accumulate": {
    "kind": "derived",
    "roots": "ac(朝向)-cumul(堆积)-ate(使成为)"
  },
  "accuracy": {
    "kind": "extended",
    "roots": "ac(向)-cur(关心)-acy(名词后缀)",
    "bridge": "细加照料→精心核对→准确"
  },
  "accurate": {
    "kind": "extended",
    "roots": "ac(加强)-cur(关心)-ate(形容词后缀)",
    "bridge": "细心照料 → 分毫不差 → 准确"
  },
  "accusation": {
    "kind": "derived",
    "roots": "accus(指控)-ation(名词后缀)"
  },
  "accustomed": {
    "kind": "derived",
    "roots": "ac(朝向)-custom(习惯)-ed(形容词后缀)"
  },
  "achieve": {
    "kind": "opaque",
    "roots": "a(去)-chieve(头)",
    "bridge": "助记拆解，非真词源；源自古法语，词义已变，直接记"
  },
  "achievement": {
    "kind": "derived",
    "roots": "achieve(完成)-ment(…的行为或结果)"
  },
  "acknowledge": {
    "kind": "extended",
    "roots": "ac(加强)-knowledge(知识)",
    "bridge": "表示知情并认可 → 承认"
  },
  "acquaint": {
    "kind": "extended",
    "roots": "ac(朝向)-quaint(知道)",
    "bridge": "使人知晓 → 认识、了解"
  },
  "acquaintance": {
    "kind": "extended",
    "roots": "acquaint(使认识)-ance(状态)",
    "bridge": "使认识的状态→被认识的人→熟人"
  },
  "acquire": {
    "kind": "extended",
    "roots": "ac(加强)-quire(寻求)",
    "bridge": "求而得之 → 获得"
  },
  "acquisition": {
    "kind": "derived",
    "roots": "ac(加强)-quisit(获得)-ion(行为或结果)"
  },
  "action": {
    "kind": "derived",
    "roots": "act(行动)-ion(行为、结果)"
  },
  "activate": {
    "kind": "derived",
    "roots": "act(行动)-ivate(使成为)"
  },
  "active": {
    "kind": "derived",
    "roots": "act(行动)-ive(有…性质的)"
  },
  "activity": {
    "kind": "derived",
    "roots": "act(行动)-ivity(名词后缀)"
  },
  "adapt": {
    "kind": "derived",
    "roots": "ad(加强)-apt(适合)"
  },
  "addition": {
    "kind": "derived",
    "roots": "add(加)-ition(名词后缀)"
  },
  "additional": {
    "kind": "derived",
    "roots": "addition(添加)-al(形容词后缀)"
  },
  "adequate": {
    "kind": "extended",
    "roots": "ad(加强)-equ(平等)-ate(形容词后缀)",
    "bridge": "与所需相当 → 够用"
  },
  "adjoin": {
    "kind": "derived",
    "roots": "ad(向)-join(连接)"
  },
  "adjust": {
    "kind": "derived",
    "roots": "ad(加强)-just(正确)"
  },
  "administration": {
    "kind": "extended",
    "roots": "ad(加强)-minister(服务)-ation(名词后缀)",
    "bridge": "服务之人帮着办事→管理→行政"
  },
  "admire": {
    "kind": "extended",
    "roots": "ad(加强)-mire(惊奇)",
    "bridge": "对着看而惊叹→由衷赞叹→钦佩"
  },
  "admission": {
    "kind": "extended",
    "roots": "ad(向)-miss(发送)-ion(行为、结果)",
    "bridge": "放人进来 → 允许进入，进而引申承认"
  },
  "adolescent": {
    "kind": "derived",
    "roots": "adolesc(成长)-ent(…的)"
  },
  "adopt": {
    "kind": "extended",
    "roots": "ad(加强)-opt(选择)",
    "bridge": "选定为己所用→采用；选作孩子→收养"
  },
  "adoptive": {
    "kind": "derived",
    "roots": "ad(朝向)-opt(选择)-ive(有…性质的)"
  },
  "advance": {
    "kind": "derived",
    "roots": "ad(加强)-van(前方)-ce(名词/动词后缀)"
  },
  "adventure": {
    "kind": "extended",
    "roots": "ad(朝向)-venture(冒险)",
    "bridge": "将要来临之事难料 → 充满风险 → 冒险"
  },
  "adverse": {
    "kind": "extended",
    "roots": "ad(朝向)-verse(转，相反)",
    "bridge": "转向对立面→对着干→不利的"
  },
  "advertise": {
    "kind": "extended",
    "roots": "ad(朝向)-vert(转)-ise(动词后缀)",
    "bridge": "把目光转向它 → 引起注意即宣传"
  },
  "advertisement": {
    "kind": "derived",
    "roots": "advertise(做广告)-ment(名词后缀)"
  },
  "advocate": {
    "kind": "derived",
    "roots": "ad(朝向)-voc(声音)-ate(做)"
  },
  "aeroplane": {
    "kind": "extended",
    "roots": "aero(空气)-plane(飞机)",
    "bridge": "空中平翼→靠翼飞行的器→飞机"
  },
  "affect": {
    "kind": "extended",
    "roots": "af(向)-fect(做)",
    "bridge": "朝某物做→作用于它→影响、打动"
  },
  "affection": {
    "kind": "extended",
    "roots": "affect(影响；感动)-ion(行为、状态)",
    "bridge": "被深深打动→心生好感→爱慕之情"
  },
  "affiliate": {
    "kind": "extended",
    "roots": "af(朝向)-fili(儿子)-ate(使成为)",
    "bridge": "认作义子 → 收入门下 → 使隶属"
  },
  "affirm": {
    "kind": "extended",
    "roots": "af(加强)-firm(坚定)",
    "bridge": "坚定地立言 → 断言、确认"
  },
  "afflict": {
    "kind": "derived",
    "roots": "af(朝向)-flict(打击)"
  },
  "afterward": {
    "kind": "derived",
    "roots": "after(之后)-ward(向)"
  },
  "agency": {
    "kind": "extended",
    "roots": "ag(做)-ency(状态/机构)",
    "bridge": "替人做事之处 → 代为经办 → 代理机构"
  },
  "aggravate": {
    "kind": "extended",
    "roots": "ag(向)-grav(重)-ate(动词后缀)",
    "bridge": "向重处加压→负担更沉→恶化"
  },
  "aggregate": {
    "kind": "extended",
    "roots": "ag(向)-greg(群体)-ate(使成为)",
    "bridge": "聚集成群 → 集合起来 → 合计"
  },
  "aggressive": {
    "kind": "derived",
    "roots": "ag(向)-gress(走)-ive(形容词后缀)"
  },
  "agreeable": {
    "kind": "derived",
    "roots": "agree(同意)-able(能)"
  },
  "agriculture": {
    "kind": "extended",
    "roots": "agri(农业)-culture(文化，培养)",
    "bridge": "田地的培育→农业"
  },
  "air-conditioning": {
    "kind": "derived",
    "roots": "air(空气)-conditioning(调节)"
  },
  "aircraft": {
    "kind": "derived",
    "roots": "air(空气)-craft(飞行器)"
  },
  "airline": {
    "kind": "derived",
    "roots": "air(空气)-line(线)"
  },
  "airplane": {
    "kind": "extended",
    "roots": "air(空气)-plane(平面)",
    "bridge": "空气里靠平直机翼飞 → 飞机"
  },
  "airport": {
    "kind": "derived",
    "roots": "air(空中)-port(港口)"
  },
  "alienate": {
    "kind": "extended",
    "roots": "alien(外国的)-ate(使成为)",
    "bridge": "使成外人 → 感情疏远 → 使疏远"
  },
  "alleviate": {
    "kind": "extended",
    "roots": "al(向)-levi(轻)-ate(动词后缀)",
    "bridge": "向轻处挪移→重负变轻→缓解"
  },
  "allocate": {
    "kind": "extended",
    "roots": "al(向)-loc(地方)-ate(使成为)",
    "bridge": "向各处放地方→分派到各处→分配"
  },
  "allowance": {
    "kind": "opaque",
    "roots": "allow(允许)-ance(名词后缀)",
    "bridge": "别按「允许」硬推，词义已引申为定期给的钱；直接记「津贴」"
  },
  "alternate": {
    "kind": "derived",
    "roots": "altern(交替)-ate(使成为)"
  },
  "altitude": {
    "kind": "derived",
    "roots": "alt(高)-itude(名词后缀)"
  },
  "ambulance": {
    "kind": "extended",
    "roots": "ambul(行走)-ance(行为或状态)",
    "bridge": "行走（的救治）→ 随处流动的医院 → 救护车"
  },
  "amplify": {
    "kind": "derived",
    "roots": "ampl(大)-ify(使成为)"
  },
  "analogous": {
    "kind": "derived",
    "roots": "analog(类似)-ous(形容词后缀)"
  },
  "annual": {
    "kind": "derived",
    "roots": "annu(年)-al(形容词后缀)"
  },
  "anonymous": {
    "kind": "derived",
    "roots": "an(无)-onym(名字)-ous(有...性质的)"
  },
  "anticipate": {
    "kind": "extended",
    "roots": "anti(先)-cip(拿)-ate(动词后缀)",
    "bridge": "提前拿到念头→预先料到→预料"
  },
  "anyhow": {
    "kind": "derived",
    "roots": "any(任何)-how(如何)"
  },
  "anyway": {
    "kind": "derived",
    "roots": "any(任何)-way(方式)"
  },
  "apartment": {
    "kind": "extended",
    "roots": "apart(分开)-ment(名词后缀)",
    "bridge": "分隔开的房间 → 成套住房"
  },
  "apologize": {
    "kind": "opaque",
    "roots": "apolog(道歉)-ize(使成为)",
    "bridge": "词根标注循环释义，非真词源拆分；直接记「道歉，认错」"
  },
  "appearance": {
    "kind": "derived",
    "roots": "appear(出现)-ance(状态)"
  },
  "appease": {
    "kind": "extended",
    "roots": "ap(向)-pease(和平)",
    "bridge": "使归于和平→平息、抚慰"
  },
  "appendix": {
    "kind": "extended",
    "roots": "ap(向)-pend(悬挂)-ix(物)",
    "bridge": "挂在上面的东西 → 附于正文 → 附录"
  },
  "applaud": {
    "kind": "derived",
    "roots": "ap(向)-plaud(鼓掌)"
  },
  "appliance": {
    "kind": "extended",
    "roots": "appli(应用)-ance(名词后缀)",
    "bridge": "被应用之物 → 转指器具"
  },
  "appoint": {
    "kind": "extended",
    "roots": "ap(朝向)-point(点)",
    "bridge": "点到某人头上 → 指定、任命"
  },
  "appointment": {
    "kind": "extended",
    "roots": "ap(朝向)-point(点)-ment(行为或结果)",
    "bridge": "把人定到某职位上 → 指派 → 任命"
  },
  "approach": {
    "kind": "derived",
    "roots": "ap(向)-proach(接近)"
  },
  "appropriate": {
    "kind": "derived",
    "roots": "ap(向)-propri(适当的)-ate(形容词后缀)"
  },
  "approximate": {
    "kind": "derived",
    "roots": "ap(向)-proximate(接近)"
  },
  "arbitrary": {
    "kind": "extended",
    "roots": "arbitr(判断)-ary(形容词后缀)",
    "bridge": "凭一己判断行事→不依规则→专断的"
  },
  "architect": {
    "kind": "derived",
    "roots": "archi(首要)-tect(建造者)"
  },
  "architecture": {
    "kind": "derived",
    "roots": "architect(建筑师)-ure(名词后缀)"
  },
  "arrange": {
    "kind": "derived",
    "roots": "ar(朝向)-range(排列)"
  },
  "arrangement": {
    "kind": "derived",
    "roots": "arrange(安排)-ment(名词后缀)"
  },
  "arrogant": {
    "kind": "extended",
    "roots": "ar(向)-rog(要求)-ant(形容词后缀)",
    "bridge": "一再索求 → 自认应得 → 傲慢"
  },
  "artistic": {
    "kind": "derived",
    "roots": "art(艺术)-istic(具有...性质的)"
  },
  "ascertain": {
    "kind": "extended",
    "roots": "as(朝向)-certain(确定)",
    "bridge": "朝确定方向去求证 → 查明"
  },
  "assassination": {
    "kind": "derived",
    "roots": "assassin(刺客)-ation(名词后缀)"
  },
  "assertive": {
    "kind": "derived",
    "roots": "assert(断言)-ive(有...性质的)"
  },
  "assign": {
    "kind": "extended",
    "roots": "as(向)-sign(标记)",
    "bridge": "向其做标记 → 指定归谁 → 指派"
  },
  "assignment": {
    "kind": "derived",
    "roots": "assign(分配)-ment(行为或结果)"
  },
  "assimilate": {
    "kind": "extended",
    "roots": "as(向)-simil(相似)-ate(使…)",
    "bridge": "使其相似→吸收融入→同化"
  },
  "assimilation": {
    "kind": "extended",
    "roots": "as(朝向)-simil(相似)-ation(行为或过程)",
    "bridge": "使之相似 → 被变得一样 → 同化"
  },
  "assist": {
    "kind": "extended",
    "roots": "as(朝向)-sist(站立)",
    "bridge": "站到旁边 → 从旁帮助"
  },
  "assistance": {
    "kind": "derived",
    "roots": "assist(帮助)-ance(名词后缀)"
  },
  "assistant": {
    "kind": "derived",
    "roots": "assist(帮助)-ant(人)"
  },
  "associate": {
    "kind": "derived",
    "roots": "as(朝向)-soci(同伴)-ate(使成为)"
  },
  "association": {
    "kind": "derived",
    "roots": "associ(联合)-ation(行为、状态)"
  },
  "assumption": {
    "kind": "extended",
    "roots": "assumpt(假定)-ion(名词后缀)",
    "bridge": "拿过来担在自己身上 → 假定承担"
  },
  "assurance": {
    "kind": "extended",
    "roots": "assur(确保)-ance(状态)",
    "bridge": "确保的状态 → 让人放心的话 → 把握与保证"
  },
  "assure": {
    "kind": "extended",
    "roots": "as(朝向)-sure(确定)",
    "bridge": "向对方确定下去→使其确信→保证"
  },
  "astrophysics": {
    "kind": "derived",
    "roots": "astro(天体)-physics(物理学)"
  },
  "atmosphere": {
    "kind": "extended",
    "roots": "atmo(蒸汽)-sphere(球体)",
    "bridge": "蒸气笼罩的球体 → 大气 → 气氛"
  },
  "atomic": {
    "kind": "derived",
    "roots": "atom(原子)-ic(形容词后缀)"
  },
  "attendant": {
    "kind": "extended",
    "roots": "at(在)-tend(照料)-ant(人)",
    "bridge": "随侍在旁照料 → 侍者 → 伴随的"
  },
  "attract": {
    "kind": "derived",
    "roots": "at(向)-tract(拉)"
  },
  "attraction": {
    "kind": "derived",
    "roots": "attract(吸引)-ion(名词后缀)"
  },
  "attractive": {
    "kind": "derived",
    "roots": "attract(吸引)-ive(形容词后缀)"
  },
  "authoritative": {
    "kind": "extended",
    "roots": "author(作者)-itative(有…性质的)",
    "bridge": "出自作者、创始者 → 有权威"
  },
  "authority": {
    "kind": "extended",
    "roots": "author(作者)-ity(性质)",
    "bridge": "首创者受尊崇→成权威"
  },
  "automatic": {
    "kind": "derived",
    "roots": "auto(自动)-matic(…的)"
  },
  "automobile": {
    "kind": "extended",
    "roots": "auto(自己)-mobile(移动的)",
    "bridge": "自己会动的东西 → 由自己驱动的车 → 汽车"
  },
  "autonomous": {
    "kind": "derived",
    "roots": "auto(自己)-nom(管理)-ous(形容词后缀)"
  },
  "autonomy": {
    "kind": "derived",
    "roots": "auto(自己)-nomy(管理)"
  },
  "available": {
    "kind": "derived",
    "roots": "avail(有用，有益)-able(能…的)"
  },
  "aviation": {
    "kind": "extended",
    "roots": "avi(鸟)-ation(行为)",
    "bridge": "像鸟一样飞 → 飞行活动 → 航空"
  },
  "background": {
    "kind": "extended",
    "roots": "back(后面)-ground(地面)",
    "bridge": "身后那块地→站在背后不显眼的底子"
  },
  "backward": {
    "kind": "derived",
    "roots": "back(向后)-ward(向...方向)"
  },
  "balloon": {
    "kind": "derived",
    "roots": "ball(球)-oon(大物)"
  },
  "bandage": {
    "kind": "derived",
    "roots": "band(带子)-age(集合或相关物)"
  },
  "bankrupt": {
    "kind": "derived",
    "roots": "bank(银行)-rupt(破裂)"
  },
  "barely": {
    "kind": "extended",
    "roots": "bare(赤裸的)-ly(以...方式)",
    "bridge": "赤裸无遮→只差一点→仅仅"
  },
  "baseball": {
    "kind": "derived",
    "roots": "base(基础)-ball(球)"
  },
  "basically": {
    "kind": "derived",
    "roots": "basic(基础)-ally(以...方式)"
  },
  "batter": {
    "kind": "derived",
    "roots": "batt(打)-er(动词后缀)"
  },
  "bearing": {
    "kind": "extended",
    "roots": "bear(承受)-ing(名词后缀)",
    "bridge": "由「承载」引申：姿态承于身→举止；定向→方位"
  },
  "beforehand": {
    "kind": "opaque",
    "roots": "before(在...之前)-hand(手)",
    "bridge": "副词整体固化，非真词源拆解，别硬推，直接记「预先」"
  },
  "beggar": {
    "kind": "derived",
    "roots": "beg(乞讨)-gar(名词后缀)"
  },
  "beloved": {
    "kind": "derived",
    "roots": "be(使)-loved(被爱的)"
  },
  "beneficial": {
    "kind": "derived",
    "roots": "bene(好)-fic(做)-ial(形容词后缀)"
  },
  "betray": {
    "kind": "extended",
    "roots": "be(使)-tray(交出)",
    "bridge": "使人交出、出卖 → 背叛"
  },
  "bibliography": {
    "kind": "derived",
    "roots": "biblio(书)-graphy(写，记录)"
  },
  "biography": {
    "kind": "derived",
    "roots": "bio(生命)-graphy(写)"
  },
  "biology": {
    "kind": "derived",
    "roots": "bio(生命)-logy(学科)"
  },
  "biotechnology": {
    "kind": "derived",
    "roots": "bio(生物)-technology(技术)"
  },
  "booklet": {
    "kind": "derived",
    "roots": "book(书)-let(小)"
  },
  "boundary": {
    "kind": "derived",
    "roots": "bound(边界)-ary(与...有关的)"
  },
  "breadth": {
    "kind": "derived",
    "roots": "bread(宽)-th(性质)"
  },
  "breakdown": {
    "kind": "derived",
    "roots": "break(打破)-down(向下)"
  },
  "breakthrough": {
    "kind": "derived",
    "roots": "break(打破)-through(通过)"
  },
  "briefcase": {
    "kind": "derived",
    "roots": "brief(简短的)-case(箱子)"
  },
  "brutal": {
    "kind": "derived",
    "roots": "brut(野兽)-al(…的)"
  },
  "bureaucracy": {
    "kind": "extended",
    "roots": "bureau(办公桌，局)-cracy(统治，政体)",
    "bridge": "办公桌→伏案办公的衙门→官僚制度"
  },
  "butterfly": {
    "kind": "opaque",
    "roots": "butter(黄油)-fly(飞)",
    "bridge": "黄油+飞助记拆解，非真词源，直接记“蝴蝶”"
  },
  "bypass": {
    "kind": "derived",
    "roots": "by(旁边)-pass(通过)"
  },
  "calculator": {
    "kind": "derived",
    "roots": "calcul(计算)-ator(做…的物)"
  },
  "capable": {
    "kind": "extended",
    "roots": "cap(拿)-able(能...的)",
    "bridge": "拿得住→能胜任→有能力的"
  },
  "captive": {
    "kind": "derived",
    "roots": "capt(抓)-ive(人或物)"
  },
  "capture": {
    "kind": "derived",
    "roots": "capt(抓)-ure(名词后缀)"
  },
  "carriage": {
    "kind": "extended",
    "roots": "carri(运送)-age(名词后缀)",
    "bridge": "运送所用的东西 → 马车、车厢"
  },
  "carrier": {
    "kind": "derived",
    "roots": "carri(携带)-er(者)"
  },
  "cashier": {
    "kind": "derived",
    "roots": "cash(现金)-ier(从事…的人)"
  },
  "casualty": {
    "kind": "extended",
    "roots": "casual(偶然的)-ty(名词后缀)",
    "bridge": "偶然→偶然事故→事故中伤亡的人"
  },
  "catalog": {
    "kind": "extended",
    "roots": "cata(向下)-log(说/列表)",
    "bridge": "向下逐条列出→编成目录"
  },
  "cautious": {
    "kind": "derived",
    "roots": "caut(小心)-ious(有…性质的)"
  },
  "centigrade": {
    "kind": "derived",
    "roots": "centi(百)-grade(等级)"
  },
  "centimetre": {
    "kind": "derived",
    "roots": "centi(百分之一)-metre(米)"
  },
  "certainty": {
    "kind": "derived",
    "roots": "certain(确定)-ty(性质)"
  },
  "certify": {
    "kind": "derived",
    "roots": "cert(确定)-ify(使成为)"
  },
  "characteristic": {
    "kind": "derived",
    "roots": "character(特征)-istic(具有…性质的)"
  },
  "characterize": {
    "kind": "derived",
    "roots": "character(特征)-ize(使...化)"
  },
  "cheerful": {
    "kind": "derived",
    "roots": "cheer(欢呼，愉快)-ful(充满…的)"
  },
  "chemical": {
    "kind": "derived",
    "roots": "chem(化学)-ical(形容词后缀)"
  },
  "childhood": {
    "kind": "derived",
    "roots": "child(孩子)-hood(状态)"
  },
  "chronic": {
    "kind": "derived",
    "roots": "chron(时间)-ic(形容词后缀)"
  },
  "cigarette": {
    "kind": "derived",
    "roots": "cigar(雪茄)-ette(小)"
  },
  "circulate": {
    "kind": "extended",
    "roots": "circul(圆)-ate(动词后缀)",
    "bridge": "绕圈走 → 流转不息 → 循环"
  },
  "circulation": {
    "kind": "derived",
    "roots": "circulat(循环)-ion(名词后缀)"
  },
  "circumstance": {
    "kind": "extended",
    "roots": "circum(周围)-stance(站立)",
    "bridge": "站在周围的东西→所处环境→情况"
  },
  "citizenship": {
    "kind": "derived",
    "roots": "citizen(公民)-ship(身份)"
  },
  "civilian": {
    "kind": "derived",
    "roots": "civil(公民的)-ian(人)"
  },
  "civilization": {
    "kind": "extended",
    "roots": "civil(公民的)-ization(过程或状态)",
    "bridge": "公民的城市生活 → 社会开化 → 文明"
  },
  "civilize": {
    "kind": "derived",
    "roots": "civil(文明的)-ize(使成为)"
  },
  "clarify": {
    "kind": "derived",
    "roots": "clar(清楚)-ify(使成为)"
  },
  "clarity": {
    "kind": "derived",
    "roots": "clar(清楚)-ity(名词后缀)"
  },
  "classical": {
    "kind": "derived",
    "roots": "classic(古典)-al(…的)"
  },
  "classification": {
    "kind": "derived",
    "roots": "class(类别)-ific(使成为)-ation(行为、过程)"
  },
  "classify": {
    "kind": "derived",
    "roots": "class(类别)-ify(使成为)"
  },
  "clearance": {
    "kind": "extended",
    "roots": "clear(清除)-ance(状态，行为)",
    "bridge": "清除 → 腾出空隙 → 获准放行"
  },
  "clockwise": {
    "kind": "derived",
    "roots": "clock(钟)-wise(方向)"
  },
  "cognitive": {
    "kind": "derived",
    "roots": "cogn(知道)-itive(有…性质的)"
  },
  "coherent": {
    "kind": "derived",
    "roots": "co(共同)-herent(粘着的)"
  },
  "coincide": {
    "kind": "extended",
    "roots": "co(共同)-in(进入)-cide(落下)",
    "bridge": "一同落在一处→重合→正好一致"
  },
  "coincidence": {
    "kind": "extended",
    "roots": "co(共同)-incidence(发生)",
    "bridge": "共同发生 → 撞在一起 → 巧合"
  },
  "collaboration": {
    "kind": "derived",
    "roots": "col(共同)-labor(劳动)-ation(行为，结果)"
  },
  "collapse": {
    "kind": "derived",
    "roots": "col(共同)-lapse(滑落)"
  },
  "colleague": {
    "kind": "derived",
    "roots": "col(共同)-league(联盟)"
  },
  "collection": {
    "kind": "derived",
    "roots": "collect(收集)-ion(名词后缀)"
  },
  "collective": {
    "kind": "derived",
    "roots": "col(共同)-lect(收集)-ive(有...性质的)"
  },
  "collide": {
    "kind": "derived",
    "roots": "col(共同)-lide(碰撞)"
  },
  "colonial": {
    "kind": "derived",
    "roots": "colon(殖民地)-ial(属于…的)"
  },
  "combat": {
    "kind": "derived",
    "roots": "com(共同)-bat(打)"
  },
  "combination": {
    "kind": "derived",
    "roots": "com(共同)-bin(两个)-ation(名词后缀)"
  },
  "combine": {
    "kind": "extended",
    "roots": "com(共同)-bine(结合)",
    "bridge": "把几份并作一份 → 融成一体 → 结合"
  },
  "command": {
    "kind": "derived",
    "roots": "com(共同)-mand(命令)"
  },
  "commander": {
    "kind": "derived",
    "roots": "command(命令)-er(人)"
  },
  "commemorate": {
    "kind": "derived",
    "roots": "com(共同)-memor(记忆)-ate(使)"
  },
  "commend": {
    "kind": "extended",
    "roots": "com(共同)-mend(委托)",
    "bridge": "托付给人 → 举荐夸奖 → 称赞推荐"
  },
  "commentary": {
    "kind": "derived",
    "roots": "comment(评论)-ary(与…有关的)"
  },
  "commercial": {
    "kind": "extended",
    "roots": "commerc(商业)-ial(的)",
    "bridge": "一起做买卖 → 商业的"
  },
  "commitment": {
    "kind": "extended",
    "roots": "commit(承诺)-ment(名词后缀)",
    "bridge": "共同托付交付→担起责任→承诺献身"
  },
  "commonplace": {
    "kind": "extended",
    "roots": "common(普通的)-place(地方)",
    "bridge": "寻常地方 → 常见无奇 → 平凡的"
  },
  "commonwealth": {
    "kind": "extended",
    "roots": "common(共同的)-wealth(财富)",
    "bridge": "共同财富→共同福祉的联合体→联邦"
  },
  "communicate": {
    "kind": "derived",
    "roots": "com(共同)-mun(公共)-icate(动词后缀)"
  },
  "communication": {
    "kind": "extended",
    "roots": "com(共同)-mun(服务/交换)-ic(与...有关)-ation(行为/结果)",
    "bridge": "彼此共通交换消息 → 交流"
  },
  "comparable": {
    "kind": "derived",
    "roots": "com(共同)-par(比较)-able(可…的)"
  },
  "comparative": {
    "kind": "derived",
    "roots": "com(共同)-par(相等)-ative(形容词后缀)"
  },
  "comparison": {
    "kind": "extended",
    "roots": "com(共同)-par(相等)-ison(行为)",
    "bridge": "摆到一起看是否相等 → 比较"
  },
  "compartment": {
    "kind": "extended",
    "roots": "com(共同)-part(部分)-ment(行为或结果)",
    "bridge": "被分隔成各个部分→隔间"
  },
  "compatible": {
    "kind": "extended",
    "roots": "com(共同)-pat(承受)-ible(能)",
    "bridge": "能共同承受 → 彼此相容 → 合得来"
  },
  "compel": {
    "kind": "derived",
    "roots": "com(共同)-pel(推)"
  },
  "compensate": {
    "kind": "extended",
    "roots": "com(共同)-pens(称量，支付)-ate(使成为)",
    "bridge": "称量对等支付 → 以等价抵偿 → 补偿"
  },
  "compensation": {
    "kind": "derived",
    "roots": "com(共同)-pens(支付)-ation(名词后缀)"
  },
  "compete": {
    "kind": "derived",
    "roots": "com(共同)-pete(寻求)"
  },
  "competition": {
    "kind": "derived",
    "roots": "com(共同)-pet(追求)-ition(名词后缀)"
  },
  "competitive": {
    "kind": "derived",
    "roots": "compet(竞争)-itive(有...性质的)"
  },
  "compile": {
    "kind": "extended",
    "roots": "com(共同)-pile(堆)",
    "bridge": "堆到一起→汇编成册"
  },
  "complain": {
    "kind": "extended",
    "roots": "com(共同)-plain(抱怨)",
    "bridge": "不断诉说苦处不满→抱怨投诉"
  },
  "complaint": {
    "kind": "derived",
    "roots": "com(共同)-plaint(抱怨)"
  },
  "complement": {
    "kind": "extended",
    "roots": "com(共同)-ple(充满)-ment(名词后缀)",
    "bridge": "一起填满缺口→补足"
  },
  "complicated": {
    "kind": "extended",
    "roots": "com(共同)-plic(折叠)-ated(形容词后缀)",
    "bridge": "层层折叠交织在一起 → 错综复杂，难懂"
  },
  "compliment": {
    "kind": "opaque",
    "roots": "compli(赞美)-ment(行为/结果)",
    "bridge": "非真词源；源自拉丁「使充满」，恭维义直接记"
  },
  "compose": {
    "kind": "extended",
    "roots": "com(共同)-pose(放置)",
    "bridge": "放在一起 → 组合成整体 → 谱写成曲"
  },
  "composite": {
    "kind": "extended",
    "roots": "com(共同)-posite(放置)",
    "bridge": "放在一起→合成一体→复合的"
  },
  "comprehension": {
    "kind": "extended",
    "roots": "com(共同)-prehens(抓住)-ion(名词后缀)",
    "bridge": "完全抓住→把意思全握住→理解"
  },
  "comprehensive": {
    "kind": "extended",
    "roots": "com(共同)-prehen(抓住)-sive(有...性质的)",
    "bridge": "全部抓住 → 容纳全面 → 综合的"
  },
  "compress": {
    "kind": "derived",
    "roots": "com(共同)-press(压)"
  },
  "compromise": {
    "kind": "extended",
    "roots": "com(共同)-promise(承诺)",
    "bridge": "双方各让一步共同承诺 → 折中妥协"
  },
  "compulsory": {
    "kind": "derived",
    "roots": "com(共同)-puls(推)-ory(的)"
  },
  "conceive": {
    "kind": "extended",
    "roots": "con(共同)-ceive(拿，取)",
    "bridge": "拿到心里 → 在脑中孕育成形 → 构想、怀孕"
  },
  "concentrate": {
    "kind": "derived",
    "roots": "con(共同)-centr(中心)-ate(使...)"
  },
  "concentration": {
    "kind": "derived",
    "roots": "con(共同)-centr(中心)-ation(行为)"
  },
  "conception": {
    "kind": "extended",
    "roots": "con(共同)-cept(拿)-ion(行为)",
    "bridge": "把想法拿到一起 → 凝结成形 → 概念"
  },
  "concerning": {
    "kind": "derived",
    "roots": "concern(涉及)-ing(介词后缀)"
  },
  "concession": {
    "kind": "extended",
    "roots": "con(共同)-cess(走)-ion(名词后缀)",
    "bridge": "双方各退一步→让步妥协"
  },
  "concise": {
    "kind": "extended",
    "roots": "con(共同)-cise(切)",
    "bridge": "一起切除冗余→只留要害→简明"
  },
  "conclude": {
    "kind": "extended",
    "roots": "con(共同)-clude(关闭)",
    "bridge": "共同关闭→话说完收尾→得出结论"
  },
  "conclusion": {
    "kind": "extended",
    "roots": "con(共同)-clus(关闭)-ion(行为结果)",
    "bridge": "把各点共同收拢关合 → 定论"
  },
  "conclusive": {
    "kind": "extended",
    "roots": "con(共同)-clus(关闭)-ive(有...性质的)",
    "bridge": "把讨论的口子关死 → 盖棺定论 → 决定性的"
  },
  "condense": {
    "kind": "extended",
    "roots": "con(共同)-dense(密集的)",
    "bridge": "共同聚拢变密 → 气体凝成液体 → 冷凝、浓缩"
  },
  "conductor": {
    "kind": "extended",
    "roots": "con(共同)-duct(引导)-or(人)",
    "bridge": "共同引导者→指挥、售票员、导体"
  },
  "confer": {
    "kind": "extended",
    "roots": "con(共同)-fer(带来)",
    "bridge": "共同带来意见 → 商谈；带来并给出 → 授予"
  },
  "conference": {
    "kind": "derived",
    "roots": "con(共同)-fer(带来)-ence(名词后缀)"
  },
  "confess": {
    "kind": "extended",
    "roots": "con(共同)-fess(说)",
    "bridge": "彻底说出来→把错全吐露→坦白"
  },
  "confidence": {
    "kind": "derived",
    "roots": "con(共同)-fid(信任)-ence(名词后缀)"
  },
  "confident": {
    "kind": "extended",
    "roots": "con(共同)-fid(信任)-ent(有...的)",
    "bridge": "完全信任 → 对自己有把握 → 自信"
  },
  "confidential": {
    "kind": "extended",
    "roots": "confident(自信的)-ial(形容词后缀)",
    "bridge": "可信之人 → 能托付秘密 → 机密的"
  },
  "configuration": {
    "kind": "derived",
    "roots": "con(共同)-figur(形状)-ation(行为)"
  },
  "confine": {
    "kind": "extended",
    "roots": "con(共同)-fine(界限)",
    "bridge": "共设界限 → 限制、禁闭"
  },
  "confirm": {
    "kind": "extended",
    "roots": "con(共同)-firm(坚固)",
    "bridge": "使其坚固牢靠→坐实无疑→证实"
  },
  "conform": {
    "kind": "extended",
    "roots": "con(共同)-form(形状)",
    "bridge": "形状与他人共同一致 → 顺从、符合"
  },
  "confuse": {
    "kind": "extended",
    "roots": "con(共同)-fuse(融合)",
    "bridge": "混融在一起 → 分不清彼此 → 困惑混淆"
  },
  "confusion": {
    "kind": "derived",
    "roots": "con(共同)-fus(倒)-ion(名词后缀)"
  },
  "congratulate": {
    "kind": "extended",
    "roots": "con(共同)-gratul(祝贺)-ate(动词后缀)",
    "bridge": "共同表达欢欣之情→道贺"
  },
  "congratulation": {
    "kind": "opaque",
    "roots": "congratul(祝贺)-ation(行为)",
    "bridge": "整体为整体构词，别硬推，直接记「祝贺」"
  },
  "congress": {
    "kind": "extended",
    "roots": "con(共同)-gress(走)",
    "bridge": "众人走到一处共商 → 大会 → 代表大会"
  },
  "conjunction": {
    "kind": "derived",
    "roots": "con(共同)-junct(连接)-ion(名词后缀)"
  },
  "connection": {
    "kind": "derived",
    "roots": "con(共同)-nect(连接)-ion(名词后缀)"
  },
  "connexion": {
    "kind": "derived",
    "roots": "con(共同)-nex(连接)-ion(名词后缀)"
  },
  "conquer": {
    "kind": "opaque",
    "roots": "con(加强)-quer(寻求)",
    "bridge": "别按词根硬推，历史词义已变，直接记“征服”"
  },
  "conscientious": {
    "kind": "extended",
    "roots": "con(共同)-sci(知道)-entious(有…性质的)",
    "bridge": "全然知是非于心 → 认真尽责"
  },
  "conscious": {
    "kind": "extended",
    "roots": "con(共同)-sci(知道)-ous(具有...性质的)",
    "bridge": "共同知晓→心里明白有意识"
  },
  "consecutive": {
    "kind": "extended",
    "roots": "con(共同)-secut(跟随)-ive(有...性质的)",
    "bridge": "共同接连跟随 → 一个接一个 → 连续的"
  },
  "consensus": {
    "kind": "extended",
    "roots": "con(共同)-sens(感觉)-us(名词后缀)",
    "bridge": "共同的感觉→看法趋于一致"
  },
  "consent": {
    "kind": "extended",
    "roots": "con(共同)-sent(感觉)",
    "bridge": "感觉一致 → 意见相合 → 同意"
  },
  "consequence": {
    "kind": "extended",
    "roots": "con(共同)-sequ(跟随)-ence(名词后缀)",
    "bridge": "随之而来之事 → 后果、结果"
  },
  "consequent": {
    "kind": "derived",
    "roots": "con(共同)-sequ(跟随)-ent(具有…性质的)"
  },
  "consequently": {
    "kind": "derived",
    "roots": "consequent(随之发生的)-ly(副词后缀)"
  },
  "conservation": {
    "kind": "derived",
    "roots": "con(共同)-serv(保存)-ation(行为或状态)"
  },
  "conserve": {
    "kind": "derived",
    "roots": "con(共同)-serve(保存)"
  },
  "considerable": {
    "kind": "extended",
    "roots": "consider(考虑)-able(可...的)",
    "bridge": "值得考虑的→分量不小→相当大"
  },
  "considerate": {
    "kind": "derived",
    "roots": "consider(考虑)-ate(形容词后缀)"
  },
  "consideration": {
    "kind": "derived",
    "roots": "consider(考虑)-ation(名词后缀)"
  },
  "considering": {
    "kind": "extended",
    "roots": "con(共同)-sider(考虑)-ing(正在)",
    "bridge": "本指观测星象→引申为考虑"
  },
  "consistent": {
    "kind": "extended",
    "roots": "con(共同)-sist(站立)-ent(具有...性质的)",
    "bridge": "始终站在一起→一贯一致"
  },
  "console": {
    "kind": "derived",
    "roots": "con(共同)-sole(安慰)"
  },
  "consolidate": {
    "kind": "derived",
    "roots": "con(共同，一起)-solid(坚固的)-ate(使成为)"
  },
  "conspicuous": {
    "kind": "extended",
    "roots": "con(共同)-spic(看)-uous(具有…性质的)",
    "bridge": "大家都能看见 → 一眼就能注意到、显眼"
  },
  "constant": {
    "kind": "extended",
    "roots": "con(共同)-stant(站立)",
    "bridge": "一直站立不动→持续不变"
  },
  "constituent": {
    "kind": "extended",
    "roots": "con(共同)-stitu(建立)-ent(人/物)",
    "bridge": "共同建立起来的东西 → 构成整体的部分 → 成分"
  },
  "constitute": {
    "kind": "extended",
    "roots": "con(共同)-stitute(建立)",
    "bridge": "共同设立起来 → 一起构成 → 组成"
  },
  "constitution": {
    "kind": "extended",
    "roots": "con(共同)-stitut(建立)-ion(行为或状态)",
    "bridge": "共同建立的整体→国家的根本组织法→宪法"
  },
  "constrain": {
    "kind": "extended",
    "roots": "con(共同)-strain(拉紧)",
    "bridge": "一起拉紧 → 把人或事捆住、加以约束"
  },
  "construct": {
    "kind": "derived",
    "roots": "con(共同)-struct(建造)"
  },
  "construction": {
    "kind": "derived",
    "roots": "con(共同)-struct(建造)-ion(行为、结果)"
  },
  "consultancy": {
    "kind": "extended",
    "roots": "consult(咨询)-ancy(状态)",
    "bridge": "提供咨询的业务机构→咨询公司"
  },
  "consultant": {
    "kind": "derived",
    "roots": "consult(咨询)-ant(人)"
  },
  "consume": {
    "kind": "extended",
    "roots": "con(共同)-sume(拿取)",
    "bridge": "全都拿走用掉→消耗→消费"
  },
  "consumer": {
    "kind": "derived",
    "roots": "consum(消费)-er(人)"
  },
  "contact": {
    "kind": "derived",
    "roots": "con(共同)-tact(接触)"
  },
  "container": {
    "kind": "derived",
    "roots": "contain(包含)-er(表示物)"
  },
  "contemporary": {
    "kind": "derived",
    "roots": "con(共同)-tempor(时间)-ary(与...有关的)"
  },
  "contend": {
    "kind": "extended",
    "roots": "con(共同)-tend(伸展)",
    "bridge": "一同伸手争夺 → 竞争、主张"
  },
  "contention": {
    "kind": "extended",
    "roots": "con(共同)-tent(伸展)-ion(行为/状态)",
    "bridge": "彼此伸展拉扯→争辩→摆出的论点"
  },
  "contest": {
    "kind": "extended",
    "roots": "con(共同)-test(测试/证明)",
    "bridge": "众人同台一起比试 → 竞赛"
  },
  "continual": {
    "kind": "derived",
    "roots": "con(共同)-tin(保持)-ual(形容词后缀)"
  },
  "continuity": {
    "kind": "derived",
    "roots": "continu(继续)-ity(名词后缀)"
  },
  "continuous": {
    "kind": "derived",
    "roots": "continu(继续)-ous(形容词后缀)"
  },
  "contract": {
    "kind": "extended",
    "roots": "con(共同)-tract(拉，引)",
    "bridge": "拉到一起→条文收紧固定→合同；往回拉→缩小"
  },
  "contradict": {
    "kind": "derived",
    "roots": "contra(相反)-dict(说)"
  },
  "contradiction": {
    "kind": "derived",
    "roots": "contra(相反)-dict(说)-ion(行为或结果)"
  },
  "contrary": {
    "kind": "derived",
    "roots": "contr(相反)-ary(...的)"
  },
  "contribute": {
    "kind": "derived",
    "roots": "con(共同)-tribute(给予)"
  },
  "contribution": {
    "kind": "derived",
    "roots": "contribut(贡献)-ion(行为/结果)"
  },
  "controversial": {
    "kind": "derived",
    "roots": "controvers(争论)-ial(具有...性质的)"
  },
  "convene": {
    "kind": "derived",
    "roots": "con(共同)-vene(来)"
  },
  "convenience": {
    "kind": "derived",
    "roots": "conveni(方便)-ence(状态或性质)"
  },
  "conventional": {
    "kind": "derived",
    "roots": "convention(惯例)-al(形容词后缀)"
  },
  "converge": {
    "kind": "derived",
    "roots": "con(共同)-verge(转向)"
  },
  "conversely": {
    "kind": "derived",
    "roots": "converse(相反的)-ly(副词后缀)"
  },
  "conversion": {
    "kind": "derived",
    "roots": "con(共同)-vers(转)-ion(行为)"
  },
  "convert": {
    "kind": "derived",
    "roots": "con(共同)-vert(转)"
  },
  "convey": {
    "kind": "extended",
    "roots": "con(共同)-vey(运送)",
    "bridge": "由运送货物引申到传递思想 → 表达、运送"
  },
  "conviction": {
    "kind": "extended",
    "roots": "convict(定罪)-ion(名词后缀)",
    "bridge": "罪被定牢 → 定罪；心被说定 → 确信"
  },
  "convince": {
    "kind": "extended",
    "roots": "con(共同)-vince(征服)",
    "bridge": "彻底征服其心→使其信服"
  },
  "cooperate": {
    "kind": "derived",
    "roots": "co(共同)-operate(操作)"
  },
  "cooperative": {
    "kind": "derived",
    "roots": "co(共同)-oper(工作)-ative(有...倾向的)"
  },
  "coordinate": {
    "kind": "derived",
    "roots": "co(共同)-ordinate(排列)"
  },
  "coordination": {
    "kind": "extended",
    "roots": "co(共同)-ordin(顺序)-ation(行为)",
    "bridge": "共同理顺顺序→协调一致"
  },
  "copyright": {
    "kind": "derived",
    "roots": "copy(复制)-right(权利)"
  },
  "cordial": {
    "kind": "extended",
    "roots": "cord(心)-ial(具有…的)",
    "bridge": "发自内心→心是热源→热诚友好"
  },
  "corporate": {
    "kind": "extended",
    "roots": "corpor(身体，团体)-ate(具有...的)",
    "bridge": "结成一体 → 共同组成团体 → 公司的"
  },
  "corporation": {
    "kind": "extended",
    "roots": "corpor(身体)-ation(行为/状态)",
    "bridge": "结成一体如同一身→团体→公司"
  },
  "correlate": {
    "kind": "derived",
    "roots": "cor(共同)-relate(关联)"
  },
  "correspond": {
    "kind": "extended",
    "roots": "cor(共同)-respond(回答)",
    "bridge": "互相应答 → 彼此对应相符 → 也指通信"
  },
  "correspondence": {
    "kind": "extended",
    "roots": "cor(共同)-respond(回应)-ence(状态)",
    "bridge": "双方互相回应→互通书信→信件"
  },
  "correspondent": {
    "kind": "extended",
    "roots": "correspond(通信，一致)-ent(人)",
    "bridge": "通信之人 → 常驻撰稿报道者 → 记者"
  },
  "corresponding": {
    "kind": "extended",
    "roots": "cor(共同)-respond(回答)-ing(形容词后缀)",
    "bridge": "相互回应→彼此对得上→相应的"
  },
  "corrode": {
    "kind": "derived",
    "roots": "cor(共同)-rode(咬)"
  },
  "corrupt": {
    "kind": "extended",
    "roots": "cor(共同)-rupt(打破)",
    "bridge": "彻底被打破 → 从内部败坏 → 腐败的"
  },
  "costly": {
    "kind": "derived",
    "roots": "cost(花费)-ly(形容词后缀)"
  },
  "counterpart": {
    "kind": "extended",
    "roots": "counter(相反)-part(部分)",
    "bridge": "另一边作用相当的那部分→对等的人或物"
  },
  "courtyard": {
    "kind": "derived",
    "roots": "court(庭院)-yard(院子)"
  },
  "coverage": {
    "kind": "extended",
    "roots": "cover(覆盖)-age(集合)",
    "bridge": "覆盖到的事情范围 → 新闻报道"
  },
  "create": {
    "kind": "derived",
    "roots": "cre(创造)-ate(动词后缀)"
  },
  "creation": {
    "kind": "derived",
    "roots": "cre(创造)-ation(行为，结果)"
  },
  "creative": {
    "kind": "derived",
    "roots": "creat(创造)-ive(有...性质的)"
  },
  "creature": {
    "kind": "derived",
    "roots": "creat(创造)-ure(与...相关的事物)"
  },
  "credible": {
    "kind": "derived",
    "roots": "cred(相信)-ible(能够)"
  },
  "criminology": {
    "kind": "derived",
    "roots": "crimin(犯罪)-ology(…学)"
  },
  "critical": {
    "kind": "derived",
    "roots": "critic(批评)-al(形容词后缀)"
  },
  "criticism": {
    "kind": "derived",
    "roots": "critic(批评)-ism(主义)"
  },
  "criticize": {
    "kind": "derived",
    "roots": "critic(批评)-ize(使成为)"
  },
  "crossing": {
    "kind": "derived",
    "roots": "cross(交叉)-ing(行为)"
  },
  "crystallize": {
    "kind": "extended",
    "roots": "crystal(晶体)-lize(使...化)",
    "bridge": "晶体析出成形 → 变得清晰明确"
  },
  "cultivate": {
    "kind": "extended",
    "roots": "cult(耕种)-ivate(使成为)",
    "bridge": "耕种土地 → 培育作物 → 培养心性"
  },
  "cumulative": {
    "kind": "derived",
    "roots": "cumul(堆积)-ative(有...性质的)"
  },
  "cupboard": {
    "kind": "extended",
    "roots": "cup(杯子)-board(板)",
    "bridge": "放杯子的板→演变为储物柜橱"
  },
  "curiosity": {
    "kind": "extended",
    "roots": "cur(关心)-iosity(名词后缀)",
    "bridge": "对事物留心关切→想知道→好奇"
  },
  "curious": {
    "kind": "extended",
    "roots": "cur(关心)-ious(形容词后缀)",
    "bridge": "关心、在意 → 爱打听探究 → 好奇的"
  },
  "currency": {
    "kind": "extended",
    "roots": "curr(跑，流动)-ency(状态，性质)",
    "bridge": "钱在市场上流动→流通之钱→货币"
  },
  "current": {
    "kind": "extended",
    "roots": "cur(跑)-rent(形容词后缀)",
    "bridge": "正在跑的→当下流动的→当前的"
  },
  "customary": {
    "kind": "derived",
    "roots": "custom(习俗)-ary(与...有关的)"
  },
  "cynical": {
    "kind": "extended",
    "roots": "cynic(犬儒)-al(形容词后缀)",
    "bridge": "犬儒学派嘲讽世人→怀疑一切"
  },
  "database": {
    "kind": "derived",
    "roots": "data(数据)-base(基础)"
  },
  "daylight": {
    "kind": "derived",
    "roots": "day(白天)-light(光)"
  },
  "deadline": {
    "kind": "extended",
    "roots": "dead(死的)-line(线)",
    "bridge": "越界即死的界线 → 转指最后期限"
  },
  "deadly": {
    "kind": "derived",
    "roots": "dead(死的)-ly(具有…性质的)"
  },
  "deceive": {
    "kind": "extended",
    "roots": "de(离开)-ceive(拿)",
    "bridge": "暗中拿走真相→使人受蒙蔽"
  },
  "deception": {
    "kind": "extended",
    "roots": "de(向下)-cept(拿)-ion(行为或结果)",
    "bridge": "悄悄拿走 → 骗取他人 → 欺骗"
  },
  "decimal": {
    "kind": "derived",
    "roots": "decim(十分之一)-al(形容词后缀)"
  },
  "decisive": {
    "kind": "extended",
    "roots": "de(去除，向下)-cis(切)-ive(有…性质的)",
    "bridge": "一刀切下去→不再摇摆→果断决定"
  },
  "declaration": {
    "kind": "extended",
    "roots": "de(加强)-clar(清楚)-ation(行为或结果)",
    "bridge": "说清楚→公开表明→宣言"
  },
  "decline": {
    "kind": "derived",
    "roots": "de(向下)-cline(倾斜)"
  },
  "decorate": {
    "kind": "derived",
    "roots": "de(完全)-cor(装饰)-ate(使成为)"
  },
  "dedicate": {
    "kind": "extended",
    "roots": "de(向下，完全)-dic(说，宣称)-ate(使成为)",
    "bridge": "郑重宣称献出 → 献给，专用"
  },
  "deduce": {
    "kind": "extended",
    "roots": "de(向下)-duce(引导)",
    "bridge": "顺理引下来 → 推出结论"
  },
  "deduct": {
    "kind": "extended",
    "roots": "de(向下)-duct(引导)",
    "bridge": "把一部分向下引走 → 扣除"
  },
  "defendant": {
    "kind": "extended",
    "roots": "defend(防御)-ant(人)",
    "bridge": "在法律上防御自辩的一方 → 被告"
  },
  "deferential": {
    "kind": "derived",
    "roots": "defer(遵从)-ential(形容词后缀)"
  },
  "deficiency": {
    "kind": "extended",
    "roots": "de(向下)-fic(做)-iency(状态)",
    "bridge": "做得不足 → 没做到位 → 缺乏缺陷"
  },
  "define": {
    "kind": "extended",
    "roots": "de(向下，加强)-fine(界限)",
    "bridge": "划出界限 → 界定清楚 → 下定义"
  },
  "definite": {
    "kind": "derived",
    "roots": "de(向下)-fin(界限)-ite(形容词后缀)"
  },
  "definitely": {
    "kind": "derived",
    "roots": "definite(明确的)-ly(地)"
  },
  "degenerate": {
    "kind": "extended",
    "roots": "de(向下)-gener(产生)-ate(使成为)",
    "bridge": "偏离原本种类 → 品质往下走 → 蜕化堕落"
  },
  "degrade": {
    "kind": "derived",
    "roots": "de(向下)-grade(等级)"
  },
  "delegate": {
    "kind": "derived",
    "roots": "de(离开)-leg(派遣)-ate(人)"
  },
  "democracy": {
    "kind": "derived",
    "roots": "demo(人民)-cracy(统治)"
  },
  "democratic": {
    "kind": "derived",
    "roots": "demo(人民)-crat(统治)-ic(的)"
  },
  "demonstrate": {
    "kind": "extended",
    "roots": "de(完全)-monstrate(展示)",
    "bridge": "完全展示出来→演示→论证"
  },
  "denial": {
    "kind": "extended",
    "roots": "de(否定)-ni(说)-al(行为/状态)",
    "bridge": "否定地回应→不肯给→拒绝给予"
  },
  "denounce": {
    "kind": "extended",
    "roots": "de(向下，去除)-nounce(报告)",
    "bridge": "向下喊出→公开揭发指责"
  },
  "density": {
    "kind": "derived",
    "roots": "dens(密集)-ity(名词后缀)"
  },
  "dental": {
    "kind": "derived",
    "roots": "dent(牙齿)-al(属于…的)"
  },
  "dentist": {
    "kind": "derived",
    "roots": "dent(牙齿)-ist(…的人)"
  },
  "depart": {
    "kind": "derived",
    "roots": "de(离开)-part(部分)"
  },
  "departure": {
    "kind": "extended",
    "roots": "de(离开)-part(部分)-ure(名词后缀)",
    "bridge": "从分开处离去→启程出发"
  },
  "depict": {
    "kind": "derived",
    "roots": "de(向下)-pict(描绘)"
  },
  "deport": {
    "kind": "derived",
    "roots": "de(离开)-port(携带)"
  },
  "deposit": {
    "kind": "derived",
    "roots": "de(向下)-posit(放置)"
  },
  "depress": {
    "kind": "extended",
    "roots": "de(向下)-press(压)",
    "bridge": "向下压→情绪被压低→沮丧"
  },
  "depression": {
    "kind": "extended",
    "roots": "de(向下)-press(压)-ion(名词后缀)",
    "bridge": "向下压→心情被压低→压抑消沉"
  },
  "deprive": {
    "kind": "derived",
    "roots": "de(去除)-prive(剥夺)"
  },
  "descend": {
    "kind": "derived",
    "roots": "de(向下)-scend(爬)"
  },
  "descendant": {
    "kind": "derived",
    "roots": "descend(下降)-ant(人)"
  },
  "descent": {
    "kind": "derived",
    "roots": "de(向下)-scent(爬)"
  },
  "describe": {
    "kind": "extended",
    "roots": "de(向下、加强)-scribe(写)",
    "bridge": "写下来刻画细节 → 描述形容"
  },
  "design": {
    "kind": "extended",
    "roots": "de(向下)-sign(标记)",
    "bridge": "先落下标记再动手做 → 设计、构想"
  },
  "designate": {
    "kind": "extended",
    "roots": "de(向下)-sign(标记)-ate(动词后缀)",
    "bridge": "向下做标记→圈定某人→指派"
  },
  "desirable": {
    "kind": "opaque",
    "roots": "desir(渴望)-able(能够...的)",
    "bridge": "词干渴望系截取，非真词源，直接记“值得向往的”"
  },
  "desperate": {
    "kind": "derived",
    "roots": "de(去掉)-sper(希望)-ate(形容词后缀)"
  },
  "destination": {
    "kind": "opaque",
    "roots": "de(离开)-stin(站立)-ation(行为、结果)",
    "bridge": "词义已从「固定下来」引申到「终点」，别硬推，直接记"
  },
  "destruction": {
    "kind": "derived",
    "roots": "de(去除)-struct(建造)-ion(行为、状态)"
  },
  "destructive": {
    "kind": "derived",
    "roots": "de(去除)-struct(建造)-ive(有…性质的)"
  },
  "detach": {
    "kind": "derived",
    "roots": "de(去掉)-tach(系)"
  },
  "detail": {
    "kind": "extended",
    "roots": "de(向下)-tail(切割)",
    "bridge": "逐一切开细看→小节、细节"
  },
  "detain": {
    "kind": "derived",
    "roots": "de(向下，离开)-tain(拿住)"
  },
  "detection": {
    "kind": "derived",
    "roots": "detect(探测)-ion(名词后缀)"
  },
  "detective": {
    "kind": "derived",
    "roots": "detect(侦查)-ive(名词后缀)"
  },
  "deteriorate": {
    "kind": "extended",
    "roots": "de(向下)-terior(更差)-ate(使成为)",
    "bridge": "变到更差 → 一步步下滑 → 恶化"
  },
  "determination": {
    "kind": "derived",
    "roots": "determin(确定)-ation(行为或结果)"
  },
  "determine": {
    "kind": "extended",
    "roots": "de(向下)-termine(界限)",
    "bridge": "划下界限→定死下来→下决心决定"
  },
  "developmental": {
    "kind": "derived",
    "roots": "develop(发展)-ment(行为)-al(的)"
  },
  "diagnose": {
    "kind": "extended",
    "roots": "dia(通过)-gnose(知道)",
    "bridge": "透过症状得知病情所在→诊断"
  },
  "diagram": {
    "kind": "derived",
    "roots": "dia(穿过)-gram(写、图)"
  },
  "diameter": {
    "kind": "extended",
    "roots": "dia(穿过)-meter(测量)",
    "bridge": "穿过圆心量一次→量得的直径"
  },
  "dictate": {
    "kind": "derived",
    "roots": "dict(说)-ate(动词后缀)"
  },
  "dictation": {
    "kind": "derived",
    "roots": "dict(说)-ation(行为、状态)"
  },
  "differentiate": {
    "kind": "derived",
    "roots": "different(不同的)-iate(使成为)"
  },
  "differentiation": {
    "kind": "derived",
    "roots": "different(不同的)-iation(名词后缀)"
  },
  "diffuse": {
    "kind": "derived",
    "roots": "dif(分开)-fuse(流)"
  },
  "digest": {
    "kind": "extended",
    "roots": "di(分开)-gest(携带)",
    "bridge": "分开搬运送入 → 分解吸收 → 消化"
  },
  "digital": {
    "kind": "extended",
    "roots": "digit(数字)-al(...的)",
    "bridge": "本义手指，掰指计数 → 数字的"
  },
  "dignity": {
    "kind": "derived",
    "roots": "dign(尊严)-ity(性质)"
  },
  "dilemma": {
    "kind": "extended",
    "roots": "di(二)-lemma(命题)",
    "bridge": "两个命题摆在面前→两难困境"
  },
  "diplomatic": {
    "kind": "extended",
    "roots": "diplomat(外交官)-ic(形容词后缀)",
    "bridge": "外交官处世→讲究方式→圆融有手腕"
  },
  "directly": {
    "kind": "derived",
    "roots": "direct(直接的)-ly(以...方式)"
  },
  "directory": {
    "kind": "extended",
    "roots": "direct(指引)-ory(场所)",
    "bridge": "指引方向的册子 → 可查寻的信息集 → 名录"
  },
  "disable": {
    "kind": "derived",
    "roots": "dis(否定)-able(能够)"
  },
  "disappear": {
    "kind": "derived",
    "roots": "dis(否定)-appear(出现)"
  },
  "disapproval": {
    "kind": "derived",
    "roots": "dis(否定)-approval(赞成)"
  },
  "discharge": {
    "kind": "extended",
    "roots": "dis(否定)-charge(装载)",
    "bridge": "解除装载往外放出→排出释放"
  },
  "disclose": {
    "kind": "extended",
    "roots": "dis(否定)-close(关闭)",
    "bridge": "解开关闭→打开→透露"
  },
  "discount": {
    "kind": "extended",
    "roots": "dis(否定、除去)-count(计算)",
    "bridge": "从计算中减去一部分 → 折扣 → 不当真、低估"
  },
  "discourage": {
    "kind": "derived",
    "roots": "dis(否定)-courage(勇气)"
  },
  "discrete": {
    "kind": "derived",
    "roots": "dis(分开)-crete(分离)"
  },
  "discriminate": {
    "kind": "extended",
    "roots": "dis(分开)-crimin(区分)-ate(使)",
    "bridge": "分清差别 → 区分对待 → 歧视"
  },
  "discrimination": {
    "kind": "extended",
    "roots": "dis(分开)-crimin(区分)-ation(行为或结果)",
    "bridge": "区分开来→区别对待→歧视"
  },
  "disease": {
    "kind": "extended",
    "roots": "dis(否定)-ease(舒适)",
    "bridge": "不舒适 → 身体不适 → 疾病"
  },
  "disintegration": {
    "kind": "derived",
    "roots": "dis(否定)-integration(整合)"
  },
  "dismantle": {
    "kind": "extended",
    "roots": "dis(相反)-mantle(覆盖)",
    "bridge": "脱去覆盖之物→拆开"
  },
  "dismiss": {
    "kind": "derived",
    "roots": "dis(否定)-miss(发送)"
  },
  "disorder": {
    "kind": "derived",
    "roots": "dis(否定)-order(顺序)"
  },
  "disperse": {
    "kind": "derived",
    "roots": "dis(分开，散开)-perse(散开)"
  },
  "displace": {
    "kind": "derived",
    "roots": "dis(离开)-place(放置)"
  },
  "disposal": {
    "kind": "extended",
    "roots": "dis(否定)-pos(放置)-al(行为或结果)",
    "bridge": "分开安置各物 → 处理、布置"
  },
  "dispose": {
    "kind": "extended",
    "roots": "dis(分开)-pose(放置)",
    "bridge": "分开逐一放置→安排妥当→处理掉"
  },
  "disposition": {
    "kind": "extended",
    "roots": "dis(否定)-position(位置，安排)",
    "bridge": "处置安排 → 天生安排好的方式 → 性情"
  },
  "disregard": {
    "kind": "derived",
    "roots": "dis(不)-regard(注意)"
  },
  "disrupt": {
    "kind": "derived",
    "roots": "dis(分开)-rupt(打破)"
  },
  "distinct": {
    "kind": "extended",
    "roots": "dis(否定)-tinct(刺，区分)",
    "bridge": "用刺标记区分开→彼此不同→明显"
  },
  "distinction": {
    "kind": "derived",
    "roots": "dis(分开)-tinct(区分)-ion(名词后缀)"
  },
  "distort": {
    "kind": "extended",
    "roots": "dis(分离)-tort(扭曲)",
    "bridge": "扭离原状→变形失真→歪曲"
  },
  "distract": {
    "kind": "derived",
    "roots": "dis(分离)-tract(拉)"
  },
  "distraction": {
    "kind": "extended",
    "roots": "dis(否定)-tract(拉)-ion(行为或状态)",
    "bridge": "把注意力拉开→分心走神"
  },
  "distress": {
    "kind": "extended",
    "roots": "dis(否定)-tress(拉紧)",
    "bridge": "被死死拉紧→内心紧绷痛苦"
  },
  "distribute": {
    "kind": "derived",
    "roots": "dis(分开)-tribute(分配)"
  },
  "distribution": {
    "kind": "derived",
    "roots": "dis(分开)-tribut(分配)-ion(名词后缀)"
  },
  "disturb": {
    "kind": "derived",
    "roots": "dis(否定)-turb(扰乱)"
  },
  "disturbance": {
    "kind": "derived",
    "roots": "dis(否定)-turb(扰乱)-ance(名词后缀)"
  },
  "diverse": {
    "kind": "extended",
    "roots": "di(分开)-verse(转)",
    "bridge": "向不同方向转开→彼此不一样"
  },
  "diversion": {
    "kind": "extended",
    "roots": "di(分开)-vers(转)-ion(行为/状态)",
    "bridge": "转开注意力 → 解闷的消遣"
  },
  "divert": {
    "kind": "extended",
    "roots": "di(分开)-vert(转)",
    "bridge": "转开引开 → 让方向、注意力偏离原处"
  },
  "divide": {
    "kind": "derived",
    "roots": "di(分开)-vide(分)"
  },
  "division": {
    "kind": "derived",
    "roots": "di(分开)-vis(分)-ion(行为、结果)"
  },
  "doctoral": {
    "kind": "derived",
    "roots": "doctor(博士)-al(…的)"
  },
  "domestic": {
    "kind": "derived",
    "roots": "dom(家)-estic(与...有关的)"
  },
  "dominant": {
    "kind": "derived",
    "roots": "domin(统治)-ant(形容词后缀)"
  },
  "dominate": {
    "kind": "derived",
    "roots": "domin(统治)-ate(使成为)"
  },
  "donate": {
    "kind": "derived",
    "roots": "don(给予)-ate(动词后缀)"
  },
  "donation": {
    "kind": "derived",
    "roots": "don(给予)-ation(行为或结果)"
  },
  "dormitory": {
    "kind": "derived",
    "roots": "dorm(睡眠)-itory(地点后缀)"
  },
  "doubtful": {
    "kind": "derived",
    "roots": "doubt(怀疑)-ful(充满的)"
  },
  "doubtless": {
    "kind": "derived",
    "roots": "doubt(怀疑)-less(无)"
  },
  "downward": {
    "kind": "derived",
    "roots": "down(向下)-ward(向...方向)"
  },
  "drainage": {
    "kind": "derived",
    "roots": "drain(排水)-age(行为或结果)"
  },
  "drawback": {
    "kind": "extended",
    "roots": "draw(拉)-back(向后)",
    "bridge": "向后拉的力 → 阻碍 → 缺点"
  },
  "drawer": {
    "kind": "extended",
    "roots": "draw(拉)-er(表示物)",
    "bridge": "能拉出来的物件→抽屉"
  },
  "dreadful": {
    "kind": "derived",
    "roots": "dread(恐惧)-ful(充满…的)"
  },
  "dubious": {
    "kind": "derived",
    "roots": "dub(怀疑)-ious(形容词后缀)"
  },
  "duplicate": {
    "kind": "extended",
    "roots": "du(二)-plic(折叠)-ate(动词后缀)",
    "bridge": "折叠成两份→两份一模一样→复制"
  },
  "durable": {
    "kind": "derived",
    "roots": "dur(持续)-able(能…的)"
  },
  "duration": {
    "kind": "derived",
    "roots": "dur(持续)-ation(名词后缀)"
  },
  "earthquake": {
    "kind": "derived",
    "roots": "earth(地球)-quake(震动)"
  },
  "eccentric": {
    "kind": "extended",
    "roots": "ec(向外)-centr(中心)-ic(的)",
    "bridge": "偏离中心 → 脱离常轨 → 古怪的"
  },
  "economic": {
    "kind": "derived",
    "roots": "econom(经济)-ic(形容词后缀)"
  },
  "economical": {
    "kind": "extended",
    "roots": "econom(经济)-ical(与...有关的)",
    "bridge": "合乎经济→省钱→节约的"
  },
  "edible": {
    "kind": "derived",
    "roots": "ed(吃)-ible(可…的)"
  },
  "edition": {
    "kind": "derived",
    "roots": "edit(编辑)-ion(行为结果)"
  },
  "editor": {
    "kind": "derived",
    "roots": "edit(编辑)-or(做...的人)"
  },
  "editorial": {
    "kind": "extended",
    "roots": "editor(编辑)-ial(形容词后缀)",
    "bridge": "编辑撰写→代表报社立场→社论"
  },
  "educational": {
    "kind": "derived",
    "roots": "education(教育)-al(形容词后缀)"
  },
  "effective": {
    "kind": "derived",
    "roots": "effect(效果)-ive(有…性质的)"
  },
  "efficiency": {
    "kind": "extended",
    "roots": "ef(出)-fici(做)-ency(名词后缀)",
    "bridge": "做出成效→出活快且省力→效率"
  },
  "efficient": {
    "kind": "extended",
    "roots": "ef(向外)-fic(做)-ient(具有...性质的)",
    "bridge": "做得出成效→高效能干"
  },
  "elderly": {
    "kind": "derived",
    "roots": "elder(年长的)-ly(具有...性质的)"
  },
  "election": {
    "kind": "derived",
    "roots": "elect(选举)-ion(行为结果)"
  },
  "elective": {
    "kind": "derived",
    "roots": "elect(选举)-ive(形容词后缀)"
  },
  "electric": {
    "kind": "derived",
    "roots": "electr(电)-ic(形容词后缀)"
  },
  "electrical": {
    "kind": "derived",
    "roots": "electr(电)-ical(与…有关的)"
  },
  "electrician": {
    "kind": "derived",
    "roots": "electric(电的)-ian(人)"
  },
  "electricity": {
    "kind": "derived",
    "roots": "electric(电的)-ity(性质)"
  },
  "electrify": {
    "kind": "derived",
    "roots": "electr(电)-ify(使)"
  },
  "electron": {
    "kind": "derived",
    "roots": "electr(电)-on(表示粒子)"
  },
  "electronic": {
    "kind": "derived",
    "roots": "electron(电子)-ic(...的)"
  },
  "elementary": {
    "kind": "derived",
    "roots": "element(元素；基础)-ary(属于…的)"
  },
  "elevator": {
    "kind": "derived",
    "roots": "elev(升高)-ator(做…的物)"
  },
  "elsewhere": {
    "kind": "derived",
    "roots": "else(其他)-where(哪里)"
  },
  "embark": {
    "kind": "extended",
    "roots": "em(进入)-bark(船)",
    "bridge": "登上船出发 → 引申为着手开始"
  },
  "embed": {
    "kind": "extended",
    "roots": "em(进入)-bed(床)",
    "bridge": "放进床里固定住 → 深深嵌入"
  },
  "embody": {
    "kind": "extended",
    "roots": "em(使成为)-body(身体，实体)",
    "bridge": "使拥有实体 → 抽象观念获得形体 → 体现"
  },
  "embrace": {
    "kind": "derived",
    "roots": "em(进入)-brace(手臂)"
  },
  "emotional": {
    "kind": "derived",
    "roots": "emotion(情感)-al(…的)"
  },
  "emperor": {
    "kind": "extended",
    "roots": "emper(统治)-or(人)",
    "bridge": "发号施令的统治者→皇帝"
  },
  "empirical": {
    "kind": "derived",
    "roots": "empir(经验)-ical(与...有关)"
  },
  "employee": {
    "kind": "derived",
    "roots": "employ(雇佣)-ee(被…的人)"
  },
  "employer": {
    "kind": "derived",
    "roots": "employ(雇佣)-er(做…的人)"
  },
  "employment": {
    "kind": "derived",
    "roots": "employ(雇用)-ment(名词后缀)"
  },
  "empower": {
    "kind": "derived",
    "roots": "em(使)-power(权力)"
  },
  "enable": {
    "kind": "derived",
    "roots": "en(使)-able(能够)"
  },
  "enclose": {
    "kind": "derived",
    "roots": "en(使…)-close(关闭)"
  },
  "encounter": {
    "kind": "derived",
    "roots": "en(使)-counter(相对)"
  },
  "encourage": {
    "kind": "derived",
    "roots": "en(使)-courage(勇气)"
  },
  "ending": {
    "kind": "derived",
    "roots": "end(结束)-ing(名词后缀)"
  },
  "endless": {
    "kind": "derived",
    "roots": "end(结束)-less(无)"
  },
  "endow": {
    "kind": "derived",
    "roots": "en(使)-dow(给予)"
  },
  "endurance": {
    "kind": "derived",
    "roots": "en(使)-dur(持续)-ance(行为/状态)"
  },
  "endure": {
    "kind": "extended",
    "roots": "en(使)-dure(持续)",
    "bridge": "硬撑着持续下去→熬住、忍受"
  },
  "energetic": {
    "kind": "extended",
    "roots": "en(使)-erg(工作)-etic(有…性质的)",
    "bridge": "能使上劲工作→干劲十足→精力充沛的"
  },
  "enforce": {
    "kind": "derived",
    "roots": "en(使)-force(力量)"
  },
  "engagement": {
    "kind": "extended",
    "roots": "engage(订婚)-ment(名词后缀)",
    "bridge": "先互相约定→定下婚约或约会"
  },
  "engineering": {
    "kind": "derived",
    "roots": "engineer(工程师)-ing(名词后缀)"
  },
  "enlarge": {
    "kind": "derived",
    "roots": "en(使成为)-large(大的)"
  },
  "enlighten": {
    "kind": "extended",
    "roots": "en(使)-light(光)-en(使)",
    "bridge": "使有光→点亮心智→启发开导"
  },
  "enquire": {
    "kind": "derived",
    "roots": "en(使)-quire(询问)"
  },
  "enquiry": {
    "kind": "derived",
    "roots": "en(使)-quiry(询问)"
  },
  "enrich": {
    "kind": "derived",
    "roots": "en(使…)-rich(富裕的)"
  },
  "enroll": {
    "kind": "extended",
    "roots": "en(使)-roll(卷，名单)",
    "bridge": "把名字卷入名册 → 登记注册"
  },
  "ensue": {
    "kind": "extended",
    "roots": "en(使)-sue(跟随)",
    "bridge": "跟随其后→随后发生→接踵而来"
  },
  "ensure": {
    "kind": "derived",
    "roots": "en(使)-sure(确定)"
  },
  "entertainment": {
    "kind": "derived",
    "roots": "entertain(娱乐)-ment(行为，结果)"
  },
  "enthusiastic": {
    "kind": "derived",
    "roots": "enthusi(热情)-astic(具有...性质)"
  },
  "entitle": {
    "kind": "derived",
    "roots": "en(使)-title(标题、权利)"
  },
  "entity": {
    "kind": "opaque",
    "roots": "ent(存在)-ity(性质)",
    "bridge": "助记拆解，非真词源，直接记“实体”"
  },
  "environment": {
    "kind": "extended",
    "roots": "en(使)-viron(环绕)-ment(行为或结果)",
    "bridge": "环绕在周围之物 → 环境"
  },
  "envisage": {
    "kind": "derived",
    "roots": "en(使)-vis(看)-age(行为或状态)"
  },
  "epidemic": {
    "kind": "extended",
    "roots": "epi(在...之上)-demic(人民)",
    "bridge": "落在民众身上→四处传播→流行病"
  },
  "equality": {
    "kind": "derived",
    "roots": "equal(相等)-ity(性质)"
  },
  "equation": {
    "kind": "derived",
    "roots": "equat(相等)-ion(名词后缀)"
  },
  "equator": {
    "kind": "extended",
    "roots": "equa(相等)-tor(做…的人或物)",
    "bridge": "使昼夜南北均分之物 → 平分地球的线 → 赤道"
  },
  "equivalent": {
    "kind": "derived",
    "roots": "equi(相等)-val(价值)-ent(形容词或名词后缀)"
  },
  "establishment": {
    "kind": "derived",
    "roots": "establish(建立)-ment(名词后缀)"
  },
  "evidently": {
    "kind": "derived",
    "roots": "evident(明显的)-ly(以…方式)"
  },
  "exaggeration": {
    "kind": "extended",
    "roots": "ex(向外，超出)-agger(堆积)-ation(行为或结果)",
    "bridge": "不断往上堆积→越堆越高→夸大"
  },
  "exceedingly": {
    "kind": "extended",
    "roots": "exceed(超过)-ing(正在)-ly(地)",
    "bridge": "超出寻常限度 → 极其，非常"
  },
  "exception": {
    "kind": "derived",
    "roots": "ex(出)-cept(拿)-ion(名词后缀)"
  },
  "exceptional": {
    "kind": "extended",
    "roots": "except(除外)-ion(行为)-al(的)",
    "bridge": "被排除在外 → 不同寻常 → 格外杰出"
  },
  "excess": {
    "kind": "derived",
    "roots": "ex(超出)-cess(走)"
  },
  "excessive": {
    "kind": "extended",
    "roots": "ex(超出)-cess(走)-ive(有...性质的)",
    "bridge": "走出限度 → 超过应有程度 → 过多的"
  },
  "exchange": {
    "kind": "extended",
    "roots": "ex(向外)-change(改变)",
    "bridge": "各自向外交出 → 彼此互换"
  },
  "excitement": {
    "kind": "derived",
    "roots": "excite(使兴奋)-ment(行为或结果)"
  },
  "exclaim": {
    "kind": "derived",
    "roots": "ex(向外)-claim(喊叫)"
  },
  "exclude": {
    "kind": "derived",
    "roots": "ex(向外)-clude(关闭)"
  },
  "exclusive": {
    "kind": "extended",
    "roots": "ex(向外)-clus(关闭)-ive(形容词后缀)",
    "bridge": "关在门外不让人进 → 排他 → 独有"
  },
  "excursion": {
    "kind": "extended",
    "roots": "ex(向外)-curs(跑)-ion(行为/结果)",
    "bridge": "向外跑一程 → 出去游玩 → 远足短途旅行"
  },
  "exemplary": {
    "kind": "extended",
    "roots": "exempl(例子)-ary(形容词后缀)",
    "bridge": "作为例子被举出 → 堪称楷模 → 典范的"
  },
  "exemplify": {
    "kind": "extended",
    "roots": "ex(向外)-empl(例子)-ify(使成为)",
    "bridge": "拿出例子使成为范例 → 例示"
  },
  "exempt": {
    "kind": "extended",
    "roots": "ex(出)-empt(拿)",
    "bridge": "被拿出来移除 → 被免除"
  },
  "exhibit": {
    "kind": "extended",
    "roots": "ex(向外)-hibit(持有)",
    "bridge": "把持有的东西拿出来示人→展览"
  },
  "existence": {
    "kind": "derived",
    "roots": "exist(存在)-ence(状态)"
  },
  "expand": {
    "kind": "derived",
    "roots": "ex(向外)-pand(扩展)"
  },
  "expansion": {
    "kind": "derived",
    "roots": "ex(向外)-pans(扩展)-ion(行为/结果)"
  },
  "expectancy": {
    "kind": "derived",
    "roots": "expect(期待)-ancy(状态)"
  },
  "expectation": {
    "kind": "derived",
    "roots": "expect(期待)-ation(名词后缀)"
  },
  "expedition": {
    "kind": "extended",
    "roots": "ex(向外)-ped(脚)-ition(行为或过程)",
    "bridge": "脚向外走 → 远行 → 远征"
  },
  "expel": {
    "kind": "derived",
    "roots": "ex(向外)-pel(推，驱)"
  },
  "expend": {
    "kind": "derived",
    "roots": "ex(向外)-pend(支付)"
  },
  "expenditure": {
    "kind": "derived",
    "roots": "ex(出)-pend(支付)-iture(行为)"
  },
  "expense": {
    "kind": "derived",
    "roots": "ex(向外)-pense(支付)"
  },
  "experimental": {
    "kind": "derived",
    "roots": "experiment(实验)-al(形容词后缀)"
  },
  "expertise": {
    "kind": "extended",
    "roots": "ex(出)-pert(尝试)-ise(名词后缀)",
    "bridge": "历尽尝试而练出→专长"
  },
  "expire": {
    "kind": "extended",
    "roots": "ex(出)-pire(呼吸)",
    "bridge": "呼出最后一口气→终止→期满"
  },
  "explicit": {
    "kind": "extended",
    "roots": "ex(向外)-plic(折叠)-it(形容词后缀)",
    "bridge": "把折叠的摊开→摊开来讲→明确的"
  },
  "explosion": {
    "kind": "derived",
    "roots": "ex(向外)-plos(爆炸)-ion(行为/状态)"
  },
  "explosive": {
    "kind": "derived",
    "roots": "explos(爆炸)-ive(有...性质的)"
  },
  "export": {
    "kind": "derived",
    "roots": "ex(向外)-port(携带)"
  },
  "expose": {
    "kind": "derived",
    "roots": "ex(向外)-pose(放置)"
  },
  "exposition": {
    "kind": "extended",
    "roots": "ex(向外)-posit(放置)-ion(行为、结果)",
    "bridge": "摆到外面来 → 把内容摊开讲解、陈列展示"
  },
  "expression": {
    "kind": "derived",
    "roots": "express(表达)-ion(行为、状态)"
  },
  "exquisite": {
    "kind": "extended",
    "roots": "ex(向外)-quis(寻求)-ite(形容词后缀)",
    "bridge": "反复向外挑选 → 精挑细选出的 → 精美的"
  },
  "extend": {
    "kind": "derived",
    "roots": "ex(向外)-tend(伸展)"
  },
  "extension": {
    "kind": "derived",
    "roots": "extens(伸展)-ion(行为/结果)"
  },
  "extensive": {
    "kind": "derived",
    "roots": "ex(向外)-tens(伸展)-ive(有...性质的)"
  },
  "exterior": {
    "kind": "derived",
    "roots": "exter(外部)-ior(比较级后缀)"
  },
  "external": {
    "kind": "derived",
    "roots": "extern(外部)-al(的)"
  },
  "extract": {
    "kind": "derived",
    "roots": "ex(向外)-tract(拉)"
  },
  "extraordinary": {
    "kind": "derived",
    "roots": "extra(超出)-ordinary(普通的)"
  },
  "eyesight": {
    "kind": "derived",
    "roots": "eye(眼睛)-sight(视力)"
  },
  "fabricate": {
    "kind": "extended",
    "roots": "fabric(构造)-ate(使)",
    "bridge": "作坊里手工打造 → 编造捏造"
  },
  "facilitate": {
    "kind": "derived",
    "roots": "facil(容易)-itate(使成为)"
  },
  "facility": {
    "kind": "extended",
    "roots": "fac(做)-ility(能力或场所)",
    "bridge": "做事顺手→容易→便利设施"
  },
  "failure": {
    "kind": "derived",
    "roots": "fail(失败)-ure(行为、结果)"
  },
  "fairly": {
    "kind": "extended",
    "roots": "fair(公平的)-ly(副词后缀)",
    "bridge": "公正不偏→程度适中→还算相当"
  },
  "faithful": {
    "kind": "derived",
    "roots": "faith(信任，信念)-ful(充满…的)"
  },
  "falsehood": {
    "kind": "derived",
    "roots": "false(假的)-hood(状态)"
  },
  "farewell": {
    "kind": "extended",
    "roots": "fare(旅行)-well(好)",
    "bridge": "原为祝旅途平安 → 引申为告别"
  },
  "fascinate": {
    "kind": "opaque",
    "roots": "fascin(迷住)-ate(动词后缀)",
    "bridge": "词义已变，非真词源，别硬推，直接记迷住"
  },
  "fascinating": {
    "kind": "extended",
    "roots": "fascin(迷人)-ating(令人...的)",
    "bridge": "施咒使人迷住 → 强烈吸引 → 迷人的"
  },
  "fashionable": {
    "kind": "derived",
    "roots": "fashion(时尚)-able(可...的)"
  },
  "fasten": {
    "kind": "derived",
    "roots": "fast(牢固的)-en(使成为)"
  },
  "fatal": {
    "kind": "extended",
    "roots": "fat(命运)-al(与...有关的)",
    "bridge": "命中注定之祸→难逃一死→致命的"
  },
  "favourable": {
    "kind": "derived",
    "roots": "favour(喜爱)-able(可...的)"
  },
  "favourite": {
    "kind": "derived",
    "roots": "favour(喜爱)-ite(最…的)"
  },
  "fearful": {
    "kind": "derived",
    "roots": "fear(害怕)-ful(充满的)"
  },
  "federation": {
    "kind": "derived",
    "roots": "feder(联盟)-ation(名词后缀)"
  },
  "feedback": {
    "kind": "extended",
    "roots": "feed(喂，反馈)-back(回，向后)",
    "bridge": "喂回去→信息返回原处→反馈"
  },
  "fellowship": {
    "kind": "derived",
    "roots": "fellow(伙伴)-ship(关系)"
  },
  "feminine": {
    "kind": "derived",
    "roots": "femin(女性)-ine(形容词后缀)"
  },
  "femininity": {
    "kind": "derived",
    "roots": "femin(女性)-inity(名词后缀)"
  },
  "fertile": {
    "kind": "derived",
    "roots": "fert(生育，肥沃)-ile(形容词后缀)"
  },
  "fertilizer": {
    "kind": "derived",
    "roots": "fertil(肥沃的)-iz(使成为)-er(物)"
  },
  "finally": {
    "kind": "derived",
    "roots": "final(最后的)-ly(副词后缀)"
  },
  "finding": {
    "kind": "derived",
    "roots": "find(发现)-ing(名词后缀)"
  },
  "finite": {
    "kind": "derived",
    "roots": "fin(界限)-ite(形容词后缀)"
  },
  "fireman": {
    "kind": "derived",
    "roots": "fire(火)-man(人)"
  },
  "fisherman": {
    "kind": "derived",
    "roots": "fish(鱼)-er(人)-man(男人)"
  },
  "fixture": {
    "kind": "derived",
    "roots": "fixt(固定)-ure(状态)"
  },
  "flexibility": {
    "kind": "derived",
    "roots": "flex(弯曲)-ibility(可…性)"
  },
  "flexible": {
    "kind": "derived",
    "roots": "flex(弯曲)-ible(可…的)"
  },
  "fluent": {
    "kind": "derived",
    "roots": "flu(流)-ent(形容词后缀)"
  },
  "fluid": {
    "kind": "derived",
    "roots": "flu(流动)-id(形容词或名词后缀)"
  },
  "fluorescent": {
    "kind": "derived",
    "roots": "fluor(荧光)-escent(形容词后缀)"
  },
  "following": {
    "kind": "derived",
    "roots": "follow(跟随)-ing(形容词后缀)"
  },
  "footstep": {
    "kind": "derived",
    "roots": "foot(脚)-step(步)"
  },
  "forecast": {
    "kind": "extended",
    "roots": "fore(前)-cast(投掷)",
    "bridge": "预先掷出考量 → 提前推知结果"
  },
  "forehead": {
    "kind": "derived",
    "roots": "fore(前部)-head(头)"
  },
  "foremost": {
    "kind": "extended",
    "roots": "fore(前面)-most(最)",
    "bridge": "排在最前 → 名列前茅 → 最重要的"
  },
  "foresee": {
    "kind": "derived",
    "roots": "fore(预先)-see(看见)"
  },
  "formal": {
    "kind": "derived",
    "roots": "form(形式)-al(形容词后缀)"
  },
  "formation": {
    "kind": "derived",
    "roots": "form(形状)-ation(行为或结果)"
  },
  "forthcoming": {
    "kind": "derived",
    "roots": "forth(向前)-coming(即将到来的)"
  },
  "fortunately": {
    "kind": "derived",
    "roots": "fortunate(幸运的)-ly(以...方式)"
  },
  "foundation": {
    "kind": "extended",
    "roots": "found(基础)-ation(行为/结果)",
    "bridge": "奠立地基 → 由此立起的根基 → 基础"
  },
  "fourfold": {
    "kind": "derived",
    "roots": "four(四)-fold(倍)"
  },
  "fracture": {
    "kind": "derived",
    "roots": "fract(打破)-ure(行为或结果)"
  },
  "fragile": {
    "kind": "derived",
    "roots": "frag(破碎)-ile(易...的)"
  },
  "fragment": {
    "kind": "derived",
    "roots": "frag(打破)-ment(名词后缀)"
  },
  "framework": {
    "kind": "derived",
    "roots": "frame(框架)-work(工作)"
  },
  "frequency": {
    "kind": "derived",
    "roots": "frequ(频繁)-ency(状态)"
  },
  "friction": {
    "kind": "extended",
    "roots": "frict(摩擦)-ion(名词后缀)",
    "bridge": "物理摩擦 → 引申为人际不和、抵触"
  },
  "fruitful": {
    "kind": "derived",
    "roots": "fruit(果实)-ful(充满)"
  },
  "frustration": {
    "kind": "opaque",
    "roots": "frustrat(挫败)-ion(行为/状态)",
    "bridge": "词根非现代构词，直接记「挫败」即可"
  },
  "function": {
    "kind": "derived",
    "roots": "funct(执行)-ion(行为)"
  },
  "furthermore": {
    "kind": "derived",
    "roots": "further(更远的)-more(更多的)"
  },
  "fusion": {
    "kind": "extended",
    "roots": "fus(流)-ion(名词后缀)",
    "bridge": "多股流到一起 → 融为一体 → 熔合"
  },
  "gardener": {
    "kind": "derived",
    "roots": "garden(花园)-er(人)"
  },
  "generalize": {
    "kind": "derived",
    "roots": "general(一般的)-ize(使…化)"
  },
  "generally": {
    "kind": "derived",
    "roots": "general(一般的)-ly(以…方式)"
  },
  "generator": {
    "kind": "derived",
    "roots": "gener(产生)-ator(做...的人或物)"
  },
  "generous": {
    "kind": "extended",
    "roots": "gener(产生)-ous(有…性质的)",
    "bridge": "出身高贵者应大方 → 慷慨、宽厚"
  },
  "genetic": {
    "kind": "derived",
    "roots": "gene(基因)-tic(形容词后缀)"
  },
  "geology": {
    "kind": "derived",
    "roots": "geo(地球)-logy(学科)"
  },
  "geometry": {
    "kind": "extended",
    "roots": "geo(地球)-metry(测量)",
    "bridge": "古时丈量土地 → 演变成几何学"
  },
  "gigantic": {
    "kind": "derived",
    "roots": "gigant(巨大)-ic(...的)"
  },
  "global": {
    "kind": "derived",
    "roots": "glob(球)-al(具有…性质的)"
  },
  "goodness": {
    "kind": "derived",
    "roots": "good(好)-ness(名词后缀)"
  },
  "governor": {
    "kind": "derived",
    "roots": "govern(统治)-or(人)"
  },
  "graceful": {
    "kind": "derived",
    "roots": "grace(优雅)-ful(充满…的)"
  },
  "graphic": {
    "kind": "derived",
    "roots": "graph(写，画，图)-ic(具有…性质的)"
  },
  "gratitude": {
    "kind": "derived",
    "roots": "grat(感激)-itude(状态)"
  },
  "greenhouse": {
    "kind": "derived",
    "roots": "green(绿色的)-house(房子)"
  },
  "growth": {
    "kind": "derived",
    "roots": "grow(生长)-th(名词后缀)"
  },
  "guardian": {
    "kind": "derived",
    "roots": "guard(守卫)-ian(人)"
  },
  "guideline": {
    "kind": "derived",
    "roots": "guide(指导)-line(线)"
  },
  "halfway": {
    "kind": "derived",
    "roots": "half(一半)-way(路)"
  },
  "handbag": {
    "kind": "derived",
    "roots": "hand(手)-bag(包)"
  },
  "handbook": {
    "kind": "derived",
    "roots": "hand(手)-book(书)"
  },
  "handful": {
    "kind": "extended",
    "roots": "hand(手)-ful(充满的)",
    "bridge": "一手能握满→一捧的量→少数"
  },
  "handle": {
    "kind": "extended",
    "roots": "hand(手)-le(小)",
    "bridge": "手上握的东西→用工具操作→处理"
  },
  "handwriting": {
    "kind": "derived",
    "roots": "hand(手)-writing(书写)"
  },
  "harden": {
    "kind": "derived",
    "roots": "hard(硬的)-en(使成为)"
  },
  "hardship": {
    "kind": "derived",
    "roots": "hard(困难)-ship(状态)"
  },
  "hardware": {
    "kind": "derived",
    "roots": "hard(硬的)-ware(器皿)"
  },
  "hazardous": {
    "kind": "derived",
    "roots": "hazard(危险)-ous(具有…的)"
  },
  "heading": {
    "kind": "extended",
    "roots": "head(头)-ing(名词后缀)",
    "bridge": "头的位置→文章开头→标题"
  },
  "headline": {
    "kind": "extended",
    "roots": "head(头)-line(行)",
    "bridge": "版面最上一行→放要闻→大字标题"
  },
  "headquarters": {
    "kind": "extended",
    "roots": "head(头/首领)-quarters(住处/区域)",
    "bridge": "首领的驻扎地→指挥中心→总部"
  },
  "hearing": {
    "kind": "derived",
    "roots": "hear(听)-ing(行为或结果)"
  },
  "heighten": {
    "kind": "derived",
    "roots": "height(高度)-en(使…)"
  },
  "helicopter": {
    "kind": "extended",
    "roots": "helico(螺旋)-pter(翅膀)",
    "bridge": "螺旋状的翅膀 → 靠旋翼飞行 → 直升机"
  },
  "helpful": {
    "kind": "derived",
    "roots": "help(帮助)-ful(充满的)"
  },
  "helpless": {
    "kind": "derived",
    "roots": "help(帮助)-less(没有)"
  },
  "hemisphere": {
    "kind": "derived",
    "roots": "hemi(半)-sphere(球体)"
  },
  "henceforth": {
    "kind": "derived",
    "roots": "hence(因此)-forth(向前)"
  },
  "heritage": {
    "kind": "derived",
    "roots": "herit(继承)-age(名词后缀)"
  },
  "heroic": {
    "kind": "derived",
    "roots": "hero(英雄)-ic(…的)"
  },
  "hesitant": {
    "kind": "derived",
    "roots": "hesit(犹豫)-ant(形容词后缀)"
  },
  "hesitate": {
    "kind": "opaque",
    "roots": "hesit(犹豫)-ate(使成为)",
    "bridge": "词义已断裂，非真词源，别硬推词根，直接记"
  },
  "highlight": {
    "kind": "extended",
    "roots": "high(高)-light(光)",
    "bridge": "打上高光→最亮眼处→突出强调"
  },
  "highly": {
    "kind": "derived",
    "roots": "high(高)-ly(...地)"
  },
  "highway": {
    "kind": "extended",
    "roots": "high(高的)-way(路)",
    "bridge": "高等级主干道 → 公路"
  },
  "historical": {
    "kind": "derived",
    "roots": "histor(历史)-ical(与...有关的)"
  },
  "hitherto": {
    "kind": "derived",
    "roots": "hither(这里)-to(到)"
  },
  "honourable": {
    "kind": "derived",
    "roots": "honour(荣誉)-able(能…的)"
  },
  "hopeful": {
    "kind": "derived",
    "roots": "hope(希望)-ful(充满的)"
  },
  "hopeless": {
    "kind": "derived",
    "roots": "hope(希望)-less(没有)"
  },
  "horizontal": {
    "kind": "derived",
    "roots": "horizont(地平)-al(的)"
  },
  "horrible": {
    "kind": "derived",
    "roots": "horr(恐惧)-ible(能够…的)"
  },
  "horsepower": {
    "kind": "derived",
    "roots": "horse(马)-power(力量)"
  },
  "hospitality": {
    "kind": "extended",
    "roots": "hospit(客人)-ality(性质)",
    "bridge": "对客人的态度 → 好客款待"
  },
  "hospitalize": {
    "kind": "derived",
    "roots": "hospital(医院)-ize(使成为)"
  },
  "household": {
    "kind": "extended",
    "roots": "house(房子)-hold(持有)",
    "bridge": "房子所持之人丁 → 一户人家"
  },
  "humanity": {
    "kind": "extended",
    "roots": "human(人)-ity(性质)",
    "bridge": "人的性质→人之为人→人性与人道"
  },
  "humidity": {
    "kind": "derived",
    "roots": "humid(潮湿的)-ity(性质)"
  },
  "humorous": {
    "kind": "opaque",
    "roots": "humor(幽默)-ous(的)",
    "bridge": "「幽默」是音译外来词，别硬推词根，直接记"
  },
  "hydrogen": {
    "kind": "extended",
    "roots": "hydro(水)-gen(产生)",
    "bridge": "能生成水的东西 → 这种元素 → 氢"
  },
  "hypothesis": {
    "kind": "extended",
    "roots": "hypo(下)-thesis(放置)",
    "bridge": "放在下面→作为论证的地基→假设"
  },
  "hysterical": {
    "kind": "opaque",
    "roots": "hysteric(歇斯底里的)-al(具有…性质的)",
    "bridge": "源自子宫的古代误解，历史词义已变，直接记歇斯底里的"
  },
  "identical": {
    "kind": "derived",
    "roots": "ident(相同)-ical(…的)"
  },
  "identification": {
    "kind": "extended",
    "roots": "ident(相同)-ific(使成为)-ation(名词后缀)",
    "bridge": "使视为同一→据此认出身份→鉴定认同"
  },
  "identify": {
    "kind": "extended",
    "roots": "ident(相同)-ify(使成为)",
    "bridge": "使归于同一 → 确认身份、认出"
  },
  "identity": {
    "kind": "extended",
    "roots": "ident(相同)-ity(性质)",
    "bridge": "确认完全相同 → 用以证明是本人 → 身份"
  },
  "ideology": {
    "kind": "derived",
    "roots": "ideo(思想)-logy(学科)"
  },
  "ignite": {
    "kind": "derived",
    "roots": "ign(火)-ite(使…)"
  },
  "ignorance": {
    "kind": "derived",
    "roots": "ignor(无知)-ance(状态)"
  },
  "illegal": {
    "kind": "derived",
    "roots": "il(不)-legal(合法的)"
  },
  "illuminate": {
    "kind": "derived",
    "roots": "il(进入)-lumin(光)-ate(使)"
  },
  "illustrate": {
    "kind": "extended",
    "roots": "il(向内)-lustr(照亮)-ate(动词后缀)",
    "bridge": "照进去把暗处点亮 → 使人明白 → 说明"
  },
  "imaginary": {
    "kind": "derived",
    "roots": "imagin(想象)-ary(与...有关的)"
  },
  "imagination": {
    "kind": "derived",
    "roots": "imagin(想象)-ation(行为/结果)"
  },
  "imaginative": {
    "kind": "derived",
    "roots": "imagin(想象)-ative(有...性质的)"
  },
  "imitation": {
    "kind": "derived",
    "roots": "imitat(模仿)-ion(行为/状态)"
  },
  "immediately": {
    "kind": "extended",
    "roots": "im(不，非)-mediate(中间)-ly(副词后缀)",
    "bridge": "中间没有间隙→紧接、立刻"
  },
  "immense": {
    "kind": "extended",
    "roots": "im(不)-mense(测量)",
    "bridge": "无法测量 → 大到不可量 → 巨大"
  },
  "immerse": {
    "kind": "derived",
    "roots": "im(进入)-merse(浸)"
  },
  "immigrant": {
    "kind": "derived",
    "roots": "im(进入)-migr(迁移)-ant(人)"
  },
  "immune": {
    "kind": "extended",
    "roots": "im(否定)-mune(服务)",
    "bridge": "不承担义务→被免除→不受影响"
  },
  "impact": {
    "kind": "extended",
    "roots": "im(向内)-pact(压紧)",
    "bridge": "压进去→撞上→产生冲击与影响"
  },
  "impart": {
    "kind": "extended",
    "roots": "im(向内)-part(部分，给予)",
    "bridge": "把自己的一部分分给别人 → 传授给予"
  },
  "impatient": {
    "kind": "derived",
    "roots": "im(不，无)-patient(耐心的)"
  },
  "implication": {
    "kind": "extended",
    "roots": "im(向内)-plic(折叠)-ation(行为/状态)",
    "bridge": "意思折叠藏在内→暗示"
  },
  "implicit": {
    "kind": "extended",
    "roots": "im(向内)-plic(折叠)-it(形容词后缀)",
    "bridge": "折叠在话里→没有明说→含蓄的"
  },
  "import": {
    "kind": "extended",
    "roots": "im(进入)-port(港口)",
    "bridge": "货物运进港 → 进口；带入的含义 → 重要性"
  },
  "impose": {
    "kind": "extended",
    "roots": "im(进入)-pose(放置)",
    "bridge": "放置压到他人身上 → 强加"
  },
  "impress": {
    "kind": "extended",
    "roots": "im(进入)-press(压)",
    "bridge": "压进去→压进心里→留印象"
  },
  "impression": {
    "kind": "extended",
    "roots": "im(向内)-press(压)-ion(行为、结果)",
    "bridge": "压进去 → 留下的痕迹 → 印象"
  },
  "impressive": {
    "kind": "derived",
    "roots": "impress(给…印象)-ive(形容词后缀)"
  },
  "impulsive": {
    "kind": "extended",
    "roots": "im(向内)-puls(推)-ive(的)",
    "bridge": "被内心推动→不假思索→冲动的"
  },
  "incidentally": {
    "kind": "derived",
    "roots": "incidental(附带的)-ly(副词后缀)"
  },
  "incline": {
    "kind": "derived",
    "roots": "in(向内)-cline(倾斜)"
  },
  "include": {
    "kind": "extended",
    "roots": "in(进入)-clude(关闭)",
    "bridge": "关进里面 → 圈在范围之内 → 包含"
  },
  "incorporate": {
    "kind": "extended",
    "roots": "in(进入)-corpor(身体)-ate(动词后缀)",
    "bridge": "纳入一体之中→吸收合并"
  },
  "increasingly": {
    "kind": "derived",
    "roots": "increasing(增加)-ly(以…方式)"
  },
  "incredible": {
    "kind": "derived",
    "roots": "in(不)-credible(可信的)"
  },
  "indefinite": {
    "kind": "derived",
    "roots": "in(不)-definite(确定的)"
  },
  "independence": {
    "kind": "derived",
    "roots": "in(不)-depend(依赖)-ence(状态)"
  },
  "independent": {
    "kind": "derived",
    "roots": "in(不)-depend(依赖)-ent(形容词后缀)"
  },
  "indicate": {
    "kind": "extended",
    "roots": "in(向内)-dic(说)-ate(动词后缀)",
    "bridge": "朝其说出→指出来→标示表明"
  },
  "indication": {
    "kind": "derived",
    "roots": "in(进入)-dic(说)-ation(名词后缀)"
  },
  "indicative": {
    "kind": "derived",
    "roots": "in(进入，使)-dic(说，指示)-ative(有…性质的)"
  },
  "indignant": {
    "kind": "extended",
    "roots": "in(不)-dign(值得)-ant(形容词后缀)",
    "bridge": "觉得对方不配如此 → 心生不平 → 愤慨"
  },
  "indignation": {
    "kind": "extended",
    "roots": "in(不)-dign(尊严)-ation(行为、状态)",
    "bridge": "觉得不受尊重 → 因不公而心生愤慨"
  },
  "indirect": {
    "kind": "derived",
    "roots": "in(不)-direct(直接的)"
  },
  "indispensable": {
    "kind": "extended",
    "roots": "in(不)-dispensable(可分配的)",
    "bridge": "不可省免的→省不掉→必不可少"
  },
  "individual": {
    "kind": "extended",
    "roots": "in(不)-divid(分开)-ual(形容词后缀)",
    "bridge": "不可再分 → 分到最小的单个 → 个体"
  },
  "indoor": {
    "kind": "derived",
    "roots": "in(在…内)-door(门)"
  },
  "induce": {
    "kind": "derived",
    "roots": "in(进入)-duce(引导)"
  },
  "industrial": {
    "kind": "derived",
    "roots": "industr(工业)-ial(形容词后缀)"
  },
  "industrialize": {
    "kind": "derived",
    "roots": "industrial(工业的)-ize(使...化)"
  },
  "inevitable": {
    "kind": "derived",
    "roots": "in(不)-evitable(可避免的)"
  },
  "infect": {
    "kind": "extended",
    "roots": "in(进入)-fect(做)",
    "bridge": "做进去→病菌进入体内→感染"
  },
  "infectious": {
    "kind": "derived",
    "roots": "infect(感染)-ious(具有...性质的)"
  },
  "infer": {
    "kind": "extended",
    "roots": "in(进入)-fer(带来)",
    "bridge": "把意思带进来→由已知推未知"
  },
  "inference": {
    "kind": "derived",
    "roots": "in(进入)-fer(带来)-ence(名词后缀)"
  },
  "inferiority": {
    "kind": "derived",
    "roots": "inferior(下等的)-ity(性质，状态)"
  },
  "infinite": {
    "kind": "derived",
    "roots": "in(不)-finite(有限的)"
  },
  "inflation": {
    "kind": "extended",
    "roots": "in(进入)-flat(吹)-ion(行为或状态)",
    "bridge": "吹气进去→膨胀→物价通胀"
  },
  "inflict": {
    "kind": "extended",
    "roots": "in(进入)-flict(打击)",
    "bridge": "打击落到对方身上 → 引申为使遭受、强加"
  },
  "influence": {
    "kind": "extended",
    "roots": "in(进入)-flu(流)-ence(名词后缀)",
    "bridge": "水流般的磁力流入 → 悄然改变 → 影响"
  },
  "influential": {
    "kind": "extended",
    "roots": "in(进入)-flu(流)-ential(有…能力的)",
    "bridge": "流入其中 → 能影响他人 → 有影响力的"
  },
  "ingenious": {
    "kind": "extended",
    "roots": "in(在内)-gen(产生)-ious(有…性质的)",
    "bridge": "内在天生的创造才能 → 巧妙别致"
  },
  "inhabit": {
    "kind": "derived",
    "roots": "in(在内)-habit(居住)"
  },
  "inhabitant": {
    "kind": "derived",
    "roots": "in(在内)-habit(居住)-ant(人)"
  },
  "inherent": {
    "kind": "extended",
    "roots": "in(在里面)-her(粘附)-ent(具有…性质的)",
    "bridge": "粘在里面→长在内部→固有的"
  },
  "inherit": {
    "kind": "derived",
    "roots": "in(进入)-herit(继承)"
  },
  "inhibit": {
    "kind": "extended",
    "roots": "in(进入，使)-hibit(持有，阻止)",
    "bridge": "握在里面→压住不让动→抑制"
  },
  "initiate": {
    "kind": "extended",
    "roots": "in(进入)-it(走)-iate(使成为)",
    "bridge": "走进去起步→开启发起"
  },
  "inject": {
    "kind": "derived",
    "roots": "in(进入)-ject(投掷)"
  },
  "injection": {
    "kind": "derived",
    "roots": "in(进入)-ject(投掷)-ion(行为、结果)"
  },
  "inland": {
    "kind": "derived",
    "roots": "in(在内)-land(陆地)"
  },
  "innocent": {
    "kind": "derived",
    "roots": "in(不)-noc(伤害)-ent(的)"
  },
  "innovation": {
    "kind": "derived",
    "roots": "in(进入)-nov(新)-ation(行为)"
  },
  "innovative": {
    "kind": "derived",
    "roots": "in(进入)-nov(新)-ative(形容词后缀)"
  },
  "innumerable": {
    "kind": "derived",
    "roots": "in(不)-numer(数)-able(可…的)"
  },
  "input": {
    "kind": "derived",
    "roots": "in(进入)-put(放)"
  },
  "inquire": {
    "kind": "derived",
    "roots": "in(进入)-quire(询问)"
  },
  "insane": {
    "kind": "derived",
    "roots": "in(不)-sane(理智)"
  },
  "insect": {
    "kind": "extended",
    "roots": "in(进入)-sect(切割)",
    "bridge": "身体像被切成几段 → 以此称昆虫"
  },
  "insert": {
    "kind": "derived",
    "roots": "in(进入)-sert(放置)"
  },
  "insight": {
    "kind": "extended",
    "roots": "in(进入)-sight(看)",
    "bridge": "往里看 → 看透内里 → 深刻见解"
  },
  "insist": {
    "kind": "extended",
    "roots": "in(进入)-sist(站立)",
    "bridge": "站进去站定不动 → 坚持立场"
  },
  "inspect": {
    "kind": "derived",
    "roots": "in(向内)-spect(看)"
  },
  "inspiration": {
    "kind": "extended",
    "roots": "in(进入)-spir(呼吸)-ation(行为/状态)",
    "bridge": "神灵吹入气息 → 灵感降临"
  },
  "inspire": {
    "kind": "extended",
    "roots": "in(进入)-spire(呼吸)",
    "bridge": "吹气入体内 → 注入灵气与力量"
  },
  "install": {
    "kind": "extended",
    "roots": "in(进入)-stall(放置)",
    "bridge": "放进去就位 → 装好；使就任 → 安装/就职"
  },
  "installation": {
    "kind": "derived",
    "roots": "in(进入)-stall(放置)-ation(行为/结果)"
  },
  "instantaneous": {
    "kind": "derived",
    "roots": "instant(瞬间)-aneous(具有…性质的)"
  },
  "institution": {
    "kind": "extended",
    "roots": "in(进入)-stitut(建立)-ion(行为、状态)",
    "bridge": "建立其中→被建立的机构→制度"
  },
  "instruct": {
    "kind": "extended",
    "roots": "in(进入)-struct(建造)",
    "bridge": "往心里建构知识→教导指示"
  },
  "instruction": {
    "kind": "extended",
    "roots": "in(进入)-struct(建造)-ion(行为/结果)",
    "bridge": "在头脑中建立→教导指示"
  },
  "instructional": {
    "kind": "derived",
    "roots": "instruct(指导)-ional(形容词后缀)"
  },
  "instrumental": {
    "kind": "extended",
    "roots": "instrument(工具)-al(…的)",
    "bridge": "像工具一样起作用→有帮助的"
  },
  "insurance": {
    "kind": "extended",
    "roots": "in(进入)-sur(安全)-ance(状态或行为)",
    "bridge": "进入安全状态→保险"
  },
  "insure": {
    "kind": "extended",
    "roots": "in(使)-sure(确定)",
    "bridge": "使确定无虞→有保障→投保确保"
  },
  "intact": {
    "kind": "derived",
    "roots": "in(不)-tact(接触)"
  },
  "integrate": {
    "kind": "derived",
    "roots": "in(进入)-tegr(完整)-ate(使成为)"
  },
  "integrity": {
    "kind": "extended",
    "roots": "in(不)-tegr(触摸)-ity(性质)",
    "bridge": "未被触碰过→完好无损→引申为完整、正直"
  },
  "intelligible": {
    "kind": "derived",
    "roots": "intellig(理解)-ible(可...的)"
  },
  "intense": {
    "kind": "extended",
    "roots": "in(进入)-tense(拉紧)",
    "bridge": "向内绷紧到极致 → 强烈、紧张"
  },
  "intensify": {
    "kind": "extended",
    "roots": "in(使)-tens(伸展)-ify(使成为)",
    "bridge": "使伸展绷紧→力度加大→增强"
  },
  "intensity": {
    "kind": "derived",
    "roots": "intens(强烈)-ity(名词后缀)"
  },
  "intensive": {
    "kind": "derived",
    "roots": "intens(强烈)-ive(形容词后缀)"
  },
  "intention": {
    "kind": "extended",
    "roots": "in(进入)-tent(伸展)-ion(行为、状态)",
    "bridge": "心意向目标伸展→打算做的事→意图"
  },
  "interact": {
    "kind": "derived",
    "roots": "inter(相互)-act(行动)"
  },
  "interaction": {
    "kind": "derived",
    "roots": "inter(相互)-action(行动)"
  },
  "intercourse": {
    "kind": "extended",
    "roots": "inter(相互)-course(跑)",
    "bridge": "彼此奔走往来→交流交往→交际"
  },
  "interference": {
    "kind": "extended",
    "roots": "inter(在...之间)-fer(带来)-ence(名词后缀)",
    "bridge": "在中间插手掺入→干涉"
  },
  "intermediate": {
    "kind": "derived",
    "roots": "inter(在…之间)-mediate(中间的)"
  },
  "intermittent": {
    "kind": "extended",
    "roots": "inter(在...之间)-mitt(送)-ent(具有...性质的)",
    "bridge": "在间隙间送出 → 时送时停 → 间歇的"
  },
  "internship": {
    "kind": "derived",
    "roots": "intern(实习生)-ship(身份)"
  },
  "interpersonal": {
    "kind": "derived",
    "roots": "inter(相互)-personal(个人的)"
  },
  "interpretation": {
    "kind": "derived",
    "roots": "interpret(解释)-ation(名词后缀)"
  },
  "interrupt": {
    "kind": "derived",
    "roots": "inter(在...之间)-rupt(打破)"
  },
  "intersection": {
    "kind": "extended",
    "roots": "inter(在…之间)-section(部分，截面)",
    "bridge": "彼此切开之处 → 道路在此交叉 → 交叉口"
  },
  "intervene": {
    "kind": "extended",
    "roots": "inter(之间)-vene(来)",
    "bridge": "来到中间 → 介入、干涉"
  },
  "interview": {
    "kind": "extended",
    "roots": "inter(相互)-view(看)",
    "bridge": "双方面对面相见交谈→会面面试"
  },
  "intimidate": {
    "kind": "extended",
    "roots": "in(使)-timid(胆怯的)-ate(使成为)",
    "bridge": "使胆怯 → 吓人 → 恐吓"
  },
  "introduction": {
    "kind": "derived",
    "roots": "intro(向内)-duct(引导)-ion(行为)"
  },
  "intuition": {
    "kind": "extended",
    "roots": "in(向内)-tuit(看)-ion(名词后缀)",
    "bridge": "往内看 → 不经推理直接看到 → 直觉"
  },
  "invade": {
    "kind": "extended",
    "roots": "in(进入)-vade(走)",
    "bridge": "走进去→闯入他国领土→入侵"
  },
  "invalid": {
    "kind": "derived",
    "roots": "in(不)-valid(有效的)"
  },
  "invaluable": {
    "kind": "extended",
    "roots": "in(不)-valuable(有价值的)",
    "bridge": "连不成「不值的」→ 无法估价 → 极宝贵"
  },
  "invariably": {
    "kind": "derived",
    "roots": "in(不)-vari(变化)-ably(可…地)"
  },
  "invasion": {
    "kind": "derived",
    "roots": "in(进入)-vas(走)-ion(名词后缀)"
  },
  "invention": {
    "kind": "derived",
    "roots": "invent(发明)-ion(行为/结果)"
  },
  "inventory": {
    "kind": "extended",
    "roots": "in(在内)-vent(来)-ory(场所)",
    "bridge": "进来清点入账的货物 → 存货清单"
  },
  "invert": {
    "kind": "extended",
    "roots": "in(向内)-vert(转)",
    "bridge": "向内翻过去→上下翻转→倒置"
  },
  "investigate": {
    "kind": "derived",
    "roots": "in(进入)-vestig(追踪)-ate(使...)"
  },
  "investment": {
    "kind": "derived",
    "roots": "invest(投资)-ment(名词后缀)"
  },
  "invincible": {
    "kind": "derived",
    "roots": "in(不)-vinc(征服)-ible(可…的)"
  },
  "invisible": {
    "kind": "derived",
    "roots": "in(不)-vis(看)-ible(可...的)"
  },
  "invitation": {
    "kind": "derived",
    "roots": "invit(邀请)-ation(行为或结果)"
  },
  "involve": {
    "kind": "derived",
    "roots": "in(进入)-volve(卷)"
  },
  "involvement": {
    "kind": "derived",
    "roots": "involve(涉及)-ment(行为或结果)"
  },
  "inward": {
    "kind": "derived",
    "roots": "in(向内)-ward(向)"
  },
  "irrespective": {
    "kind": "extended",
    "roots": "ir(不)-respective(各自的)",
    "bridge": "不分别看待→一概不考虑"
  },
  "irrigation": {
    "kind": "extended",
    "roots": "ir(进入)-rig(水)-ation(行为，结果)",
    "bridge": "引水入田→灌溉"
  },
  "isolate": {
    "kind": "extended",
    "roots": "isol(岛屿)-ate(动词后缀)",
    "bridge": "如置身孤岛→与外界隔绝→孤立"
  },
  "jeopardize": {
    "kind": "opaque",
    "roots": "jeopard(危险)-ize(动词后缀)",
    "bridge": "词义已断，源自旧语，别硬推，直接记“危及”"
  },
  "journalist": {
    "kind": "derived",
    "roots": "journal(日报)-ist(人)"
  },
  "judgement": {
    "kind": "derived",
    "roots": "judge(判断)-ment(行为或结果)"
  },
  "junction": {
    "kind": "derived",
    "roots": "junct(连接)-ion(行为，结果)"
  },
  "junior": {
    "kind": "derived",
    "roots": "jun(年轻)-ior(比较级)"
  },
  "justice": {
    "kind": "derived",
    "roots": "just(公正的)-ice(名词后缀)"
  },
  "justification": {
    "kind": "extended",
    "roots": "just(正义)-ific(使成为)-ation(行为)",
    "bridge": "使之合乎正义 → 给出正当理由"
  },
  "justify": {
    "kind": "derived",
    "roots": "just(正义，正当)-ify(使成为)"
  },
  "keyboard": {
    "kind": "derived",
    "roots": "key(键)-board(板)"
  },
  "kindergarten": {
    "kind": "extended",
    "roots": "kinder(儿童)-garten(花园)",
    "bridge": "儿童花园→滋养幼儿成长的园地"
  },
  "kindness": {
    "kind": "derived",
    "roots": "kind(仁慈的)-ness(性质、状态)"
  },
  "kingdom": {
    "kind": "derived",
    "roots": "king(国王)-dom(领域)"
  },
  "laboratory": {
    "kind": "derived",
    "roots": "labor(劳动)-atory(场所)"
  },
  "landlord": {
    "kind": "derived",
    "roots": "land(土地)-lord(领主)"
  },
  "landscape": {
    "kind": "derived",
    "roots": "land(土地)-scape(景色)"
  },
  "largely": {
    "kind": "derived",
    "roots": "large(大的)-ly(副词后缀)"
  },
  "laughter": {
    "kind": "extended",
    "roots": "laugh(笑)-ter(表示行为或结果)",
    "bridge": "笑的行为加结果→笑声，直接记即可"
  },
  "laundry": {
    "kind": "opaque",
    "roots": "laund(洗衣)-ry(地点)",
    "bridge": "非真词源，源自法语，按“洗衣处”直接记"
  },
  "layman": {
    "kind": "derived",
    "roots": "lay(外行)-man(人)"
  },
  "layoff": {
    "kind": "extended",
    "roots": "lay(放置)-off(离开)",
    "bridge": "把活儿放下搁置 → 停工 → 解雇"
  },
  "layout": {
    "kind": "extended",
    "roots": "lay(放置)-out(出，向外)",
    "bridge": "摊开摆出→排布格局→布局安排"
  },
  "leader": {
    "kind": "derived",
    "roots": "lead(领导)-er(表示人)"
  },
  "leadership": {
    "kind": "derived",
    "roots": "leader(领导者)-ship(身份或状态)"
  },
  "leading": {
    "kind": "derived",
    "roots": "lead(领导)-ing(形容词后缀)"
  },
  "leaflet": {
    "kind": "extended",
    "roots": "leaf(叶子)-let(小)",
    "bridge": "小叶子 → 薄薄一页纸 → 传单"
  },
  "learned": {
    "kind": "derived",
    "roots": "learn(学习)-ed(有…的)"
  },
  "learning": {
    "kind": "derived",
    "roots": "learn(学习)-ing(动名词后缀)"
  },
  "legitimate": {
    "kind": "derived",
    "roots": "legit(合法的)-imate(形容词后缀)"
  },
  "lever": {
    "kind": "extended",
    "roots": "lev(举)-er(名词后缀)",
    "bridge": "能举起东西的器具 → 杠杆 → 手段"
  },
  "liberal": {
    "kind": "extended",
    "roots": "liber(自由)-al(具有...性质的)",
    "bridge": "自由不受拘→待人宽→心胸宽大"
  },
  "liberate": {
    "kind": "derived",
    "roots": "liber(自由)-ate(使成为)"
  },
  "liberty": {
    "kind": "derived",
    "roots": "liber(自由)-ty(名词后缀)"
  },
  "librarian": {
    "kind": "derived",
    "roots": "libr(书)-arian(从事…的人)"
  },
  "likely": {
    "kind": "extended",
    "roots": "like(像)-ly(...地)",
    "bridge": "像是要发生的样子 → 可能的"
  },
  "likewise": {
    "kind": "derived",
    "roots": "like(像)-wise(方式)"
  },
  "limitation": {
    "kind": "derived",
    "roots": "limit(限制)-ation(行为、状态)"
  },
  "limited": {
    "kind": "derived",
    "roots": "limit(限制)-ed(形容词后缀)"
  },
  "linear": {
    "kind": "derived",
    "roots": "line(线)-ar(有…性质的)"
  },
  "literacy": {
    "kind": "derived",
    "roots": "liter(文字)-acy(状态)"
  },
  "literal": {
    "kind": "derived",
    "roots": "liter(文字)-al(形容词后缀)"
  },
  "literary": {
    "kind": "derived",
    "roots": "liter(文字)-ary(…的)"
  },
  "literature": {
    "kind": "derived",
    "roots": "liter(文字)-ature(集合)"
  },
  "locality": {
    "kind": "extended",
    "roots": "local(地方的)-ity(性质)",
    "bridge": "地方→地方所在之处→地区"
  },
  "locate": {
    "kind": "derived",
    "roots": "loc(地方)-ate(使…)"
  },
  "location": {
    "kind": "derived",
    "roots": "loc(地方)-ation(名词后缀)"
  },
  "locomotive": {
    "kind": "extended",
    "roots": "loco(地方)-mot(移动)-ive(与…有关的)",
    "bridge": "能在地上移动的机器→机车"
  },
  "logical": {
    "kind": "derived",
    "roots": "log(逻辑)-ical(形容词后缀)"
  },
  "longevity": {
    "kind": "derived",
    "roots": "long(长)-ev(年龄)-ity(性质)"
  },
  "lower": {
    "kind": "derived",
    "roots": "low(低)-er(比较级)"
  },
  "loyalty": {
    "kind": "derived",
    "roots": "loyal(忠诚)-ty(性质)"
  },
  "lubricate": {
    "kind": "derived",
    "roots": "lubric(润滑)-ate(使成为)"
  },
  "machinery": {
    "kind": "derived",
    "roots": "machin(机器)-ery(集合名词)"
  },
  "magistrate": {
    "kind": "derived",
    "roots": "magistr(长官)-ate(名词后缀)"
  },
  "magnetic": {
    "kind": "derived",
    "roots": "magnet(磁铁)-ic(形容词后缀)"
  },
  "magnificent": {
    "kind": "extended",
    "roots": "magn(大)-ific(做)-ent(形容词后缀)",
    "bridge": "做得大 → 气派宏大 → 宏伟壮丽"
  },
  "magnify": {
    "kind": "derived",
    "roots": "magn(大)-ify(使…)"
  },
  "magnitude": {
    "kind": "derived",
    "roots": "magn(大)-itude(状态)"
  },
  "mainframe": {
    "kind": "derived",
    "roots": "main(主要的)-frame(框架)"
  },
  "mainland": {
    "kind": "derived",
    "roots": "main(主要)-land(陆地)"
  },
  "majority": {
    "kind": "extended",
    "roots": "major(主要的)-ity(性质)",
    "bridge": "更大、更主要的那部分 → 多数"
  },
  "management": {
    "kind": "derived",
    "roots": "manage(管理)-ment(行为或结果)"
  },
  "mankind": {
    "kind": "derived",
    "roots": "man(人)-kind(种类)"
  },
  "manufacture": {
    "kind": "derived",
    "roots": "manu(手)-fact(做)-ure(名词后缀)"
  },
  "manufacturer": {
    "kind": "extended",
    "roots": "manu(手)-fact(做)-ur(行为相关)-er(人)",
    "bridge": "亲手制作的人 → 从事制造者 → 制造商"
  },
  "manuscript": {
    "kind": "derived",
    "roots": "manu(手)-script(写)"
  },
  "marginal": {
    "kind": "extended",
    "roots": "margin(边缘)-al(属于…的)",
    "bridge": "页边小注→不入正文→微小不重要"
  },
  "marine": {
    "kind": "derived",
    "roots": "mar(海)-ine(属于…的)"
  },
  "marriage": {
    "kind": "derived",
    "roots": "marri(结婚)-age(名词后缀)"
  },
  "marvelous": {
    "kind": "extended",
    "roots": "marvel(奇迹)-ous(充满...的)",
    "bridge": "令人称奇 → 奇迹般的、了不起的"
  },
  "marxist": {
    "kind": "derived",
    "roots": "marx(马克思)-ist(主义者)"
  },
  "masculine": {
    "kind": "derived",
    "roots": "mascul(男性)-ine(具有...性质)"
  },
  "massive": {
    "kind": "derived",
    "roots": "mass(大量)-ive(有…性质的)"
  },
  "masterpiece": {
    "kind": "derived",
    "roots": "master(大师)-piece(作品)"
  },
  "material": {
    "kind": "derived",
    "roots": "mater(物质)-ial(形容词后缀)"
  },
  "materialism": {
    "kind": "derived",
    "roots": "material(物质)-ism(主义)"
  },
  "mathematical": {
    "kind": "derived",
    "roots": "mathematic(数学)-al(…的)"
  },
  "maturity": {
    "kind": "derived",
    "roots": "matur(成熟)-ity(性质，状态)"
  },
  "meaning": {
    "kind": "derived",
    "roots": "mean(意思)-ing(行为/结果)"
  },
  "meantime": {
    "kind": "derived",
    "roots": "mean(中间)-time(时间)"
  },
  "meanwhile": {
    "kind": "derived",
    "roots": "mean(中间)-while(时间)"
  },
  "measurement": {
    "kind": "derived",
    "roots": "measure(测量)-ment(名词后缀)"
  },
  "mechanical": {
    "kind": "opaque",
    "roots": "mechan(机械)-ical(...的)",
    "bridge": "词义已与词根脱节，别硬推，直接记"
  },
  "mechanism": {
    "kind": "extended",
    "roots": "mechan(机械)-ism(主义或机制)",
    "bridge": "机械装置 → 像机器般运转的原理 → 机制"
  },
  "medication": {
    "kind": "derived",
    "roots": "medic(医疗)-ation(行为或过程)"
  },
  "medieval": {
    "kind": "derived",
    "roots": "medi(中间)-eval(时代的)"
  },
  "membership": {
    "kind": "derived",
    "roots": "member(成员)-ship(身份)"
  },
  "memorial": {
    "kind": "derived",
    "roots": "memor(记忆)-ial(与…有关的)"
  },
  "memorize": {
    "kind": "derived",
    "roots": "memor(记忆)-ize(使成为)"
  },
  "mental": {
    "kind": "derived",
    "roots": "ment(心智)-al(...的)"
  },
  "merely": {
    "kind": "derived",
    "roots": "mere(仅仅)-ly(以...方式)"
  },
  "metallic": {
    "kind": "derived",
    "roots": "metal(金属)-lic(形容词后缀)"
  },
  "microphone": {
    "kind": "extended",
    "roots": "micro(微小的)-phone(声音)",
    "bridge": "把微小声音传大 → 扩音器"
  },
  "microscope": {
    "kind": "derived",
    "roots": "micro(微)-scope(观察仪器)"
  },
  "migrant": {
    "kind": "derived",
    "roots": "migr(迁移)-ant(人)"
  },
  "migrate": {
    "kind": "derived",
    "roots": "migr(迁移)-ate(动词后缀)"
  },
  "millimetre": {
    "kind": "derived",
    "roots": "milli(千分之一)-metre(米)"
  },
  "millionaire": {
    "kind": "derived",
    "roots": "million(百万)-aire(…的人)"
  },
  "miniature": {
    "kind": "derived",
    "roots": "mini(小)-ature(与…相关的)"
  },
  "minibus": {
    "kind": "derived",
    "roots": "mini(小)-bus(公共汽车)"
  },
  "minimal": {
    "kind": "derived",
    "roots": "minim(最小)-al(形容词后缀)"
  },
  "minimize": {
    "kind": "derived",
    "roots": "mini(小)-mize(使...化)"
  },
  "ministry": {
    "kind": "extended",
    "roots": "minist(服务)-ry(场所、领域)",
    "bridge": "服务之人集聚的机构 → 部门"
  },
  "minority": {
    "kind": "extended",
    "roots": "minor(较小的)-ity(性质/状态)",
    "bridge": "较小的部分 → 占少数 → 少数、少数民族"
  },
  "misconception": {
    "kind": "derived",
    "roots": "mis(错误)-conception(概念)"
  },
  "miserable": {
    "kind": "derived",
    "roots": "miser(痛苦)-able(可...的)"
  },
  "misfortune": {
    "kind": "derived",
    "roots": "mis(错误)-fortune(运气)"
  },
  "mislead": {
    "kind": "derived",
    "roots": "mis(错误)-lead(引导)"
  },
  "missing": {
    "kind": "derived",
    "roots": "miss(错过)-ing(形容词后缀)"
  },
  "missionary": {
    "kind": "extended",
    "roots": "mission(使命)-ary(人)",
    "bridge": "身负使命之人 → 四处传教 → 传教士"
  },
  "mistress": {
    "kind": "opaque",
    "roots": "mistr(主人)-ess(女性)",
    "bridge": "女主人到情妇，历史词义已变，直接记"
  },
  "misunderstand": {
    "kind": "derived",
    "roots": "mis(错误)-understand(理解)"
  },
  "mixture": {
    "kind": "derived",
    "roots": "mix(混合)-ture(行为或结果)"
  },
  "mobile": {
    "kind": "derived",
    "roots": "mob(移动)-ile(能…的)"
  },
  "mobilize": {
    "kind": "extended",
    "roots": "mobil(移动)-ize(使成为)",
    "bridge": "使整体移动起来→动员"
  },
  "modernization": {
    "kind": "derived",
    "roots": "modern(现代的)-ization(…化)"
  },
  "modify": {
    "kind": "derived",
    "roots": "mod(方式)-ify(使成为)"
  },
  "moisture": {
    "kind": "derived",
    "roots": "moist(潮湿的)-ure(状态)"
  },
  "monetary": {
    "kind": "derived",
    "roots": "monet(货币)-ary(的)"
  },
  "monopoly": {
    "kind": "derived",
    "roots": "mono(单一)-poly(卖)"
  },
  "morality": {
    "kind": "derived",
    "roots": "moral(道德)-ity(性质)"
  },
  "mortal": {
    "kind": "derived",
    "roots": "mort(死亡)-al(…的)"
  },
  "motion": {
    "kind": "derived",
    "roots": "mot(移动)-ion(名词后缀)"
  },
  "motivate": {
    "kind": "derived",
    "roots": "motiv(动机)-ate(使)"
  },
  "motive": {
    "kind": "extended",
    "roots": "mot(移动)-ive(的)",
    "bridge": "驱动人行动的东西→动机"
  },
  "muddy": {
    "kind": "derived",
    "roots": "mud(泥)-dy(有...的)"
  },
  "multicultural": {
    "kind": "derived",
    "roots": "multi(多)-cultural(文化的)"
  },
  "multiple": {
    "kind": "extended",
    "roots": "multi(多)-ple(折叠)",
    "bridge": "多次折叠→多份叠加→多重的、倍数"
  },
  "multiply": {
    "kind": "extended",
    "roots": "multi(多)-ply(折叠)",
    "bridge": "多次折叠→层层增多→增加、乘"
  },
  "municipal": {
    "kind": "extended",
    "roots": "muni(公共)-cip(拿)-al(的)",
    "bridge": "承担公共事务之人 → 管城者 → 市政的"
  },
  "muscular": {
    "kind": "derived",
    "roots": "muscul(肌肉)-ar(形容词后缀)"
  },
  "musician": {
    "kind": "derived",
    "roots": "music(音乐)-ian(人)"
  },
  "narrative": {
    "kind": "derived",
    "roots": "narrat(叙述)-ive(与...有关的)"
  },
  "nationality": {
    "kind": "derived",
    "roots": "nation(国家)-al(形容词后缀)-ity(名词后缀)"
  },
  "naturally": {
    "kind": "derived",
    "roots": "natural(自然的)-ly(…地)"
  },
  "naval": {
    "kind": "derived",
    "roots": "nav(船)-al(与...有关的)"
  },
  "navigation": {
    "kind": "derived",
    "roots": "nav(船)-ig(驱动)-ation(行为、过程)"
  },
  "nearby": {
    "kind": "derived",
    "roots": "near(近的)-by(在附近)"
  },
  "necessitate": {
    "kind": "derived",
    "roots": "necessit(必要)-ate(使成为)"
  },
  "necessity": {
    "kind": "derived",
    "roots": "necess(必要)-ity(性质)"
  },
  "negative": {
    "kind": "derived",
    "roots": "neg(否定)-ative(有…性质的)"
  },
  "neighbourhood": {
    "kind": "derived",
    "roots": "neighbour(邻居)-hood(状态或群体)"
  },
  "network": {
    "kind": "derived",
    "roots": "net(网)-work(工作)"
  },
  "newsstand": {
    "kind": "derived",
    "roots": "news(新闻)-stand(摊位)"
  },
  "nightmare": {
    "kind": "derived",
    "roots": "night(夜晚)-mare(噩梦)"
  },
  "nominal": {
    "kind": "extended",
    "roots": "nomin(名字)-al(属于...的)",
    "bridge": "只是挂个名字 → 名义上的"
  },
  "nominate": {
    "kind": "derived",
    "roots": "nomin(名字)-ate(使成为)"
  },
  "nonsense": {
    "kind": "derived",
    "roots": "non(不)-sense(意义)"
  },
  "normally": {
    "kind": "derived",
    "roots": "normal(正常的)-ly(副词后缀)"
  },
  "notable": {
    "kind": "derived",
    "roots": "not(注意)-able(能够...的)"
  },
  "notation": {
    "kind": "derived",
    "roots": "not(标记)-ation(行为或结果)"
  },
  "notebook": {
    "kind": "derived",
    "roots": "note(笔记)-book(书)"
  },
  "noticeable": {
    "kind": "derived",
    "roots": "notice(注意)-able(能…的)"
  },
  "notification": {
    "kind": "extended",
    "roots": "not(标记)-ific(使成为)-ation(行为/结果)",
    "bridge": "先做标记使被知晓→通知"
  },
  "notify": {
    "kind": "extended",
    "roots": "not(标记)-ify(使成为)",
    "bridge": "使被标记知道→通知"
  },
  "nourish": {
    "kind": "derived",
    "roots": "nour(滋养)-ish(使成为)"
  },
  "novelty": {
    "kind": "derived",
    "roots": "novel(新奇的)-ty(名词后缀)"
  },
  "nowhere": {
    "kind": "derived",
    "roots": "no(没有)-where(哪里)"
  },
  "nuclear": {
    "kind": "derived",
    "roots": "nucle(核)-ar(形容词后缀)"
  },
  "numerical": {
    "kind": "derived",
    "roots": "numer(数字)-ical(...的)"
  },
  "numerous": {
    "kind": "derived",
    "roots": "numer(数字)-ous(充满...的)"
  },
  "nursery": {
    "kind": "derived",
    "roots": "nurse(护理)-ry(场所)"
  },
  "nutrition": {
    "kind": "derived",
    "roots": "nutri(营养)-tion(行为/状态)"
  },
  "obesity": {
    "kind": "derived",
    "roots": "obes(肥胖)-ity(性质)"
  },
  "objection": {
    "kind": "derived",
    "roots": "object(反对)-ion(行为)"
  },
  "obligation": {
    "kind": "extended",
    "roots": "oblig(义务)-ation(行为或状态)",
    "bridge": "被绳绑住 → 被约束不得脱身 → 义务"
  },
  "obscure": {
    "kind": "extended",
    "roots": "ob(加强)-scure(覆盖)",
    "bridge": "覆盖遮住 → 昏暗难解"
  },
  "observation": {
    "kind": "derived",
    "roots": "observ(观察)-ation(行为)"
  },
  "obtain": {
    "kind": "derived",
    "roots": "ob(加强)-tain(拿住)"
  },
  "occasional": {
    "kind": "extended",
    "roots": "occasion(场合)-al(形容词后缀)",
    "bridge": "偶逢的时机 → 间或发生的"
  },
  "occur": {
    "kind": "extended",
    "roots": "oc(朝向)-cur(跑)",
    "bridge": "朝你跑过来 → 撞上眼前 → 发生；浮现心头"
  },
  "occurrence": {
    "kind": "extended",
    "roots": "oc(朝向)-cur(发生)-rence(行为或状态)",
    "bridge": "跑来出现→发生→发生的事件"
  },
  "offense": {
    "kind": "extended",
    "roots": "of(相反)-fense(打击)",
    "bridge": "对着打击 → 顶撞冒犯 → 犯法行为"
  },
  "offensive": {
    "kind": "derived",
    "roots": "offens(冒犯)-ive(的)"
  },
  "official": {
    "kind": "extended",
    "roots": "offic(办公室)-ial(具有...性质的)",
    "bridge": "办公务之人→官员→官方正式"
  },
  "offset": {
    "kind": "extended",
    "roots": "off(离开)-set(放置)",
    "bridge": "放在一旁以对冲 → 相互抵消"
  },
  "ongoing": {
    "kind": "extended",
    "roots": "on(在...上)-going(进行)",
    "bridge": "正在之上进行 → 持续不停"
  },
  "opening": {
    "kind": "derived",
    "roots": "open(打开)-ing(动名词后缀)"
  },
  "operational": {
    "kind": "derived",
    "roots": "operation(操作)-al(…的)"
  },
  "opponent": {
    "kind": "extended",
    "roots": "op(相反)-pon(放置)-ent(名词后缀)",
    "bridge": "放在对面的人 → 与你对立 → 对手"
  },
  "oppose": {
    "kind": "derived",
    "roots": "op(相反)-pose(放置)"
  },
  "oppress": {
    "kind": "extended",
    "roots": "op(相反)-press(压)",
    "bridge": "压在身上→压迫"
  },
  "optical": {
    "kind": "derived",
    "roots": "optic(视觉)-al(与...有关的)"
  },
  "optimism": {
    "kind": "extended",
    "roots": "optim(最佳)-ism(主义)",
    "bridge": "把「最佳」当作心态 → 乐观主义"
  },
  "optimistic": {
    "kind": "extended",
    "roots": "optim(最佳)-istic(形容词后缀)",
    "bridge": "看到最好的一面→乐观"
  },
  "option": {
    "kind": "derived",
    "roots": "opt(选择)-ion(行为、状态)"
  },
  "optional": {
    "kind": "derived",
    "roots": "option(选择)-al(形容词后缀)"
  },
  "orderly": {
    "kind": "derived",
    "roots": "order(顺序)-ly(形容词后缀)"
  },
  "organic": {
    "kind": "extended",
    "roots": "organ(器官)-ic(形容词后缀)",
    "bridge": "源自器官 → 泛指有机体"
  },
  "organism": {
    "kind": "extended",
    "roots": "organ(器官)-ism(主义、体系)",
    "bridge": "器官组合成体系→有机体"
  },
  "organize": {
    "kind": "extended",
    "roots": "organ(器官，组织)-ize(使成为)",
    "bridge": "器官般协同运作→使有条理"
  },
  "oriental": {
    "kind": "derived",
    "roots": "orient(东方)-al(形容词后缀)"
  },
  "orientation": {
    "kind": "extended",
    "roots": "orient(定向)-ation(行为)",
    "bridge": "确定方位→辨明方向→熟悉适应新环境"
  },
  "original": {
    "kind": "derived",
    "roots": "origin(起源)-al(…的)"
  },
  "originate": {
    "kind": "derived",
    "roots": "origin(起源)-ate(使…)"
  },
  "outbreak": {
    "kind": "derived",
    "roots": "out(向外)-break(打破)"
  },
  "outcome": {
    "kind": "derived",
    "roots": "out(向外)-come(来)"
  },
  "outcry": {
    "kind": "derived",
    "roots": "out(向外)-cry(喊叫)"
  },
  "outer": {
    "kind": "derived",
    "roots": "out(外面)-er(比较级)"
  },
  "outfit": {
    "kind": "extended",
    "roots": "out(向外)-fit(适合)",
    "bridge": "向外配置齐全 → 全套装备"
  },
  "outlet": {
    "kind": "extended",
    "roots": "out(向外)-let(让)",
    "bridge": "让东西出去的口 → 出口发泄口"
  },
  "outline": {
    "kind": "extended",
    "roots": "out(向外)-line(线)",
    "bridge": "画出外缘线 → 轮廓 → 提纲概述"
  },
  "outlook": {
    "kind": "extended",
    "roots": "out(向外)-look(看)",
    "bridge": "向外看 → 所见之景 → 前景与观点"
  },
  "output": {
    "kind": "derived",
    "roots": "out(向外)-put(放)"
  },
  "outrage": {
    "kind": "opaque",
    "roots": "out(超出)-rage(愤怒)",
    "bridge": "外形像超出+愤怒，实为民间拆法非真词源，直接记"
  },
  "outset": {
    "kind": "extended",
    "roots": "out(向外)-set(放置)",
    "bridge": "向外放置起步 → 之初 → 开端"
  },
  "outside": {
    "kind": "derived",
    "roots": "out(外)-side(边)"
  },
  "outstanding": {
    "kind": "extended",
    "roots": "out(超出)-standing(站立的)",
    "bridge": "站出来众人之上→突出杰出"
  },
  "outward": {
    "kind": "derived",
    "roots": "out(向外)-ward(方向)"
  },
  "overall": {
    "kind": "extended",
    "roots": "over(在…之上，全面)-all(全部)",
    "bridge": "覆盖全部之上→总体的"
  },
  "overcome": {
    "kind": "extended",
    "roots": "over(超过)-come(来)",
    "bridge": "从上方压过来 → 被压制 → 战胜、克服"
  },
  "overflow": {
    "kind": "derived",
    "roots": "over(超过)-flow(流动)"
  },
  "overhead": {
    "kind": "extended",
    "roots": "over(在…上)-head(头)",
    "bridge": "在头顶上→悬在上方的开销→管理费用"
  },
  "overhear": {
    "kind": "extended",
    "roots": "over(超过)-hear(听)",
    "bridge": "听声越过屏障→无意中听到"
  },
  "overlap": {
    "kind": "derived",
    "roots": "over(在…上)-lap(重叠)"
  },
  "overlook": {
    "kind": "extended",
    "roots": "over(在…上方)-look(看)",
    "bridge": "从上方看→居高俯瞰→看漏→忽视"
  },
  "overnight": {
    "kind": "derived",
    "roots": "over(超过)-night(夜晚)"
  },
  "overpass": {
    "kind": "derived",
    "roots": "over(在上方)-pass(通过)"
  },
  "overseas": {
    "kind": "derived",
    "roots": "over(在…之上)-seas(海)"
  },
  "overtake": {
    "kind": "derived",
    "roots": "over(超过)-take(拿，取)"
  },
  "overthrow": {
    "kind": "extended",
    "roots": "over(超过)-throw(扔)",
    "bridge": "从上方猛扔压倒 → 引申为推翻、打倒"
  },
  "overturn": {
    "kind": "extended",
    "roots": "over(超过)-turn(翻转)",
    "bridge": "翻转过去 → 引申为推翻"
  },
  "overwhelm": {
    "kind": "derived",
    "roots": "over(在…之上，过度)-whelm(淹没，压倒)"
  },
  "overwhelming": {
    "kind": "extended",
    "roots": "over(超过)-whelm(淹没)-ing(形容词后缀)",
    "bridge": "翻转压顶 → 淹没 → 势不可挡"
  },
  "owing": {
    "kind": "extended",
    "roots": "ow(欠)-ing(形容词后缀)",
    "bridge": "欠着的钱→应付未付的"
  },
  "owner": {
    "kind": "derived",
    "roots": "own(拥有)-er(人)"
  },
  "ownership": {
    "kind": "derived",
    "roots": "owner(所有者)-ship(状态、身份)"
  },
  "oxide": {
    "kind": "derived",
    "roots": "ox(氧)-ide(化合物)"
  },
  "package": {
    "kind": "derived",
    "roots": "pack(包)-age(名词后缀)"
  },
  "packet": {
    "kind": "derived",
    "roots": "pack(包)-et(小东西)"
  },
  "painful": {
    "kind": "derived",
    "roots": "pain(疼痛)-ful(充满…的)"
  },
  "painter": {
    "kind": "derived",
    "roots": "paint(绘画)-er(人)"
  },
  "paperback": {
    "kind": "derived",
    "roots": "paper(纸)-back(背面)"
  },
  "paragraph": {
    "kind": "extended",
    "roots": "para(旁边)-graph(写)",
    "bridge": "写在文旁的分段记号→段落"
  },
  "parameter": {
    "kind": "extended",
    "roots": "para(旁边)-meter(测量)",
    "bridge": "在旁测量定界 → 划定范围的量 → 参数"
  },
  "partial": {
    "kind": "derived",
    "roots": "part(部分)-ial(有...的)"
  },
  "participant": {
    "kind": "extended",
    "roots": "part(部分，参与)-icip(拿取)-ant(做…的人)",
    "bridge": "拿一部分份额的人→参与进去"
  },
  "particle": {
    "kind": "derived",
    "roots": "part(部分)-icle(小东西)"
  },
  "particularly": {
    "kind": "derived",
    "roots": "part(部分)-ic(形容词后缀)-ular(形容词后缀)-ly(副词后缀)"
  },
  "partition": {
    "kind": "derived",
    "roots": "part(部分)-ition(行为，结果)"
  },
  "passport": {
    "kind": "extended",
    "roots": "pass(通过)-port(港口)",
    "bridge": "凭此证可通过港口 → 护照"
  },
  "paternity": {
    "kind": "derived",
    "roots": "patern(父亲)-ity(性质)"
  },
  "pathetic": {
    "kind": "extended",
    "roots": "path(感情)-etic(形容词后缀)",
    "bridge": "触动情绪 → 让人怜悯 → 可怜又可悲"
  },
  "patience": {
    "kind": "derived",
    "roots": "pati(忍受)-ence(名词后缀)"
  },
  "patriot": {
    "kind": "extended",
    "roots": "patri(祖国)-ot(人)",
    "bridge": "父辈之国→祖国→献身国家的人"
  },
  "patriotic": {
    "kind": "derived",
    "roots": "patriot(爱国者)-ic(具有…性质的)"
  },
  "payment": {
    "kind": "derived",
    "roots": "pay(支付)-ment(行为或结果)"
  },
  "pedal": {
    "kind": "derived",
    "roots": "ped(脚)-al(名词后缀)"
  },
  "penalty": {
    "kind": "derived",
    "roots": "penal(惩罚的)-ty(名词后缀)"
  },
  "peninsula": {
    "kind": "extended",
    "roots": "pen(几乎)-insula(岛)",
    "bridge": "几乎是岛又不全是 → 半岛"
  },
  "pension": {
    "kind": "extended",
    "roots": "pens(支付)-ion(名词后缀)",
    "bridge": "定期付的钱 → 养老金"
  },
  "perceive": {
    "kind": "extended",
    "roots": "per(通过)-ceive(拿，取)",
    "bridge": "透过感触取来信息→觉察到"
  },
  "percentage": {
    "kind": "derived",
    "roots": "per(每)-cent(百)-age(名词后缀)"
  },
  "perception": {
    "kind": "extended",
    "roots": "per(通过)-cept(拿，取)-ion(行为、结果)",
    "bridge": "把外界信息整体拿到心里 → 感知"
  },
  "perfection": {
    "kind": "derived",
    "roots": "perfect(完美)-ion(行为)"
  },
  "perform": {
    "kind": "extended",
    "roots": "per(完全)-form(形成)",
    "bridge": "完全做出来→完成、履行→表演"
  },
  "performance": {
    "kind": "extended",
    "roots": "per(完全)-form(形成)-ance(名词后缀)",
    "bridge": "完全做出来→付诸实行→演出、表现"
  },
  "periodic": {
    "kind": "derived",
    "roots": "period(周期)-ic(…的)"
  },
  "periodical": {
    "kind": "derived",
    "roots": "period(时期)-ical(…的)"
  },
  "perish": {
    "kind": "extended",
    "roots": "per(完全，彻底)-ish(走，去)",
    "bridge": "彻底走掉→走到尽头→消亡"
  },
  "permanent": {
    "kind": "extended",
    "roots": "per(贯穿)-man(停留)-ent(具有...性质的)",
    "bridge": "一直停驻不动→永久的"
  },
  "permissible": {
    "kind": "derived",
    "roots": "per(通过，完全)-miss(发送，允许)-ible(可…的)"
  },
  "permission": {
    "kind": "extended",
    "roots": "per(通过)-miss(发送)-ion(名词后缀)",
    "bridge": "送出去放行 → 让其通过 → 许可"
  },
  "persist": {
    "kind": "extended",
    "roots": "per(贯穿)-sist(站立)",
    "bridge": "始终站定不动→不放弃→坚持"
  },
  "persistent": {
    "kind": "extended",
    "roots": "per(贯穿)-sist(站立)-ent(具有...性质的)",
    "bridge": "一直站在那里不动→持续不断→坚持"
  },
  "personality": {
    "kind": "derived",
    "roots": "person(人)-ality(性质)"
  },
  "perspective": {
    "kind": "derived",
    "roots": "per(贯穿)-spect(看)-ive(具有…性质的)"
  },
  "persuasion": {
    "kind": "extended",
    "roots": "per(通过，完全)-suasion(劝说)",
    "bridge": "完全说透对方心里→说服；引申为信念"
  },
  "persuasive": {
    "kind": "derived",
    "roots": "per(贯穿)-suas(劝告)-ive(形容词后缀)"
  },
  "pessimistic": {
    "kind": "derived",
    "roots": "pessim(悲观)-istic(具有...性质的)"
  },
  "petition": {
    "kind": "derived",
    "roots": "pet(寻求)-ition(行为)"
  },
  "philosopher": {
    "kind": "derived",
    "roots": "philo(爱)-soph(智慧)-er(人)"
  },
  "philosophy": {
    "kind": "derived",
    "roots": "philo(爱)-sophy(智慧)"
  },
  "physical": {
    "kind": "extended",
    "roots": "physic(物理)-al(形容词后缀)",
    "bridge": "本指自然→自然的、物质的→身体的"
  },
  "physician": {
    "kind": "extended",
    "roots": "physic(医学)-ian(人)",
    "bridge": "行医之人→专治内科的医生"
  },
  "physicist": {
    "kind": "derived",
    "roots": "physic(物理)-ist(从事…的人)"
  },
  "physiological": {
    "kind": "opaque",
    "roots": "physiolog(生理学)-ical(形容词后缀)",
    "bridge": "整词源自学科名，别硬推词素，直接记“生理的”"
  },
  "planetary": {
    "kind": "derived",
    "roots": "planet(行星)-ary(…的)"
  },
  "plantation": {
    "kind": "derived",
    "roots": "plant(种植)-ation(名词后缀)"
  },
  "platform": {
    "kind": "extended",
    "roots": "plat(平坦)-form(形状)",
    "bridge": "平坦之形→站台平台→公开主张纲领"
  },
  "pluralism": {
    "kind": "derived",
    "roots": "plural(复数)-ism(主义)"
  },
  "poetry": {
    "kind": "derived",
    "roots": "poet(诗人)-ry(名词后缀)"
  },
  "poisonous": {
    "kind": "derived",
    "roots": "poison(毒)-ous(形容词后缀)"
  },
  "politician": {
    "kind": "derived",
    "roots": "politic(政治的)-ian(从事…的人)"
  },
  "politics": {
    "kind": "extended",
    "roots": "polit(政治)-ics(学科)",
    "bridge": "词根本义为城市→城邦事务→政治"
  },
  "pollutant": {
    "kind": "derived",
    "roots": "pollut(污染)-ant(物)"
  },
  "pollution": {
    "kind": "derived",
    "roots": "pollut(污染)-ion(行为/状态)"
  },
  "popularity": {
    "kind": "derived",
    "roots": "popular(流行的)-ity(名词后缀)"
  },
  "popularize": {
    "kind": "derived",
    "roots": "popular(流行)-ize(使成为)"
  },
  "portable": {
    "kind": "derived",
    "roots": "port(携带)-able(可...的)"
  },
  "porter": {
    "kind": "derived",
    "roots": "port(搬运)-er(做...的人)"
  },
  "positive": {
    "kind": "extended",
    "roots": "posit(放置)-ive(有…性质的)",
    "bridge": "放置妥定→确定无疑→积极的"
  },
  "postage": {
    "kind": "derived",
    "roots": "post(邮政)-age(费用)"
  },
  "postpone": {
    "kind": "extended",
    "roots": "post(后)-pone(放置)",
    "bridge": "往后放置→时间后移→推迟"
  },
  "powerful": {
    "kind": "derived",
    "roots": "power(力量)-ful(充满...的)"
  },
  "practicable": {
    "kind": "derived",
    "roots": "practic(实践)-able(可…的)"
  },
  "practically": {
    "kind": "extended",
    "roots": "practical(实际的)-ly(副词后缀)",
    "bridge": "从实际层面看 → 实际上几乎就是 → 几乎、简直"
  },
  "prayer": {
    "kind": "derived",
    "roots": "pray(祈祷)-er(人或物)"
  },
  "precaution": {
    "kind": "derived",
    "roots": "pre(预先)-caution(小心)"
  },
  "precede": {
    "kind": "derived",
    "roots": "pre(前)-cede(走)"
  },
  "precedent": {
    "kind": "derived",
    "roots": "pre(前)-ced(走)-ent(名词后缀)"
  },
  "preceding": {
    "kind": "derived",
    "roots": "pre(在前)-ced(走)-ing(正在...的)"
  },
  "precious": {
    "kind": "derived",
    "roots": "preci(价值)-ous(充满)"
  },
  "precision": {
    "kind": "extended",
    "roots": "precis(精确)-ion(行为或状态)",
    "bridge": "预先切分到位 → 丝毫不差 → 精确"
  },
  "preclude": {
    "kind": "extended",
    "roots": "pre(预先)-clude(关闭)",
    "bridge": "提前关门挡路 → 事先堵死 → 阻止"
  },
  "predecessor": {
    "kind": "extended",
    "roots": "pre(前)-decess(走)-or(人)",
    "bridge": "走在你前头的人 → 先行离开 → 前任"
  },
  "predestine": {
    "kind": "derived",
    "roots": "pre(预先)-destine(注定)"
  },
  "predict": {
    "kind": "derived",
    "roots": "pre(前)-dict(说)"
  },
  "predictable": {
    "kind": "derived",
    "roots": "pre(预先)-dict(说)-able(可…的)"
  },
  "predominant": {
    "kind": "derived",
    "roots": "pre(前)-dominant(支配的)"
  },
  "preface": {
    "kind": "derived",
    "roots": "pre(在前)-face(面)"
  },
  "preferable": {
    "kind": "derived",
    "roots": "prefer(更喜欢)-able(可…的)"
  },
  "preference": {
    "kind": "extended",
    "roots": "pre(预先)-fer(带来)-ence(行为或状态)",
    "bridge": "把某物先带过来→优先选中"
  },
  "pregnant": {
    "kind": "extended",
    "roots": "pre(前)-gnant(生产)",
    "bridge": "临产之前的状态 → 怀孕"
  },
  "prejudice": {
    "kind": "extended",
    "roots": "pre(预先)-jud(判断)-ice(行为或状态)",
    "bridge": "未了解就先下判断 → 成见"
  },
  "premature": {
    "kind": "derived",
    "roots": "pre(预先)-mature(成熟)"
  },
  "premier": {
    "kind": "derived",
    "roots": "pre(前)-mier(第一)"
  },
  "preparation": {
    "kind": "derived",
    "roots": "pre(预先)-par(准备)-ation(…的行为或结果)"
  },
  "preposition": {
    "kind": "derived",
    "roots": "pre(在…之前)-position(位置)"
  },
  "prescient": {
    "kind": "derived",
    "roots": "pre(之前)-sci(知道)-ent(具有…性质的)"
  },
  "prescribe": {
    "kind": "derived",
    "roots": "pre(预先)-scribe(写)"
  },
  "prescription": {
    "kind": "extended",
    "roots": "pre(前)-script(写)-ion(行为、结果)",
    "bridge": "预先写好的单子→处方"
  },
  "presentation": {
    "kind": "derived",
    "roots": "present(呈现)-ation(行为)"
  },
  "presently": {
    "kind": "extended",
    "roots": "present(现在的)-ly(副词后缀)",
    "bridge": "词义古今有别，由现在→不久，直接记两个义项"
  },
  "preserve": {
    "kind": "derived",
    "roots": "pre(预先)-serve(保存)"
  },
  "pressure": {
    "kind": "derived",
    "roots": "press(压)-ure(名词后缀)"
  },
  "prevalence": {
    "kind": "extended",
    "roots": "pre(前)-val(强)-ence(状态)",
    "bridge": "力量居前占上风→普遍盛行→流行"
  },
  "preventive": {
    "kind": "derived",
    "roots": "prevent(预防)-ive(有...性质的)"
  },
  "preview": {
    "kind": "derived",
    "roots": "pre(预先)-view(看)"
  },
  "primary": {
    "kind": "derived",
    "roots": "prim(第一)-ary(具有...性质的)"
  },
  "primitive": {
    "kind": "extended",
    "roots": "prim(第一)-itive(形容词后缀)",
    "bridge": "排在最先出现 → 时间最久远 → 原始的、早期的"
  },
  "principle": {
    "kind": "extended",
    "roots": "prin(第一)-cip(取)-le(名词后缀)",
    "bridge": "取在最前的 → 根本的东西 → 原则"
  },
  "priority": {
    "kind": "derived",
    "roots": "prior(优先的)-ity(性质)"
  },
  "privacy": {
    "kind": "derived",
    "roots": "priv(私人)-acy(性质)"
  },
  "private": {
    "kind": "derived",
    "roots": "priv(私人的)-ate(具有...的)"
  },
  "procedure": {
    "kind": "derived",
    "roots": "pro(向前)-ced(走)-ure(名词后缀)"
  },
  "proceed": {
    "kind": "derived",
    "roots": "pro(向前)-ceed(走)"
  },
  "proceeding": {
    "kind": "extended",
    "roots": "pro(向前)-ceed(走)-ing(行为)",
    "bridge": "向前走→逐步进行的程序→诉讼"
  },
  "process": {
    "kind": "derived",
    "roots": "pro(向前)-cess(走)"
  },
  "processing": {
    "kind": "derived",
    "roots": "process(处理)-ing(行为)"
  },
  "proclaim": {
    "kind": "derived",
    "roots": "pro(向前)-claim(喊)"
  },
  "product": {
    "kind": "derived",
    "roots": "pro(向前)-duct(引导)"
  },
  "productive": {
    "kind": "derived",
    "roots": "pro(向前)-duct(引导)-ive(有...性质的)"
  },
  "productivity": {
    "kind": "derived",
    "roots": "product(产品)-ivity(名词后缀)"
  },
  "profess": {
    "kind": "derived",
    "roots": "pro(向前)-fess(说)"
  },
  "profession": {
    "kind": "extended",
    "roots": "pro(向前)-fess(说)-ion(…的行为或结果)",
    "bridge": "向前公开说出誓言 → 以此立业 → 职业"
  },
  "professional": {
    "kind": "derived",
    "roots": "profess(宣称)-ion(名词后缀)-al(形容词后缀)"
  },
  "profitable": {
    "kind": "derived",
    "roots": "profit(利润)-able(可…的)"
  },
  "profound": {
    "kind": "extended",
    "roots": "pro(向前)-found(底部)",
    "bridge": "向下探到底 → 极深 → 深刻"
  },
  "progressive": {
    "kind": "derived",
    "roots": "pro(向前)-gress(行走)-ive(有…性质的)"
  },
  "prohibit": {
    "kind": "extended",
    "roots": "pro(向前)-hibit(持有)",
    "bridge": "提前持住拦在前→不准→禁止"
  },
  "project": {
    "kind": "derived",
    "roots": "pro(向前)-ject(投掷)"
  },
  "prolong": {
    "kind": "derived",
    "roots": "pro(向前)-long(长)"
  },
  "prominent": {
    "kind": "extended",
    "roots": "pro(向前)-min(突出)-ent(具有…性质的)",
    "bridge": "向前突出之物 → 显眼 → 杰出的"
  },
  "promising": {
    "kind": "extended",
    "roots": "promis(承诺)-ing(形容词后缀)",
    "bridge": "给出的承诺→预示好结果→有希望的"
  },
  "pronoun": {
    "kind": "derived",
    "roots": "pro(代替)-noun(名词)"
  },
  "propel": {
    "kind": "derived",
    "roots": "pro(向前)-pel(推)"
  },
  "property": {
    "kind": "extended",
    "roots": "proper(自己的)-ty(性质)",
    "bridge": "自己拥有的东西→归你所有→财产"
  },
  "proportional": {
    "kind": "derived",
    "roots": "proportion(比例)-al(形容词后缀)"
  },
  "proposal": {
    "kind": "extended",
    "roots": "pro(向前)-pos(放置)-al(名词后缀)",
    "bridge": "把想法摆到面前→提议；婚事也这么提"
  },
  "propose": {
    "kind": "derived",
    "roots": "pro(向前)-pose(放置)"
  },
  "prospect": {
    "kind": "extended",
    "roots": "pro(向前)-spect(看)",
    "bridge": "向前看 → 远望所见的景象与未来可能"
  },
  "prospective": {
    "kind": "derived",
    "roots": "prospect(前景)-ive(有…性质的)"
  },
  "prosperity": {
    "kind": "derived",
    "roots": "prosper(繁荣)-ity(性质)"
  },
  "prosperous": {
    "kind": "derived",
    "roots": "prosper(繁荣)-ous(具有...的)"
  },
  "protection": {
    "kind": "derived",
    "roots": "pro(向前)-tect(覆盖)-ion(名词后缀)"
  },
  "protective": {
    "kind": "derived",
    "roots": "protect(保护)-ive(形容词后缀)"
  },
  "protest": {
    "kind": "extended",
    "roots": "pro(向前)-test(证明)",
    "bridge": "向前作证 → 当众表明反对 → 抗议"
  },
  "prototype": {
    "kind": "derived",
    "roots": "proto(原始)-type(类型)"
  },
  "providing": {
    "kind": "extended",
    "roots": "provid(提供)-ing(现在分词后缀)",
    "bridge": "先备好条件再说→倘若"
  },
  "provocative": {
    "kind": "extended",
    "roots": "pro(向前，在前)-voc(叫喊，声音)-ative(有…性质的)",
    "bridge": "叫喊到面前 → 激起强烈反应 → 挑衅的"
  },
  "provoke": {
    "kind": "extended",
    "roots": "pro(向前)-voke(叫喊)",
    "bridge": "朝着人叫喊 → 挑起情绪 → 激怒"
  },
  "psychiatrist": {
    "kind": "derived",
    "roots": "psych(心理)-iatrist(医生)"
  },
  "psychological": {
    "kind": "derived",
    "roots": "psycho(心理)-logical(...学的)"
  },
  "publication": {
    "kind": "derived",
    "roots": "public(公共的)-ation(行为/结果)"
  },
  "publicity": {
    "kind": "derived",
    "roots": "public(公众的)-ity(名词后缀)"
  },
  "purify": {
    "kind": "derived",
    "roots": "pur(纯净)-ify(使...化)"
  },
  "qualify": {
    "kind": "extended",
    "roots": "qual(某种性质)-ify(使成为)",
    "bridge": "使具备应有性质 → 达标、合格"
  },
  "qualitative": {
    "kind": "derived",
    "roots": "qualit(性质)-ative(的)"
  },
  "quantify": {
    "kind": "derived",
    "roots": "quant(数量)-ify(使成为)"
  },
  "quantitative": {
    "kind": "derived",
    "roots": "quant(数量)-itative(有...性质的)"
  },
  "quarterly": {
    "kind": "derived",
    "roots": "quarter(季度)-ly(每…的)"
  },
  "questionnaire": {
    "kind": "derived",
    "roots": "question(问题)-naire(集合)"
  },
  "quotation": {
    "kind": "extended",
    "roots": "quot(引用)-ation(行为或结果)",
    "bridge": "本指标记章节数 → 标出某处文字 → 引用"
  },
  "radiant": {
    "kind": "derived",
    "roots": "radi(光线)-ant(具有…性质的)"
  },
  "radiate": {
    "kind": "derived",
    "roots": "radi(光线，辐射)-ate(使成为)"
  },
  "radiation": {
    "kind": "derived",
    "roots": "radi(辐射)-ation(行为或过程)"
  },
  "radical": {
    "kind": "derived",
    "roots": "radic(根)-al(形容词后缀)"
  },
  "radioactive": {
    "kind": "derived",
    "roots": "radio(放射)-active(活跃的)"
  },
  "railroad": {
    "kind": "derived",
    "roots": "rail(铁轨)-road(路)"
  },
  "railway": {
    "kind": "derived",
    "roots": "rail(铁轨)-way(路)"
  },
  "rainbow": {
    "kind": "derived",
    "roots": "rain(雨)-bow(弓)"
  },
  "rarely": {
    "kind": "derived",
    "roots": "rare(稀少的)-ly(…地)"
  },
  "rating": {
    "kind": "derived",
    "roots": "rat(评估)-ing(行为或结果)"
  },
  "react": {
    "kind": "derived",
    "roots": "re(再，又)-act(行动)"
  },
  "reaction": {
    "kind": "derived",
    "roots": "re(再次)-action(行动)"
  },
  "reaffirm": {
    "kind": "derived",
    "roots": "re(再次)-affirm(确认)"
  },
  "realistic": {
    "kind": "derived",
    "roots": "real(真实的)-istic(形容词后缀)"
  },
  "reality": {
    "kind": "derived",
    "roots": "real(真实的)-ity(性质，状态)"
  },
  "reasonable": {
    "kind": "extended",
    "roots": "reason(理由)-able(可的)",
    "bridge": "有理由可讲 → 合理的"
  },
  "reassess": {
    "kind": "derived",
    "roots": "re(再)-assess(评估)"
  },
  "reassure": {
    "kind": "derived",
    "roots": "re(再次)-assure(保证)"
  },
  "rebellion": {
    "kind": "derived",
    "roots": "rebel(反叛)-lion(行为，状态)"
  },
  "rebuild": {
    "kind": "derived",
    "roots": "re(再次)-build(建造)"
  },
  "recall": {
    "kind": "derived",
    "roots": "re(再)-call(叫)"
  },
  "recede": {
    "kind": "derived",
    "roots": "re(向后)-cede(走)"
  },
  "receiver": {
    "kind": "derived",
    "roots": "receiv(接收)-er(物/人)"
  },
  "recently": {
    "kind": "derived",
    "roots": "recent(最近的)-ly(…地)"
  },
  "reception": {
    "kind": "derived",
    "roots": "recept(接收)-ion(名词后缀)"
  },
  "recession": {
    "kind": "derived",
    "roots": "re(向后)-cess(走)-ion(行为结果)"
  },
  "reciprocal": {
    "kind": "opaque",
    "roots": "re(相互)-cip(拿)-rocal(…的)",
    "bridge": "词形特殊，别硬推；回拿互给 → 直接记“互惠的”"
  },
  "recite": {
    "kind": "extended",
    "roots": "re(再次)-cite(引用)",
    "bridge": "一遍遍引述→背诵"
  },
  "reckless": {
    "kind": "derived",
    "roots": "reck(顾虑)-less(没有)"
  },
  "reclaim": {
    "kind": "derived",
    "roots": "re(再次)-claim(喊叫)"
  },
  "recognition": {
    "kind": "extended",
    "roots": "re(再，又)-cogn(知道)-ition(名词后缀)",
    "bridge": "再认出、重新知道 → 认出、承认"
  },
  "recognize": {
    "kind": "extended",
    "roots": "re(再)-cogn(知道)-ize(动词后缀)",
    "bridge": "再度认出已知的 → 确认并承认"
  },
  "recommend": {
    "kind": "extended",
    "roots": "re(再次)-commend(推荐)",
    "bridge": "一再称赞某人 → 把人推举出去 → 推荐"
  },
  "recommendation": {
    "kind": "derived",
    "roots": "re(再次)-commend(推荐)-ation(行为或结果)"
  },
  "reconciliation": {
    "kind": "extended",
    "roots": "re(再次)-concil(和解)-iation(名词后缀)",
    "bridge": "议事拉拢 → 使双方重新聚拢 → 和解"
  },
  "recorder": {
    "kind": "derived",
    "roots": "re(回，再)-cord(记录)-er(人或物)"
  },
  "recover": {
    "kind": "extended",
    "roots": "re(再)-cover(覆盖)",
    "bridge": "重新盖住失去的→取回→恢复如初"
  },
  "recreational": {
    "kind": "derived",
    "roots": "recreation(娱乐)-al(形容词后缀)"
  },
  "rectangular": {
    "kind": "derived",
    "roots": "rect(直)-angular(角的)"
  },
  "rectify": {
    "kind": "extended",
    "roots": "rect(直)-ify(使成为)",
    "bridge": "使变直 → 拉回正道 → 纠正"
  },
  "recur": {
    "kind": "extended",
    "roots": "re(再)-cur(发生)",
    "bridge": "跑回来→再次出现→重现"
  },
  "recycle": {
    "kind": "derived",
    "roots": "re(再次)-cycle(循环)"
  },
  "reference": {
    "kind": "derived",
    "roots": "refer(参考)-ence(名词后缀)"
  },
  "refine": {
    "kind": "extended",
    "roots": "re(再次)-fine(好的；精炼)",
    "bridge": "再加工提纯变精 → 精炼 → 完善"
  },
  "reflection": {
    "kind": "extended",
    "roots": "re(再次)-flect(弯曲)-ion(行为或结果)",
    "bridge": "光弯折回来→成倒影，心弯回→反省"
  },
  "reform": {
    "kind": "derived",
    "roots": "re(再次)-form(形状)"
  },
  "refresh": {
    "kind": "extended",
    "roots": "re(再)-fresh(新鲜的)",
    "bridge": "再添新鲜之气→恢复精神活力"
  },
  "refreshment": {
    "kind": "extended",
    "roots": "refresh(恢复)-ment(状态)",
    "bridge": "恢复精神→恢复精力的饮食→茶点"
  },
  "refuge": {
    "kind": "extended",
    "roots": "re(回)-fuge(逃)",
    "bridge": "逃回之处 → 可躲藏的地方 → 庇护所"
  },
  "refund": {
    "kind": "derived",
    "roots": "re(回)-fund(资金)"
  },
  "refusal": {
    "kind": "derived",
    "roots": "refus(拒绝)-al(行为，结果)"
  },
  "refute": {
    "kind": "extended",
    "roots": "re(回)-fute(打)",
    "bridge": "打回去 → 把说法顶回去 → 驳斥"
  },
  "regarding": {
    "kind": "extended",
    "roots": "regard(关于)-ing(介词后缀)",
    "bridge": "看待某事 → 转作介词 → 关于"
  },
  "regardless": {
    "kind": "extended",
    "roots": "regard(关心)-less(无，不)",
    "bridge": "不加关心 → 置之不理 → 不管怎样"
  },
  "regenerate": {
    "kind": "derived",
    "roots": "re(再次)-generate(产生)"
  },
  "register": {
    "kind": "opaque",
    "roots": "re(回)-gist(记录)-er(动词后缀)",
    "bridge": "拆解牵强，非真词源，词义已演化，直接记登记"
  },
  "regulate": {
    "kind": "derived",
    "roots": "regul(规则)-ate(使成为)"
  },
  "regulation": {
    "kind": "derived",
    "roots": "regulat(调节)-ion(名词后缀)"
  },
  "reject": {
    "kind": "derived",
    "roots": "re(回)-ject(投掷)"
  },
  "rejection": {
    "kind": "extended",
    "roots": "re(回)-ject(投掷)-ion(行为)",
    "bridge": "扔回去 → 不予接受 → 拒绝"
  },
  "relationship": {
    "kind": "derived",
    "roots": "relation(关系)-ship(状态)"
  },
  "relative": {
    "kind": "extended",
    "roots": "re(回)-lat(携带)-ive(有…性质的)",
    "bridge": "带回关联→相关的；同源者即亲属"
  },
  "relax": {
    "kind": "extended",
    "roots": "re(再)-lax(放松)",
    "bridge": "彻底松开 → 不再紧绷 → 放松"
  },
  "relay": {
    "kind": "extended",
    "roots": "re(再)-lay(放置)",
    "bridge": "再次放置传递 → 中继、接力"
  },
  "relegate": {
    "kind": "extended",
    "roots": "re(向后)-leg(送)-ate(使…)",
    "bridge": "向后送去 → 降级、贬黜"
  },
  "reliable": {
    "kind": "derived",
    "roots": "reli(依赖)-able(能够...的)"
  },
  "reliance": {
    "kind": "extended",
    "roots": "re(回)-li(绑)-ance(行为/状态)",
    "bridge": "绑回原处不松开→信赖依靠"
  },
  "religious": {
    "kind": "derived",
    "roots": "religi(宗教)-ous(具有…性质的)"
  },
  "reluctance": {
    "kind": "extended",
    "roots": "re(回)-luct(挣扎)-ance(状态)",
    "bridge": "来回挣扎不前→内心抗拒→不愿"
  },
  "remark": {
    "kind": "extended",
    "roots": "re(再次)-mark(标记)",
    "bridge": "再次做记号→标记出来→评论"
  },
  "remarkable": {
    "kind": "extended",
    "roots": "re(再)-mark(标记)-able(可...的)",
    "bridge": "一再被标记→引人注目→非凡的"
  },
  "remind": {
    "kind": "extended",
    "roots": "re(再次)-mind(注意)",
    "bridge": "再次唤起于心 → 使人想起 → 提醒"
  },
  "remonstrate": {
    "kind": "extended",
    "roots": "re(再)-monstr(展示)-ate(动词后缀)",
    "bridge": "把不满展示出来 → 当面表明 → 抗议"
  },
  "removal": {
    "kind": "derived",
    "roots": "re(再，又)-mov(移动)-al(…的行为)"
  },
  "renaissance": {
    "kind": "derived",
    "roots": "re(再次)-naiss(出生)-ance(状态)"
  },
  "renew": {
    "kind": "derived",
    "roots": "re(再次)-new(新的)"
  },
  "repay": {
    "kind": "derived",
    "roots": "re(再次)-pay(支付)"
  },
  "repel": {
    "kind": "derived",
    "roots": "re(回)-pel(推)"
  },
  "repetition": {
    "kind": "derived",
    "roots": "re(再次)-pet(寻求)-ition(行为或过程)"
  },
  "replace": {
    "kind": "extended",
    "roots": "re(再次)-place(放置)",
    "bridge": "放回原位 → 顶替其位 → 取代"
  },
  "replacement": {
    "kind": "derived",
    "roots": "replace(代替)-ment(名词后缀)"
  },
  "reporter": {
    "kind": "derived",
    "roots": "re(再次)-port(报告)-er(人)"
  },
  "represent": {
    "kind": "extended",
    "roots": "re(再次)-present(呈现)",
    "bridge": "呈现在前 → 代其出面 → 代表、象征"
  },
  "representative": {
    "kind": "extended",
    "roots": "re(再次)-present(呈现)-ative(有…性质的)",
    "bridge": "再次呈现出来的人 → 替人呈现意见 → 代表"
  },
  "repression": {
    "kind": "derived",
    "roots": "re(回)-press(压)-ion(行为)"
  },
  "reproduce": {
    "kind": "derived",
    "roots": "re(再次)-produce(生产)"
  },
  "republican": {
    "kind": "derived",
    "roots": "republic(共和国)-an(…的/人)"
  },
  "requirement": {
    "kind": "derived",
    "roots": "require(要求)-ment(名词后缀)"
  },
  "resemblance": {
    "kind": "extended",
    "roots": "re(再次)-sembl(相似)-ance(状态)",
    "bridge": "反复呈现相似 → 长得像 → 形似"
  },
  "reservation": {
    "kind": "derived",
    "roots": "re(回)-serv(保留)-ation(行为/状态)"
  },
  "reserve": {
    "kind": "derived",
    "roots": "re(再)-serve(保留)"
  },
  "reservoir": {
    "kind": "derived",
    "roots": "re(回，再)-serv(保存)-oir(场所)"
  },
  "residence": {
    "kind": "extended",
    "roots": "re(再，又)-sid(坐)-ence(名词后缀)",
    "bridge": "re 此处非「再」；坐下安顿不走了 → 住处"
  },
  "resident": {
    "kind": "derived",
    "roots": "resid(居住)-ent(人/形容词后缀)"
  },
  "residential": {
    "kind": "derived",
    "roots": "resident(居民)-ial(属于...的)"
  },
  "resist": {
    "kind": "extended",
    "roots": "re(相反)-sist(站立)",
    "bridge": "反着站稳不退让→抵抗"
  },
  "resistance": {
    "kind": "derived",
    "roots": "re(反对)-sist(站立)-ance(状态)"
  },
  "resistant": {
    "kind": "derived",
    "roots": "resist(抵抗)-ant(具有…性质的)"
  },
  "resolution": {
    "kind": "extended",
    "roots": "re(再)-solut(解决)-ion(名词后缀)",
    "bridge": "重新松解→解开问题→下决心"
  },
  "resource": {
    "kind": "extended",
    "roots": "re(再次)-source(来源)",
    "bridge": "反复涌出之物 → 可取用的来源 → 资源"
  },
  "respect": {
    "kind": "extended",
    "roots": "re(再次)-spect(看)",
    "bridge": "回头反复看顾 → 重视 → 尊敬"
  },
  "respective": {
    "kind": "extended",
    "roots": "re(回)-spect(看)-ive(有...性质的)",
    "bridge": "回头看各自的 → 分开的 → 各自的"
  },
  "respectively": {
    "kind": "extended",
    "roots": "re(回)-spect(看)-ive(形容词后缀)-ly(副词后缀)",
    "bridge": "回头看各自对应 → 一个对一个 → 分别地"
  },
  "respondent": {
    "kind": "derived",
    "roots": "respond(回答)-ent(做…的人)"
  },
  "response": {
    "kind": "extended",
    "roots": "re(回)-sponse(承诺)",
    "bridge": "回以承诺→作出回应→回答、反应"
  },
  "responsive": {
    "kind": "extended",
    "roots": "re(回)-spons(承诺)-ive(形容词后缀)",
    "bridge": "能回应承诺→反应灵敏→响应的"
  },
  "restless": {
    "kind": "derived",
    "roots": "rest(休息)-less(无)"
  },
  "restrain": {
    "kind": "extended",
    "roots": "re(再次)-strain(拉紧)",
    "bridge": "向后拉紧缰绳→限制、遏制"
  },
  "restrict": {
    "kind": "derived",
    "roots": "re(回)-strict(拉紧)"
  },
  "resultant": {
    "kind": "derived",
    "roots": "result(结果)-ant(形容词后缀)"
  },
  "retain": {
    "kind": "extended",
    "roots": "re(再次)-tain(保持)",
    "bridge": "拿回来握住不放 → 保留"
  },
  "retention": {
    "kind": "derived",
    "roots": "re(回，再)-tent(持有)-ion(行为，状态)"
  },
  "retort": {
    "kind": "extended",
    "roots": "re(回)-tort(扭)",
    "bridge": "话被扭回原处 → 回嘴 → 反驳"
  },
  "retrieve": {
    "kind": "extended",
    "roots": "re(重新)-trieve(找到)",
    "bridge": "重新找回失去之物 → 取回、挽回"
  },
  "retrospect": {
    "kind": "derived",
    "roots": "retro(向后)-spect(看)"
  },
  "reunion": {
    "kind": "derived",
    "roots": "re(再次)-union(联合)"
  },
  "revelation": {
    "kind": "derived",
    "roots": "revelat(揭示)-ion(行为/状态)"
  },
  "revenge": {
    "kind": "derived",
    "roots": "re(再次)-venge(报仇)"
  },
  "reverse": {
    "kind": "extended",
    "roots": "re(向后)-verse(转)",
    "bridge": "往回转→倒转→彻底推翻"
  },
  "revise": {
    "kind": "derived",
    "roots": "re(再)-vise(看)"
  },
  "revive": {
    "kind": "derived",
    "roots": "re(再次)-vive(活)"
  },
  "revolutionary": {
    "kind": "extended",
    "roots": "re(再)-volution(旋转，革命)-ary(形容词后缀)",
    "bridge": "回旋翻转 → 推翻旧局 → 革命的"
  },
  "revolve": {
    "kind": "derived",
    "roots": "re(再次)-volve(转)"
  },
  "rivalry": {
    "kind": "derived",
    "roots": "rival(对手)-ry(名词后缀)"
  },
  "roller": {
    "kind": "derived",
    "roots": "roll(滚动)-er(人或物)"
  },
  "rotary": {
    "kind": "derived",
    "roots": "rot(旋转)-ary(与...有关)"
  },
  "rotate": {
    "kind": "derived",
    "roots": "rot(旋转)-ate(使成为)"
  },
  "routine": {
    "kind": "extended",
    "roots": "rout(路线)-ine(属于…的)",
    "bridge": "按固定路线走→固定程序→例行的"
  },
  "royalty": {
    "kind": "extended",
    "roots": "royal(王室的)-ty(名词后缀)",
    "bridge": "王室的→王族→王室授权收入即版税"
  },
  "rupture": {
    "kind": "derived",
    "roots": "rupt(断裂)-ure(行为或结果)"
  },
  "safeguard": {
    "kind": "derived",
    "roots": "safe(安全)-guard(保护)"
  },
  "sailor": {
    "kind": "derived",
    "roots": "sail(航行)-or(人)"
  },
  "saleable": {
    "kind": "derived",
    "roots": "sale(销售)-able(可...的)"
  },
  "salesman": {
    "kind": "derived",
    "roots": "sales(销售)-man(人)"
  },
  "salvation": {
    "kind": "derived",
    "roots": "salv(救)-ation(行为，结果)"
  },
  "saving": {
    "kind": "derived",
    "roots": "sav(节省)-ing(动名词后缀)"
  },
  "scarcely": {
    "kind": "derived",
    "roots": "scarce(缺乏的)-ly(副词后缀)"
  },
  "scenery": {
    "kind": "derived",
    "roots": "scene(场景)-ry(集合名词后缀)"
  },
  "scholar": {
    "kind": "derived",
    "roots": "schol(学习)-ar(人)"
  },
  "scholarship": {
    "kind": "extended",
    "roots": "scholar(学者)-ship(身份、状态)",
    "bridge": "学者身份→学者之学问→资助学习的奖学金"
  },
  "sculpture": {
    "kind": "derived",
    "roots": "sculpt(雕刻)-ure(名词后缀)"
  },
  "secondary": {
    "kind": "derived",
    "roots": "second(第二)-ary(形容词后缀)"
  },
  "section": {
    "kind": "extended",
    "roots": "sect(切)-ion(名词后缀)",
    "bridge": "切分后得到的一段→部分、章节"
  },
  "secure": {
    "kind": "extended",
    "roots": "se(分开)-cure(关心)",
    "bridge": "不必挂心 → 安心无忧 → 安全"
  },
  "security": {
    "kind": "extended",
    "roots": "se(分开)-cur(关心)-ity(名词后缀)",
    "bridge": "无牵挂不必担心→安全无虞"
  },
  "seemingly": {
    "kind": "derived",
    "roots": "seeming(表面上的)-ly(地)"
  },
  "segregate": {
    "kind": "derived",
    "roots": "se(分开)-greg(群体)-ate(使…)"
  },
  "select": {
    "kind": "derived",
    "roots": "se(分开)-lect(选择)"
  },
  "selection": {
    "kind": "derived",
    "roots": "select(选择)-ion(名词后缀)"
  },
  "selfish": {
    "kind": "derived",
    "roots": "self(自己)-ish(形容词后缀)"
  },
  "semiconductor": {
    "kind": "derived",
    "roots": "semi(半)-conductor(导体)"
  },
  "senior": {
    "kind": "extended",
    "roots": "sen(老的)-ior(比较级后缀)",
    "bridge": "更老→年长→资格老地位高"
  },
  "sensation": {
    "kind": "derived",
    "roots": "sens(感觉)-ation(名词后缀)"
  },
  "sensational": {
    "kind": "extended",
    "roots": "sens(感觉)-ation(行为/状态)-al(...的)",
    "bridge": "强烈刺激感觉 → 制造轰动 → 轰动的"
  },
  "sensible": {
    "kind": "extended",
    "roots": "sens(感觉)-ible(能…的)",
    "bridge": "能感知→能理性感知→明智的"
  },
  "sensitive": {
    "kind": "derived",
    "roots": "sens(感觉)-itive(有…性质的)"
  },
  "sentiment": {
    "kind": "extended",
    "roots": "sent(感觉)-iment(名词后缀)",
    "bridge": "内心的感受 → 情绪与看法"
  },
  "serial": {
    "kind": "derived",
    "roots": "seri(系列)-al(的)"
  },
  "setback": {
    "kind": "extended",
    "roots": "set(放置)-back(向后)",
    "bridge": "被放置向后 → 前进受阻"
  },
  "setting": {
    "kind": "extended",
    "roots": "set(放置)-ting(名词后缀)",
    "bridge": "安置的处所→环境与背景"
  },
  "settlement": {
    "kind": "derived",
    "roots": "settle(解决)-ment(行为或结果)"
  },
  "sexism": {
    "kind": "derived",
    "roots": "sex(性别)-ism(主义，偏见)"
  },
  "sexual": {
    "kind": "derived",
    "roots": "sex(性)-ual(形容词后缀)"
  },
  "shipment": {
    "kind": "derived",
    "roots": "ship(船，运输)-ment(行为或结果)"
  },
  "shortage": {
    "kind": "extended",
    "roots": "short(短的)-age(状态或数量)",
    "bridge": "长度不够→分量不足→短缺"
  },
  "shortcoming": {
    "kind": "extended",
    "roots": "short(短)-coming(到来)",
    "bridge": "赶不上应到的程度→有所欠缺→缺点"
  },
  "shortly": {
    "kind": "extended",
    "roots": "short(短的)-ly(副词后缀)",
    "bridge": "时间很短很短→转眼就到→不久"
  },
  "shutter": {
    "kind": "derived",
    "roots": "shut(关闭)-ter(物)"
  },
  "sightseeing": {
    "kind": "extended",
    "roots": "sight(观光)-seeing(看)",
    "bridge": "边走边看景象 → 观光游览"
  },
  "signature": {
    "kind": "derived",
    "roots": "sign(标记)-ature(行为/结果)"
  },
  "signify": {
    "kind": "derived",
    "roots": "sign(标记)-ify(使成为)"
  },
  "similarly": {
    "kind": "derived",
    "roots": "similar(相似的)-ly(…地)"
  },
  "simplicity": {
    "kind": "derived",
    "roots": "simpl(简单)-icity(性质)"
  },
  "simplify": {
    "kind": "derived",
    "roots": "simpl(简单)-ify(使...化)"
  },
  "simultaneous": {
    "kind": "derived",
    "roots": "simul(相同)-taneous(形容词后缀)"
  },
  "singular": {
    "kind": "extended",
    "roots": "singul(单一)-ar(形容词后缀)",
    "bridge": "单一无类 → 独一无二 → 非凡奇特"
  },
  "situated": {
    "kind": "derived",
    "roots": "situat(位于)-ed(形容词后缀)"
  },
  "skeptical": {
    "kind": "derived",
    "roots": "skeptic(怀疑者)-al(…的)"
  },
  "skilled": {
    "kind": "derived",
    "roots": "skill(技能)-ed(具有...的)"
  },
  "skillful": {
    "kind": "derived",
    "roots": "skill(技能)-ful(充满的)"
  },
  "slippery": {
    "kind": "derived",
    "roots": "slipp(滑)-ery(有…性质的)"
  },
  "so-called": {
    "kind": "derived",
    "roots": "so(如此)-called(被称为)"
  },
  "socialism": {
    "kind": "derived",
    "roots": "social(社会的)-ism(主义)"
  },
  "socialist": {
    "kind": "derived",
    "roots": "social(社会的)-ist(…主义者)"
  },
  "sociology": {
    "kind": "derived",
    "roots": "soci(社会)-ology(学科)"
  },
  "software": {
    "kind": "derived",
    "roots": "soft(软的)-ware(制品)"
  },
  "solar": {
    "kind": "derived",
    "roots": "sol(太阳)-ar(与...有关的)"
  },
  "solicitor": {
    "kind": "extended",
    "roots": "solicit(请求，招揽)-or(人)",
    "bridge": "招揽诉讼事务的人→律师"
  },
  "solitary": {
    "kind": "derived",
    "roots": "sol(单独)-itary(形容词后缀)"
  },
  "somehow": {
    "kind": "derived",
    "roots": "some(某个)-how(方式)"
  },
  "spacecraft": {
    "kind": "derived",
    "roots": "space(空间)-craft(船、飞行器)"
  },
  "sparkle": {
    "kind": "derived",
    "roots": "spark(火花)-le(反复动作)"
  },
  "specialist": {
    "kind": "derived",
    "roots": "special(专门的)-ist(人)"
  },
  "specialize": {
    "kind": "derived",
    "roots": "special(专门的)-ize(使成为)"
  },
  "specialty": {
    "kind": "derived",
    "roots": "special(特别的)-ty(名词后缀)"
  },
  "specifically": {
    "kind": "derived",
    "roots": "specific(具体的)-ally(以...方式)"
  },
  "specification": {
    "kind": "extended",
    "roots": "spec(看)-ification(使成为)",
    "bridge": "细看查明 → 写明确切要求 → 规格"
  },
  "specify": {
    "kind": "extended",
    "roots": "spec(看)-ify(使成为)",
    "bridge": "看清认准某物→把目标挑明→具体指定"
  },
  "spectacle": {
    "kind": "derived",
    "roots": "spect(看)-acle(事物)"
  },
  "spectacular": {
    "kind": "extended",
    "roots": "spectac(看)-ular(形容词后缀)",
    "bridge": "引人去看的 → 看了惊叹 → 壮观的"
  },
  "spectator": {
    "kind": "derived",
    "roots": "spect(看)-ator(做…的人)"
  },
  "speculate": {
    "kind": "extended",
    "roots": "specul(观察)-ate(做)",
    "bridge": "观察→凭所见推断→推测；再引申为投机"
  },
  "spelling": {
    "kind": "derived",
    "roots": "spell(拼写)-ing(动名词后缀)"
  },
  "spiritual": {
    "kind": "derived",
    "roots": "spirit(精神)-ual(与…有关的)"
  },
  "spokesman": {
    "kind": "derived",
    "roots": "spokes(发言)-man(人)"
  },
  "staircase": {
    "kind": "derived",
    "roots": "stair(楼梯)-case(容器，箱)"
  },
  "standpoint": {
    "kind": "derived",
    "roots": "stand(站立)-point(点)"
  },
  "statement": {
    "kind": "derived",
    "roots": "state(陈述)-ment(行为结果)"
  },
  "statesman": {
    "kind": "extended",
    "roots": "states(国家)-man(人)",
    "bridge": "操持国家之事的人 → 有远见的政治家"
  },
  "stationary": {
    "kind": "derived",
    "roots": "station(位置，站)-ary(与...有关的)"
  },
  "steamer": {
    "kind": "derived",
    "roots": "steam(蒸汽)-er(做…的人或物)"
  },
  "stereotype": {
    "kind": "extended",
    "roots": "stereo(固定的，立体的)-type(类型)",
    "bridge": "立体铅版印出来一模一样 → 千篇一律的固定印象"
  },
  "straightforward": {
    "kind": "extended",
    "roots": "straight(直的)-forward(向前)",
    "bridge": "一直向前 → 不绕弯子 → 坦率易懂"
  },
  "strategic": {
    "kind": "derived",
    "roots": "strateg(战略)-ic(具有…性质的)"
  },
  "streamline": {
    "kind": "extended",
    "roots": "stream(流)-line(线)",
    "bridge": "做成流线以减阻力 → 引申为精简高效"
  },
  "strengthen": {
    "kind": "derived",
    "roots": "strength(力量)-en(使成为)"
  },
  "striking": {
    "kind": "extended",
    "roots": "strik(打击)-ing(...的)",
    "bridge": "像被击中般震到人 → 引人注目"
  },
  "structure": {
    "kind": "derived",
    "roots": "struct(建造)-ure(名词后缀)"
  },
  "subculture": {
    "kind": "derived",
    "roots": "sub(下，次)-culture(文化)"
  },
  "subject": {
    "kind": "extended",
    "roots": "sub(在下面)-ject(投掷)",
    "bridge": "被扔在下面 → 受支配 → 隶属"
  },
  "subjective": {
    "kind": "extended",
    "roots": "sub(下)-ject(投)-ive(有...性质的)",
    "bridge": "投于其下受制者→立足于自身→主观的"
  },
  "submarine": {
    "kind": "derived",
    "roots": "sub(下)-marine(海洋的)"
  },
  "submerge": {
    "kind": "derived",
    "roots": "sub(在下面)-merge(浸没)"
  },
  "submit": {
    "kind": "extended",
    "roots": "sub(下)-mit(送)",
    "bridge": "把东西送到上级 → 提交；甘居人下 → 服从"
  },
  "subordinate": {
    "kind": "extended",
    "roots": "sub(下)-ordin(顺序)-ate(的)",
    "bridge": "排在顺序之下 → 位次靠后 → 下属次要"
  },
  "subscribe": {
    "kind": "extended",
    "roots": "sub(在下面)-scribe(写)",
    "bridge": "在下面签名→认可加入→订阅"
  },
  "subsequent": {
    "kind": "derived",
    "roots": "sub(在…之后)-sequent(跟随)"
  },
  "substance": {
    "kind": "extended",
    "roots": "sub(下)-stance(站立)",
    "bridge": "站在下面撑住 → 有根基的东西 → 实质"
  },
  "substitute": {
    "kind": "extended",
    "roots": "sub(在…下)-stitute(建立)",
    "bridge": "置于下方备换之物 → 顶替原位 → 代替"
  },
  "subtract": {
    "kind": "extended",
    "roots": "sub(向下)-tract(拉)",
    "bridge": "从底下拉走一部分→减去"
  },
  "suburb": {
    "kind": "derived",
    "roots": "sub(下)-urb(城市)"
  },
  "subway": {
    "kind": "derived",
    "roots": "sub(下)-way(路)"
  },
  "succession": {
    "kind": "derived",
    "roots": "suc(在...之后)-cess(走)-ion(名词后缀)"
  },
  "suffice": {
    "kind": "extended",
    "roots": "suf(在下面)-fice(做)",
    "bridge": "在底下做足→备齐了→足够"
  },
  "sufficient": {
    "kind": "extended",
    "roots": "suf(在...之下)-fic(做)-ient(具有...性质的)",
    "bridge": "在下面悄悄做足 → 备够 → 足够的"
  },
  "suggestion": {
    "kind": "derived",
    "roots": "suggest(建议)-ion(行为或状态)"
  },
  "suicide": {
    "kind": "derived",
    "roots": "sui(自己)-cide(杀)"
  },
  "sunlight": {
    "kind": "derived",
    "roots": "sun(太阳)-light(光)"
  },
  "sunrise": {
    "kind": "derived",
    "roots": "sun(太阳)-rise(升起)"
  },
  "sunset": {
    "kind": "derived",
    "roots": "sun(太阳)-set(落下)"
  },
  "sunshine": {
    "kind": "derived",
    "roots": "sun(太阳)-shine(照耀)"
  },
  "superficial": {
    "kind": "extended",
    "roots": "super(在…之上)-fic(面)-ial(具有…的)",
    "bridge": "只停在表面 → 不深入 → 肤浅"
  },
  "superior": {
    "kind": "extended",
    "roots": "super(超级)-ior(比较级后缀)",
    "bridge": "在更高一层 → 更优、居上"
  },
  "superiority": {
    "kind": "derived",
    "roots": "superior(优越的)-ity(性质，状态)"
  },
  "supersonic": {
    "kind": "derived",
    "roots": "super(超)-sonic(声音的)"
  },
  "supervise": {
    "kind": "derived",
    "roots": "super(在上面)-vise(看)"
  },
  "supplementary": {
    "kind": "derived",
    "roots": "supplement(补充)-ary(…的)"
  },
  "support": {
    "kind": "extended",
    "roots": "sup(在下面)-port(携带)",
    "bridge": "从下面托住→支撑→支持"
  },
  "suppose": {
    "kind": "extended",
    "roots": "sup(在下面)-pose(放置)",
    "bridge": "放在底下作前提→假定"
  },
  "suppress": {
    "kind": "derived",
    "roots": "sup(向下)-press(压)"
  },
  "surpass": {
    "kind": "derived",
    "roots": "sur(超过)-pass(通过)"
  },
  "surplus": {
    "kind": "derived",
    "roots": "sur(超过)-plus(加)"
  },
  "surrender": {
    "kind": "extended",
    "roots": "sur(超过)-render(给予)",
    "bridge": "交到上级手上 → 放下抵抗 → 投降"
  },
  "surrounding": {
    "kind": "extended",
    "roots": "surround(包围)-ing(形容词后缀)",
    "bridge": "被包围的→围在四周→四周的"
  },
  "survey": {
    "kind": "derived",
    "roots": "sur(在上)-vey(看)"
  },
  "survival": {
    "kind": "extended",
    "roots": "sur(超过)-viv(活)-al(名词后缀)",
    "bridge": "活过危难而超出 → 侥幸留下 → 幸存"
  },
  "survive": {
    "kind": "extended",
    "roots": "sur(超过)-vive(活着)",
    "bridge": "活得比别人久→幸存下来"
  },
  "survivor": {
    "kind": "derived",
    "roots": "sur(超过)-viv(生存)-or(人)"
  },
  "suspend": {
    "kind": "extended",
    "roots": "sus(向下)-pend(悬挂)",
    "bridge": "从下面吊住 → 悬挂着不落下 → 暂停"
  },
  "suspension": {
    "kind": "extended",
    "roots": "sus(在下面)-pens(悬挂)-ion(行为/状态)",
    "bridge": "悬吊在下→悬而未决→暂停"
  },
  "suspicious": {
    "kind": "extended",
    "roots": "suspic(怀疑)-ious(有…性质的)",
    "bridge": "暗中对上窥看 → 心生猜疑"
  },
  "sustain": {
    "kind": "extended",
    "roots": "sus(在下面)-tain(拿住)",
    "bridge": "在下面托住→支撑→维持"
  },
  "symbolic": {
    "kind": "derived",
    "roots": "symbol(符号)-ic(具有...性质)"
  },
  "symmetry": {
    "kind": "extended",
    "roots": "sym(共同)-metry(测量)",
    "bridge": "两边量得一样→对称"
  },
  "sympathetic": {
    "kind": "extended",
    "roots": "sym(共同)-path(感情)-etic(形容词后缀)",
    "bridge": "感情相通 → 体会他人苦 → 同情的"
  },
  "sympathize": {
    "kind": "derived",
    "roots": "sym(共同)-path(感情)-ize(使成为)"
  },
  "sympathy": {
    "kind": "derived",
    "roots": "sym(共同)-pathy(感受)"
  },
  "symphony": {
    "kind": "derived",
    "roots": "sym(共同)-phony(声音)"
  },
  "syndrome": {
    "kind": "extended",
    "roots": "syn(共同)-drome(跑)",
    "bridge": "多种表现一同跑来→一并出现→综合病症"
  },
  "synthetic": {
    "kind": "extended",
    "roots": "syn(共同)-thet(放置)-ic(与...有关的)",
    "bridge": "共同放到一起→合成的"
  },
  "systematic": {
    "kind": "derived",
    "roots": "system(系统)-atic(具有…性质的)"
  },
  "systematical": {
    "kind": "derived",
    "roots": "system(系统)-atical(形容词后缀)"
  },
  "technician": {
    "kind": "derived",
    "roots": "technic(技术)-ian(人)"
  },
  "technology": {
    "kind": "derived",
    "roots": "techno(技术)-logy(学科)"
  },
  "tedious": {
    "kind": "derived",
    "roots": "ted(厌倦)-ious(具有...的)"
  },
  "teenager": {
    "kind": "derived",
    "roots": "teen(十几岁)-ager(人)"
  },
  "telecommunications": {
    "kind": "derived",
    "roots": "tele(远距离)-communications(通信)"
  },
  "telescope": {
    "kind": "derived",
    "roots": "tele(远)-scope(看，观察)"
  },
  "temporary": {
    "kind": "derived",
    "roots": "tempor(时间)-ary(…的)"
  },
  "temptation": {
    "kind": "derived",
    "roots": "tempt(诱惑)-ation(行为)"
  },
  "tendency": {
    "kind": "derived",
    "roots": "tend(趋向)-ency(性质)"
  },
  "tension": {
    "kind": "derived",
    "roots": "tens(伸展)-ion(状态)"
  },
  "tentative": {
    "kind": "derived",
    "roots": "tent(尝试)-ative(形容词后缀)"
  },
  "terminal": {
    "kind": "derived",
    "roots": "termin(终点)-al(形容词或名词后缀)"
  },
  "terminate": {
    "kind": "derived",
    "roots": "termin(结束)-ate(使成为)"
  },
  "terrain": {
    "kind": "opaque",
    "roots": "terr(土地)-ain(的)",
    "bridge": "后缀拆分不成立，别硬推，按「土地」联想记「地形」"
  },
  "terrify": {
    "kind": "derived",
    "roots": "terr(恐怖)-ify(使...)"
  },
  "territory": {
    "kind": "extended",
    "roots": "territ(土地)-ory(名词后缀)",
    "bridge": "土地之权属范围→领土，再引申为领域"
  },
  "testify": {
    "kind": "derived",
    "roots": "test(证明)-ify(使成为)"
  },
  "textile": {
    "kind": "derived",
    "roots": "text(编织)-ile(形容词或名词后缀)"
  },
  "texture": {
    "kind": "extended",
    "roots": "text(编织)-ure(行为/结果)",
    "bridge": "织出的纹路→质地"
  },
  "thanksgiving": {
    "kind": "derived",
    "roots": "thanks(感谢)-giving(给予)"
  },
  "thereafter": {
    "kind": "derived",
    "roots": "there(那里)-after(之后)"
  },
  "thereby": {
    "kind": "extended",
    "roots": "there(那里)-by(通过)",
    "bridge": "经由那里→由此产生结果→因此"
  },
  "thermal": {
    "kind": "derived",
    "roots": "therm(热)-al(的)"
  },
  "thermometer": {
    "kind": "derived",
    "roots": "thermo(热)-meter(测量)"
  },
  "thinking": {
    "kind": "derived",
    "roots": "think(思考)-ing(行为或状态)"
  },
  "thoughtful": {
    "kind": "extended",
    "roots": "thought(思考)-ful(充满的)",
    "bridge": "满脑子都是别人 → 想得周到体贴"
  },
  "threaten": {
    "kind": "derived",
    "roots": "threat(威胁)-en(使成为)"
  },
  "timely": {
    "kind": "derived",
    "roots": "time(时间)-ly(形容词后缀)"
  },
  "tolerance": {
    "kind": "derived",
    "roots": "toler(忍受)-ance(状态/性质)"
  },
  "tolerant": {
    "kind": "derived",
    "roots": "toler(容忍)-ant(形容词后缀)"
  },
  "torture": {
    "kind": "extended",
    "roots": "tort(扭曲)-ure(行为或结果)",
    "bridge": "扭曲→用刑折磨人"
  },
  "toxic": {
    "kind": "derived",
    "roots": "tox(毒)-ic(形容词后缀)"
  },
  "tractor": {
    "kind": "derived",
    "roots": "tract(拉)-or(人或物)"
  },
  "trademark": {
    "kind": "derived",
    "roots": "trade(贸易)-mark(标记)"
  },
  "tradition": {
    "kind": "extended",
    "roots": "tra(跨越)-dit(给予)-ion(行为或状态)",
    "bridge": "代代传下来 → 传统"
  },
  "tragic": {
    "kind": "derived",
    "roots": "trag(悲剧)-ic(形容词后缀)"
  },
  "transaction": {
    "kind": "extended",
    "roots": "trans(跨越)-act(行动)-ion(行为/结果)",
    "bridge": "双方互通行动→处理交易"
  },
  "transfer": {
    "kind": "derived",
    "roots": "trans(转移)-fer(携带)"
  },
  "transform": {
    "kind": "derived",
    "roots": "trans(转变)-form(形状)"
  },
  "transit": {
    "kind": "derived",
    "roots": "trans(跨越)-it(走)"
  },
  "transition": {
    "kind": "derived",
    "roots": "trans(跨越)-it(走)-ion(名词后缀)"
  },
  "translation": {
    "kind": "derived",
    "roots": "trans(跨越)-lat(携带)-ion(行为/状态)"
  },
  "transmission": {
    "kind": "derived",
    "roots": "trans(跨越)-miss(发送)-ion(行为或过程)"
  },
  "transmit": {
    "kind": "derived",
    "roots": "trans(跨越)-mit(发送)"
  },
  "transplant": {
    "kind": "derived",
    "roots": "trans(转移)-plant(种植)"
  },
  "transport": {
    "kind": "derived",
    "roots": "trans(跨越)-port(搬运)"
  },
  "transportation": {
    "kind": "derived",
    "roots": "trans(跨越)-port(搬运)-ation(行为)"
  },
  "traverse": {
    "kind": "extended",
    "roots": "tra(横穿)-verse(转)",
    "bridge": "转着穿过→横越而过"
  },
  "treatment": {
    "kind": "derived",
    "roots": "treat(对待)-ment(行为或结果)"
  },
  "triangle": {
    "kind": "derived",
    "roots": "tri(三)-angle(角)"
  },
  "triple": {
    "kind": "derived",
    "roots": "tri(三)-ple(倍)"
  },
  "tropical": {
    "kind": "derived",
    "roots": "tropic(热带)-al(的)"
  },
  "troublesome": {
    "kind": "derived",
    "roots": "trouble(麻烦)-some(充满…的)"
  },
  "turbulent": {
    "kind": "derived",
    "roots": "turb(搅动)-ulent(形容词后缀)"
  },
  "turnover": {
    "kind": "extended",
    "roots": "turn(转动)-over(超过)",
    "bridge": "资金人员不断周转翻过 → 营业额"
  },
  "typewriter": {
    "kind": "derived",
    "roots": "type(打字)-writer(书写者)"
  },
  "typist": {
    "kind": "derived",
    "roots": "typ(打字)-ist(人)"
  },
  "ultraviolet": {
    "kind": "derived",
    "roots": "ultra(超)-violet(紫色)"
  },
  "unanimous": {
    "kind": "derived",
    "roots": "un(一)-anim(精神)-ous(的)"
  },
  "uncover": {
    "kind": "derived",
    "roots": "un(相反)-cover(覆盖)"
  },
  "underestimate": {
    "kind": "derived",
    "roots": "under(不足)-estimate(估计)"
  },
  "undergo": {
    "kind": "extended",
    "roots": "under(在...下)-go(走)",
    "bridge": "从下面走过 → 被压在下面承受 → 经历经受"
  },
  "undergraduate": {
    "kind": "extended",
    "roots": "under(下)-graduate(毕业生)",
    "bridge": "尚未毕业 → 在读本科生"
  },
  "underground": {
    "kind": "derived",
    "roots": "under(在…之下)-ground(地面)"
  },
  "underline": {
    "kind": "extended",
    "roots": "under(在下面)-line(线)",
    "bridge": "在下面画线 → 突出强调"
  },
  "underlying": {
    "kind": "derived",
    "roots": "under(在…下面)-lying(躺)"
  },
  "undermine": {
    "kind": "extended",
    "roots": "under(下)-mine(挖)",
    "bridge": "在下面挖→掏空根基→暗中破坏"
  },
  "underneath": {
    "kind": "derived",
    "roots": "under(在…下)-neath(下方)"
  },
  "understanding": {
    "kind": "derived",
    "roots": "understand(理解)-ing(动名词后缀)"
  },
  "undertake": {
    "kind": "extended",
    "roots": "under(在...下)-take(拿，取)",
    "bridge": "把事情接到自己手里 → 承担、从事"
  },
  "undo": {
    "kind": "derived",
    "roots": "un(否定)-do(做)"
  },
  "undoubtedly": {
    "kind": "derived",
    "roots": "un(不)-doubted(被怀疑的)-ly(地)"
  },
  "uneasy": {
    "kind": "extended",
    "roots": "un(不)-easy(容易的)",
    "bridge": "不安宁自在 → 心里发慌"
  },
  "unemployment": {
    "kind": "derived",
    "roots": "un(不)-employ(雇佣)-ment(行为、状态)"
  },
  "uneven": {
    "kind": "derived",
    "roots": "un(不)-even(平坦)"
  },
  "unexpected": {
    "kind": "derived",
    "roots": "un(不)-expect(期待)-ed(被…的)"
  },
  "unfold": {
    "kind": "derived",
    "roots": "un(相反)-fold(折叠)"
  },
  "unfortunately": {
    "kind": "derived",
    "roots": "un(不)-fortunate(幸运的)-ly(以...方式)"
  },
  "unify": {
    "kind": "derived",
    "roots": "uni(单一)-fy(使成为)"
  },
  "unity": {
    "kind": "derived",
    "roots": "uni(单一)-ty(性质)"
  },
  "universal": {
    "kind": "extended",
    "roots": "uni(单一)-vers(转)-al(与...有关的)",
    "bridge": "转成同一个方向→包罗万象→普遍的"
  },
  "universe": {
    "kind": "extended",
    "roots": "uni(一)-verse(转)",
    "bridge": "万物转归一体 → 整体 → 宇宙"
  },
  "unlike": {
    "kind": "derived",
    "roots": "un(不)-like(像)"
  },
  "unload": {
    "kind": "derived",
    "roots": "un(相反动作)-load(装载)"
  },
  "unusual": {
    "kind": "derived",
    "roots": "un(不)-usual(平常的)"
  },
  "up-to-date": {
    "kind": "derived",
    "roots": "up(向上)-to(到)-date(日期)"
  },
  "update": {
    "kind": "extended",
    "roots": "up(向上)-date(日期)",
    "bridge": "把日期提到最新 → 更新"
  },
  "upgrade": {
    "kind": "derived",
    "roots": "up(向上)-grade(等级)"
  },
  "uphold": {
    "kind": "extended",
    "roots": "up(向上)-hold(保持)",
    "bridge": "从下往上撑住 → 扶持 → 支持维护"
  },
  "upright": {
    "kind": "derived",
    "roots": "up(向上)-right(直的)"
  },
  "upset": {
    "kind": "extended",
    "roots": "up(向上)-set(放置)",
    "bridge": "向上翻起→打乱→心烦不安"
  },
  "urgent": {
    "kind": "extended",
    "roots": "urg(催促)-ent(具有…性质的)",
    "bridge": "被催促之态 → 急迫"
  },
  "usage": {
    "kind": "derived",
    "roots": "us(使用)-age(表示状态或行为)"
  },
  "utilize": {
    "kind": "derived",
    "roots": "util(有用)-ize(使成为)"
  },
  "vacant": {
    "kind": "extended",
    "roots": "vac(空)-ant(具有…性质的)",
    "bridge": "空 → 无人占用 → 空缺的；眼神空 → 茫然"
  },
  "vacation": {
    "kind": "extended",
    "roots": "vac(空)-ation(行为或状态)",
    "bridge": "职位腾空→离岗休息→假期"
  },
  "variable": {
    "kind": "derived",
    "roots": "vari(变化)-able(能…的)"
  },
  "variation": {
    "kind": "derived",
    "roots": "vari(变化)-ation(行为或结果)"
  },
  "various": {
    "kind": "derived",
    "roots": "vari(变化)-ous(形容词后缀)"
  },
  "vegetation": {
    "kind": "derived",
    "roots": "veget(植物)-ation(状态)"
  },
  "verbal": {
    "kind": "derived",
    "roots": "verb(词语，动词)-al(与…有关的)"
  },
  "verify": {
    "kind": "derived",
    "roots": "veri(真实)-fy(使成为)"
  },
  "versatile": {
    "kind": "extended",
    "roots": "vers(转，变化)-atile(易于…的)",
    "bridge": "易转向→能应付各方向→多用途"
  },
  "vibrate": {
    "kind": "derived",
    "roots": "vibr(振动)-ate(动词后缀)"
  },
  "vicinity": {
    "kind": "opaque",
    "roots": "vicin(邻近)-ity(性质)",
    "bridge": "非真词源，别硬推，直接记邻近地区"
  },
  "victimize": {
    "kind": "derived",
    "roots": "victim(受害者)-ize(使成为)"
  },
  "viewpoint": {
    "kind": "derived",
    "roots": "view(观点)-point(点)"
  },
  "vigorous": {
    "kind": "derived",
    "roots": "vigor(活力)-ous(充满...的)"
  },
  "violence": {
    "kind": "extended",
    "roots": "viol(暴力)-ence(名词后缀)",
    "bridge": "猛烈施力 → 强暴行为 → 暴力"
  },
  "violent": {
    "kind": "derived",
    "roots": "viol(暴力)-ent(具有...性质的)"
  },
  "virtually": {
    "kind": "extended",
    "roots": "virtual(虚拟的)-ly(副词后缀)",
    "bridge": "虚拟→近似真实→实际上"
  },
  "visceral": {
    "kind": "derived",
    "roots": "viscer(内脏)-al(形容词后缀)"
  },
  "visibility": {
    "kind": "derived",
    "roots": "vis(看)-ibil(能)-ity(性质)"
  },
  "visible": {
    "kind": "derived",
    "roots": "vis(看)-ible(可…的)"
  },
  "visualize": {
    "kind": "derived",
    "roots": "visual(视觉的)-ize(使成为)"
  },
  "vitality": {
    "kind": "derived",
    "roots": "vital(生命的)-ity(性质，状态)"
  },
  "vocal": {
    "kind": "derived",
    "roots": "voc(声音)-al(有…性质的)"
  },
  "vocational": {
    "kind": "derived",
    "roots": "vocation(职业)-al(形容词后缀)"
  },
  "voltage": {
    "kind": "derived",
    "roots": "volt(伏特)-age(状态)"
  },
  "voluntary": {
    "kind": "derived",
    "roots": "volunt(自愿)-ary(形容词后缀)"
  },
  "volunteer": {
    "kind": "derived",
    "roots": "volunt(自愿)-eer(人)"
  },
  "vulnerable": {
    "kind": "derived",
    "roots": "vulner(受伤)-able(能…的)"
  },
  "wardrobe": {
    "kind": "extended",
    "roots": "ward(保护)-robe(长袍)",
    "bridge": "存放长袍之处 → 衣柜 → 全部衣物"
  },
  "warehouse": {
    "kind": "derived",
    "roots": "ware(商品)-house(房子)"
  },
  "warfare": {
    "kind": "derived",
    "roots": "war(战争)-fare(进行)"
  },
  "warmth": {
    "kind": "derived",
    "roots": "warm(温暖的)-th(状态)"
  },
  "waterproof": {
    "kind": "derived",
    "roots": "water(水)-proof(防…的)"
  },
  "watertight": {
    "kind": "derived",
    "roots": "water(水)-tight(紧密的)"
  },
  "weaken": {
    "kind": "derived",
    "roots": "weak(弱的)-en(使成为)"
  },
  "weekly": {
    "kind": "derived",
    "roots": "week(周)-ly(每…的)"
  },
  "welfare": {
    "kind": "extended",
    "roots": "wel(好)-fare(生活)",
    "bridge": "生活过得好 → 安乐 → 福利"
  },
  "well-known": {
    "kind": "derived",
    "roots": "well(好)-known(已知的)"
  },
  "whatever": {
    "kind": "derived",
    "roots": "what(什么)-ever(无论)"
  },
  "whereby": {
    "kind": "extended",
    "roots": "where(哪里)-by(通过)",
    "bridge": "经由哪里→经由那个→凭此"
  },
  "whichever": {
    "kind": "derived",
    "roots": "which(哪个)-ever(无论)"
  },
  "whoever": {
    "kind": "derived",
    "roots": "who(谁)-ever(无论)"
  },
  "widespread": {
    "kind": "derived",
    "roots": "wide(广泛的)-spread(散布)"
  },
  "willful": {
    "kind": "extended",
    "roots": "will(意志)-ful(充满的)",
    "bridge": "只随自己意志→任意妄为→故意的"
  },
  "wisdom": {
    "kind": "derived",
    "roots": "wis(智慧)-dom(状态)"
  },
  "withdraw": {
    "kind": "derived",
    "roots": "with(向后)-draw(拉)"
  },
  "withhold": {
    "kind": "extended",
    "roots": "with(向后)-hold(持有)",
    "bridge": "向后拉住不放→扣留不给→拒绝"
  },
  "withstand": {
    "kind": "extended",
    "roots": "with(相反)-stand(站立)",
    "bridge": "站到对面去→顶住对方→抵挡"
  },
  "workman": {
    "kind": "derived",
    "roots": "work(工作)-man(人)"
  },
  "workshop": {
    "kind": "derived",
    "roots": "work(工作)-shop(场所)"
  },
  "world-wide": {
    "kind": "derived",
    "roots": "world(世界)-wide(广泛的)"
  },
  "worthless": {
    "kind": "derived",
    "roots": "worth(价值)-less(无)"
  },
  "worthwhile": {
    "kind": "derived",
    "roots": "worth(价值)-while(时间)"
  },
  "wretched": {
    "kind": "derived",
    "roots": "wretch(可怜的人)-ed(形容词后缀)"
  },
  "yearly": {
    "kind": "derived",
    "roots": "year(年)-ly(每...的)"
  },
  "youngster": {
    "kind": "derived",
    "roots": "young(年轻的)-ster(表示人)"
  }
};
  if (typeof module === 'object' && module.exports) module.exports = EN_ROOT_BRIDGES;
  root.ZhongriEnRootBridges = EN_ROOT_BRIDGES;
})(typeof globalThis !== 'undefined' ? globalThis : this);
