"use strict";

const questionList = [...partyStudyLegacyQuestions.records, ...partyStudyCurrentQuestions.records];
const { attempts, answerStats } = partyStudyCurrentQuestions;
const attemptTotals = attempts.reduce((totals, attempt) => ({
  correct: totals.correct + attempt.correct,
  wrong: totals.wrong + attempt.wrong,
  unanswered: totals.unanswered + attempt.unanswered,
}), { correct: 0, wrong: 0, unanswered: 0 });
const questionBanks = new Map([
  ["", questionList],
  ["legacy", partyStudyLegacyQuestions.records],
  ["current", partyStudyCurrentQuestions.records],
]);
const bankById = new Map([
  ...partyStudyLegacyQuestions.records.map(record => [record.id, "legacy"]),
  ...partyStudyCurrentQuestions.records.map(record => [record.id, "current"]),
]);
const { areas, topics: topicList } = partyStudyKnowledge;
const $ = selector => document.querySelector(selector);
const search = $("#search"), bank = $("#bank"), kind = $("#kind"), sort = $("#sort"), chapter = $("#chapter");
const frequencySort = sort.querySelector('[value="frequency"]');
const showVariants = $("#show-variants");
const attemptStats = $("#attempt-stats"), attemptSummary = $("#attempt-summary");
const results = $("#results"), question = $("#question-pane"), context = $("#context-pane"), notes = $("#notes");
const practiceView = $("#practice-view"), knowledgeView = $("#knowledge-view");
knowledgeView.innerHTML = partyStudyKnowledge.chapters;
notes.querySelector("article").innerHTML = partyStudyKnowledge.notes;
const knowledgeSearch = $("#knowledge-search");
const records = new Map(questionList.map(record => [record.id, record]));
const topics = new Map(topicList.map(topic => [topic.name, topic]));
const canonicalIds = new Map();
for (const { groups } of [partyStudyLegacyQuestions, partyStudyCurrentQuestions]) {
  for (const group of groups) for (const id of group) canonicalIds.set(id, group[0]);
}
const groupCount = new Set(canonicalIds.values()).size;
const banksWithVariants = new Set();
for (const [name, entries] of questionBanks) {
  if (new Set(entries.map(record => canonicalIds.get(record.id))).size < entries.length) banksWithVariants.add(name);
}
const expandsVariants = () => banksWithVariants.has(bank.value) && showVariants.checked;
const normalize = value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const knowledgeLinks = new Map([...knowledgeView.querySelectorAll(".knowledge-nav a")].map(link => [link.hash.slice(1), link]));
const knowledgeIndex = new Map([...knowledgeView.querySelectorAll(".knowledge-chapter")].map(section => [
  section.id,
  {
    section, title: normalize(section.querySelector("h2").textContent),
    points: [...section.querySelectorAll(".knowledge-point")].map(point => [point, normalize(point.textContent)]),
  }
]));
const corpus = new Map(questionList.map(record => [record.id,
  [record.text, ...Object.values(record.options), ...record.tags].map(normalize).join(" ")
]));
const number = new Intl.NumberFormat("zh-CN");
const rateNumber = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const showAttemptStats = () => bank.value === "current" && attemptStats.checked;
const pageSize = 23;
const storageKey = "party-course-study-v1";
let progress = { saved: {}, wrong: {}, done: {}, resume: null };
try {
  progress = readProgress();
} catch {
  $("#storage-alert").hidden = false;
}
const state = { mode: "bank", filterTag: "", activeTag: "", selected: "", page: 0, items: [],
  picks: new Set(), fill: "", outcome: "", reveal: false };

function esc(text) {
  return String(text).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}
