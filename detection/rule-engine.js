// detection/rule-engine.js — Lớp 1: quy tắc xác định (regex + kiểm tra thuật toán)
window.PPG = window.PPG || {};

(function () {
  function luhnCheck(digits) {
    let sum = 0;
    let alt = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = parseInt(digits[i], 10);
      if (alt) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }

  function makeDetection(type, text, start, layer, score) {
    return {
      id: (crypto.randomUUID ? crypto.randomUUID() : String(Math.random())),
      type,
      text,
      start,
      end: start + text.length,
      layer,
      score: score ?? 1
    };
  }

  // Đầu số di động Việt Nam hợp lệ (rút gọn theo quy hoạch kho số hiện hành)
  const VN_MOBILE_PREFIX = /^(0)(3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-9])\d{7}$/;

  class RuleEngine {
    scan(text, config) {
      const rules = config?.rules || {};
      const region = config?.region || 'VN';
      const results = [];

      if (rules.creditCard !== false) results.push(...this._scanCreditCard(text));
      if (rules.nationalId !== false && (region === 'VN' || region === 'GLOBAL')) {
        results.push(...this._scanNationalId(text));
      }
      if (rules.phone !== false) results.push(...this._scanPhone(text, region));
      if (rules.email !== false) results.push(...this._scanEmail(text));
      if (rules.apiKey !== false) results.push(...this._scanApiKey(text));

      return results;
    }

    _scanCreditCard(text) {
      const out = [];
      const regex = /\b(?:\d[ -]?){13,19}\b/g;
      let m;
      while ((m = regex.exec(text)) !== null) {
        const digits = m[0].replace(/[ -]/g, '');
        if (digits.length >= 13 && digits.length <= 19 && luhnCheck(digits)) {
          out.push(makeDetection('CREDIT_CARD', m[0], m.index, 1));
        }
      }
      return out;
    }

    _scanNationalId(text) {
      const out = [];
      const regex = /\b\d{12}\b/g;
      let m;
      while ((m = regex.exec(text)) !== null) {
        const digits = m[0];
        const provinceCode = parseInt(digits.slice(0, 3), 10);
        const centuryGenderDigit = parseInt(digits[3], 10);
        const validProvince = provinceCode >= 1 && provinceCode <= 96;
        const validCenturyGender = centuryGenderDigit >= 0 && centuryGenderDigit <= 9;
        if (validProvince && validCenturyGender) {
          out.push(makeDetection('NATIONAL_ID', digits, m.index, 1));
        }
      }
      return out;
    }

    _scanPhone(text, region) {
      const out = [];
      const seen = new Set();

      if (region === 'VN' || region === 'GLOBAL') {
        const vnRegex = /(?:\+84|0)(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-9])\d{7}\b/g;
        let m;
        while ((m = vnRegex.exec(text)) !== null) {
          const normalized = m[0].startsWith('+84') ? '0' + m[0].slice(3) : m[0];
          if (VN_MOBILE_PREFIX.test(normalized) && !seen.has(m.index)) {
            out.push(makeDetection('PHONE', m[0], m.index, 1));
            seen.add(m.index);
          }
        }
      }

      // Số quốc tế dạng chung: +<mã nước><6-14 chữ số>, tránh trùng với số đã bắt ở trên
      const intlRegex = /\+\d{1,3}[\s.-]?\(?\d{1,4}\)?(?:[\s.-]?\d{2,4}){2,4}\b/g;
      let mi;
      while ((mi = intlRegex.exec(text)) !== null) {
        const digitCount = mi[0].replace(/\D/g, '').length;
        if (digitCount >= 8 && digitCount <= 15 && !seen.has(mi.index)) {
          out.push(makeDetection('PHONE', mi[0], mi.index, 1));
          seen.add(mi.index);
        }
      }

      return out;
    }

    _scanEmail(text) {
      const out = [];
      const regex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
      let m;
      while ((m = regex.exec(text)) !== null) {
        out.push(makeDetection('EMAIL', m[0], m.index, 1));
      }
      return out;
    }

    _scanApiKey(text) {
      const out = [];
      // Cập nhật Regex: 
      // 1. sk-[A-Za-z0-9_-]{20,} -> Hỗ trợ OpenAI format mới (sk-proj-, sk-ant-)
      // 2. AIza[A-Za-z0-9_-]{35} -> Hỗ trợ Google API Key
      const regex = /\b(sk-[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{35}|ghp_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g;
      let m;
      while ((m = regex.exec(text)) !== null) {
        out.push(makeDetection('API_KEY', m[0], m.index, 1));
      }
      return out;
    }
  }
  PPG.RuleEngine = RuleEngine;
})();
