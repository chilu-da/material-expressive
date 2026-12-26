'use strict';

const titles = { home: '記録', search: '探す', keep: 'お気に入り', settings: '設定' };
const categories = [
  { value: 'coffee', label: 'コーヒー' },
  { value: 'sweets', label: '甘いもの' },
  { value: 'meal', label: '食事' },
  { value: 'other', label: 'その他' },
];
const sampleCredits = {
  'assets/toast.jpg': ['経済特区', 'https://commons.wikimedia.org/wiki/File:コメダコーヒー(新宿靖国通り店)IMG_20220109_02.jpg', 'CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
  'assets/pudding.jpg': ['電車(新幹線)でゴー！', 'https://commons.wikimedia.org/wiki/File:Cafe_DEPOT_Coffee_%26_Pudding.jpg', 'CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
  'assets/napolitan.jpg': ['Ocdp', 'https://commons.wikimedia.org/wiki/File:Spaghetti_Naporitan_001.jpg', 'CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
};
const page = document.querySelector('#page');
const title = document.querySelector('#page-title');
const sheet = document.querySelector('#sheet');
const confirmSheet = document.querySelector('#confirm');
const snackbar = document.querySelector('#snackbar');
const backupInput = document.querySelector('#backup-input');
const newButton = document.querySelector('#new-entry');
const drawer = document.querySelector('#navigation-drawer');
const menuButton = document.querySelector('#menu-button');
const backButton = document.querySelector('#back-button');
const closeMenu = document.querySelector('#close-menu');
let previousRoute = 'home';
const routeStates = new Map();
let state;
let route = 'home';
let filter = 'all';
let sort = 'newest';
let query = '';
let toastTimer;
let activeEntry;
let confirmAction;
let requestClose = () => sheet.close();
let saving = false;

function element(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name in node && !name.includes('-')) node[name] = value;
    else node.setAttribute(name, value);
  }
  node.append(...children.filter(child => child !== null && child !== undefined));
  return node;
}

function symbol(name) {
  return element('span', { className: 'symbol', 'aria-hidden': 'true' }, name);
}

function button(label, icon, listener, variant = 'text') {
  return element('button', { type: 'button', className: 'button ' + variant, onclick: listener },
    icon ? symbol(icon) : null, label);
}

function iconButton(label, icon, listener, extraClass = '') {
  return element('button', {
    type: 'button', className: 'icon-button ' + extraClass, 'aria-label': label, title: label, onclick: listener,
  }, symbol(icon));
}

function toast(message) {
  clearTimeout(toastTimer);
  snackbar.textContent = message;
  toastTimer = setTimeout(() => { snackbar.textContent = ''; }, 3800);
}

function navigate(moveFocus = true) {
  const hash = location.hash.slice(1);
  const next = Object.hasOwn(titles, hash) ? hash : 'home';
  if (next !== route) {
    if (route !== 'settings') routeStates.set(route, { filter, query, sort, scroll: window.scrollY });
    const saved = routeStates.get(next);
    filter = saved?.filter || 'all';
    query = saved?.query || '';
    sort = saved?.sort || 'newest';
  }
  if (next === 'settings' && route !== 'settings') previousRoute = route;
  route = next;
  title.textContent = titles[route];
  const settings = route === 'settings';
  menuButton.hidden = settings;
  backButton.hidden = !settings;
  backButton.setAttribute('aria-label', titles[previousRoute] + 'に戻る');
  newButton.hidden = settings;
  document.title = titles[route] + ' – 喫茶手帖';
  document.querySelectorAll('.navigation a').forEach(link => {
    if (link.hash === '#' + route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (state) render();
  if (moveFocus) {
    window.scrollTo(0, routeStates.get(route)?.scroll || 0);
    title.focus({ preventScroll: true });
  }
}

function render() {
  page.replaceChildren();
  if (route === 'settings') {
    renderSettings();
    return;
  }
  if (route === 'search') {
    const input = element('input', { type: 'search', value: query, placeholder: '店名・場所・メモ', 'aria-label': '記録を検索' });
    const clear = iconButton('検索をクリア', 'close', () => {
      query = '';
      input.value = '';
      clear.hidden = true;
      renderEntries();
      input.focus();
    }, 'search-clear');
    clear.hidden = !query;
    input.addEventListener('input', () => {
      query = input.value;
      clear.hidden = !query;
      renderEntries();
    });
    page.append(element('div', { className: 'search-bar', role: 'search' }, symbol('search'), input, clear));
  }
  const chips = element('div', { className: 'chips', role: 'group', 'aria-label': '絞り込み' });
  for (const { value, label } of [{ value: 'all', label: 'すべて' }, ...categories]) {
    const chip = element('button', { type: 'button', className: 'chip', 'aria-pressed': String(filter === value) });
    const check = symbol('check');
    check.hidden = filter !== value;
    chip.append(check, label);
    chip.addEventListener('click', () => {
      filter = value;
      for (const child of chips.children) {
        const selected = child === chip;
        child.setAttribute('aria-pressed', String(selected));
        child.firstElementChild.hidden = !selected;
      }
      renderEntries();
    });
    chips.append(chip);
  }
  const sortSelect = element('select', { 'aria-label': '並び順' },
    element('option', { value: 'newest' }, '新しい順'),
    element('option', { value: 'oldest' }, '古い順'));
  sortSelect.value = sort;
  sortSelect.addEventListener('change', () => {
    sort = sortSelect.value;
    renderEntries();
  });
  const sortMark = symbol('sort');
  sortMark.classList.add('sort-mark');
  const chevron = symbol('expand_more');
  chevron.classList.add('sort-chevron');
  page.append(element('div', { className: 'toolbar' }, chips,
    element('div', { className: 'sort' }, sortMark, sortSelect, chevron)),
  element('div', { id: 'entries' }));
  renderEntries();
}

function searchKey(value) {
  return value.normalize('NFKC').toLocaleLowerCase('ja').replace(/[ァ-ヶ]/g,
    character => String.fromCharCode(character.charCodeAt(0) - 0x60));
}

function renderEntries(focus) {
  const target = document.querySelector('#entries');
  if (!target) return;
  target.replaceChildren();
  const terms = searchKey(query).trim().split(/\s+/).filter(Boolean);
  const entries = state.entries
    .filter(entry => route !== 'keep' || entry.favorite)
    .filter(entry => filter === 'all' || entry.category === filter)
    .filter(entry => {
      if (route !== 'search' || !terms.length) return true;
      const searchable = searchKey([entry.shop, entry.area, entry.order, entry.note].join(' '));
      return terms.every(term => searchable.includes(term));
    })
    .sort((a, b) => sort === 'newest' ? b.day.localeCompare(a.day) : a.day.localeCompare(b.day));
  if (!entries.length) {
    const matching = (route === 'search' && terms.length) || filter !== 'all';
    const message = matching ? '該当する記録がありません' : route === 'keep' ? 'お気に入りはまだありません' : '記録はまだありません';
    target.append(element('div', { className: 'empty', role: 'status' },
      element('p', {}, message)));
  }
  const months = groupMonths(entries);
  for (const [month, group] of months) {
    const [year, monthNumber] = month.split('-');
    const items = element('div', { className: 'entries' });
    group.forEach(entry => items.append(entryCard(entry)));
    target.append(element('section', { className: 'month' },
      element('div', { className: 'month-head' }, element('h2', {}, year + '年' + Number(monthNumber) + '月')), items));
  }
  if (focus) {
    const next = Array.from(target.querySelectorAll('.' + focus.kind)).find(node => node.dataset.entry === focus.id);
    (next || title).focus({ preventScroll: true });
  }
}

function groupMonths(entries) {
  const result = new Map();
  for (const entry of entries) {
    const key = entry.day.slice(0, 7);
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(entry);
  }
  return result;
}

function dateLine(entry, detail = false) {
  const [year, month, day] = entry.day.split('-');
  const date = (detail ? year + '年' : '') + Number(month) + '月' + Number(day) + '日';
  return element('p', { className: 'entry-meta' },
    detail ? symbol('calendar_today') : null,
    element('time', { dateTime: entry.day }, date),
    entry.area ? element('span', { className: 'dot', 'aria-hidden': 'true' }, '·') : null,
    entry.area ? element('span', {}, entry.area) : null);
}

function favoriteButton(entry, className) {
  const action = entry.favorite ? 'お気に入りから外す' : 'お気に入りに追加';
  const control = iconButton(action, 'bookmark', () => toggleFavorite(entry, control), className);
  control.dataset.entry = entry.id;
  control.setAttribute('aria-pressed', String(entry.favorite));
  return control;
}

function entryCard(entry) {
  const classes = ['entry', entry.image ? 'with-photo' : ''].filter(Boolean).join(' ');
  const open = element('button', { type: 'button', className: 'entry-open', onclick: () => openDetail(entry.id) }, entry.shop);
  open.dataset.entry = entry.id;
  return element('article', { className: classes },
    entry.image ? element('img', { className: 'entry-image', src: entry.image, alt: '' }) : null,
    favoriteButton(entry, 'entry-favorite'),
    element('div', { className: 'entry-body' }, dateLine(entry), element('h3', {}, open),
      entry.order ? element('p', { className: 'entry-order' }, entry.order) : null,
      entry.note ? element('p', { className: 'entry-note' }, entry.note) : null));
}

function getEntry(id) {
  return state.entries.find(entry => entry.id === id);
}

async function commit(change) {
  state = await Journal.write(state, change);
}

async function toggleFavorite(entry, control) {
  control.disabled = true;
  try {
    await commit(draft => {
      const record = draft.entries.find(item => item.id === entry.id);
      if (!record) throw new Error('記録が見つかりません');
      record.favorite = !record.favorite;
    });
    const fromDetail = sheet.open && activeEntry === entry.id && control.classList.contains('detail-favorite');
    renderEntries(fromDetail ? undefined : { id: entry.id, kind: 'entry-favorite' });
    if (fromDetail) {
      openDetail(entry.id);
      sheet.querySelector('.detail-favorite').focus();
    }
  } catch {
    control.disabled = false;
    toast('お気に入りを更新できませんでした');
  }
}

function sheetHeader(label, onClose) {
  return element('header', { className: 'sheet-header' },
    element('h2', { id: 'sheet-title' }, label), iconButton('閉じる', 'close', onClose));
}

function showSheet(...nodes) {
  sheet.replaceChildren(...nodes);
  if (!sheet.open) sheet.showModal();
}

function detailPhoto(entry) {
  if (!entry.image) return null;
  const img = element('img', { className: 'detail-image', src: entry.image, alt: entry.order || entry.shop });
  const credit = sampleCredits[entry.image];
  if (!credit) return img;
  const [author, source, license, terms] = credit;
  return element('figure', {}, img, element('figcaption', { className: 'photo-credit' },
    element('a', { href: source, target: '_blank', rel: 'noopener' }, author), ' · ',
    element('a', { href: terms, target: '_blank', rel: 'noopener' }, license), ' · 縮小・再圧縮'));
}

function openDetail(id, returnFocus = false) {
  const entry = getEntry(id);
  if (!entry) return;
  activeEntry = id;
  requestClose = () => sheet.close();
  showSheet(sheetHeader(entry.shop, requestClose),
    element('div', { className: 'sheet-scroll detail' },
      detailPhoto(entry),
      element('div', { className: 'detail-body' }, dateLine(entry, true),
        entry.order ? element('p', { className: 'detail-order' }, entry.order) : null,
        entry.note ? element('p', { className: 'detail-note' }, entry.note) : null)),
    element('div', { className: 'detail-actions' },
      favoriteButton(entry, 'detail-favorite'),
      button('編集', 'edit', () => openComposer(entry), 'tonal'),
      iconButton('記録を削除', 'delete', () => ask('記録を削除しますか？', entry.shop + 'の記録を削除すると、アプリ内から元に戻せません。', '削除', async () => {
        await commit(draft => { draft.entries = draft.entries.filter(item => item.id !== id); });
        sheet.close();
        title.focus({ preventScroll: true });
        renderEntries();
        toast('記録を削除しました');
      }), 'danger')));
  if (returnFocus) sheet.querySelector('.sheet-header button').focus();
}

function labeledField(label, control) {
  return element('label', { className: 'field' }, element('span', {}, label), control);
}

function openComposer(previous) {
  activeEntry = previous?.id;
  const shop = element('input', { name: 'shop', value: previous?.shop || '', maxLength: 80, required: true });
  const area = element('input', { name: 'area', value: previous?.area || '', maxLength: 80 });
  const day = element('input', { name: 'day', type: 'date', value: previous?.day || Journal.dayKey(), min: '0001-01-01', max: '9999-12-31', required: true });
  const order = element('input', { name: 'order', value: previous?.order || '', maxLength: 120 });
  const note = element('textarea', { name: 'note', rows: 3, value: previous?.note || '', maxLength: 2000 });
  const file = element('input', { type: 'file', accept: 'image/*', hidden: true });
  const photoPreview = element('img', { alt: '選択した写真', hidden: true });
  const photoLabel = button('写真を追加', 'photo_camera', () => file.click(), 'outlined');
  const removePhoto = iconButton('写真を外す', 'close', () => {
    image = '';
    paintPhoto();
  });
  const error = element('p', { className: 'form-error', role: 'alert', hidden: true });
  const save = element('button', { type: 'submit', className: 'button filled' }, '保存');
  const initialCategory = previous?.category || 'coffee';
  const category = element('fieldset', { className: 'category' }, element('legend', {}, '分類'),
    element('div', { className: 'chips' }, ...categories.map(({ value, label }) => element('label', { className: 'chip' },
      element('input', { type: 'radio', name: 'category', value, checked: value === initialCategory }), label))));
  let image = previous?.image || '';
  let processingImage = false;

  function paintPhoto() {
    if (image) photoPreview.src = image;
    else photoPreview.removeAttribute('src');
    photoPreview.hidden = !image;
    removePhoto.hidden = !image;
    photoLabel.replaceChildren(symbol('photo_camera'), image ? '写真を変更' : '写真を追加');
  }

  function setError(message) {
    error.textContent = message;
    error.hidden = !message;
  }

  const photo = element('div', { className: 'photo-control' }, file, photoPreview, photoLabel, removePhoto);
  const fields = element('div', { className: 'sheet-scroll fields' },
    labeledField('店名', shop),
    element('div', { className: 'field-row' }, labeledField('場所', area), labeledField('訪問日', day)),
    labeledField('頼んだもの', order),
    category, labeledField('メモ', note), photo, error);
  const form = element('form', { className: 'compose' }, fields,
    element('div', { className: 'sheet-footer' },
      button('キャンセル', null, () => requestClose()), save));
  const snapshot = () => ({
    shop: shop.value.trim(), area: area.value.trim(), day: day.value, order: order.value.trim(),
    category: form.elements.category.value, note: note.value.trim(), image,
  });
  const initial = JSON.stringify(snapshot());
  requestClose = () => {
    if (saving) return;
    const close = () => {
      if (previous) openDetail(previous.id, true);
      else sheet.close();
    };
    if (JSON.stringify(snapshot()) !== initial) ask('変更を破棄しますか？', '', '破棄', close);
    else close();
  };

  file.addEventListener('change', async () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    processingImage = true;
    save.disabled = photoLabel.disabled = removePhoto.disabled = true;
    setError('');
    try {
      image = await resizePhoto(selected);
      paintPhoto();
    } catch {
      setError('写真を読み込めませんでした。別の画像を選んでください。');
    } finally {
      processingImage = false;
      save.disabled = photoLabel.disabled = removePhoto.disabled = false;
    }
  });

  shop.addEventListener('input', () => shop.setCustomValidity(''));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving || processingImage) return;
    const values = snapshot();
    if (!values.shop) {
      shop.setCustomValidity('店名を入力してください');
      shop.reportValidity();
      return;
    }
    if (!Journal.validDay(values.day)) {
      setError('訪問日を確認してください。');
      day.focus();
      return;
    }
    saving = save.disabled = photoLabel.disabled = removePhoto.disabled = true;
    setError('');
    const id = previous?.id || Journal.newId();
    try {
      await commit(draft => {
        if (previous) {
          const entry = draft.entries.find(item => item.id === id);
          if (!entry) throw new Error('記録が見つかりません');
          Object.assign(entry, values, { sample: false });
        } else {
          draft.entries.unshift({ ...values, id, favorite: false, sample: false });
        }
      });
      if (!previous) {
        sheet.close();
        // Reset only the destination. navigate() must save the unchanged
        // search/favourites state before switching away from those screens.
        routeStates.delete('home');
        if (route !== 'home') location.hash = 'home';
        else {
          filter = 'all';
          query = '';
          sort = 'newest';
          render();
          window.scrollTo(0, 0);
        }
      } else {
        renderEntries();
        openDetail(id, true);
      }
      // 更新された記録が表示されるため追加通知は不要。
    } catch {
      setError('記録を保存できませんでした。');
    } finally {
      saving = save.disabled = photoLabel.disabled = removePhoto.disabled = false;
    }
  });

  paintPhoto();
  showSheet(sheetHeader(previous ? '記録を編集' : '新しい記録', () => requestClose()), form);
  // On touch screens, opening the sheet should not immediately cover it with a keyboard.
  if (matchMedia('(pointer: fine)').matches) shop.focus();
  else sheet.querySelector('.sheet-header button').focus();
}

