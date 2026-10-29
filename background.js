const MODES = ['area', 'visible', 'full'];

// Chrome allows at most 2 captureVisibleTab calls per second.
const CAPTURE_GAP_MS = 550;
let lastCapture = 0;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function capture(windowId) {
  // Clamp: setTimeout wraps a large negative delay into a large positive one.
  await sleep(Math.max(0, lastCapture + CAPTURE_GAP_MS - Date.now()));
  lastCapture = Date.now();
  try {
    return await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
  } catch (e) {
    if (!String(e.message).includes('MAX_CAPTURE')) throw e;
    await sleep(1000);
    lastCapture = Date.now();
    return chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
  }
}

async function start(tabId, mode) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['capture.js'] });
  // Don't return the promise: area mode waits on the user, and the caller only needs to know injection worked.
  await chrome.scripting.executeScript({ target: { tabId }, func: m => { window.__screenshot(m); }, args: [mode] });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const job = msg.type === 'capture' ? capture(sender.tab.windowId).then(dataUrl => ({ dataUrl }))
    : msg.type === 'start' ? start(msg.tabId, msg.mode).then(() => ({}))
    : null;
  if (!job) return;
  job.then(sendResponse, e => sendResponse({ error: e.message }));
  return true;
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (MODES.includes(command)) start(tab.id, command).catch(console.error);
});
