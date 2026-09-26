// config/config-service.js
window.PPG = window.PPG || {};

(function () {
  const DEFAULT_CONFIG = {
    version: '0.3.0',
    enabled: true,
    region: 'VN', // 'VN' | 'US' | 'GLOBAL'
    rules: {
      creditCard: true,
      nationalId: true,
      phone: true,
      email: true,
      apiKey: true
    },
    nerEnabled: true,
    nerUseMl: true, // true = Electra ONNX (Offscreen); false = chỉ heuristic
    nerThreshold: 0.5,
    maxPromptLength: 4000, // NER chỉ chạy nếu prompt ngắn hơn ngưỡng này (ký tự)
    customLexicon: [], // danh sách chuỗi tuỳ chỉnh cần luôn che (tên dự án, mã KH...)
    disabledSites: [], // danh sách hostname người dùng tắt bảo vệ
    logRetentionDays: 30
  };

  class ConfigService {
    async get() {
      const { config } = await chrome.storage.local.get('config');
      if (!config) {
        await chrome.storage.local.set({ config: DEFAULT_CONFIG });
        return { ...DEFAULT_CONFIG };
      }
      // merge để tương thích khi thêm field mới ở bản sau
      return { ...DEFAULT_CONFIG, ...config, rules: { ...DEFAULT_CONFIG.rules, ...(config.rules || {}) } };
    }

    async set(partialConfig) {
      const current = await this.get();
      const next = {
        ...current,
        ...partialConfig,
        rules: { ...current.rules, ...(partialConfig.rules || {}) }
      };
      await chrome.storage.local.set({ config: next });
      return next;
    }

    async reset() {
      await chrome.storage.local.set({ config: DEFAULT_CONFIG });
      return { ...DEFAULT_CONFIG };
    }

    async isSiteDisabled(hostname) {
      const config = await this.get();
      return config.disabledSites.includes(hostname);
    }

    async toggleSite(hostname, disabled) {
      const config = await this.get();
      const set = new Set(config.disabledSites);
      if (disabled) set.add(hostname);
      else set.delete(hostname);
      return this.set({ disabledSites: [...set] });
    }
  }

  PPG.DEFAULT_CONFIG = DEFAULT_CONFIG;
  PPG.ConfigService = ConfigService;
  PPG.configService = new ConfigService();
})();
