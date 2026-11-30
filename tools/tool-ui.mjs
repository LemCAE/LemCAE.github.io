export function setStatus(element, text, isError = false) {
  element.textContent = text;
  element.dataset.tone = isError ? 'error' : '';
}

export function showRows(list, rows) {
  list.replaceChildren(...rows.map(([label, value]) => {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    row.append(term, description);
    return row;
  }));
  list.hidden = rows.length === 0;
}
