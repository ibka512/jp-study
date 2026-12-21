# 钟日英语词根词缀生成报告

- 生成时间：2026-12-21T09:58:31.511417+00:00
- 模型：`cn:glm-5.3-flash`
- 等级：all
- 本次检查：500
- 有效拆分：148
- 不适合可靠拆分：343
- 二轮驳回：7
- 未通过校验：9
- API 请求：185
- 输入 Token：138678
- 输出 Token：59292
- 处理前待检查：2261
- 处理后待检查：2261

## 拆分样例

- `rely`：re(反复/加强)-ly(捆绑，联结)
- `prevail`：pre(前)-vail(力量，强)
- `liver`：live(生活；存活)-er(…的人/物)
- `portion`：port(部分，份)-ion(名词后缀)
- `settle`：set(放置)-t(连接字母)-le(表示反复或轻微动作的后缀)
- `vehicle`：veh(运载)-icle(小物体后缀)
- `organization`：organ(器官；组织)-ization(名词后缀：……化、……的行为结果)
- `explore`：ex(向外)-plore(哭喊，搜寻引申为探查)
- `arrest`：ar(朝向)-rest(停住，停留)
- `protocol`：proto(首要的)-col(胶合)
- `veteran`：veter(老的)-an(属于…的)
- `indifferent`：in(否定)-differ(不同)-ent(…的)
- `topic`：top(地方)-ic(…的)
- `omit`：o(离开)-mit(送出)
- `erroneous`：err(犯错)-oneous(…的)
- `acute`：acu(尖，锐利)-te(形容词后缀)
- `crucial`：cruc(十字)-ial(形容词后缀)
- `forbid`：for(禁止，远离)-bid(命令，吩咐)
- `candidate`：cand(白，发光)-id(形容词后缀)-ate(名词后缀，表人)
- `sponsor`：spons(承诺，担保)-or(者)
- `patient`：pati(忍受)-ent(形容词或名词后缀)
- `miracle`：mir(惊奇)-acle(名词后缀，表事物)
- `reduction`：re(回、向后)-duct(引导、拉)-ion(名词后缀)
- `profit`：pro(向前)-fit(做)
- `differ`：dif(分开、不同)-fer(携带、带来)
- `extent`：ex(向外)-tent(伸展)
- `complex`：com(共同、一起)-plex(折叠、交织)
- `suffer`：suf(在下，自下)-fer(承受，带来)
- `neglect`：neg(否定)-lect(收集、选择)
- `former`：form(形式、形)-er(更…者)
- `plastic`：plast(塑造)-ic(…的)
- `amuse`：a(加强语气)-muse(沉思)
- `responsibility`：re(回，再次)-spons(承诺，回应)-ibility(…的性质/能力)
- `civil`：civ(公民)-il(形容词后缀)
- `oval`：ov(卵)-al(形容词后缀)
- `applicant`：ap(去，朝向)-plic(折叠)-ant(做…的人)
- `somewhat`：some(一些)-what(什么)
- `observe`：ob(朝着；去)-serve(保持；看护)
- `homogeneous`：homo(相同)-gene(种类，出生)-ous(形容词后缀)
- `refrigerator`：re(加强/回)-friger(冷)-ator(做…的物)

## 二轮驳回项目

- `parallel`（para(beside, 相邻)-ll(beside 之词干（allel 的缩略）)-el(名词/形容词后缀)）：'ll'不是词素，词根应为allel，拆分硬切
- `fulfill`（ful(满)-fill(填)）：二轮审校未批准
- `petroleum`（petro(岩石)-leum(油)）：词根拼写错误，petroleum 来自拉丁语 petra(岩石)+oleum(油)，应为 petro+ole(um)，leum 并非词素
- `county`（count(伯爵)-y(名词后缀，表领地)）：二轮审校未批准
- `behalf`（be(在，关于)-half(一边，方面)）：二轮审校未批准
- `deny`（de(完全，加强)-ny(说（nunciare，说否）)）：词根ny无法合理对应原词：deny源自拉丁denegare(de+negare)，nunciare对应的是denounce，与ny拼写和词源均不匹配
- `surgeon`（surg(工作（词源引申为做手术）)-eon(名词后缀)）：-eon 不是真实英语后缀，无法合理对应；surg 与 eon 的切分不成立

## 未通过项目

- `billion`：词素中文含义无效：百万级单位后缀（源自 million）
- `applause`：词素无法拼回 applause
- `essential`：词素中文含义无效：存在（拉丁 esse 的词干，引申为本质）
- `sanction`：词素中文含义无效：神圣（拉丁 sanctus，使神圣→认可生效）
- `upper`：词素含义包含禁止的分隔符
- `passion`：词素中文含义无效：承受、忍受（拉丁词根 pati，引申为强烈的情感）
- `magic`：词素中文含义无效：祭司，法师（源自古波斯语 magus）
- `reveal`：词素中文含义无效：面纱，遮盖（源自拉丁语 velum）
- `concrete`：词素中文含义无效：凝结生长（拉丁 crescere，长到一起结成硬块）
