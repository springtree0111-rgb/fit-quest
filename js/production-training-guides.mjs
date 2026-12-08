import { createGuide } from './audio.mjs';
import { createGuideView } from './guide-view.mjs';
import { createTrainerVoice } from './trainer-voice.mjs';
import { exerciseGuides } from './exercise-guides.mjs';
import { guideFigure, installFormZoom, renderApprovedGuide, workoutQuickGuide } from './approved-guide-view.mjs';

const get = id => document.getElementById(id);
const detail = get('training-form');
const timerbar = get('timerbar');
const sound = get('guide-sound');
const pause = get('guide-pause');
const skip = get('guide-skip');
let detailTrigger;

const voice = createTrainerVoice(message => guideView.error(message), undefined, () => guide.pause());
const guideView = createGuideView(document, () => guide.stop('停止'), () => guide.pause());
const guide = createGuide((label, phase) => {
  const active = guide.running() === 'tempo';
  timerbar.toggleAttribute('data-guiding', active);
  guideView.draw(label, phase, guide.paused());
  guideView.show(active);
  pause.textContent = guide.paused() ? '再開' : '一時停止';
  skip.hidden = guide.stage() !== 'preparation';
}, voice);

function updateSound() {
  const enabled = voice.mode() !== 'off';
  sound.textContent = enabled ? '音声オン' : '音声オフ';
  sound.setAttribute('aria-pressed', String(enabled));
}

const validTempo = tempo => Array.isArray(tempo) && tempo.length === 4 &&
  tempo.every((seconds, i) => Number.isFinite(seconds) && (i % 2 && seconds === 0 || seconds >= .5 && seconds <= 30));
const tempoFor = (id, tempo) => validTempo(tempo) ? tempo : exerciseGuides[id].tempo;
const button = (label, action, id) => '<button type="button" data-training-action="' + action +
  '" data-training-id="' + id + '">' + label + '</button>';
const safe = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function selection() {
  return Object.entries(exerciseGuides).map(([id, entry]) => {
    const { filename } = entry.images.start;
    return '<div class="training-choice"><img src="./content/forms/' + safe(filename) + '" alt="" decoding="async">' +
      '<div><strong>' + safe(lib[id][0]) + '</strong><p>' + safe(entry.muscles.join('・')) + '</p>' +
      button('詳細・フォーム', 'form', id) + '</div></div>';
  }).join('');
}

function workout(id, tempo, memo) {
  const entry = exerciseGuides[id];
  if (!entry) return '';
  voice.preloadGuide(entry.voice.pack);
  const current = tempoFor(id, tempo);
  const equipment = label => {
    const line = (memo ?? '').split(/\r?\n/).map(value => value.trim())
      .find(value => value.startsWith(label + '：') || value.startsWith(label + ':'));
    return safe(line?.slice(label.length + 1).trim() || '未入力');
  };
  return '<div class="training-functions"><div class="guide-workout-poses form-illustrations">' +
    ['start', 'end'].map(role => guideFigure(entry.images[role], 'workout-' + id)).join('') +
    '</div>' + workoutQuickGuide(entry, id) +
    '<dl class="form-facts"><div><dt>座面</dt><dd>' + equipment('座面') +
    '</dd></div><div><dt>背もたれ</dt><dd>' + equipment('背もたれ') +
    '</dd></div><div><dt>標準グリップ</dt><dd>' + safe(entry.equipment) + '</dd></div></dl>' +
    '<details class="training-tempo"><summary>テンポ設定</summary><fieldset aria-label="種目別テンポ">' +
    ['押す', '終了位置で保持', '戻す', '開始位置で保持'].map((phase, i) =>
      '<label>' + phase + '（秒）<input aria-label="' + phase + '（秒）" type="number" ' +
      'step="any" min="' + (i % 2 ? 0 : .5) + '" max="30" inputmode="decimal" value="' + current[i] + '"></label>').join('') +
    '</fieldset><p>現在の設定 <output>' + current.join(' / ') + '</output> 秒</p>' +
    button('テンポを保存', 'tempo', id) + button('推奨値を入力', 'recommend', id) +
    '<p role="status"></p></details><small>VOICEVOX:玄野武宏 (CV:ガロ)</small></div>';
}

function open(id, options) {
  if (!exerciseGuides[id] || detail.open) return;
  detailTrigger = document.activeElement;
  detail.innerHTML = renderApprovedGuide(id, exerciseGuides[id], { ...options, tempo: tempoFor(id, options.tempo) });
  detail.scrollTop = 0;
  detail.showModal();
  get('form-heading').focus({ preventScroll: true });
}
detail.addEventListener('close', () => detailTrigger?.focus({ preventScroll: true }));

function start(id, settings) {
  const entry = exerciseGuides[id];
  guideView.configure(settings);
  updateSound();
  const skipPreparation = voice.briefing() === 'never' || voice.briefing() === 'first' && settings.count > 0;
  const { preparation } = entry.voice;
  guide.tempo(id, settings.reps, tempoFor(id, settings.tempo), 1, preparation, skipPreparation,
    preparation.split('\n')[0], entry.voice);
}

document.addEventListener('click', event => {
  const target = event.target.closest('button[data-training-action], #training-form [data-action="backExercise"]');
  if (!target) return;
  if (target.dataset.action === 'backExercise') { detail.close(); return; }
  const id = Number(target.dataset.trainingId);
  switch (target.dataset.trainingAction) {
    case 'form': showTrainingForm(id); break;
    case 'start': startTrainingGuide(id); break;
    case 'pause': guide.togglePause(); break;
    case 'skip': guide.skip(); break;
    case 'sound':
      voice.toggle();
      updateSound();
      if (guide.running()) guide.prepareVoice();
      break;
    case 'tempo':
    case 'recommend': {
      const panel = target.closest('.training-tempo');
      const inputs = [...panel.querySelectorAll('input')];
      if (target.dataset.trainingAction === 'recommend') {
        inputs.forEach((input, i) => { input.value = exerciseGuides[id].tempo[i]; });
        break;
      }
      const values = inputs.map(input => input.valueAsNumber);
      const status = panel.querySelector('[role="status"]');
      if (!validTempo(values)) {
        status.textContent = '動作と戻しは0.5〜30秒、保持は0秒または0.5〜30秒で入力してください。';
      } else if (saveTrainingTempo(id, values)) {
        panel.querySelector('output').textContent = values.join(' / ');
        status.textContent = 'テンポを保存しました。';
      } else status.textContent = 'テンポを保存できませんでした。';
      break;
    }
  }
});
window.trainingGuides = {
  selection, workout, open, start, validTempo,
  has: id => Object.hasOwn(exerciseGuides, id),
  actions: id => button('音声ガイド開始', 'start', id) + button('詳細・フォーム', 'form', id),
  stop: () => { if (guide.running()) guide.stop('停止'); },
};
installFormZoom();
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