const canonical = record => canonicalIds.get(record.id);
const verifiedPoints = new Map(partyStudyKnowledge.verifiedPoints.map(([id, text, url]) =>
  [canonical(records.get(id)), { text, url }]
));
function readProgress() {
  const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
  const saved = stored?.saved || {};
  const wrong = stored?.wrong || {};
  return { saved, wrong, done: { ...wrong, ...stored?.done }, resume: stored?.resume || null };
}
function showProgress() {
  $("#wrong-count").textContent = Object.keys(progress.wrong).length || "";
  $("#saved-count").textContent = Object.keys(progress.saved).length || "";
  $("#study-count").textContent = "已做 " + number.format(Object.keys(progress.done).length) + " / " + number.format(groupCount) + " 组";
}
function updateProgress(change) {
  try { progress = readProgress(); }
  catch { $("#storage-alert").hidden = false; }
  change(progress);
  try { localStorage.setItem(storageKey, JSON.stringify(progress)); }
  catch { $("#storage-alert").hidden = false; }
  showProgress();
}
function rememberPosition() {
  if (state.mode === "topics" || !records.has(state.selected)) return;
  const resume = {
    id: state.selected, mode: state.mode, tag: state.filterTag, query: search.value,
    bank: bank.value, kind: kind.value, sort: sort.value, merge: !showVariants.checked, showAttemptStats: attemptStats.checked,
  };
  if (JSON.stringify(progress.resume) !== JSON.stringify(resume)) {
    updateProgress(value => { value.resume = resume; });
  }
}
function resetAnswer() {
  state.activeTag = "";
  state.picks.clear();
  state.fill = "";
  state.outcome = "";
  state.reveal = false;
}
function answerText(record) {
  return record.kind === "填空题"
    ? record.key.split("|").join(" / ")
    : [...record.key].map(letter => letter + "　" + record.options[letter]).join(" / ");
}
function formatAttempts({ correct, wrong, unanswered }) {
  return '答对 ' + number.format(correct) + ' · 答错 ' + number.format(wrong) + ' · 未答 ' + number.format(unanswered);
}
function appearanceCount(record) {
  const counts = answerStats[record.id];
  return counts ? counts.correct + counts.wrong + counts.unanswered : 0;
}
function errorRate(record) {
  if (bank.value !== "current") return record.rate;
  const counts = answerStats[record.id];
  if (!counts) return null;
  const answered = counts.correct + counts.wrong;
  return answered ? counts.wrong * 100 / answered : null;
}
const hasUnanswered = record => (answerStats[record.id]?.unanswered ?? 0) > 0;
function compareErrorRate(a, b) {
  const left = errorRate(a) ?? -1;
  const right = errorRate(b) ?? -1;
  const rateOrder = right - left;
  if (bank.value !== "current") return rateOrder;
  if (left <= 0 && right <= 0) {
    const unansweredOrder = Number(hasUnanswered(b)) - Number(hasUnanswered(a));
    return unansweredOrder || rateOrder;
  }
  return rateOrder || answerStats[b.id].wrong - answerStats[a.id].wrong;
}

