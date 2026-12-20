# 英文词根语义桥生成报告

- 生成时间：`2026-12-20T17:44:49Z`
- 模型：`cn:glm-5.3-flash`
- 目标词数：1689（续跑跳过：1280，本轮处理：409）
- 三档分布：`derived` 1079 / `extended` 582 / `opaque` 28
- 校验打回次数：4 | 最终失败：0
- 网关调用次数：99 | 耗时：819.74s
- 人工复核清单：2 条 | 词素修根建议：25 条

## 失败清单（failures）

- 无

## 人工复核清单（Rule 6 触发 extended）

- `abroad` (`a(在...)-broad(宽阔)`) → `在宽阔处 → 走出家门到海外`（原因：含单字母根片段）
- `administration` (`ad(加强)-minister(服务)-ation(名词后缀)`) → `服务之人帮着办事→管理→行政`（原因：词素字母拼不回原词）

## 词素标错旁路建议（suggested_roots_fixes，只报不改）

- `recur` (`re(再)-cur(发生)`): cur 应标注为「跑」（来自拉丁词根，意为奔跑），而非「发生」
- `rebellion` (`rebel(反叛)-lion(行为，状态)`): rebel 不是后缀 lion；更准确拆为 re(反)-bell(战争)-ion(行为，状态)
- `impart` (`im(向内)-part(部分，给予)`): im 此处为 in- 变体，义为向内/施加；part 取分给之意
- `discrete` (`dis(分开)-crete(分离)`): dis(分开)-cret(分离，源自cernere分辨)
- `psychiatrist` (`psych(心理)-iatrist(医生)`): iatrist 建议拆为 iatr(医治)-ist(从事者)，更准确
- `fixture` (`fixt(固定)-ure(状态)`): fix(固定)-ture(状态)
- `aggregate` (`ag(向)-greg(群体)-ate(使成为)`): ag 建议标注为 ad(去，向) 的同化形式
- `attendant` (`at(在)-tend(照料)-ant(人)`): at 建议标注为 ad(去) 的同化形式
- `fabricate` (`fabric(构造)-ate(使)`): fabric 本义为「作坊、工场」，非「构造」
- `terrain` (`terr(土地)-ain(的)`): 词尾并非形容词后缀，整体源自表「土地」的词根
- `reconciliation` (`re(再次)-concil(和解)-iation(名词后缀)`): concil 原义为「召集议事、拉拢」，标「和解」属循环释义
- `rating` (`rat(评估)-ing(行为或结果)`): rate(评估)-ing(结果)
- `disturbance` (`dis(否定)-turb(扰乱)-ance(名词后缀)`): dis 的「否定」标注不准确，此处应为「加强/分开」
- `simultaneous` (`simul(相同)-taneous(形容词后缀)`): simul 应标注为「同时」而非「相同」
- `promising` (`promis(承诺)-ing(形容词后缀)`): promise(承诺)-ing(形容词后缀)
- `denial` (`de(否定)-ni(说)-al(行为/状态)`): deny(否认)-al(行为/状态)
- `compliment` (`compli(赞美)-ment(行为/结果)`): compli(赞美)非真词素，实为 com-(加强)+plere(充满)
- `shutter` (`shut(关闭)-ter(物)`): shut(关闭)+er(表物的后缀，如 blocker 之类比)
- `suspicious` (`suspic(怀疑)-ious(有…性质的)`): sus(从下)+spec(看)-ious，古义为偷偷仰视，故生猜疑
- `profound` (`pro(向前)-found(底部)`): pro(向下)-fund(底，为fund变体)
- `disposition` (`dis(否定)-position(位置，安排)`): dis 此处非「否定」，应标「分开/处理」
- `outrage` (`out(超出)-rage(愤怒)`): out-rage 是民间词源误解，该词源自拉丁语『越过、过分』，词形被误拆为 out-rage
- `console` (`con(共同)-sole(安慰)`): 「控制台」义为另一词源，与安慰义无关，可加注
- `oppress` (`op(相反)-press(压)`): op 应标为 ob 的同化形（朝向/压向），非「相反」
- `reciprocal` (`re(相互)-cip(拿)-rocal(…的)`): re 应标「回」而非「相互」；rocal 并非独立后缀，源自拉丁互惠词根

## 结果抽览（前 25 条）

| 单词 | 档位 | roots | bridge |
|---|---|---|---|
| `abandon` | `opaque` | `a(去)-ban(禁止)-don(给予)` | 助记拆解，非真词源；源自古法语，直接记「放弃」 |
| `ability` | `derived` | `abil(能力)-ity(名词后缀)` | *(空)* |
| `abroad` | `extended` | `a(在...)-broad(宽阔)` | 在宽阔处 → 走出家门到海外 |
| `absence` | `derived` | `ab(离去)-sence(存在)` | *(空)* |
| `absolute` | `extended` | `ab(离去)-solute(松开)` | 彻底松开束缚 → 不受任何限制 → 绝对的 |
| `absorb` | `derived` | `ab(离去)-sorb(吸收)` | *(空)* |
| `abstract` | `extended` | `abs(离去)-tract(拉扯)` | 从具体中被拉走 → 抽离概括 → 抽象的 |
| `abundant` | `extended` | `ab(加强)-und(波浪)-ant(形容词后缀)` | 波浪不断涌出 → 满溢 → 丰富的 |
| `academic` | `opaque` | `academy(学院)-ic(形容词后缀)` | 词素拼不回原词，别硬推，直接记「学术的」 |
| `accelerate` | `derived` | `ac(加强)-celer(速度)-ate(动词后缀)` | *(空)* |
| `access` | `derived` | `ac(加强)-cess(走)` | *(空)* |
| `accommodate` | `extended` | `ac(加强)-com(共同)-mod(模式)-ate(动词后缀)` | 调整得彼此相合 → 容得下 |
| `accompany` | `derived` | `ac(加强)-company(同伴)` | *(空)* |
| `accomplish` | `extended` | `ac(加强)-com(共同)-pli(填满)-sh(动词后缀)` | 彻底填满 → 全部做完 → 完成 |
| `accurate` | `extended` | `ac(加强)-cur(关心)-ate(形容词后缀)` | 细心照料 → 分毫不差 → 准确 |
| `achieve` | `opaque` | `a(去)-chieve(头)` | 助记拆解，非真词源；源自古法语，词义已变，直接记 |
| `acknowledge` | `extended` | `ac(加强)-knowledge(知识)` | 表示知情并认可 → 承认 |
| `acquire` | `extended` | `ac(加强)-quire(寻求)` | 求而得之 → 获得 |
| `adapt` | `derived` | `ad(加强)-apt(适合)` | *(空)* |
| `adequate` | `extended` | `ad(加强)-equ(平等)-ate(形容词后缀)` | 与所需相当 → 够用 |
| `adjust` | `derived` | `ad(加强)-just(正确)` | *(空)* |
| `administration` | `extended` | `ad(加强)-minister(服务)-ation(名词后缀)` | 服务之人帮着办事→管理→行政 |
| `admire` | `extended` | `ad(加强)-mire(惊奇)` | 对着看而惊叹→由衷赞叹→钦佩 |
| `adopt` | `extended` | `ad(加强)-opt(选择)` | 选定为己所用→采用；选作孩子→收养 |
| `advance` | `derived` | `ad(加强)-van(前方)-ce(名词/动词后缀)` | *(空)* |
