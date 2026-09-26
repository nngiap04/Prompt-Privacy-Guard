// detection/lexicon-engine.js — Lớp 3: từ điển tuỳ chỉnh (Aho–Corasick)
window.PPG = window.PPG || {};

(function () {
  class AhoCorasick {
    constructor() {
      this.goto = [new Map()];
      this.fail = [0];
      this.output = [[]];
    }

    addPattern(pattern) {
      let node = 0;
      for (const ch of pattern) {
        const children = this.goto[node];
        if (!children.has(ch)) {
          children.set(ch, this.goto.length);
          this.goto.push(new Map());
          this.fail.push(0);
          this.output.push([]);
        }
        node = children.get(ch);
      }
      this.output[node].push(pattern);
    }

    build() {
      const queue = [];
      for (const [, node] of this.goto[0]) {
        this.fail[node] = 0;
        queue.push(node);
      }
      while (queue.length) {
        const cur = queue.shift();
        for (const [ch, node] of this.goto[cur]) {
          queue.push(node);
          let f = this.fail[cur];
          while (f !== 0 && !this.goto[f].has(ch)) f = this.fail[f];
          const failNode = this.goto[f].has(ch) && this.goto[f].get(ch) !== node ? this.goto[f].get(ch) : 0;
          this.fail[node] = failNode;
          this.output[node] = [...this.output[node], ...this.output[failNode]];
        }
      }
    }

    search(text) {
      const results = [];
      let node = 0;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        while (node !== 0 && !this.goto[node].has(ch)) node = this.fail[node];
        node = this.goto[node].has(ch) ? this.goto[node].get(ch) : 0;
        for (const pattern of this.output[node]) {
          results.push({ pattern, start: i - pattern.length + 1, end: i + 1 });
        }
      }
      return results;
    }
  }

  class LexiconEngine {
    constructor() {
      this.automaton = null;
      this.builtFor = null; // dấu vân tay danh sách đã build, để tránh build lại không cần thiết
    }

    _rebuild(entries) {
      const fingerprint = entries.join('\u0001');
      if (this.builtFor === fingerprint && this.automaton) return;
      const automaton = new AhoCorasick();
      for (const term of entries) {
        const clean = term.trim().toLowerCase();
        if (clean) automaton.addPattern(clean);
      }
      automaton.build();
      this.automaton = automaton;
      this.builtFor = fingerprint;
    }

    scan(text, config) {
      const entries = (config?.customLexicon || []).filter(Boolean);
      if (!entries.length) return [];
      this._rebuild(entries);

      const lower = text.toLowerCase();
      const hits = this.automaton.search(lower);

      // gộp các match trùng vị trí bắt đầu, giữ match dài nhất
      const byStart = new Map();
      for (const h of hits) {
        const existing = byStart.get(h.start);
        if (!existing || h.end - h.start > existing.end - existing.start) byStart.set(h.start, h);
      }

      return [...byStart.values()].map((h) => ({
        id: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()),
        type: 'CUSTOM',
        text: text.slice(h.start, h.end),
        start: h.start,
        end: h.end,
        layer: 3,
        score: 1
      }));
    }
  }

  PPG.LexiconEngine = LexiconEngine;
})();