function filter(preferred = "", keepSelection = true) {
  const hasFrequency = bank.value === "current";
  if (!hasFrequency && sort.value === "frequency") sort.value = "";
  frequencySort.hidden = !hasFrequency;
  frequencySort.disabled = !hasFrequency;
  const terms = search.value.trim().split(/\s+/).map(normalize).filter(Boolean);
  if (state.mode === "topics") {
    state.items = topicList.filter(topic => (chapter.value === "" || Number(chapter.value) === topic.chapter) &&
      terms.every(term => normalize(topic.name + topic.memo).includes(term))).map(topic => topic.name);
  } else {
    const matching = questionBanks.get(bank.value).filter(record => {
      const group = canonical(record);
      return (state.mode !== "saved" || progress.saved[group]) &&
        (state.mode !== "wrong" || progress.wrong[group]) &&
        (!kind.value || kind.value === record.kind) &&
        (!state.filterTag || record.tags.includes(state.filterTag)) &&
        terms.every(term => corpus.get(record.id).includes(term));
    });
    if (sort.value === "rate") matching.sort(compareErrorRate);
    if (sort.value === "frequency") matching.sort((a, b) => appearanceCount(b) - appearanceCount(a));
    if (!expandsVariants()) {
      const chosen = new Map();
      for (const record of matching) {
        const group = canonical(record);
        if (!chosen.has(group) || record.id === preferred) chosen.set(group, record.id);
      }
      state.items = [...chosen.values()];
    } else {
      state.items = matching.map(record => record.id);
    }
  }
  const previous = keepSelection ? state.selected : "";
  const current = preferred && state.items.includes(preferred) ? preferred : previous;
  const next = state.items.includes(current) ? current : state.items[0] || "";
  if (state.selected !== next) resetAnswer();
  state.selected = next;
  state.page = state.selected ? Math.floor(state.items.indexOf(state.selected) / pageSize) : 0;
  rememberPosition();
  render();
}
function render() {
  const isTopics = state.mode === "topics";
  updateNavigation();
  document.querySelectorAll(".question-filter").forEach(element => element.hidden = isTopics);
  $("#show-variants-control").hidden = isTopics || !banksWithVariants.has(bank.value);
  $("#attempt-stats-control").hidden = isTopics || bank.value !== "current";
  attemptSummary.hidden = isTopics || !showAttemptStats();
  attemptSummary.textContent = '平台作答合计 · ' + number.format(attempts.length) + ' 套 · ' + formatAttempts(attemptTotals);
  $("#topic-chapter").hidden = !isTopics;
  $("#list-title").textContent = isTopics ? "考点列表" : "题目列表";
  $("#random").disabled = isTopics || !state.items.some(id => id !== state.selected && records.get(id).key);
  $("#search-label").textContent = isTopics ? "搜索考点" : "搜索题干或考点";
  search.placeholder = isTopics ? "例如 民主集中制" : "例如 七届二中、科学发展观";
  const active = $("#active-filter");
  active.hidden = !state.filterTag;
  active.innerHTML = state.filterTag ? '<div style="margin:0 0 .8rem"><button class="tag" data-action="clear-tag" aria-label="清除考点筛选">考点筛选　' +
    esc(state.filterTag) + '　×</button></div>' : "";
  renderList();
  renderContent();
}
function renderList() {
  const isTopics = state.mode === "topics";
  const showRate = bank.value !== "current" || sort.value === "rate" || showAttemptStats();
  const isCurrentRateOrder = !isTopics && bank.value === "current" && sort.value === "rate";
  const showFrequency = !isTopics && sort.value === "frequency";
  const unit = banksWithVariants.has(bank.value) ? (expandsVariants() ? " 条记录" : " 组题") : " 道题";
  $("#result-count").textContent = number.format(state.items.length) + (isTopics ? " 个考点" : unit);
  const entries = state.items.slice(state.page * pageSize, (state.page + 1) * pageSize);
  results.innerHTML = entries.length ? entries.map(id => {
    const item = isTopics ? topics.get(id) : records.get(id);
    const rate = !isTopics && showRate ? errorRate(item) : null;
    const detail = isTopics ? item.n + " 条原题" : item.kind + (rate === null ? "" : " · 易错率 " + rateNumber.format(rate) + "%");
    const pending = isCurrentRateOrder && (rate ?? 0) === 0 && hasUnanswered(item) ? " · 有未答" : "";
    const frequency = showFrequency ? " · 出现 " + number.format(appearanceCount(item)) + " 次" : "";
    const key = isTopics ? "" : canonical(item);
    const counts = !isTopics && showAttemptStats() ? answerStats[id] : null;
    return '<button data-item="' + esc(id) + '" aria-current="' + (id === state.selected) + '"><span>' +
      esc(isTopics ? item.name : item.text) + '</span><small>' + esc(detail + pending + frequency) +
      (key && progress.done[key] ? '　<b class="done">已做</b>' : '') +
      (key && progress.wrong[key] ? '<b class="wrong-mark">错题</b>' : '') + '</small>' +
      (counts ? '<small class="platform-counts">' + formatAttempts(counts) + '</small>' : '') + '</button>';
  }).join("") : '<p class="empty">当前筛选没有结果。</p>';
  const selected = results.querySelector('[aria-current="true"]');
  if (selected) {
    const viewport = results.getBoundingClientRect();
    const row = selected.getBoundingClientRect();
    if (row.top < viewport.top || row.bottom > viewport.bottom) {
      results.scrollTop += row.top - viewport.top - (viewport.height - row.height) / 2;
    }
  }
  const pages = Math.ceil(state.items.length / pageSize);
  $("#pagination").innerHTML = pages > 1
    ? '<button class="outline" data-page="-1"' + (state.page === 0 ? " disabled" : "") +
      '>上页</button><span class="meta">' + (state.page + 1) + ' / ' + pages +
      '</span><button class="outline" data-page="1"' + (state.page + 1 === pages ? " disabled" : "") + '>下页</button>'
    : "";
}
function renderContent() {
  context.hidden = !state.selected;
  if (!state.selected) {
    const messages = {
      bank: "试着缩短关键词，或恢复全部题库、全部题型并清除考点筛选。",
      wrong: "做错的题会自动收录到这里。也可以清除筛选查看已有错题。",
      saved: "点击题目右上角的“收藏”，就能在这里集中复习。",
      topics: "试着缩短关键词，或选择全部专题。"
    };
    question.innerHTML = '<h2>暂无匹配结果</h2><p>' + messages[state.mode] + '</p>';
  } else if (state.mode === "topics") {
    renderTopic(topics.get(state.selected));
  } else {
    renderQuestion(records.get(state.selected));
  }
}
function renderTopic(topic) {
  const sample = records.get(topic.example);
  const [area, memo, section] = areas[topic.chapter];
  question.innerHTML = '<div class="type">' + esc(area) + '</div><h2>' + esc(topic.name) + '</h2>' +
    '<p>' + topic.n + ' 条原题记录，合并后 ' + topic.unique + ' 组题。</p>' +
    (topic.memo ? '<p class="sample">' + esc(topic.memo) + '</p>' : '') +
    '<h3 class="stack">代表题</h3><p class="sample">' + esc(sample.text) + '</p>' +
    (state.reveal ? '<div class="answer"><strong>参考答案</strong><p>' + esc(answerText(sample) || "待核对") + '</p></div>' : '') +
    '<div class="row"><button class="outline" data-action="sample">' + (state.reveal ? "收起答案" : "回忆后看答案") +
    '</button><button class="primary" data-tag-filter="' + esc(topic.name) + '">练这个考点</button></div>';
  context.innerHTML = '<h2>专题串联</h2><h3>' + esc(area) + '</h3><p>' + esc(memo) + '</p>' +
    '<div class="row"><button class="outline" data-note="' + section + '">查看专题笔记</button>' +
    '<button class="outline" data-question="' + esc(sample.id) + '">查看代表题原题</button></div>';
}
function link(url) {
  if (url.startsWith("#q=")) return '<a href="' + esc(url) + '">查看同题</a>';
  return '<a href="' + esc(url) + '" target="_blank" rel="noopener">查看依据</a>';
}
function renderQuestion(record) {
  const key = canonical(record);
  const saved = Boolean(progress.saved[key]);
  const counts = answerStats[record.id];
  const choices = Object.entries(record.options).map(([letter, label]) => {
    const picked = state.picks.has(letter);
    const css = state.reveal && record.key
      ? record.key.includes(letter) ? " right" : picked && state.outcome === "wrong" ? " wrong" : "" : "";
    return '<button class="option' + css + '" data-option="' + letter + '" aria-pressed="' + picked + '"' +
      (state.reveal ? " disabled" : "") + '><span>' + letter + '</span><span>' + esc(label) + '</span></button>';
  }).join("");
  const canSubmit = record.kind === "填空题" ? state.fill.trim().length > 0 : state.picks.size > 0;
  const resultLabels = record.version.length
    ? { right: "按题库答案判对", wrong: "按题库答案判错，已记入错题本" }
    : { right: "答对了", wrong: "已记入错题本" };
  const result = resultLabels[state.outcome] || "参考答案";
  const answer = state.reveal ? '<div role="status" class="answer' + (state.outcome === "wrong" ? " wrong" : "") +
    '"><p><strong>' + (record.key ? result : "这道题暂无可核对的答案") + '</strong></p>' +
    (record.key ? '<p>' + esc(answerText(record)) + '</p>' : '') +
    (record.keyNote ? '<p class="meta">' + esc(record.keyNote) + (record.keyUrl ? '　' + link(record.keyUrl) : '') + '</p>' : '') +
    (record.kind === "填空题" && state.outcome === "wrong" ? '<p class="meta">本题按题库答案匹配。遇到等义写法，可从错题本中移除。</p>' : '') +
    '</div>' : '';
  question.innerHTML = '<div class="qtop"><div><span class="type">' + record.kind + '</span>' +
    (progress.done[key] ? '<span class="done">已做</span>' : '') +
    '</div><button class="outline" data-action="saved" aria-pressed="' + saved + '">' + (saved ? "已收藏" : "收藏") +
    '</button></div><h2>' + esc(record.text) + '</h2>' +
    (showAttemptStats() ? '<p class="meta attempt-detail">平台作答 · ' + (counts ? formatAttempts(counts) : '暂无作答明细') + '</p>' : '') +
    (choices || '<label class="fill-label">输入答案 <input class="fill" id="fill" value="' + esc(state.fill) + '" autocomplete="off"' +
      (state.reveal ? " readonly" : "") + '></label>') +
    (record.kind === "多选题" && !state.reveal ? '<p class="meta">可选择多个选项。</p>' : '') +
    answer + '<div class="row">' +
    (!state.reveal ? (record.key ? '<button class="primary" data-action="submit"' + (canSubmit ? "" : " disabled") + '>提交作答</button>' : '') +
      '<button class="outline" data-action="reveal">' + (record.key ? "查看答案" : "查看答案状态") + '</button>'
      : '<button class="outline" data-action="retry">重做本题</button>') +
    (state.mode === "wrong" ? '<button class="outline" data-action="remove-wrong">移出错题</button>' : '') +
    '<button class="outline next" data-action="next"' + (state.items.at(-1) === record.id ? " disabled" : "") + '>下一题</button></div>';
  renderContext(record);
}

