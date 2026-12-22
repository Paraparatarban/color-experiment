// =============================================
// 実験2の実験用サイトの動き（全員同時に行う形・灰色だけを1本読む）
//   ① 参加者番号を入れる
//   ② 練習用の文章 → 灰色で文章Cを1本 の順に進む（全員同じ。休憩と2つ目はない）
//   ③ 「読み始める」から「読み終わった」までの時間を測り、フォームに自動で入れる
//   比べる相手は実験1のダーク（実験1のデータを使う）
//
// 実験1からの変更点
//   ・進み具合をこのパソコンのブラウザに保存する（localStorage）。タブやブラウザを
//     閉じても、同じ番号を入れると続きから始まる。最初からやり直すことはできない
//   ・「最初からやり直す」ボタンをなくした（間違えて押す人がいたため）。
//     記録を消すのは実験者だけ（URLの最後に ?jikkensha を付けて開く）
//   ・このパソコンで別の番号が途中まで進んでいたら、番号の打ち間違いとして止める
//   ・同じ番号を2つのタブで開いたら、古いタブを止める
//   ・読み始めてから2分たたずに「読み終わった」を押したら、確認を出す
//   ・フォームに「確認コード」を自動で入れる。分析のときに、フォームの配色・文章・
//     タイミング・読了時間が書きかえられていないかを確かめるため
// =============================================

// Googleフォームの設定（フォーム作成_実験2_灰色のみ.gs を実行したときのログの値）
const FORM = {
  url: 'https://docs.google.com/forms/d/e/1FAIpQLSdr15RidX5wfkcBxa81ZxSu6BlETaCatdIo1qatQfZbJsxfrA/viewform',
  entry: { number: 'entry.1332483681', timing: 'entry.883825962', theme: 'entry.634984885', text: 'entry.1075967339', time: 'entry.1409998406', code: 'entry.707490866' },
};

const TIMINGS = ['読む前', '読んだ後'];

// 画面とフォームに出す名前（フォームの選択肢と同じ文字にする）
const THEME_NAMES = { gray: '灰色', neutral: '練習用' };
const TEXT_NAMES = { practice: '練習用の文章', C: '文章C' };

// 本番で読む配色と文章（全員同じ）
const MAIN = { theme: 'gray', text: 'C' };

// 本番の設定が正しいかを、ページを開いたときに確かめる
function checkOrders() {
  const problems = [];
  if (MAIN.theme !== 'gray') problems.push('本番の配色が灰色でない');
  if (!TEXTS[MAIN.text] || MAIN.text === 'practice') problems.push('本番の文章が不明');
  return problems;
}

// 進み方（step）：0 = 練習、1 = 灰色で読む本番
const STEPS = [
  {
    title: '練習用の文章',
    endTitle: '練習はおしまいです',
    guide: ['操作はこれだけです。',
            '下の「フォームを開く」を押して、基本情報と読む前の目の状態に答えてください。送信したらそのタブを閉じて（Ctrl＋W）、この画面に戻ってください。'],
    next: '本番の文章へ進む',
  },
  {
    title: '本番の文章',
    endTitle: '本番はおしまいです',
    guide: ['下の「フォームを開く」を押して、目の状態・配色の見やすさ・理解度問題に答えてください。配色・文章・読了時間は自動で入っています。',
            '送信したらタブを閉じて（Ctrl＋W）、手を挙げてください。これで実験は終わりです。お疲れさまでした。'],
    next: '',
  },
];

const EARLY_SEC = 120; // これより早く「読み終わった」を押したら確認する（秒）。分析の除外基準と同じ

// ---------------------------------------------
// 記録（このパソコンのブラウザに保存する）
//   state = {
//     participant: 番号,
//     step: 0（練習）| 1（本番）,
//     phase: 'before'（読み始める前）| 'reading'（読んでいる途中）| 'end'（読み終わった後）,
//     restarts: [練習, 本番] それぞれ読み直しになった回数,
//     done: { 0: {seconds}, 1: {theme, text, seconds, early} }（読み終わった記録）
//   }
// ---------------------------------------------
// 2つの配色で読む形だったときの記録（exp2-）とまざらないように、名前を変えてある
const KEY_ACTIVE = 'exp2g-active';
const keyOf = function (n) { return 'exp2g-p' + n; };
let state = null;
let storageOK = true;
let startTime = 0;     // 読み始めた時刻（performance.now()）

