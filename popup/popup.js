// popup/popup.js
(async function () {
  const el = (id) => document.getElementById(id);

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let hostname = '';
  try {
    hostname = tab?.url ? new URL(tab.url).hostname : '';
  } catch {
    hostname = '';
  }

  const config = await PPG.configService.get();
  el('globalEnabled').checked = config.enabled;

  if (hostname) {
    el('siteLabel').textContent = `Bảo vệ trên ${hostname}`;
    el('siteEnabled').checked = !config.disabledSites.includes(hostname);
  } else {
    el('siteEnabled').disabled = true;
    el('siteLabel').textContent = 'Không xác định trang hiện tại';
  }

  el('globalEnabled').addEventListener('change', async (e) => {
    await PPG.configService.set({ enabled: e.target.checked });
  });

  el('siteEnabled').addEventListener('change', async (e) => {
    if (!hostname) return;
    await PPG.configService.toggleSite(hostname, !e.target.checked);
  });

  el('openLab').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('test/lab.html') });
  });

  el('openOptions').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
})();
