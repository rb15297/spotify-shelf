// Keep the search alive when the user switches tabs or opens a result.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({url: chrome.runtime.getURL('index.html')})
})