function questionCue(record) {
  const point = verifiedPoints.get(canonical(record));
  if (point) return esc(point.text) + '　' + link(point.url);
  if (!record.key || record.version.length) return '';
  if (record.kind === "判断题") {
    return record.options[record.key] === "正确" ? esc(record.text) : '';
  }
  // In exception questions the keyed option can be the misconception being tested.
  if (/不(?:正确|准确|恰当|妥当|属于|包括|包含|符合|具备|能体现|能说明)|(?:错误|有误|不妥)的?(?:是|有|一项|选项)|除外/.test(record.text)) return '';
  if (record.kind === "填空题") return esc(record.key.split("|").join(" / "));
  return esc([...record.key].map(letter => record.options[letter]).join("、"));
}
function renderContext(record) {
  // The filter defines the exercise set. Default to the current record's most specific label.
  const selectedTag = topics.get(state.activeTag) || topics.get(record.tags.at(-1));
  const section = areas[selectedTag.chapter][2];
  const cue = questionCue(record);
  const memo = selectedTag.memo
    ? '<div class="memo"><strong>考点记法</strong><p>' + esc(selectedTag.memo) +
      (selectedTag.memoUrl ? '　' + link(selectedTag.memoUrl) : '') + '</p></div>'
    : '';
  context.innerHTML = '<h2>对应知识点</h2><div class="tags">' + record.tags.map(tag =>
    '<button class="tag" data-tag="' + esc(tag) + '" aria-pressed="' + (selectedTag.name === tag) + '">' + esc(tag) + '</button>').join("") + '</div>' +
    (state.reveal || state.activeTag
      ? (cue || memo
        ? (cue ? '<div class="memo"><strong>本题要点</strong><p>' + cue + '</p></div>' : '') + memo
        : '<p class="meta stack">这题的解析待补充。可查看专题笔记或练习同考点题目。</p>')
      : '<p class="meta stack">提交作答后显示本题要点，也可点考点提前查看。</p>') +
    '<div class="row"><button class="outline" data-tag-filter="' + esc(selectedTag.name) + '">练同考点</button>' +
    '<button class="outline" data-note="' + section + '">查看专题笔记</button></div>' +
    (state.reveal && record.version.length ? '<div class="notice"><strong>版本提示</strong><p>' + esc(record.version[0]) +
      (record.version[1] ? '　' + link(record.version[1]) : '') + '</p></div>' : '');
}

