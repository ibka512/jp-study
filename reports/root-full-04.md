# 钟日英语词根词缀生成报告

- 生成时间：2026-12-21T10:46:42.570907+00:00
- 模型：`cn:glm-5.3-flash`
- 等级：all
- 本次检查：500
- 有效拆分：151
- 不适合可靠拆分：342
- 二轮驳回：7
- 未通过校验：7
- API 请求：180
- 输入 Token：134000
- 输出 Token：53863
- 处理前待检查：2261
- 处理后待检查：2261

## 拆分样例

- `esthetic`：esthe(感觉)-tic(形容词后缀)
- `comply`：com(共同，一起)-ply(填，完成)
- `deviate`：de(离开，偏离)-via(道路)-te(动词后缀)
- `preparatory`：pre(预先，在前)-par(准备)-atory(形容词后缀)
- `hierarchy`：hier(神圣的)-arch(统治，首领)-y(名词后缀)
- `metabolic`：meta(改变)-bol(投掷，转变)-ic(形容词后缀)
- `insulate`：insul(岛，如孤岛般隔离)-ate(动词后缀，使…)
- `salute`：sal(健康，完好)-ute(动词后缀)
- `symposium`：sym(共同)-pos(喝)-ium(名词后缀)
- `intricate`：in(向内)-tric(纠缠)-ate(形容词后缀)
- `contemplate`：con(共同)-templ(神庙观天之处)-ate(动词后缀)
- `verdict`：ver(真实)-dict(说)
- `decree`：de(向下)-cree(裁定)
- `defy`：de(否定、背离)-fy(信任)
- `doctrine`：doct(教导)-rine(名词后缀)
- `mediate`：medi(中间)-ate(动词后缀)
- `pursuit`：pur(向前)-suit(跟随)
- `prophet`：pro(预先)-phet(说话)
- `stabilize`：stabil(稳定)-ize(使成为)
- `illusion`：il(向内 进入)-lus(光 游戏)-ion(名词后缀)
- `proposition`：pro(向前)-pos(放置 提出)-ition(名词后缀)
- `decency`：dec(适宜 体面)-ency(名词后缀)
- `ponder`：pond(衡量 权衡)-er(动词后缀 表示反复动作)
- `adore`：ad(朝向)-ore(说话、祈祷)
- `caution`：caut(小心)-ion(名词后缀)
- `closet`：close(关闭)-et(小)
- `monster`：mon(警告)-ster(者)
- `elicit`：e(向外)-licit(引诱)
- `burial`：bury(埋葬)-al(名词后缀)
- `militant`：milit(战斗)-ant(形容词/名词后缀)
- `simulate`：simul(相似)-ate(动词后缀)
- `intricacy`：in(进入)-tric(纠缠、困扰)-acy(名词后缀)
- `dilute`：di(离开、分离)-lute(洗)
- `inclusive`：in(进入、使)-clus(关闭)-ive(形容词后缀)
- `susceptible`：sus(在下面)-cept(拿、取)-ible(可…的)
- `saturate`：satur(充满，饱和)-ate(动词后缀)
- `juvenile`：juven(年轻)-ile(形容词后缀，表性质)
- `assert`：as(朝向，去)-sert(联结，加入)
- `impetus`：im(向内)-pet(冲向，寻求)-us(名词后缀)
- `furious`：fur(狂怒)-ious(形容词后缀 表性质)

## 二轮驳回项目

- `nickname`（nick(附加的，次要的（古义：额外的）)-name(名字)）：词源为 ekename（eke=额外的），误拆成 nick 属伪词根
- `exile`（ex(向外)-ile(居留之人)）：exile 源自拉丁语 exul/exilium，'ile' 并非表示'居留之人'的词根，属伪词根硬拆
- `advice`（ad(朝向，去)-vis(看（拉丁 videre/visum，经拼写演变写作 vic-）)-ce(名词词尾)）：词根vis无法对应原词拼写，advice实为ad+vic(e)，注释中的vic-拼写演变属于编造
- `against`（a(朝向)-gain(相反，对抗)-st(形容词/副词后缀)）：词源为again+-s，拆成a+gain+st属硬切，gain作'对抗'解释构词关系不成立
- `along`（al(全部)-ong(on（在…上）的变体)）：ong 并非 on 的变体，along 实为 a+long，拆法对应错误
- `altogether`（al(全部)-to(构成整体)-gather(聚集)）：应拆为 al+together，together 是现成词，to 不是后缀，gather 拆分不当
- `appear`（ap(朝向)-pear(显现)）：pear 是'梨'，与原词 appear 的词根 par(显现) 拼写不符，属于伪词根

## 未通过项目

- `metropolitan`：词素含义包含禁止的分隔符
- `portray`：词素含义包含禁止的分隔符
- `trivial`：词素含义包含禁止的分隔符
- `business`：词素含义包含禁止的分隔符
- `chemistry`：词素角色无效：空
- `Chinese`：词素格式无效：-ese
- `correct`：词素中文含义无效：共同、加强（前缀 com- 在 r 前的同化形）
