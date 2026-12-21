# 钟日英语词根词缀生成报告

- 生成时间：2026-12-21T11:21:02.289716+00:00
- 模型：`cn:glm-5.3-flash`
- 等级：all
- 本次检查：500
- 有效拆分：150
- 不适合可靠拆分：342
- 二轮驳回：2
- 未通过校验：8
- API 请求：156
- 输入 Token：112772
- 输出 Token：36311
- 处理前待检查：2261
- 处理后待检查：2261

## 拆分样例

- `living`：live(生活，活)-ing(形容词后缀)
- `lonely`：lone(单独的)-ly(形容词后缀)
- `lovely`：love(爱)-ly(形容词后缀)
- `mailbox`：mail(邮件)-box(箱、盒)
- `mainly`：main(主要的)-ly(副词后缀)
- `manager`：manage(管理)-er(施动者后缀)
- `marvel(l)ous`：marvel(奇迹)-ous(形容词后缀)
- `maybe`：may(可能)-be(是)
- `medical`：medic(医生；医疗)-al(形容词后缀)
- `medicine`：medic(医生；医疗)-ine(名词后缀)
- `meeting`：meet(遇见；会面)-ing(名词后缀)
- `memory`：memor(记忆)-y(名词后缀)
- `midday`：mid(中间)-day(白天)
- `midnight`：mid(中间)-night(夜)
- `minute`：min(小)-ute(后缀)
- `mistake`：mis(错误)-take(拿取)
- `monthly`：month(月)-ly(每……的)
- `mostly`：most(最多的)-ly(副词后缀)
- `mountain`：mount(山)-ain(名词后缀)
- `movement`：move(移动)-ment(名词后缀，表行为或结果)
- `musical`：music(音乐)-al(形容词后缀)
- `music`：mus(缪斯女神)-ic(与……相关的)
- `myself`：my(我的)-self(自我)
- `nation`：nat(出生)-ion(名词后缀)
- `national`：nation(国家，民族)-al(形容词后缀)
- `native`：nat(出生)-ive(形容词后缀)
- `natural`：nat(出生，天然)-ural(形容词后缀)
- `nearly`：near(近)-ly(副词后缀)
- `necessary`：ne(不)-cess(走，让步)-ary(形容词后缀)
- `nervous`：nerv(神经)-ous(形容词后缀)
- `newspaper`：news(新闻)-paper(纸)
- `never`：ne(否定)-ver(真实)
- `nineteen`：nine(九)-teen(十)
- `ninety`：nine(九)-ty(十)
- `ninth`：nine(九)-th(序数后缀)
- `nobody`：no(没有)-body(人；身体)
- `noisy`：noise(噪音)-y(形容词后缀)
- `northern`：north(北)-ern(形容词后缀，表方向)
- `northwest`：north(北)-west(西)
- `nothing`：no(没有)-thing(东西)

## 二轮驳回项目

- `once`（on(一)-ce(次)）：词根应为 one（一），拆成 on 属拼写错误，ce 也非后缀
- `punish`（pun(惩罚)-ish(动词后缀)）：pun 并非真实词根，punish 源自拉丁 punire，属伪词根硬拆

## 未通过项目

- `Monday`：词素含义包含禁止的分隔符
- `neighbo(u)r`：词素格式无效：bo(u)r
- `organization/-isation`：词素无法拼回 organizationisation
- `ourselves`：词素无法拼回 ourselves
- `probably`：词素无法拼回 probably
- `program(me)`：词素无法拼回 programme
- `realize/-ise`：词素无法拼回 realizeise
- `republic`：词素含义包含禁止的分隔符
