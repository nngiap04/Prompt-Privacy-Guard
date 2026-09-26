// options/options.js
(async function () {
  const el = (id) => document.getElementById(id);

  async function loadForm() {
    const config = await PPG.configService.get();
    el('enabled').checked = config.enabled;
    el('region').value = config.region;
    el('rule-creditCard').checked = config.rules.creditCard;
    el('rule-nationalId').checked = config.rules.nationalId;
    el('rule-phone').checked = config.rules.phone;
    el('rule-email').checked = config.rules.email;
    el('rule-apiKey').checked = config.rules.apiKey;
    el('nerEnabled').checked = config.nerEnabled;
    el('nerUseMl').checked = config.nerUseMl !== false;
    el('nerThreshold').value = config.nerThreshold;
    el('thresholdValue').textContent = config.nerThreshold.toFixed(2);
    el('maxPromptLength').value = config.maxPromptLength;
    el('customLexicon').value = (config.customLexicon || []).join('\n');
    el('disabledSites').value = (config.disabledSites || []).join('\n');
    el('logRetentionDays').value = config.logRetentionDays;
  }

  function readForm() {
    return {
      enabled: el('enabled').checked,
      region: el('region').value,
      rules: {
        creditCard: el('rule-creditCard').checked,
        nationalId: el('rule-nationalId').checked,
        phone: el('rule-phone').checked,
        email: el('rule-email').checked,
        apiKey: el('rule-apiKey').checked
      },
      nerEnabled: el('nerEnabled').checked,
      nerUseMl: el('nerUseMl').checked,
      nerThreshold: parseFloat(el('nerThreshold').value),
      maxPromptLength: parseInt(el('maxPromptLength').value, 10) || 4000,
      customLexicon: el('customLexicon').value.split('\n').map((s) => s.trim()).filter(Boolean),
      disabledSites: el('disabledSites').value.split('\n').map((s) => s.trim()).filter(Boolean),
      logRetentionDays: parseInt(el('logRetentionDays').value, 10) || 30
    };
  }

  el('nerThreshold').addEventListener('input', () => {
    el('thresholdValue').textContent = parseFloat(el('nerThreshold').value).toFixed(2);
  });

  el('saveBtn').addEventListener('click', async () => {
    const values = readForm();
    await PPG.configService.set(values);
    await PPG.logService.clearOlderThan(values.logRetentionDays);
    const status = el('saveStatus');
    status.textContent = 'Đã lưu ✓';
    setTimeout(() => (status.textContent = ''), 2000);
  });

  el('resetBtn').addEventListener('click', async () => {
    await PPG.configService.reset();
    await loadForm();
  });

  el('viewLogsBtn').addEventListener('click', async () => {
    const logs = await PPG.logService.getRecent(20);
    const out = el('logsOutput');
    if (!logs.length) {
      out.innerHTML = '<p class="hint">Chưa có nhật ký nào.</p>';
      return;
    }
    const rows = logs
      .map(
        (l) => `<tr>
          <td>${new Date(l.timestamp).toLocaleString('vi-VN')}</td>
          <td>${l.domain}</td>
          <td>${l.type}</td>
          <td>Lớp ${l.layer}</td>
          <td>${l.decision === 'MASK' ? 'Đã che' : 'Giữ nguyên'}</td>
        </tr>`
      )
      .join('');
    out.innerHTML = `<table>
      <thead><tr><th>Thời gian</th><th>Trang</th><th>Loại</th><th>Lớp</th><th>Quyết định</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  });

  el('clearLogsBtn').addEventListener('click', async () => {
    await PPG.logService.clearAll();
    el('logsOutput').innerHTML = '<p class="hint">Đã xoá nhật ký.</p>';
  });

  await loadForm();
})();
