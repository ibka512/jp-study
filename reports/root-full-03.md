# 钟日英语词根词缀生成报告

- 生成时间：2026-12-21T10:21:14.915867+00:00
- 模型：`cn:glm-5.3-flash`
- 等级：all
- 本次检查：500
- 有效拆分：152
- 不适合可靠拆分：338
- 二轮驳回：22
- 未通过校验：10
- API 请求：191
- 输入 Token：147426
- 输出 Token：69888
- 处理前待检查：2261
- 处理后待检查：2261

## 拆分样例

- `successor`：suc(下面，随后)-cess(行走)-or(……的人/物)
- `enlightenment`：en(使……)-light(光)-en(动词后缀，使……)-ment(名词后缀)
- `tempo`：temp(时间)-o(名词后缀)
- `pastry`：paste(面团)-ry(名词后缀)
- `ambitious`：amb(周围，两边)-it(走)-ious(形容词后缀)
- `complication`：com(共同，一起)-plic(折叠)-ation(名词后缀)
- `perplex`：per(完全，彻底)-plex(折叠，缠绕)
- `despise`：de(向下，否定)-spise(看)
- `reconcile`：re(再次)-concile(使和好)
- `indulge`：in(向内)-dulg(柔和，温顺)-e(动词后缀)
- `catastrophe`：cata(向下，彻底)-stroph(转向，翻转)-e(名词后缀)
- `contaminate`：con(共同)-tamin(接触)-ate(动词后缀)
- `ammunition`：am(兵器)-munition(供给，军需品)
- `apparatus`：ap(朝向)-par(准备)-atus(形容词/名词后缀)
- `lieutenant`：lieu(场所，位置)-tenant(持有者， holding)
- `diligent`：di(分开)-lig(选择·收集)-ent(形容词后缀)
- `reside`：re(回·加强)-sid(坐)-e(动词后缀)
- `proximity`：proxim(接近，最近)-ity(名词后缀：性质)
- `luminous`：lumin(光)-ous(形容词后缀：充满…的)
- `ecology`：eco(家、环境、生态)-logy(学科)
- `cocktail`：cock(公鸡)-tail(尾巴)
- `notwithstanding`：not(不)-with(对抗、顶着)-standing(站立)
- `capsule`：caps(容纳)-ule(小)
- `calcium`：calc(石灰)-ium(化学元素后缀)
- `disposable`：dis(去除)-pos(放置)-able(可以)
- `recipient`：re(回、向后)-cip(拿取)-ient(人)
- `incur`：in(向内)-cur(跑)
- `premise`：pre(预先)-mis(送)-e(动词后缀痕迹)
- `circus`：circ(环、圆)-us(名词后缀)
- `tenant`：ten(持有)-ant(……的人)
- `notorious`：notor(知晓)-ious(形容词后缀)
- `hostage`：host(客人，主人)-age(名词后缀，表状态或物)
- `inlet`：in(向内)-let(让，使流入)
- `terrific`：terr(恐惧)-ific(使……的，形容词后缀)
- `formulate`：form(形式，形状)-ul(连接成分)-ate(动词后缀)
- `alien`：ali(其他的，异的)-en(形容词/名词后缀)
- `competence`：com(共同)-pet(追求，寻求)-ence(名词后缀)
- `premium`：pre(预先，在前)-em(买，取)-ium(名词后缀)
- `pretext`：pre(预先)-text(编织)
- `solidarity`：solid(固体的，结实的)-arity(名词后缀)

## 二轮驳回项目

