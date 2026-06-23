const ports = document.getElementById("ports");
const baudRate = document.getElementById("baudRate");
const hexCommand = document.getElementById("hexCommand");
const log = document.getElementById("log");
const logCount = document.getElementById("logCount");
const statusPill = document.getElementById("statusPill");
const localAddress = document.getElementById("localAddress");

const refreshPortsBtn = document.getElementById("refreshPortsBtn");
const openSerialBtn = document.getElementById("openSerialBtn");
const closeSerialBtn = document.getElementById("closeSerialBtn");
const queryDeviceBtn = document.getElementById("queryDeviceBtn");
const sendHexBtn = document.getElementById("sendHexBtn");
const clearLogBtn = document.getElementById("clearLogBtn");
const reloadLogsBtn = document.getElementById("reloadLogsBtn");

let entries = [];

function formatTime(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "--:--:--.---";
  }

  return date.toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderLogs() {
  logCount.textContent = `${entries.length} 条`;

  if (entries.length === 0) {
    log.innerHTML = '<span class="system">暂无日志</span>';
    return;
  }

  log.innerHTML = entries
    .slice()
    .reverse()
    .map(entry => {
      const direction = entry.direction || "system";
      const time = formatTime(entry.time);
      const message = escapeHtml(entry.message || "");
      return `<span class="${direction}">[${time}] ${direction.toUpperCase()} ${message}</span>`;
    })
    .join("\n");
}

function addLocalLog(direction, message) {
  entries.push({
    time: new Date().toISOString(),
    direction,
    message
  });

  if (entries.length > 300) {
    entries = entries.slice(entries.length - 300);
  }

  renderLogs();
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const message = data?.title || data?.message || data || `请求失败：${response.status}`;
    throw new Error(message);
  }

  return data;
}

async function refreshHealth() {
  const health = await requestJson("/api/health");
  localAddress.textContent = `${location.origin}，服务状态：${health.status}`;
}

async function refreshStatus() {
  const status = await requestJson("/api/status");

  statusPill.classList.toggle("open", Boolean(status.isOpen));
  statusPill.textContent = status.isOpen
    ? `已连接 ${status.portName || ""}`
    : "未连接";

  openSerialBtn.disabled = Boolean(status.isOpen);
  closeSerialBtn.disabled = !status.isOpen;
  queryDeviceBtn.disabled = !status.isOpen;
  sendHexBtn.disabled = !status.isOpen;
}

async function refreshPorts() {
  const current = ports.value;
  const list = await requestJson("/api/ports");

  ports.innerHTML = "";

  if (!Array.isArray(list) || list.length === 0) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "未发现串口";
    ports.appendChild(option);
    return;
  }

  list.forEach(portName => {
    const option = document.createElement("option");
    option.value = portName;
    option.textContent = portName;
    ports.appendChild(option);
  });

  if (current && list.includes(current)) {
    ports.value = current;
  }
}

async function reloadLogs() {
  const logs = await requestJson("/api/logs");
  entries = Array.isArray(logs) ? logs : [];
  renderLogs();
}

async function openSerial() {
  if (!ports.value) {
    addLocalLog("error", "请先选择串口");
    return;
  }

  await requestJson("/api/serial/open", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      portName: ports.value,
      baudRate: Number(baudRate.value)
    })
  });

  await refreshStatus();
  await reloadLogs();
}

async function closeSerial() {
  await requestJson("/api/serial/close", { method: "POST" });
  await refreshStatus();
  await reloadLogs();
}

async function queryDevice() {
  await requestJson("/api/device/query", { method: "POST" });
  await reloadLogs();
}

async function sendHex() {
  await requestJson("/api/serial/send-hex", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      hex: hexCommand.value
    })
  });

  await reloadLogs();
}

function bindAction(button, action) {
  button.addEventListener("click", async () => {
    button.disabled = true;

    try {
      await action();
    } catch (error) {
      addLocalLog("error", error.message || String(error));
    } finally {
      await refreshStatus().catch(() => {});
    }
  });
}

refreshPortsBtn.addEventListener("click", async () => {
  try {
    await refreshPorts();
  } catch (error) {
    addLocalLog("error", error.message || String(error));
  }
});

clearLogBtn.addEventListener("click", () => {
  entries = [];
  renderLogs();
});

reloadLogsBtn.addEventListener("click", async () => {
  try {
    await reloadLogs();
  } catch (error) {
    addLocalLog("error", error.message || String(error));
  }
});

bindAction(openSerialBtn, openSerial);
bindAction(closeSerialBtn, closeSerial);
bindAction(queryDeviceBtn, queryDevice);
bindAction(sendHexBtn, sendHex);

async function startPolling() {
  setInterval(async () => {
    try {
      await refreshStatus();
      await reloadLogs();
    } catch {
      statusPill.classList.remove("open");
      statusPill.textContent = "服务未连接";
    }
  }, 1200);
}

async function init() {
  renderLogs();

  try {
    await refreshHealth();
    await refreshPorts();
    await refreshStatus();
    await reloadLogs();
    await startPolling();
  } catch (error) {
    addLocalLog("error", error.message || String(error));
  }
}

init();