function store(key, value) {
  try { localStorage.setItem(key, value); } catch (e) { storageOK = false; }
}
function read(key) {
  try { return localStorage.getItem(key); } catch (e) { storageOK = false; return null; }
}
function save() {
  if (!state) return;
  state.rev = (state.rev || 0) + 1;
  store(keyOf(state.participant), JSON.stringify(state));
  store(KEY_ACTIVE, String(state.participant));
}
function loadState(n) {
  try {
    const s = JSON.parse(read(keyOf(n)) || 'null');
    if (s && s.participant === n && s.step >= 0 && s.step <= 1 && s.phase !== 'rest') return s;
  } catch (e) {}
  return null;
}
function newState(n) {
  return { participant: n, step: 0, phase: 'before', restarts: [0, 0], done: {}, rev: 0 };
}

// 同じ番号を別のタブでも開いて先に進めた場合、このタブの記録は古い。
// 古いタブのボタンで新しい記録を上書きすると、読んだ文章をもう一度読むことになるので止める
function isStale() {
  if (!state) return false;
  let saved = null;
  try { saved = JSON.parse(read(keyOf(state.participant)) || 'null'); } catch (e) {}
  if (saved && (saved.rev || 0) !== (state.rev || 0)) { showStale(); return true; }
  return false;
}
function showStale() {
  state = null;
  document.body.className = 'theme-neutral';
  showScreen('stale');
}
window.addEventListener('storage', function (e) {
  if (state && e.key === keyOf(state.participant)) showStale();
});

// 今の step で読む配色と文章
function conditionOf(step) {
  if (step === 0) return { theme: 'neutral', text: 'practice' };
  return MAIN;
}

// 本番を始める前の確認：もう読み終わった記録があるのに、また読む画面に戻っていないか
function checkBeforeStep(step) {
  if (step !== 1) return '';
  const rec = state.done[1];
  if (rec && state.phase !== 'end') return '本番を読み終わった記録があるのに、読む前の画面に戻っている';
  if (rec) {
    const plan = conditionOf(1);
    if (rec.theme !== plan.theme || rec.text !== plan.text) return '本番の記録が設定と違う';
  }
  return '';
}

// 確認コード：番号-タイミング-配色-文章-秒-読み直し-早押し-チェック
//   分析のときに同じ計算をして、フォームの他の欄と合っているかを確かめる
function checksum(s) {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1679616; // 36^4
  return h.toString(36).toUpperCase().padStart(4, '0');
}
function makeCode(step, c, seconds, restarts, early) {
  const body = [state.participant, step, c ? c.theme[0].toUpperCase() : 'N', c ? c.text : 'P',
    c ? seconds.toFixed(1) : '0', 'R' + restarts, early ? 'E1' : 'E0'].join('-');
  return body + '-' + checksum('exp2|' + body);
}

// フォームのURLに、番号などを自動で入れたものを作る
function formUrl(timing, step, c, seconds, restarts, early) {
  if (!FORM.url) return '';
  const q = ['usp=pp_url'];
  const add = function (key, value) { if (FORM.entry[key]) q.push(FORM.entry[key] + '=' + encodeURIComponent(value)); };
  add('number', state.participant);
  add('timing', timing);
  if (c) {
    add('theme', THEME_NAMES[c.theme]);
    add('text', TEXT_NAMES[c.text]);
    add('time', seconds.toFixed(1));
  }
  if (step !== null) add('code', makeCode(step, c, seconds, restarts, early));
  return FORM.url + '?' + q.join('&');
}
function setFormLink(a, url) {
  if (url) { a.href = url; a.classList.remove('disabled'); a.textContent = 'フォームを開く'; }
  else { a.removeAttribute('href'); a.classList.add('disabled'); a.textContent = 'フォームが未設定です（実験者用）'; }
}

// ---------------------------------------------
// 画面
// ---------------------------------------------
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(function (screen) {
    screen.hidden = (screen.id !== id);
  });
  window.scrollTo(0, 0);
}
function trouble(detail) {
  document.body.className = 'theme-neutral';
  document.getElementById('trouble-detail').textContent = '（実験者用のメモ：' + detail + '）';
  showScreen('trouble');
}

