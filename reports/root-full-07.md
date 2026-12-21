# 钟日英语词根词缀生成报告

- 生成时间：2026-12-21T11:34:17.359066+00:00
- 模型：`cn:glm-5.3-flash`
- 等级：all
- 本次检查：411
- 有效拆分：94
- 不适合可靠拆分：315
- 二轮驳回：3
- 未通过校验：2
- API 请求：114
- 输入 Token：82479
- 输出 Token：26878
- 处理前待检查：2261
- 处理后待检查：2261

## 拆分样例

- `somebody`：some(某个)-body(人)
- `someone`：some(某个)-one(人)
- `something`：some(某个)-thing(事物)
- `sometime`：some(某个)-time(时候)
- `sometimes`：some(某个)-time(时候)-s(复数)
- `somewhere`：some(某个)-where(地方)
- `southeast`：south(南)-east(东)
- `southern`：south(南)-ern(形容词后缀，表示方向的)
- `southwest`：south(南)-west(西)
- `speaker`：speak(说话)-er(名词后缀，表示人或物)
- `special`：speci(种类，类别)-al(形容词后缀)
- `sportsman`：sport(运动)-s(连接字母)-man(人)
- `station`：stat(站立)-ion(名词后缀)
- `stranger`：strange(陌生的，奇怪的)-er(…的人)
- `student`：stud(学习)-ent(人)
- `stylish`：style(风格，式样)-ish(具有…性质的)
- `suitcase`：suit(套装，衣服)-case(箱子，盒)
- `success`：suc(在下方)-cess(行走)
- `successful`：success(成功)-ful(充满)
- `suggest`：sug(在下面)-gest(携带)
- `suitable`：suit(适合)-able(可……的)
- `Sunday`：sun(太阳)-day(日，天)
- `supermarket`：super(超级)-market(市场)
- `surface`：sur(在……之上)-face(面，脸)
- `surprise`：sur(在……之上，超过)-prise(抓住，捉住)
- `surroundings`：sur(在周围)-round(环绕)-ing(名词后缀)-s(复数)
- `sweater`：sweat(出汗)-er(物/人后缀)
- `tailor`：tail(剪裁)-or(者/物后缀)
- `teacher`：teach(教)-er(做…的人)
- `telegram`：tele(远)-gram(书写, 文字)
- `telephone`：tele(远)-phone(声音)
- `television`：tele(远)-vision(景象, 视野)
- `technical`：techn(技术)-ic(形容词后缀)-al(形容词后缀)
- `tenth`：ten(十)-th(序数后缀)
- `terrible`：terr(害怕、恐吓)-ible(可…的)
- `theirs`：their(他们的)-s(所有格名词化后缀)
- `themselves`：them(他们)-selv(自身)-es(复数)
- `thirteen`：thir(三)-teen(十)
- `thirty`：thir(三)-ty(十位后缀)
- `throughout`：through(贯穿)-out(向外、直到尽头)

## 二轮驳回项目

- `translate`（trans(横过，转移)-late(携带，搬运)）：词根应为 lat-（拉丁 latus 携带），late 只是拼写巧合的英语单词，作为词根释义'携带'无法合理对应
- `unknown`（un(不)-know(知道)-n(连接字母)-own(过去分词)）：拆分错误：known 是 know 的过去分词整体，不应再拆出 n 与 own，own 并非过去分词后缀
- `wedding`（wed(结婚)-ding(名词后缀，表行为/结果)）：'ding'不是后缀，应为 wed+ing（wed 末辅音 d 双写），词素划分错误

## 未通过项目

- `specialize/-ise`：词素无法拼回 specializeise
- `succeed`：词素格式无效：suc-