async function resizePhoto(file) {
  const url = URL.createObjectURL(file);
  const photo = new Image();
  photo.src = url;
  try {
    await photo.decode();
    const scale = Math.min(1, 1440 / Math.max(photo.naturalWidth, photo.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(photo, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function ask(label, description, actionLabel, action) {
  const cancel = button('キャンセル', null, () => confirmSheet.close());
  const accept = button(actionLabel, null, () => confirmAction(), 'text danger');
  cancel.autofocus = true;
  confirmAction = async () => {
    cancel.disabled = accept.disabled = true;
    try {
      await action();
      // Close after the commit so a failed save can still be cancelled or retried.
      if (confirmSheet.open) confirmSheet.close();
    } catch {
      const error = confirmSheet.querySelector('.form-error');
      error.textContent = '変更を保存できませんでした。';
      error.hidden = false;
    } finally {
      cancel.disabled = accept.disabled = false;
    }
  };
  confirmSheet.replaceChildren(...[
    element('h2', { id: 'confirm-title' }, label),
    description ? element('p', {}, description) : null,
    element('p', { className: 'form-error', role: 'alert', hidden: true }),
    element('div', { className: 'confirm-actions' }, cancel, accept),
  ].filter(Boolean));
  confirmSheet.showModal();
}

function renderSettings() {
  const action = (label, icon, listener) => element('button', { type: 'button', onclick: listener }, symbol(icon), label);
  const list = element('div', { className: 'action-list' },
    action('バックアップを書き出す', 'download', exportBackup),
    action('バックアップから復元', 'upload', () => backupInput.click()));
  if (state.entries.some(entry => entry.sample)) {
    list.append(action('サンプルの記録を削除', 'delete', () => ask('サンプルの記録を削除しますか？', 'サンプルの記録だけが削除されます。アプリ内から元に戻せません。', '削除', async () => {
      await commit(draft => { draft.entries = draft.entries.filter(entry => !entry.sample); });
      render();
      toast('サンプルを削除しました');
    })));
  }
  page.append(element('section', { className: 'settings' }, element('h2', {}, 'データ'), list));
}

function exportBackup() {
  const contents = JSON.stringify(state, null, 2);
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
  const link = element('a', { href: url, download: '喫茶手帖-' + Journal.dayKey() + '.json' });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

backupInput.addEventListener('change', async () => {
  const file = backupInput.files[0];
  backupInput.value = '';
  if (!file) return;
  try {
    const incoming = Journal.readBackup(JSON.parse(await file.text()));
    ask('バックアップから復元しますか？', '今の記録をバックアップの' + incoming.entries.length + '件で置き換えます。', '復元', async () => {
      await commit(draft => { draft.entries = incoming.entries; });
      render();
      toast('記録を復元しました');
    });
  } catch {
    toast('バックアップを読み込めませんでした');
  }
});

sheet.addEventListener('cancel', event => {
  event.preventDefault();
  requestClose();
});
confirmSheet.addEventListener('cancel', event => {
  if (confirmSheet.querySelector('.confirm-actions button:disabled')) event.preventDefault();
});
sheet.addEventListener('close', () => {
  const id = activeEntry;
  activeEntry = null;
  const opener = Array.from(page.querySelectorAll('.entry-open')).find(node => node.dataset.entry === id);
  if (id) (opener || title).focus({ preventScroll: true });
});
menuButton.addEventListener('click', () => {
  drawer.showModal();
  menuButton.setAttribute('aria-expanded', 'true');
  closeMenu.focus();
});
closeMenu.addEventListener('click', () => drawer.close());
drawer.addEventListener('close', () => {
  menuButton.setAttribute('aria-expanded', 'false');
  if (!menuButton.hidden && document.activeElement === document.body) menuButton.focus({ preventScroll: true });
});
drawer.addEventListener('click', event => {
  if (event.target !== drawer) return;
  const bounds = drawer.getBoundingClientRect();
  if (event.clientX > bounds.right) drawer.close();
});
drawer.querySelectorAll('a').forEach(link => link.addEventListener('click', () => drawer.close()));
backButton.addEventListener('click', () => { location.hash = previousRoute; });
window.addEventListener('hashchange', () => navigate());
newButton.disabled = true;
newButton.addEventListener('click', () => openComposer());
navigate(false);
Journal.init().then(data => {
  state = data;
  newButton.disabled = false;
  render();
}).catch(() => {
  page.append(element('p', { role: 'alert' }, '記録を読み込めませんでした。'));
});
