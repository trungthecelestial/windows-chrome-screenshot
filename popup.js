for (const button of document.querySelectorAll('button[data-mode]')) {
  button.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const res = await chrome.runtime.sendMessage({ type: 'start', mode: button.dataset.mode, tabId: tab.id });
    if (res?.error) document.getElementById('error').textContent = "This page can't be captured.";
    else window.close();
  });
}