function select(id, focusQuestion = false) {
  if (id !== state.selected) {
    clearQuestionLink();
    state.selected = id;
    resetAnswer();
  }
  state.page = Math.floor(state.items.indexOf(id) / pageSize);
  rememberPosition();
  render();
  if (focusQuestion || matchMedia("(max-width: 680px)").matches) {
    question.focus({ preventScroll: true });
    question.scrollIntoView({ block: "nearest" });
  }
}

function updateNavigation() {
  const mode = knowledgeView.hidden ? state.mode : "knowledge";
  document.querySelectorAll(".navigation [data-mode]").forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.mode === mode);
  });
}

function setKnowledgeView(open) {
  practiceView.hidden = open;
  knowledgeView.hidden = !open;
  updateNavigation();
}

function highlightKnowledgeSection(sectionId = "") {
  for (const [id, link] of knowledgeLinks) {
    if (id === sectionId) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}

function filterKnowledge() {
  const terms = knowledgeSearch.value.trim().split(/[\s、，,]+/).map(normalize).filter(Boolean);
  let count = 0;
  for (const [id, { section, title, points }] of knowledgeIndex) {
    let matches = 0;
    for (const [point, text] of points) {
      point.hidden = !terms.every(term => title.includes(term) || text.includes(term));
      if (!point.hidden) matches++;
    }
    section.hidden = matches === 0;
    knowledgeLinks.get(id).parentElement.hidden = section.hidden;
    count += matches;
  }
  $("#knowledge-empty").hidden = count > 0;
  $("#knowledge-status").textContent = (terms.length ? "找到 " : "") + count + " 条知识点";
}

function selectTab(mode) {
  if (mode === "knowledge") {
    setKnowledgeView(true);
    highlightKnowledgeSection();
    window.scrollTo(0, 0);
  } else if (!knowledgeView.hidden && mode === state.mode) {
    setKnowledgeView(false);
    window.scrollTo(0, 0);
  } else {
    activate(mode);
  }
}

function activate(mode, tag = "", id = "") {
  const leavingKnowledge = !knowledgeView.hidden;
  state.mode = mode;
  setKnowledgeView(false);
  state.filterTag = tag;
  state.selected = "";
  resetAnswer();
  for (const input of [search, kind, sort, chapter]) input.value = "";
  if (id && bank.value && bankById.get(id) !== bank.value) bank.value = bankById.get(id);
  results.scrollTop = 0;
  filter(id);
  $("#random").disabled = state.items.length <= 1;
  if (leavingKnowledge) window.scrollTo(0, 0);
}

function goToTag(tag) {
  if (topics.has(tag)) activate("bank", tag);
}

function clearQuestionLink() {
  if (location.hash) history.replaceState(null, "", location.href.split("#")[0]);
}

function handleHash() {
  const sectionId = location.hash.slice(1);
  if (knowledgeIndex.has(sectionId)) {
    if (!state.selected) resumePractice();
    const { section } = knowledgeIndex.get(sectionId);
    if (section.hidden) {
      knowledgeSearch.value = "";
      filterKnowledge();
    }
    setKnowledgeView(true);
    highlightKnowledgeSection(sectionId);
    section.scrollIntoView();
    return true;
  }
  const args = new URLSearchParams(location.hash.slice(1));
  const tag = args.get("topic");
  const id = args.get("q");
  if (id && records.has(id)) {
    activate("bank", "", id);
    return true;
  }
  if (tag && topics.has(tag)) {
    goToTag(tag);
    return true;
  }
  return false;
}

function resumePractice() {
  const last = progress.resume;
  if (!last || !records.has(last.id)) {
    activate("bank");
    return;
  }
  state.mode = ["bank", "wrong", "saved"].includes(last.mode) ? last.mode : "bank";
  state.filterTag = topics.has(last.tag) ? last.tag : "";
  search.value = last.query || "";
  bank.value = last.bank || "";
  kind.value = last.kind || "";
  sort.value = last.sort || "";
  showVariants.checked = last.merge === false;
  attemptStats.checked = last.showAttemptStats === true;
  filter(last.id);
  if (state.selected !== last.id) activate("bank", "", last.id);
}

function checkAnswer(record) {
  if (!record.key || state.reveal) return;
  const isFill = record.kind === "填空题";
  if (isFill ? !state.fill.trim() : !state.picks.size) return;
  const right = isFill
    ? record.key.split("|").map(normalize).includes(normalize(state.fill))
    : [...state.picks].sort().join("") === [...record.key].sort().join("");
  state.outcome = right ? "right" : "wrong";
  state.reveal = true;
  const key = canonical(record);
  updateProgress(value => {
    value.done[key] = true;
    if (!right) value.wrong[key] = true;
  });
  renderList();
  renderQuestion(record);
  question.querySelector('[data-action="retry"]')?.focus({ preventScroll: true });
}

function openNotes(section = 0) {
  notes.showModal();
  if (section) $("#note-" + section)?.scrollIntoView({ block: "start" });
  else notes.scrollTop = 0;
}

function action(name) {
  if (name === "clear-tag") {
    clearQuestionLink();
    state.filterTag = "";
    filter();
    return;
  }
  if (name === "sample") {
    state.reveal = !state.reveal;
    renderContent();
    $('[data-action="sample"]')?.focus();
    return;
  }
  const record = records.get(state.selected);
  if (!record) return;
  const key = canonical(record);
  if (name === "saved") {
    updateProgress(value => {
      if (value.saved[key]) delete value.saved[key];
      else value.saved[key] = true;
    });
    if (state.mode === "saved") filter();
    else {
      renderQuestion(record);
      $('[data-action="saved"]')?.focus();
    }
  }
  if (name === "remove-wrong") {
    const index = state.items.indexOf(record.id);
    updateProgress(value => { delete value.wrong[key]; });
    const stillWrong = id => progress.wrong[canonical(records.get(id))];
    const nearby = state.items.slice(index + 1).find(stillWrong)
      ?? state.items.slice(0, index).findLast(stillWrong);
    filter(nearby);
    question.focus({ preventScroll: true });
  }
  if (name === "retry" || name === "reveal") {
    if (name === "retry") resetAnswer();
    else state.reveal = true;
    renderQuestion(record);
    question.querySelector(name === "retry" ? '#fill, [data-option]' : '[data-action="retry"]')?.focus({ preventScroll: true });
  }
  if (name === "submit") checkAnswer(record);
  if (name === "next") {
    const next = state.items[state.items.indexOf(record.id) + 1];
    if (next) select(next, true);
  }
}

chapter.add(new Option("全部专题", ""));
areas.forEach(([name], i) => chapter.add(new Option(name, i)));
function changeFilter(event) {
  clearQuestionLink();
  results.scrollTop = 0;
  const sortedOrderChanged = event.target === sort || (event.target === bank && sort.value !== "");
  filter("", !sortedOrderChanged);
  $("#random").disabled = state.items.length <= 1;
}
search.addEventListener("input", changeFilter);
knowledgeSearch.addEventListener("input", filterKnowledge);
for (const control of [bank, kind, sort, showVariants, chapter]) control.addEventListener("change", changeFilter);
attemptStats.addEventListener("change", () => {
  rememberPosition();
  render();
});
$("#open-notes").addEventListener("click", () => openNotes());
$("#random").addEventListener("click", () => {
  const eligible = state.items.filter(id => id !== state.selected && records.get(id).key);
  if (eligible.length) select(eligible[Math.floor(Math.random() * eligible.length)], true);
});
question.addEventListener("input", event => {
  if (event.target.id !== "fill") return;
  state.fill = event.target.value;
  const submit = $('[data-action="submit"]');
  if (submit) submit.disabled = !state.fill.trim();
});
question.addEventListener("keydown", event => {
  if (event.key === "Enter" && event.target.id === "fill" && !event.isComposing) {
    event.preventDefault();
    checkAnswer(records.get(state.selected));
  }
});
document.body.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const d = button.dataset;
  if (d.mode || d.question || d.tagFilter) clearQuestionLink();
  if (d.mode) selectTab(d.mode);
  if (d.item) select(d.item);
  if (d.page) {
    state.page += Number(d.page);
    renderList();
    results.scrollTop = 0;
  }
  if (d.note !== undefined) openNotes(Number(d.note));
  if (d.question && records.has(d.question)) activate("bank", "", d.question);
  if (d.tagFilter) goToTag(d.tagFilter);
  if (d.tag) {
    state.activeTag = d.tag;
    renderContext(records.get(state.selected));
    [...context.querySelectorAll("[data-tag]")].find(tag => tag.dataset.tag === d.tag)?.focus();
  }
  if (d.option && !state.reveal) {
    const record = records.get(state.selected);
    const picked = state.picks.has(d.option);
    if (record.kind !== "多选题") state.picks.clear();
    if (picked) state.picks.delete(d.option);
    else state.picks.add(d.option);
    renderQuestion(record);
    $('[data-option="' + d.option + '"]')?.focus();
  }
  if (d.action) action(d.action);
});
window.addEventListener("hashchange", handleHash);
showProgress();
filterKnowledge();
if (!handleHash()) resumePractice();
