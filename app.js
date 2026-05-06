const knowledgeBase = [
  {
    id: "KB-001",
    title: "A100 设备 E12 故障排查",
    tags: ["产品故障", "技术支持", "A100", "E12"],
    department: "技术支持",
    answer:
      "E12 通常表示传感器初始化失败。请先断电 30 秒后重启，确认固件版本不低于 3.4.2，并检查传感器线缆是否松动。若仍复现，需要创建技术工单并附上设备序列号、购买时间和故障照片。",
  },
  {
    id: "KB-002",
    title: "订单物流进度查询",
    tags: ["订单查询", "物流", "CRM"],
    department: "运营",
    answer:
      "订单进度需要通过订单号查询。若订单超过承诺发货时间 24 小时未更新，应升级为中优先级并通知运营跟进仓库状态。",
  },
  {
    id: "KB-003",
    title: "退款售后规则",
    tags: ["退款售后", "退款", "售后政策"],
    department: "售后",
    answer:
      "未拆封商品自签收日起 7 天内可申请无理由退款；已拆封商品需根据质检结果判断。服务类产品如未开始交付，可按合同条款申请退款。",
  },
  {
    id: "KB-004",
    title: "发票申请流程",
    tags: ["发票问题", "财务", "发票"],
    department: "财务",
    answer:
      "发票申请需要提供订单号、抬头、税号、邮箱和开票类型。企业抬头通常 1-3 个工作日完成开具，电子发票会发送到预留邮箱。",
  },
  {
    id: "KB-005",
    title: "账号登录异常处理",
    tags: ["账号问题", "登录", "验证码"],
    department: "运营",
    answer:
      "账号登录异常优先确认手机号、验证码、浏览器缓存和企业成员权限。若账号被锁定，需要运营后台重置风险状态。",
  },
];

const state = {
  tickets: JSON.parse(localStorage.getItem("agentTickets") || "[]"),
  drafts: JSON.parse(localStorage.getItem("agentDrafts") || "[]"),
  latest: null,
};

const el = {
  chat: document.querySelector("#chat-stream"),
  form: document.querySelector("#composer"),
  input: document.querySelector("#message-input"),
  intent: document.querySelector("#intent-label"),
  priority: document.querySelector("#priority-label"),
  department: document.querySelector("#department-label"),
  trace: document.querySelector("#agent-trace"),
  retrieval: document.querySelector("#retrieval-list"),
  quality: document.querySelector("#quality-list"),
  ticketTable: document.querySelector("#ticket-table"),
  knowledgeList: document.querySelector("#knowledge-list"),
  drafts: document.querySelector("#knowledge-drafts"),
  toast: document.querySelector("#toast"),
};

const intentRules = [
  { intent: "产品故障", keywords: ["坏", "故障", "报错", "E12", "维修", "不能用", "设备"] },
  { intent: "订单查询", keywords: ["订单", "物流", "发货", "到哪", "没到", "快递"] },
  { intent: "退款售后", keywords: ["退款", "退货", "售后", "未拆封", "七天"] },
  { intent: "发票问题", keywords: ["发票", "抬头", "税号", "开票"] },
  { intent: "账号问题", keywords: ["登录", "账号", "验证码", "密码", "权限"] },
  { intent: "售前咨询", keywords: ["价格", "报价", "功能", "购买", "试用"] },
  { intent: "技术支持", keywords: ["API", "接口", "部署", "集成", "技术"] },
];

const requiredFields = {
  产品故障: ["产品型号", "故障现象", "购买时间", "联系方式"],
  订单查询: ["订单号", "联系方式"],
  退款售后: ["订单号", "签收时间", "是否拆封"],
  发票问题: ["订单号", "发票抬头", "税号", "接收邮箱"],
  账号问题: ["账号手机号", "异常截图"],
  售前咨询: ["客户行业", "预计使用人数"],
  技术支持: ["系统环境", "报错信息"],
};

