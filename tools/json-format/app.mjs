import { setStatus } from '../tool-ui.mjs';
import { formatJson } from './format.mjs';

const form = document.getElementById('json-form');
const input = document.getElementById('json-input');
const output = document.getElementById('json-output');
const indent = document.getElementById('json-indent');
const status = document.getElementById('json-status');
const copyButton = document.getElementById('json-copy');

function resetResult() {
  input.removeAttribute('aria-invalid');
  output.value = '';
  copyButton.disabled = true;
  setStatus(status, '');
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  resetResult();
  const compact = event.submitter?.value === 'compact';
  if (!input.value.trim()) {
    input.setAttribute('aria-invalid', 'true');
    setStatus(status, '请输入要处理的 JSON。', true);
    input.focus();
    return;
  }

  try {
    output.value = formatJson(input.value, compact ? 0 : Number(indent.value));
    copyButton.disabled = false;
    setStatus(status, compact ? 'JSON 已压缩。' : 'JSON 已格式化。');
  } catch (error) {
    input.setAttribute('aria-invalid', 'true');
    setStatus(status, error instanceof SyntaxError ? `JSON 语法有误。${error.message}` : '结果过大，无法生成。可尝试压缩或缩小输入。', true);
    input.focus();
  }
});

input.addEventListener('input', resetResult);

document.getElementById('json-example').addEventListener('click', () => {
  input.value = '{"site":"LemCAE","items":["IPv4","IPv6"],"enabled":true}';
  form.requestSubmit();
});

copyButton.addEventListener('click', async () => {
  const value = output.value;
  try {
    await navigator.clipboard.writeText(value);
    if (output.value === value) setStatus(status, '已复制结果。');
  } catch {
    if (output.value !== value) return;
    output.focus();
    output.select();
    setStatus(status, '已选中结果，请手动复制。');
  }
});
