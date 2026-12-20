# 英文词根语义桥生成报告

- 生成时间：`2026-12-20T16:13:02Z`
- 模型：`cn:deepseek-v4.1-flash`
- 目标词数：100（续跑跳过：0，本轮处理：100）
- 三档分布：`derived` 49 / `extended` 50 / `opaque` 1
- 校验打回次数：7 | 最终失败：0
- 网关调用次数：31 | 耗时：838.86s
- 人工复核清单：4 条 | 词素修根建议：16 条

## 失败清单（failures）

- 无

## 人工复核清单（Rule 6 触发 extended）

- `abroad` (`a(在...)-broad(宽阔)`) → `在宽阔处→离家远行→身处异国`（原因：含单字母根片段）
- `academic` (`academy(学院)-ic(形容词后缀)`) → `学院（场所）→ 所代表的学术领域 → 学术的`（原因：词素字母拼不回原词）
- `achieve` (`a(去)-chieve(头)`) → `走到尽头→把事情做完→达到、实现`（原因：含单字母根片段）
- `administration` (`ad(加强)-minister(服务)-ation(名词后缀)`) → `为之服务 → 经办事务 → 管理、行政`（原因：词素字母拼不回原词）

## 词素标错旁路建议（suggested_roots_fixes，只报不改）

- `abandon` (`a(去)-ban(禁止)-don(给予)`): 拆解为助记，非真实词源
- `academic` (`academy(学院)-ic(形容词后缀)`): 学院一词作词干时词尾拼写有变化，不能简单按字母拼接；建议标明词干变体。
- `access` (`ac(加强)-cess(走)`): ac 更宜标「向、到」而非加强
- `accommodate` (`ac(加强)-com(共同)-mod(模式)-ate(动词后缀)`): ac 更宜标「向、到」而非加强；com 偏「完全」义
- `accompany` (`ac(加强)-company(同伴)`): ac 更宜标「向、到」而非加强
- `accomplish` (`ac(加强)-com(共同)-pli(填满)-sh(动词后缀)`): ac 更宜标「向、到」而非加强；com 偏「完全」义
- `accurate` (`ac(加强)-cur(关心)-ate(形容词后缀)`): ac 更宜标「向、到」而非加强
- `achieve` (`a(去)-chieve(头)`): a 宜标「到、至」而非「去」；chieve 对应「头」的变体
- `acknowledge` (`ac(加强)-knowledge(知识)`): ac 更宜标「向、到」而非加强
- `acquire` (`ac(加强)-quire(寻求)`): ac 更宜标「向、到」而非加强
- `adapt` (`ad(加强)-apt(适合)`): ad 更宜标「向、到」而非加强
- `adequate` (`ad(加强)-equ(平等)-ate(形容词后缀)`): ad 更宜标「向、到」而非加强
- `meanwhile` (`mean(中间)-while(时间)`): mean 在此为「中间」的古义，非现代义「意味」，可加注「古义：中间」以免误解
- `fashionable` (`fashion(时尚)-able(可...的)`): able 在此表「具有…特点的」，非「可…的」
- `relax` (`re(再)-lax(放松)`): re 在此为加强语气，非「再次」，宜标「彻底」
- `nourish` (`nour(滋养)-ish(使成为)`): 更稳妥的词根是 nutri/nour（滋养）；-ish 并非真实后缀，只可作教学切分，勿让学生类推造词

## 结果抽览（前 25 条）

| 单词 | 档位 | roots | bridge |
|---|---|---|---|
| `abandon` | `opaque` | `a(去)-ban(禁止)-don(给予)` | 助记拆解，非真词源；源自古法语，直接记“放弃” |
| `ability` | `derived` | `abil(能力)-ity(名词后缀)` | *(空)* |
| `abroad` | `extended` | `a(在...)-broad(宽阔)` | 在宽阔处→离家远行→身处异国 |
| `absence` | `extended` | `ab(离去)-sence(存在)` | 存在离去→人不在场→未出现 |
| `absolute` | `extended` | `ab(离去)-solute(松开)` | 彻底松开束缚→不受任何限制→绝对的 |
| `absorb` | `extended` | `ab(离去)-sorb(吸收)` | 吸走→吞入内部→吸纳 |
| `abstract` | `extended` | `abs(离去)-tract(拉扯)` | 从具体中抽离→脱离实体→抽象的 |
| `abundant` | `extended` | `ab(加强)-und(波浪)-ant(形容词后缀)` | 波浪涌起→满溢出来→丰富充裕 |
| `accelerate` | `derived` | `ac(加强)-celer(速度)-ate(动词后缀)` | *(空)* |
| `academic` | `extended` | `academy(学院)-ic(形容词后缀)` | 学院（场所）→ 所代表的学术领域 → 学术的 |
| `access` | `extended` | `ac(加强)-cess(走)` | 走近某处→进入→通道、访问 |
| `accommodate` | `extended` | `ac(加强)-com(共同)-mod(模式)-ate(动词后缀)` | 使合乎尺度→安排妥当→容纳、住宿 |
| `accompany` | `extended` | `ac(加强)-company(同伴)` | 走向同伴→与之同行→陪伴 |
| `accomplish` | `extended` | `ac(加强)-com(共同)-pli(填满)-sh(动词后缀)` | 全部填满→事情做齐全→完成、实现 |
| `accurate` | `extended` | `ac(加强)-cur(关心)-ate(形容词后缀)` | 用心照料→细致周到→准确无误 |
| `achieve` | `extended` | `a(去)-chieve(头)` | 走到尽头→把事情做完→达到、实现 |
| `acknowledge` | `extended` | `ac(加强)-knowledge(知识)` | 确认已知→承认其存在或价值→认可、感谢 |
| `acquire` | `extended` | `ac(加强)-quire(寻求)` | 向之寻求→求而得之→获得、习得 |
| `adapt` | `extended` | `ad(加强)-apt(适合)` | 使趋于适合→调整以合宜→适应、改编 |
| `adequate` | `extended` | `ad(加强)-equ(平等)-ate(形容词后缀)` | 使与需求相等→达到所需分量→足够、适当 |
| `adjust` | `extended` | `ad(加强)-just(正确)` | 使趋于正确 → 校准 → 调整、适应 |
| `administration` | `extended` | `ad(加强)-minister(服务)-ation(名词后缀)` | 为之服务 → 经办事务 → 管理、行政 |
| `admire` | `extended` | `ad(加强)-mire(惊奇)` | 对之强烈惊奇 → 心生敬服 → 钦佩 |
| `adopt` | `extended` | `ad(加强)-opt(选择)` | 选来为己用 → 采用、收养 |
| `advance` | `extended` | `ad(加强)-van(前方)-ce(名词/动词后缀)` | 向前推进 → 前进、进步 → 预先支付 |
