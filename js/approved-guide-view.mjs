const escape = value => String(value).replace(/[&<>"']/g, symbol =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[symbol]);

function figure(url, title, id, dimensions, group) {
  return `<figure data-form-asset="${escape(id)}"${group ? ' data-form-group="' + escape(group) + '"' : ''}>
    <button type="button" class="form-zoom" aria-label="${escape(title)}を拡大">
      <img src="${escape(url)}" alt="${escape(title)}"${dimensions ? ' width="' + dimensions.width + '" height="' + dimensions.height + '"' : ''} loading="lazy" decoding="async">
    </button><figcaption>${escape(title)}</figcaption></figure>`;
}

function section(label, content, id) {
  return `<section${id ? ' id="' + escape(id) + '"' : ''}><h3>${label}</h3>${content}</section>`;
}

const text = value => `<p>${escape(value)}</p>`;
export const guideFigure = (image, id) => figure('./content/forms/' + image.filename, image.alt,
  image.filename, image, id);

const guideList = (values, tag, item = escape) =>
  '<' + tag + '>' + values.map(value => '<li>' + item(value) + '</li>').join('') + '</' + tag + '>';

export function workoutQuickGuide(guide, id) {
  return '<details data-detail="quick-guide-' + id + '"><summary>フォームの簡易確認</summary>' +
    guideList(guide.quick, 'ol', ({ title, text }) => '<strong>' + escape(title) + '</strong>：' + escape(text)) +
    text(guide.quickWarning) + '</details>';
}

export function renderApprovedGuide(id, guide, { name, active, tempo, memo }) {
  const titleId = 'form-heading';
  const back = '<button type="button" data-action="backExercise">' +
    (active ? '筋トレ記録に戻る' : '種目一覧に戻る') + '</button>';
  const refsId = 'guide-references-' + id;
  const renderBlocks = blocks => blocks.map(([type, value]) => {
    switch (type) {
      case 'poses': return '<div class="form-illustrations">' +
        ['start', 'end'].map(role => guideFigure(guide.images[role], 'guide-detail-' + id)).join('') + '</div>';
      case 'image': return guideFigure(guide.images[value]);
      case 'heading': return '<h4>' + escape(value) + '</h4>';
      case 'list': return guideList(value, 'ul');
      case 'ordered': return guideList(value, 'ol');
      case 'table': {
        const [heading, ...rows] = value;
        return '<table class="guide-table"><thead><tr>' +
          heading.map(cell => '<th scope="col">' + escape(cell) + '</th>').join('') + '</tr></thead><tbody>' +
          rows.map(row => '<tr>' + row.map((cell, index) => index === 0 ?
            '<th scope="row">' + escape(cell) + '</th>' : '<td>' + escape(cell) + '</td>').join('') + '</tr>').join('') +
          '</tbody></table>';
      }
      default: return text(value).replace('references.md', '<a href="#' + refsId + '">references.md</a>');
    }
  }).join('');
  const currentTempo = tempo ? text('現在の設定 ' + tempo.join(' / ') + ' 秒') : '';
  const legend = '<p class="form-legend">' + guide.legend.map(({ color, muscles, role }) =>
    '<span class="guide-swatch" style="--guide-swatch:' + escape(color) + '">' +
    escape(muscles.join('・') + '（' + role + '）') + '</span>').join('') + '</p>';
  const references = guide.references;
  return '<article class="form-page approved-guide" data-exercise-id="' + id + '">' +
    '<section class="form-intro">' + back +
    '<h2 id="' + titleId + '" tabindex="-1">' + escape(name) + 'の詳細・フォーム' + '</h2>' +
    renderBlocks(guide.overview) + (active ? '<small>セッションと入力中の値を保持しています。</small>' : '') + '</section>' +
    '<div class="guide-tabs" role="tablist" aria-label="詳細・フォーム">' +
    guide.tabs.map(({ key, label }, index) => '<button type="button" role="tab" id="guide-tab-' + id + '-' + key +
      '" aria-controls="guide-panel-' + id + '-' + key + '" aria-selected="' + (index === 0) + '" tabindex="' +
      (index === 0 ? '0' : '-1') + '">' + escape(label) + '</button>').join('') + '</div>' +
    guide.tabs.map(({ key, sections }, index) => '<div role="tabpanel" id="guide-panel-' + id + '-' + key +
      '" aria-labelledby="guide-tab-' + id + '-' + key + '" tabindex="0"' + (index === 0 ? '' : ' hidden') + '>' +
      sections.map(({ title, blocks }) =>
        section(escape(title), renderBlocks(blocks) +
          (key === 'form' && title.startsWith('動作テンポ') ? currentTempo : '') +
          (key === 'setup' && memo ? '<p class="form-personal-note"><strong>固定メモ</strong> ' + escape(memo) + '</p>' : '') +
          (key === 'muscles' ? legend : ''))).join('') + '</div>').join('') +
    section('参考資料・科学的根拠', text('確認日 ' + references.date) +
      guideList(references.entries, 'ul', ref => '<strong>' + escape(ref.id + ' ' + ref.title) + '</strong>' +
        ref.citation.map(text).join('') + text(ref.note) +
        ref.urls.map((href, i) => '<a href="' + escape(href) + '" target="_blank" rel="noopener noreferrer">' +
          escape(ref.id + ' 参考資料' + (i ? '（別の掲載先）' : '')) + '</a>').join(' ')) +
      '<h4>資料とイラストの限界</h4>' + guideList(references.limits, 'ul') +
      back, refsId) +
    '</article>';
}

function selectGuideTab(tab) {
  const tabs = tab.parentElement.querySelectorAll('[role="tab"]');
  for (const item of tabs) {
    item.setAttribute('aria-selected', String(item === tab));
    item.tabIndex = item === tab ? 0 : -1;
    document.getElementById(item.getAttribute('aria-controls')).hidden = item !== tab;
  }
  tab.focus();
}



export function installFormZoom() {
  const dialog = document.createElement('dialog');
  dialog.className = 'form-image-dialog';
  dialog.innerHTML = '<h2 id="form-image-heading"></h2><div class="guide-image-controls">' +
    '<button type="button" data-zoom="previous">前の姿勢</button><button type="button" data-zoom="next">次の姿勢</button>' +
    '<button type="button" data-zoom="out" aria-label="画像を縮小">−</button>' +
    '<button type="button" data-zoom="in" aria-label="画像を拡大">＋</button>' +
    '<button type="button" data-zoom="close">閉じる</button></div>' +
    '<div class="guide-image-viewport"><img alt=""></div>';
  dialog.setAttribute('aria-labelledby', 'form-image-heading');
  const heading = dialog.querySelector('h2');
  const close = dialog.querySelector('[data-zoom="close"]');
  const previous = dialog.querySelector('[data-zoom="previous"]');
  const next = dialog.querySelector('[data-zoom="next"]');
  const viewport = dialog.querySelector('.guide-image-viewport');
  const picture = viewport.querySelector('img');
  let trigger, pictures, position, scale = 1, pinch;

  function magnify(value) {
    scale = Math.max(1, Math.min(4, value));
    viewport.style.setProperty('--guide-image-scale', scale);
  }

  function show(index) {
    position = (index + pictures.length) % pictures.length;
    const thumb = pictures[position];
    picture.src = thumb.src;
    picture.alt = thumb.alt;
    heading.textContent = thumb.alt;
    previous.hidden = next.hidden = pictures.length < 2;
    magnify(1);
    viewport.scrollTo(0, 0);
  }

  dialog.addEventListener('click', event => {
    switch (event.target.dataset.zoom) {
      case 'previous': show(position - 1); break;
      case 'next': show(position + 1); break;
      case 'in': magnify(scale * 1.35); break;
      case 'out': magnify(scale / 1.35); break;
      case 'close': dialog.close(); break;
    }
  });
  const distance = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  viewport.addEventListener('touchmove', event => {
    if (event.touches.length !== 2) return;
    event.preventDefault();
    const span = distance(event.touches);
    pinch ??= { span, scale };
    magnify(pinch.scale * span / Math.max(1, pinch.span));
  }, { passive: false });
  viewport.addEventListener('touchend', () => { pinch = undefined; });
  viewport.addEventListener('touchcancel', () => { pinch = undefined; });
  dialog.addEventListener('close', () => {
    picture.removeAttribute('src');
    trigger?.focus({ preventScroll: true });
  });
  document.body.append(dialog);
  document.addEventListener('click', event => {
    const tab = event.target.closest('.guide-tabs > [role="tab"]');
    if (tab) selectGuideTab(tab);
    const button = event.target.closest('button.form-zoom');
    const thumb = button?.querySelector('img');
    if (!thumb || dialog.open) return;
    trigger = button;
    const group = button.closest('[data-form-group]')?.dataset.formGroup;
    pictures = group ? [...button.closest('.form-illustrations').querySelectorAll('[data-form-group] img')] : [thumb];
    show(pictures.indexOf(thumb));
    dialog.showModal();
    close.focus();
  });
  document.addEventListener('keydown', event => {
    const tab = event.target.closest?.('.guide-tabs > [role="tab"]');
    if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(tab);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
      (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    selectGuideTab(tabs[next]);
  });
}