function renderArticle(text) {
  const article = document.getElementById('article');
  article.innerHTML = '';
  const title = document.createElement('h2');
  title.textContent = text.title;
  article.appendChild(title);
  text.sections.forEach(function (section) {
    if (section.heading) {
      const h3 = document.createElement('h3');
      h3.textContent = section.heading;
      article.appendChild(h3);
    }
    section.paragraphs.forEach(function (paragraph) {
      const p = document.createElement('p');
      p.textContent = paragraph;
      article.appendChild(p);
    });
  });
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds - minutes * 60).toFixed(1);
  return minutes + '分' + rest + '秒';
}

// 今の記録に合わせて画面を出す（番号を入れたときと、開き直したときに使う）
function showCurrent() {
  const problem = checkBeforeStep(state.step);
  if (problem) { trouble(problem); return; }
  if (state.phase === 'end') { showEnd(); return; }
  if (state.phase === 'reading') {
    // 読んでいる途中で閉じた：時間は測れていないので、同じ文章を最初から読み直す
    state.restarts[state.step] += 1;
    state.phase = 'before';
    save();
    showStart(true);
    return;
  }
  showStart(false);
}

// 読み始める前の画面（ここで配色が変わる）
function showStart(again) {
  const c = conditionOf(state.step);
  renderArticle(TEXTS[c.text]);
  document.getElementById('start-title').textContent = STEPS[state.step].title;
  document.getElementById('start-again').hidden = !again;
  document.getElementById('early').hidden = true;
  document.body.className = 'theme-' + c.theme;
  showScreen('start');
}

// 読み終わった後の画面
function showEnd() {
  const step = state.step;
  const s = STEPS[step];
  const c = conditionOf(step);
  const rec = state.done[step] || { seconds: 0, early: false };

  document.getElementById('end-title').textContent = s.endTitle;
  document.getElementById('end-record').hidden = (step === 0);
  document.getElementById('result-theme').textContent = THEME_NAMES[c.theme];
  document.getElementById('result-text').textContent = TEXT_NAMES[c.text];
  document.getElementById('result-time').textContent = formatTime(rec.seconds);

  const guide = document.getElementById('end-guide');
  guide.innerHTML = '';
  s.guide.forEach(function (line) {
    const p = document.createElement('p');
    p.textContent = line;
    guide.appendChild(p);
  });
  setFormLink(document.getElementById('form-link'),
    formUrl(TIMINGS[step], step, step > 0 ? c : null, rec.seconds, state.restarts[step], rec.early));

  document.getElementById('next-box').hidden = (s.next === '');
  document.getElementById('next-check').checked = false;
  document.getElementById('next-button').textContent = s.next;
  document.getElementById('next-button').disabled = true;

  document.body.className = 'theme-neutral';
  showScreen('end');
}

// ---------------------------------------------
// ① 参加者番号
// ---------------------------------------------
let pending = 0;
document.getElementById('number-button').addEventListener('click', function () {
  const raw = document.getElementById('number-input').value.trim();
  const n = /^[0-9]{1,2}$/.test(raw) ? parseInt(raw, 10) : 0;
  if (!(n >= 1 && n <= 99)) {
    document.getElementById('number-error').hidden = false;
    return;
  }
  document.getElementById('number-error').hidden = true;

  // このパソコンで別の番号が途中まで進んでいたら止める（99番はお試し用なので止めない）
  const active = parseInt(read(KEY_ACTIVE) || '0', 10);
  if (active && active !== 99 && active !== n && loadState(active)) {
    document.getElementById('other-number').textContent = active;
    document.getElementById('other-new').textContent = n;
    showScreen('other');
    return;
  }

  pending = n;
  document.getElementById('confirm-number').textContent = n;
  const saved = loadState(n);
  const resumeBox = document.getElementById('confirm-resume');
  if (saved && !(saved.step === 0 && saved.phase === 'before')) {
    resumeBox.textContent = 'この番号は途中まで進んでいます。「始める」を押すと続きから始まります（' +
      STEPS[saved.step].title + (saved.phase === 'end' ? 'を読み終わったところ' : '') + '）。';
    resumeBox.hidden = false;
  } else {
    resumeBox.hidden = true;
  }
  showScreen('confirm');
});
document.getElementById('number-input').addEventListener('keydown', function (e) {
  if (e.key === 'Enter') document.getElementById('number-button').click();
});
document.getElementById('other-button').addEventListener('click', function () {
  document.getElementById('number-input').value = '';
  showScreen('number');
});

