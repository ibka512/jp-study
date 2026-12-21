# 钟日英语词根词缀生成报告

- 生成时间：2026-12-21T11:06:13.868904+00:00
- 模型：`cn:glm-5.3-flash`
- 等级：all
- 本次检查：500
- 有效拆分：136
- 不适合可靠拆分：351
- 二轮驳回：4
- 未通过校验：13
- API 请求：157
- 输入 Token：117163
- 输出 Token：41787
- 处理前待检查：2261
- 处理后待检查：2261

## 拆分样例

- `daily`：day(天、日)-ly(形容词后缀，表性质)
- `customer`：custom(习惯，光顾)-er(做某事的人)
- `dangerous`：danger(危险)-ous(形容词后缀，具有…的)
- `decision`：de(离开、去除)-cis(切、割)-ion(名词后缀)
- `declare`：de(加强)-clare(清楚，明亮)
- `decide`：de(加强或相反)-cide(切，裁决)
- `defend`：de(离开、使离)-fend(打击、抵挡)
- `department`：de(向下、分离)-part(部分)-ment(名词后缀)
- `depend`：de(向下)-pend(悬挂)
- `description`：de(加强、向下)-script(写)-ion(名词后缀)
- `desert`：de(离开、废弃)-sert(连接、安置)
- `destroy`：de(否定、去除)-stroy(建造)
- `develop`：de(去除、反转)-velop(包裹)
- `development`：de(去除、反转)-velop(包裹)-ment(名词后缀，表示行为或结果)
- `dialogue`：dia(穿过、之间)-logue(言语)
- `dictionary`：dict(说)-ion(名词后缀)-ary(名词后缀，表示场所或集合)
- `difference`：differ(不同)-ence(名词后缀)
- `different`：differ(不同)-ent(形容词后缀)
- `difficulty`：difficult(困难的)-y(名词后缀)
- `direction`：direct(直接的；指导)-ion(名词后缀)
- `dirty`：dirt(污物，脏)-y(形容词后缀)
- `difficult`：dif(分离)-fic(做)-ult(形容词后缀)
- `direct`：di(分离)-rect(直)
- `director`：di(分离)-rect(直)-or(者)
- `disagree`：dis(否定)-agree(同意)
- `disappoint`：dis(否定)-appoint(任命)
- `discover`：dis(去除)-cover(覆盖)
- `discovery`：dis(去除)-cover(覆盖)-y(名词后缀)
- `discuss`：dis(分开)-cuss(摇动，敲击)
- `discussion`：dis(分开)-cuss(摇动，敲击)-ion(名词后缀)
- `dislike`：dis(否定)-like(喜欢)
- `doctor`：doc(教)-tor(…的人)
- `drawing`：draw(画)-ing(名词后缀，表示行为或结果)
- `driver`：drive(驾驶)-er(名词后缀，表示做某事的人)
- `eastern`：east(东)-ern(形容词后缀，表示方向的)
- `education`：e(出)-duc(引导)-ation(名词后缀)
- `effect`：ef(向外)-fect(做)
- `eighty`：eight(八)-y(十位后缀)
- `equipment`：equip(装备)-ment(名词后缀)
- `eventually`：event(事件)-ual(形容词后缀)-ly(副词后缀)

## 二轮驳回项目

- `economically`（e(出)-conom(家计、管理)-ic(形容词后缀)-ally(副词后缀)）：conomy 的词根是 eco/nom（居住+管理），conom 不是独立词根，e+conom 属硬切
- `economics`（e(出)-conom(家计、管理)-ics(学科名词后缀)）：conom 不是独立词根，应拆为 eco+nom 或 econom，e+conom 属硬切
- `entrance`（en(进入)-tranc(越过)-e）：词根拼写错误，应为 trance（来自法语 entrer），tranc 无法合理对应原词
- `husband`（hus(房屋)-band(居住者)）：band 并非表示'居住者'的词素（词源为 hus+bondi），属伪词根硬凑

## 未通过项目

- `darling`：词素无法拼回 darling
- `defence(-se)`：词素无法拼回 defencese
- `distance`：词素无法拼回 distance
- `district`：词素无法拼回 district
- `eighteen`：词素中文含义无效：十（-teen 后缀表十以上数字）
- `eighth`：词素含义包含禁止的分隔符
- `envelope`：词素中文含义无效：包裹（velop 包，见 develop、envelop）
- `excuse`：词素含义包含禁止的分隔符
- `exist`：词素含义包含禁止的分隔符
- `expect`：词素含义包含禁止的分隔符
- `familiar`：词素含义包含禁止的分隔符
- `gently`：词素无法拼回 gently
- `kilometer/-tre`：词素无法拼回 kilometertre
