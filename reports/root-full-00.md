# 钟日英语词根词缀生成报告

- 生成时间：2026-12-21T06:59:43.237961+00:00
- 模型：`cn:glm-5.3-flash`
- 等级：all
- 本次检查：500
- 有效拆分：166
- 不适合可靠拆分：320
- 二轮驳回：9
- 未通过校验：14
- API 请求：213
- 输入 Token：159257
- 输出 Token：71131
- 处理前待检查：2261
- 处理后待检查：2261

## 拆分样例

- `analyse`：ana(分开，遍及)-lyse(松解，分解)
- `resemble`：re(强调，再)-semble(相似)
- `remote`：re(向后，远离)-mote(移动)
- `salary`：sal(盐)-ary(与…相关之物)
- `pretend`：pre(预先，提前)-tend(伸展，展开)
- `conceal`：con(加强语气)-ceal(隐藏)
- `audience`：audi(听)-ence(名词后缀，表人/行为)
- `possess`：pos(能够)-sess(坐)
- `competent`：com(共同，一起)-pet(追求，争取)-ent(形容词后缀)
- `neutral`：neutr(两者都不， neither)-al(形容词后缀)
- `calculate`：calcul(石子，古人用小石子计数)-ate(动词后缀)
- `require`：re(反复)-quire(寻求，求取)
- `circular`：circul(圆环)-ar(形容词后缀)
- `analysis`：ana(向上、完全)-lys(松开，分解)-is(名词后缀)
- `apparent`：ap(朝向)-par(显现，出现)-ent(形容词后缀)
- `exposure`：ex(向外)-pos(放置)-ure(名词后缀)
- `sideways`：side(边，侧)-ways(方向方式)
- `object`：ob(对着，逆)-ject(投，掷)
- `humble`：hum(地面，土地)-ble(形容词后缀)
- `concede`：con(共同、完全)-cede(走，让步)
- `elect`：e(出)-lect(选择)
- `result`：re(回、反)-sult(跳，弹回)
- `commission`：com(共同、一起)-miss(送、派出)-ion(名词后缀)
- `connect`：con(共同、相互)-nect(绑，系)
- `rational`：ration(理性，计算)-al(形容词后缀)
- `resume`：re(再，重新)-sume(拿取)
- `namely`：name(名字)-ly(……地)
- `plentiful`：plenty(丰富，充足)-ful(充满……的)
- `obvious`：ob(对着，靠近)-vi(路)-ous(……的)
- `illustration`：il(进入，使)-lustr(光，照亮)-ation(名词后缀)
- `disguise`：dis(相反，去除)-guise(装束，姿态)
- `committee`：com(共同)-mit(送出，委派)-tee(被指派的人)
- `component`：com(共同)-pon(放置)-ent(构成物)
- `resolve`：re(再、回)-solve(松开、解开)
- `confront`：con(共同、一起)-front(前面、正面)
- `provocation`：pro(向前)-voc(喊叫、呼唤)-ation(名词后缀)
- `exceed`：ex(出，超出)-ceed(走，行进)
- `besides`：be(在，于)-side(边，侧)-s(复数)
- `implement`：im(进入)-ple(填满，充实)-ment(名词后缀)
- `enormous`：e(超出)-norm(标准)-ous(形容词后缀)

## 二轮驳回项目

- `romantic`（roman(传奇故事（罗曼司），罗马风格)--t(连接字母)--ic(形容词后缀)）：二轮审校未批准
- `despair`（de(否定，去除)-spair(希望)）：spair 并非真实词根，词根应为 sper（希望），spair 属于硬造拼写，无法合理对应
- `instant`（vin(酒（vine：葡萄藤/酒）)-egar(酸的)）：拆分内容与原词完全不符：vin+egar 是 vinegar 的拆法，与 instant 无关，词素无法对应原词
- `canal`（can(管)-al(名词后缀)）：can 与 canal 无真实构词关系，canal 源自拉丁语 canalis（芦苇/管），can 并非词根，属伪词根硬拆
- `enhance`（en(使，加强)-hance(机会、优势（源自hance）)）：伪词根：hance 并非英语构词成分，enhance 源自古法语 enhaucier（境界词根 haut/拉丁 altus），拆分不成立
- `possession`（pos(放置)-sess(坐)-ion(名词后缀)）：pos 并非“放置”，possession 词源为 potis(能够)+sedere(坐)，pos 词义错误
- `sacrifice`（sacr(神圣的)-ifice(做)）：ifice不是独立词素，应为sacr+i+fic+e，fic表做，拆成sacr+ifice属词素错切
- `opportunity`（op(朝向（ob- 的同化形式）)-port(港口)-unity(名词后缀，表性质状态)）：词根 port 应为「携带」（portare），不是「港口」；后缀应为 -ity，拆成 unity 不成立，属伪词根
- `prior`（prior(更早的，在前的)）：整个词当作词根，词义与原词同义反复，属循环解释

## 未通过项目

- `ambition`：词素无法拼回 ambition
- `sophisticated`：词素角色无效：空
- `suspicion`：词素含义包含禁止的分隔符
- `provide`：词素含义包含禁止的分隔符
- `summarize`：词素含义包含禁止的分隔符
- `entertain`：词素含义包含禁止的分隔符
- `alternative`：词素含义包含禁止的分隔符
- `approve`：词素含义包含禁止的分隔符
- `interfere`：词素中文含义无效：空
- `compare`：词素无法拼回 compare
- `assemble`：词素含义包含禁止的分隔符
- `session`：词素中文含义无效：坐（拉丁词根 sed/sess，坐下）
- `primarily`：词素中文含义无效：第一、首要（拉丁词根 primus）
- `revenue`：词素中文含义无效：来（源自拉丁语 venire 的分词形式）
