export function searchText(value) {
  return value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function findSearchMatches(entries, query) {
  const words = query.split(' ');
  const rank = ({ names }) => names.includes(query) ? 0 : names.some((name) => name.startsWith(query)) ? 1 : 2;
  return entries.filter(({ names }) => words.every((word) => names.some((name) => name.includes(word))))
    .sort((first, second) => rank(first) - rank(second));
}

export function createRoomSearch(form, onSelect, onClear) {
  const input = form.querySelector('input');
  const list = form.querySelector('[role="listbox"]');
  const empty = form.querySelector('.room-search-empty');
  const status = form.querySelector('[role="status"]');
  const selection = form.querySelector('.room-selection');
  const current = selection.querySelector('strong');
  const floor = selection.querySelector('small');
  let rooms = [];
  let matches = [];
  let active = -1;

  function close() {
    list.hidden = true;
    empty.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function render() {
    close();
    const query = searchText(input.value);
    matches = query ? findSearchMatches(rooms, query).slice(0, 8) : [];
    list.replaceChildren(...matches.map((room, index) => {
      const option = document.createElement('li');
      option.id = `room-option-${index}`;
      option.dataset.index = index;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      const name = document.createElement('span');
      name.textContent = room.title;
      const label = document.createElement('small');
      label.textContent = room.floorLabel;
      option.append(name, label);
      return option;
    }));
    list.hidden = !matches.length;
    empty.hidden = !query || !!matches.length;
    input.setAttribute('aria-expanded', String(!list.hidden));
    status.textContent = matches.length ? `Подсказок: ${matches.length}.` : query ? empty.textContent : '';
  }

  function selectActive() {
    const room = matches[active < 0 ? 0 : active];
    if (room && !list.hidden) onSelect(room);
  }

  form.addEventListener('input', render);
  input.addEventListener('focus', render);
  form.addEventListener('focusout', (event) => {
    if (!form.contains(event.relatedTarget)) close();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    selectActive();
  });
  form.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && (!list.hidden || !empty.hidden)) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    if (event.target !== input) return;
    if (event.key === 'Enter' && !list.hidden) {
      event.preventDefault();
      selectActive();
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    if (list.hidden) render();
    if (!matches.length) return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = active < 0 && step < 0 ? matches.length - 1 : (active + step + matches.length) % matches.length;
    const option = list.children[active];
    option.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  });
  list.addEventListener('mousedown', (event) => {
    if (event.target.closest('[role="option"]')) event.preventDefault();
  });
  list.addEventListener('click', (event) => {
    const option = event.target.closest('[role="option"]');
    if (option) onSelect(matches[Number(option.dataset.index)]);
  });
  selection.querySelector('button').addEventListener('click', () => {
    input.focus({ preventScroll: true });
    onClear();
  });

  return {
    setRooms(entries) {
      rooms = entries;
      input.value = '';
      render();
    },
    showSelection(room) {
      selection.hidden = !room;
      if (!room) return;
      input.value = '';
      close();
      current.textContent = room.title;
      floor.textContent = room.floorLabel;
      status.textContent = `${room.title} · ${room.floorLabel}. Комната выделена на плане.`;
    },
  };
}
