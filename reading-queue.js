const queueList = document.getElementById("queue-list");
const addCurrentBtn = document.getElementById("add-current-tab");
const clearQueueBtn = document.getElementById("clear-queue");

async function loadQueue() {
  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ type: "readingQueue:list" });
  } catch (err) {
    console.warn("readingQueue:list failed", err);
  }
  const queue = (res && res.queue) || [];
  renderQueue(queue);
}

function renderQueue(queue) {
  clearElement(queueList);
  if (!queue.length) {
    queueList.appendChild(
      createEmptyState("\u{1F4DA}", t("empty_queue"), t("empty_queue_hint"))
    );
    return;
  }

  const list = document.createElement("div");
  list.className = "activity-list";

  for (const item of queue) {
    const row = document.createElement("div");
    row.className = "activity-row";

    const info = document.createElement("div");
    info.className = "activity-info-inline";

    if (item.addedAt) {
      const date = document.createElement("span");
      date.className = "activity-date";
      date.textContent = formatDateTime(item.addedAt);
      info.appendChild(date);
    }

    const title = document.createElement("span");
    title.className = "activity-title-inline";
    title.textContent = item.title || item.url;
    info.appendChild(title);

    if (item.url) {
      const url = document.createElement("span");
      url.className = "activity-url-inline";
      const display = item.url.length > 60 ? item.url.slice(0, 60) + "\u2026" : item.url;
      url.textContent = display;
      url.title = item.url;
      info.appendChild(url);
    }

    const actions = document.createElement("div");
    actions.className = "activity-actions";

    const openBtn = document.createElement("button");
    openBtn.textContent = t("btn_focus");
    openBtn.addEventListener("click", () => {
      chrome.tabs.create({ url: item.url });
    });

    const removeBtn = document.createElement("button");
    removeBtn.className = "btn-danger";
    removeBtn.textContent = "\u00d7";
    removeBtn.setAttribute("aria-label", t("aria_remove_queue_item", item.title || item.url || t("untitled")));
    removeBtn.addEventListener("click", async () => {
      try {
        await chrome.runtime.sendMessage({ type: "readingQueue:remove", id: item.id });
      } catch (err) {
        console.warn("readingQueue:remove failed", err);
      }
      loadQueue();
    });

    actions.appendChild(openBtn);
    actions.appendChild(removeBtn);

    row.appendChild(info);
    row.appendChild(actions);
    list.appendChild(row);
  }

  queueList.appendChild(list);
}

addCurrentBtn.addEventListener("click", async () => {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!activeTab) return;
  try {
    await chrome.runtime.sendMessage({
      type: "readingQueue:add",
      url: activeTab.url || activeTab.pendingUrl,
      title: activeTab.title
    });
  } catch (err) {
    console.warn("readingQueue:add failed", err);
  }
  loadQueue();
});

clearQueueBtn.addEventListener("click", async () => {
  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ type: "readingQueue:list" });
  } catch (err) {
    console.warn("readingQueue:list failed", err);
  }
  const queue = (res && res.queue) || [];
  for (const item of queue) {
    try {
      await chrome.runtime.sendMessage({ type: "readingQueue:remove", id: item.id });
    } catch (err) {
      console.warn("readingQueue:remove failed", err);
    }
  }
  loadQueue();
});

async function init() {
  await initI18n();
  loadQueue();
}

init();