function classifyIntent(text) {
  const normalized = text.toLowerCase();
  const scored = intentRules.map((rule) => ({
    intent: rule.intent,
    score: rule.keywords.filter((keyword) => normalized.includes(keyword.toLowerCase())).length,
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored[0].score > 0 ? scored[0].intent : "其他问题";
}

function retrieveKnowledge(text, intent) {
  const terms = [intent, ...text.split(/[\s,，。！？!?-]+/)].filter(Boolean);
  return knowledgeBase
    .map((item) => {
      const haystack = `${item.title} ${item.tags.join(" ")} ${item.answer}`.toLowerCase();
      const score = terms.reduce((sum, term) => sum + (haystack.includes(term.toLowerCase()) ? 1 : 0), 0);
      return { ...item, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

function detectMissingFields(text, intent) {
  const fields = requiredFields[intent] || ["客户姓名", "联系方式", "问题描述"];
  return fields.filter((field) => {
    if (field === "订单号") return !/[A-Z]{2,}-?\d{6,}/i.test(text);
    if (field === "产品型号") return !/[A-Z]\d{2,}/i.test(text);
    if (field === "邮箱" || field === "接收邮箱") return !/[\w.-]+@[\w.-]+\.\w+/.test(text);
    if (field === "联系方式") return !/(1\d{10}|[\w.-]+@[\w.-]+\.\w+)/.test(text);
    if (field === "购买时间" || field === "签收时间") return !/(今天|昨天|前天|\d+天|上周|本月|\d{4}[-/年]\d{1,2})/.test(text);
    return !text.includes(field.replace("是否", "").slice(0, 2));
  });
}

function getPriority(text, intent, missingFields) {
  const urgentWords = ["着急", "严重", "无法使用", "投诉", "宕机", "大面积", "又坏了"];
  if (urgentWords.some((word) => text.includes(word)) || intent === "产品故障") return "高";
  if (missingFields.length >= 2 || ["订单查询", "退款售后"].includes(intent)) return "中";
  return "低";
}

function getDepartment(intent, hits) {
  const fromKnowledge = hits[0]?.department;
  const departments = {
    产品故障: "技术支持",
    订单查询: "运营",
    退款售后: "售后",
    发票问题: "财务",
    账号问题: "运营",
    售前咨询: "销售",
    技术支持: "技术支持",
  };
  return fromKnowledge || departments[intent] || "客服";
}

function makeTicket(text, intent, priority, department, missingFields, hits) {
  const id = `TK-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${String(state.tickets.length + 1).padStart(3, "0")}`;
  return {
    id,
    title: `${intent}｜${text.slice(0, 22)}${text.length > 22 ? "..." : ""}`,
    summary: text,
    type: intent,
    priority,
    department,
    status: missingFields.length ? "待补充信息" : "待处理",
    suggestion: hits[0]?.answer || "知识库依据不足，建议转人工继续确认并补充标准处理方案。",
    missingFields,
    createdAt: new Date().toLocaleString("zh-CN"),
  };
}

function qualityCheck(answer, hits, missingFields) {
  return [
    hits.length ? "已引用知识库或历史工单依据" : "知识依据不足，已避免给出不可追溯结论",
    missingFields.length ? "已识别缺失字段并发起追问" : "关键信息完整，可进入处理流程",
    answer.includes("工单") ? "复杂问题已进入工单流程" : "简单问题已直接回复",
    "回复遵循先检索、再判断、再操作的客服规范",
  ];
}

function answerMessage(text, intent, hits, missingFields, ticket) {
  const evidence = hits[0]?.answer;
  if (missingFields.length) {
    return `我已将问题识别为「${intent}」，并检索到相关处理依据。\n\n${evidence || "当前知识库没有足够明确的直接答案。"}\n\n为了继续处理，请补充：${missingFields.join("、")}。\n\n我已生成工单 ${ticket.id}，状态为「${ticket.status}」，将由「${ticket.department}」跟进。`;
  }
  return `我已将问题识别为「${intent}」。\n\n${evidence || "知识库没有直接命中，建议进入人工复核。"}\n\n已创建工单 ${ticket.id}，优先级为「${ticket.priority}」，责任部门为「${ticket.department}」。`;
}

function processMessage(text) {
  const intent = classifyIntent(text);
  const hits = retrieveKnowledge(text, intent);
  const missingFields = detectMissingFields(text, intent);
  const priority = getPriority(text, intent, missingFields);
  const department = getDepartment(intent, hits);
  const ticket = makeTicket(text, intent, priority, department, missingFields, hits);
  const answer = answerMessage(text, intent, hits, missingFields, ticket);
  const checks = qualityCheck(answer, hits, missingFields);
  const draft = {
    title: `${intent} 处理经验：${text.slice(0, 16)}`,
    reason: hits[0]?.title || "新问题未命中知识库",
    content: `问题：${text}\n处理建议：${ticket.suggestion}\n补充字段：${missingFields.join("、") || "无"}`,
  };

  state.tickets.unshift(ticket);
  if (!hits.length || intent === "产品故障") state.drafts.unshift(draft);
  state.latest = { intent, hits, missingFields, priority, department, ticket, answer, checks };
  persist();
  render();
  addMessage("agent", answer, "前台对话 Agent");
}

function persist() {
  localStorage.setItem("agentTickets", JSON.stringify(state.tickets));
  localStorage.setItem("agentDrafts", JSON.stringify(state.drafts));
}

function addMessage(type, text, label) {
  const message = document.createElement("div");
  message.className = `message ${type}`;
  message.innerHTML = `<small>${label}</small>${escapeHtml(text)}`;
  el.chat.appendChild(message);
  el.chat.scrollTop = el.chat.scrollHeight;
}

function render() {
  const latest = state.latest;
  el.intent.textContent = latest?.intent || "待识别";
  el.priority.textContent = latest?.priority || "-";
  el.department.textContent = latest?.department || "-";

  el.trace.innerHTML = latest
    ? [
        `前台对话 Agent 接收客户描述，并识别为「${latest.intent}」`,
        `知识检索 Agent 命中 ${latest.hits.length} 条资料`,
        `工单 Agent 生成 ${latest.ticket.id} 并分派至「${latest.department}」`,
        `质检 Agent 完成 ${latest.checks.length} 项检查`,
        latest.missingFields.length
          ? `前台对话 Agent 追问缺失字段：${latest.missingFields.join("、")}`
          : "知识库维护 Agent 标记为可复用处理记录",
      ]
        .map((item) => `<li>${escapeHtml(item)}</li>`)
        .join("")
    : "<li>等待客户输入后启动编排流程</li>";

  el.retrieval.innerHTML = latest?.hits.length
    ? latest.hits.map(renderKnowledgeItem).join("")
    : '<div class="kb-item"><strong>暂无命中</strong><p>发送客户问题后显示检索结果。</p></div>';

  el.quality.innerHTML = latest?.checks.length
    ? latest.checks.map((item) => `<li>${escapeHtml(item)}</li>`).join("")
    : "<li>等待回复生成后执行质检。</li>";

  el.ticketTable.innerHTML = state.tickets.length
    ? state.tickets.map(renderTicketRow).join("")
    : '<tr><td colspan="7">暂无工单</td></tr>';

  el.knowledgeList.innerHTML = knowledgeBase.map(renderKnowledgeItem).join("");
  el.drafts.innerHTML = state.drafts.length
    ? state.drafts.map(renderDraftItem).join("")
    : '<div class="draft-item"><strong>暂无建议</strong><p>处理新问题或复杂故障后会自动生成知识沉淀草稿。</p></div>';
}

function renderKnowledgeItem(item) {
  return `<div class="kb-item"><strong>${escapeHtml(item.id)} · ${escapeHtml(item.title)}</strong><p>${escapeHtml(item.answer)}</p></div>`;
}

function renderDraftItem(item) {
  return `<div class="draft-item"><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.content)}</p></div>`;
}

function renderTicketRow(ticket) {
  const priorityClass = { 高: "high", 中: "medium", 低: "low" }[ticket.priority] || "low";
  return `<tr>
    <td>${escapeHtml(ticket.id)}</td>
    <td>${escapeHtml(ticket.title)}<br><small>${escapeHtml(ticket.createdAt)}</small></td>
    <td>${escapeHtml(ticket.type)}</td>
    <td><span class="badge ${priorityClass}">${escapeHtml(ticket.priority)}</span></td>
    <td>${escapeHtml(ticket.department)}</td>
    <td>${escapeHtml(ticket.status)}</td>
    <td>${escapeHtml(ticket.suggestion)}</td>
  </tr>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showToast(text) {
  el.toast.textContent = text;
  el.toast.classList.add("show");
  window.setTimeout(() => el.toast.classList.remove("show"), 2200);
}

document.querySelectorAll(".nav-tab").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav-tab").forEach((item) => item.classList.remove("active"));
    document.querySelectorAll(".view").forEach((view) => view.classList.remove("active"));
    button.classList.add("active");
    document.querySelector(`#${button.dataset.view}-view`).classList.add("active");
  });
});

document.querySelectorAll(".scenario").forEach((button) => {
  button.addEventListener("click", () => {
    el.input.value = button.dataset.message;
    el.input.focus();
  });
});

el.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = el.input.value.trim();
  if (!text) return;
  addMessage("user", text, "客户");
  el.input.value = "";
  processMessage(text);
});

document.querySelector("#reset-demo").addEventListener("click", () => {
  state.tickets = [];
  state.drafts = [];
  state.latest = null;
  el.chat.innerHTML = "";
  persist();
  render();
  addMessage(
    "agent",
    "您好，我是企业智能客服与工单处理 Agent。请描述客户问题，我会完成意图识别、知识检索、追问、建单、分派和质检。",
    "前台对话 Agent",
  );
});

document.querySelector("#export-state").addEventListener("click", async () => {
  const payload = JSON.stringify({ tickets: state.tickets, drafts: state.drafts, knowledgeBase }, null, 2);
  try {
    await navigator.clipboard.writeText(payload);
    showToast("当前 Demo 数据已复制为 JSON");
  } catch (error) {
    const blob = new Blob([payload], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "customer-agent-demo.json";
    link.click();
    URL.revokeObjectURL(url);
    showToast("当前 Demo 数据已导出为 JSON 文件");
  }
});

render();
addMessage(
  "agent",
  "您好，我是企业智能客服与工单处理 Agent。请描述客户问题，我会完成意图识别、知识检索、追问、建单、分派和质检。",
  "前台对话 Agent",
);
