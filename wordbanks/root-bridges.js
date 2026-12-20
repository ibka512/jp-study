/* 钟日 - 英语词根语义桥（仅随英语词库加载；当前为 10 词真实样张） */
(function (root) {
  'use strict';
  const EN_ROOT_BRIDGES = {
    "predict": { "kind": "derived", "roots": "pre(前)-dict(说)" },
    "invisible": { "kind": "derived", "roots": "in(不)-vis(看)-ible(可...的)" },
    "transportation": { "kind": "derived", "roots": "trans(跨越)-port(搬运)-ation(行为)" },
    "expose": { "kind": "extended", "bridge": "放到外面敞开 → 暴露在外、使接触或揭露", "roots": "ex(向外)-pose(放置)" },
    "interview": { "kind": "extended", "bridge": "彼此见面细看 → 当面交谈 → 面试、采访", "roots": "inter(相互)-view(看)" },
    "support": { "kind": "extended", "bridge": "从下方托着承重 → 托住不倒 → 支撑、支持", "roots": "sup(在下面)-port(携带)" },
    "absolute": { "kind": "extended", "bridge": "彻底松开束缚 → 不受任何限制 → 绝对的", "roots": "ab(离去)-solute(松开)" },
    "abandon": { "kind": "opaque", "bridge": "助记拆解，非真词源；源自古法语，直接记“放弃”", "roots": "a(去)-ban(禁止)-don(给予)" },
    "accordingly": { "kind": "opaque", "bridge": "历史词义已变，别靠“向+心”硬推；由“一致”引申“因此”", "roots": "ac(向)-cord(心)-ing(形容词后缀)-ly(副词后缀)" },
    "achieve": { "kind": "opaque", "bridge": "非现代构词，别按“去+头”硬推；源自古法语，直记“达到”", "roots": "a(去)-chieve(头)" }
  };
  if (typeof module === 'object' && module.exports) module.exports = EN_ROOT_BRIDGES;
  root.ZhongriEnRootBridges = EN_ROOT_BRIDGES;
})(typeof globalThis !== 'undefined' ? globalThis : this);