// ② 番号の確認
document.getElementById('confirm-button').addEventListener('click', function () {
  state = loadState(pending) || newState(pending);
  save();
  if (!storageOK) { trouble('このブラウザでは記録を保存できない（localStorage が使えない）'); return; }
  showCurrent();
});
document.getElementById('renumber-button').addEventListener('click', function () {
  showScreen('number');
});

// ③ 「読み始める」：時間を測り始める
document.getElementById('start-button').addEventListener('click', function () {
  if (isStale()) return;
  if (state.phase !== 'before') return;
  state.phase = 'reading';
  save();
  showScreen('read');
  startTime = performance.now();
});

// ④ 「読み終わった」
function finishReading() {
  if (isStale()) return;
  if (state.phase !== 'reading') return; // 2回押されても1回目だけ使う
  const seconds = (performance.now() - startTime) / 1000;
  const c = conditionOf(state.step);
  const early = !document.getElementById('early').hidden;
  if (state.step > 0) state.done[state.step] = { theme: c.theme, text: c.text, seconds: seconds, early: early };
  else state.done[0] = { seconds: seconds, early: false };
  state.phase = 'end';
  save();
  showEnd();
}
document.getElementById('finish-button').addEventListener('click', function () {
  if (isStale()) return;
  if (state.phase !== 'reading') return;
  const seconds = (performance.now() - startTime) / 1000;
  if (state.step > 0 && seconds < EARLY_SEC) {
    document.getElementById('early-time').textContent = formatTime(seconds).replace(/\.\d秒$/, '秒');
    document.getElementById('early').hidden = false;
    document.getElementById('finish-button').hidden = true;
    return;
  }
  finishReading();
});
document.getElementById('early-back').addEventListener('click', function () {
  document.getElementById('early').hidden = true;
  document.getElementById('finish-button').hidden = false;
});
document.getElementById('early-ok').addEventListener('click', function () {
  document.getElementById('finish-button').hidden = false;
  finishReading();
});

// ⑤ 次へ進む前のチェック
document.getElementById('next-check').addEventListener('change', function () {
  document.getElementById('next-button').disabled = !this.checked;
});
document.getElementById('next-button').addEventListener('click', function () {
  if (isStale()) return;
  if (state.phase !== 'end') return;
  if (state.step === 0) {
    state.step = 1;
    state.phase = 'before';
    save();
    showCurrent();
  }
});

// 読んでいる途中にページを閉じたり再読み込みしたりしようとしたら確認する
window.addEventListener('beforeunload', function (event) {
  if (state && state.phase === 'reading') {
    event.preventDefault();
    event.returnValue = '';
  }
});

// ---------------------------------------------
// 開いたときの処理
// ---------------------------------------------
(function init() {
  const problems = checkOrders();
  if (problems.length) { trouble('本番の設定の誤り：' + problems.join('、')); return; }

  // 実験者用：URLの最後に ?jikkensha を付けて開くと、記録の確認と消去ができる
  if (/[?&]jikkensha\b/.test(location.search)) {
    const lines = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.indexOf('exp2g-') === 0) lines.push(k + ' = ' + localStorage.getItem(k));
      }
    } catch (e) { lines.push('（記録を読めない）'); }
    document.getElementById('admin-state').textContent = lines.length ? lines.join('\n') : '（記録なし）';
    let armed = false;
    document.getElementById('admin-clear').addEventListener('click', function () {
      if (!armed) { armed = true; this.textContent = 'もう一度押すと消します'; return; }
      try {
        Object.keys(localStorage).filter(function (k) { return k.indexOf('exp2g-') === 0; })
          .forEach(function (k) { localStorage.removeItem(k); });
      } catch (e) {}
      this.textContent = '消しました';
      document.getElementById('admin-state').textContent = '（記録なし）';
    });
    showScreen('admin');
    return;
  }

})();