- `imperative`（im(在……上)-per(准备，带来)-ative(形容词后缀)）：词根拼错：imperative 源自 im+par(准备/命令)，拉丁词根为 par 而非 per
- `robust`（ro-(要求、问)-bust(有力、强壮)）：伪拆分：robust 源自拉丁语 robur（橡树、力量），并无 ro- 与 bust 两词根组合，bust 是现代借用词
- `reign`（re-(加强、表示)-ign(统治、标志（sign 变体）)）：伪拆分：reign 源自拉丁语 regnare（统治），并非 re+ign(sign) 组合
- `ritual`（rite(仪式)-ual(形容词后缀)）：ritual 直接源自拉丁语 ritualis，与 rite 是同源词而非派生关系，-ual 后缀在此拼接勉强，属硬切
- `porch`（por(前、向前)-ch(通道、门)）：伪词根：porch 源自拉丁 porticus，por+ch 为硬造拆分
- `exotic`（ex(向外、外部)-otic(……的形容词后缀)）：伪词根：exotic 源自 exotikos，otic 并非形容词后缀，无法合理对应
- `ambiguous`（ambi(两边、周围)-gu(驱动、引导)-ous(形容词后缀)）：词根应为 ag（驱动），gu 拆切错误，无法对应原词
- `pedestrian`（ped(脚)-ester(拉丁形容词后缀)-ian(表示人)）：拼写错误：应为 ped+estr+ian，'ester' 不是后缀形式
- `impair`（im(进入；使)-pair(变坏，恶化)）：pair 并非表示“变坏、恶化”的真实词根（词源为拉丁 peior 更坏），属伪词根
- `diplomat`（dipl(双、折)-o(连接字母)-mat(证件相关对象)）：mat 并非词素，正确拆法应为 diploma（证件，dipl 折）+ t；'证件相关对象'释义含糊且 mat 无法对应原词
- `coalition`（co(共同)-al(其他（alius）)-ition(名词后缀)）：词根 al 应为 alere（生长、滋养，coalition 源自 coalescere），注为 alius（其他）词义错误
- `patron`（patr(父亲)-on(名词后缀)）：二轮审校未批准
- `escort`（esc(出)-ort(使朝向（引导）)）：'esc'并非前缀，escort源自法语/意大利语，esc+ort是硬切伪拆
- `coward`（cow(牛（古义：吓跑）)-ard(后缀（表贬义的人）)）：coward实源自拉丁语cauda(尾巴)，cow+ard是民间伪词源
- `maneuver`（man(手)-eu(好)-ver(操作，工作)）：词源为拉丁语manu+operari（用手操作），'ver'并非'工作'词根，属硬编伪词根
- `cardinal`（card(铰链，引申为关键)-in(形容词后缀)-al(形容词后缀)）：in并非形容词后缀，词根为cardin(cardin-)，拆成card+in+al属错误切分
- `manipulate`（mani(手)-pul(充满、成堆)-ate(动词后缀)）：pul 拆分错误：源自 pulse/pull（拉、驱动），并非“充满、成堆”，词根释义伪造成词义
- `cathedral`（cath(向下)-edral(座位)）：拆分错误：正确词源为 cathedra（希腊语 kata 向下 + hedra 座位）+ -al，cath 不是完整前缀，edral 无法对应词根 hedra
- `tribe`（tri(三)-be(部落相关词根（tribe 起初指三分古罗马人的群体）)）：伪词根：tribe 源自拉丁 tribus（tribuere 分配），"be"并非真实词根，硬切为 tri+be 属民间词源
- `remainder`（remain(剩下)--der(名词后缀)）：-der 并非构词后缀，属硬造词素；remainder 来源于法语 remaindre，不能拆为 remain+der
- `trifle`（trif(琐碎（tri 三）)-le(小/轻蔑后缀)）：trif 并非真实词根，注释里'（tri 三）'属伪词根硬凑，实际词源为古法语 trufle，构词关系不成立
- `obscene`（ob(逆，反对)-scene(戏剧场面，舞台)）：伪词根：obscene 词源为 ob- + caenus（泥污），与 scene（舞台场面）无构词关系

## 未通过项目

- `liability`：词素格式无效：-able
- `stability`：词素中文含义无效：稳固（stable 的词干，去 e 接后缀）
- `pastime`：词素中文含义无效：度过，经过（pass 的历史缩合形）
- `destiny`：词素中文含义无效：固定、确立（源自 stare 站立）
- `distill`：词素无法拼回 distill
- `galaxy`：词素中文含义无效：乳、奶（希腊语 gala，因银河状如乳白色的带）
- `extinct`：词素中文含义无效：刺灭（词根 stinguere，扑灭）
- `defiance`：词素中文含义无效：信赖（fid「信」在 defy 中的拼写形变，源自 fidare）
- `sovereign`：词素中文含义无效：在上、至上（拉丁 super「在上」的演变形）
- `redundant`：词素中文含义无效：回，反复（re- 在元音前的变体）
