// ======== API Key Management ========
function getApiKey() { return localStorage.getItem('gemini_api_key') || ''; }
function saveApiKey() {
  const key = document.getElementById('apiKeyInput').value.trim();
  if (!key) return;
  localStorage.setItem('gemini_api_key', key);
  closeModal();
}
function openModal() {
  document.getElementById('apiKeyModal').style.display = 'flex';
  document.getElementById('apiKeyInput').value = getApiKey();
}
function closeModal() { document.getElementById('apiKeyModal').style.display = 'none'; }

// ======== History Management ========
function getHistory() { return JSON.parse(localStorage.getItem('analysis_history') || '[]'); }
function saveToHistory(data) {
  const history = getHistory();
  history.unshift({ id: Date.now(), title: data.title, date: new Date().toLocaleDateString('ja-JP'), url: data.url, report: data });
  if (history.length > 20) history.pop();
  localStorage.setItem('analysis_history', JSON.stringify(history));
  renderHistory();
}
function deleteHistory(id) {
  const history = getHistory().filter(h => h.id !== id);
  localStorage.setItem('analysis_history', JSON.stringify(history));
  renderHistory();
}
function renderHistory() {
  const history = getHistory();
  const section = document.getElementById('historySection');
  const list = document.getElementById('historyList');
  if (history.length === 0) { section.style.display = 'none'; return; }
  section.style.display = 'block';
  list.innerHTML = history.map(h => `
    <div class="history-item" onclick="loadFromHistory(${h.id})">
      <span class="history-title">${escHtml(h.title || h.url)}</span>
      <span class="history-date">${h.date}</span>
      <button class="history-delete" onclick="event.stopPropagation();deleteHistory(${h.id})" title="削除">✕</button>
    </div>
  `).join('');
}

function loadFromHistory(id) {
  const item = getHistory().find(h => h.id === id);
  if (!item) return;
  showScreen('report');
  renderReport(item.report);
}

// ======== Screen Management ========
function showScreen(name) {
  document.getElementById('heroScreen').style.display = name === 'hero' ? 'block' : 'none';
  document.getElementById('loadingScreen').style.display = name === 'loading' ? 'block' : 'none';
  document.getElementById('reportScreen').style.display = name === 'report' ? 'block' : 'none';
  window.scrollTo(0, 0);
}
function goHome() { showScreen('hero'); renderHistory(); }

// ======== Loading Steps ========
function setStep(n) {
  for (let i = 1; i <= 3; i++) {
    const el = document.getElementById('step' + i);
    el.className = 'step' + (i < n ? ' done' : i === n ? ' active' : '');
  }
}

// ======== YouTube Info ========
async function fetchVideoInfo(url) {
  const videoId = extractVideoId(url);
  if (!videoId) throw new Error('無効なYouTube URLです');
  const oembed = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
  if (!oembed.ok) throw new Error('動画情報を取得できませんでした');
  const data = await oembed.json();
  return { videoId, title: data.title, channel: data.author_name, url };
}

function extractVideoId(url) {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /^([a-zA-Z0-9_-]{11})$/
  ];
  for (const p of patterns) { const m = url.match(p); if (m) return m[1]; }
  return null;
}

// ======== Gemini API ========
async function analyzeWithGemini(videoInfo) {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('Gemini APIキーが設定されていません。右上の⚙️ボタンから設定してください。');

  const prompt = buildPrompt(videoInfo);
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7, maxOutputTokens: 8192, responseMimeType: 'application/json' }
    })
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Gemini APIエラー');
  }

  const result = await res.json();
  const text = result.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('AIからの応答が空です');
  return JSON.parse(text);
}

function buildPrompt(info) {
  return `あなたはトップYouTuberの顧問も務める「動画戦略コンサルタント」です。
以下のYouTube動画情報を分析し、「この動画と同じようなヒット動画を作るための設計図」をJSON形式で出力してください。

## 動画情報
- タイトル: ${info.title}
- チャンネル: ${info.channel}
- URL: ${info.url}

## 出力JSON構造
以下のJSON構造で出力してください。全ての値は日本語で記入してください。

{
  "title": "動画タイトル",
  "channel": "チャンネル名",
  "url": "動画URL",
  "info_source": "情報ソースの説明（例：⚠️ タイトル・チャンネル名のみ）",
  "summary": {
    "overview": "動画の概要（1行で）",
    "key_points": [
      {"title": "ポイントのタイトル", "description": "詳細説明"}
    ],
    "conclusion": "結論"
  },
  "strategy": {
    "target": {
      "age_job": "年代・職業",
      "attributes": "属性・背景",
      "pain_points": "潜在的な悩み/欲求"
    },
    "power_words": [
      {"word": "パワーワード", "type": "訴求タイプ", "effect": "効果", "color": "amber|blue|emerald|violet|rose"}
    ],
    "traffic": [
      {"label": "経路名", "stars": 4, "description": "説明"}
    ],
    "differentiation": ["差別化ポイント1", "差別化ポイント2"]
  },
  "structure": {
    "pattern": "構成パターン名",
    "pattern_description": "構成パターンの説明",
    "timeline": [
      {"time": "0:00-1:30", "title": "セクション名", "description": "内容", "percent": 7}
    ],
    "hook": {"method": "フック手法の説明", "retention": "離脱防止の工夫"},
    "tempo": {
      "density": "情報密度の評価",
      "speed": "進行スピードの評価",
      "balance": "バランスの評価"
    }
  },
  "template": {
    "name": "テンプレート名",
    "sections": [
      {"time": "0:00-1:30", "title": "導入部", "percent": 7, "method": "手法の説明", "effect": "効果の説明"}
    ],
    "transfers": [
      {"theme": "転用テーマ", "method": "転用方法の説明"}
    ]
  },
  "evaluation": {
    "strengths": [
      {"title": "強みのタイトル", "description": "説明"}
    ],
    "improvements": [
      {"title": "改善点のタイトル", "description": "説明"}
    ]
  }
}

注意事項:
- key_pointsは3〜5個
- power_wordsは3〜5個
- timelineは3〜6個
- template.sectionsは3〜5個
- transfersは3〜4個
- strengths, improvementsはそれぞれ3〜4個
- 提供された情報から読み取れない部分は、一般的なYouTubeの傾向に基づき論理的に推測してください
- 全ての値は日本語で記入してください`;
}

// ======== Main Analysis Flow ========
async function startAnalysis() {
  const url = document.getElementById('urlInput').value.trim();
  const errEl = document.getElementById('inputError');
  errEl.style.display = 'none';

  if (!url) { errEl.textContent = 'URLを入力してください'; errEl.style.display = 'block'; return; }
  if (!getApiKey()) { errEl.textContent = 'まずAPIキーを設定してください（右上の⚙️）'; errEl.style.display = 'block'; return; }

  showScreen('loading');
  try {
    setStep(1);
    const videoInfo = await fetchVideoInfo(url);

    setStep(2);
    const analysis = await analyzeWithGemini(videoInfo);

    setStep(3);
    await new Promise(r => setTimeout(r, 500));

    const reportData = { ...analysis, title: analysis.title || videoInfo.title, channel: analysis.channel || videoInfo.channel, url };
    saveToHistory(reportData);
    showScreen('report');
    renderReport(reportData);
  } catch (e) {
    showScreen('hero');
    errEl.textContent = e.message;
    errEl.style.display = 'block';
  }
}

// ======== Render Report ========
function escHtml(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

function stars(n, max = 5) {
  return Array.from({ length: max }, (_, i) => `<div class="star${i < n ? ' filled' : ''}"></div>`).join('');
}

const pwColors = { amber: 'background:rgba(251,191,36,0.15);color:#fbbf24;border:1px solid rgba(251,191,36,0.3)', blue: 'background:rgba(96,165,250,0.15);color:#60a5fa;border:1px solid rgba(96,165,250,0.3)', emerald: 'background:rgba(52,211,153,0.15);color:#34d399;border:1px solid rgba(52,211,153,0.3)', violet: 'background:rgba(167,139,250,0.15);color:#a78bfa;border:1px solid rgba(167,139,250,0.3)', rose: 'background:rgba(251,113,133,0.15);color:#fb7185;border:1px solid rgba(251,113,133,0.3)' };

function renderReport(d) {
  const el = document.getElementById('reportContent');
  el.innerHTML = `
    <!-- Hero -->
    <div class="report-hero">
      <div class="report-badge">📊 動画戦略分析レポート</div>
      <div class="report-title">${escHtml(d.title)}</div>
      <p class="report-subtitle">${escHtml(d.summary?.overview || '')}</p>
      <div class="report-channel">🎬 チャンネル：<strong>${escHtml(d.channel)}</strong></div>
    </div>
    <div class="meta-grid">
      <div class="meta-item"><div class="meta-label">情報ソース</div><div class="meta-value source">${escHtml(d.info_source || '⚠️ タイトルのみ')}</div></div>
      <div class="meta-item"><div class="meta-label">URL</div><div class="meta-value" style="font-size:12px;word-break:break-all;"><a href="${escHtml(d.url)}" target="_blank" style="color:var(--accent-indigo);text-decoration:none;">動画を見る ↗</a></div></div>
    </div>

    <!-- 1: Summary -->
    <section class="section">
      <div class="section-header"><div class="section-number">1</div><h2 class="section-title">動画の内容要約</h2></div>
      <div class="card">
        <div class="card-title">主要ポイント</div>
        <ol>${(d.summary?.key_points || []).map(p => `<li><strong>${escHtml(p.title)}</strong> — ${escHtml(p.description)}</li>`).join('')}</ol>
      </div>
      <div class="highlight-box"><p>💡 <strong>結論：</strong> ${escHtml(d.summary?.conclusion || '')}</p></div>
    </section>

    <!-- 2: Strategy -->
    <section class="section">
      <div class="section-header"><div class="section-number">2</div><h2 class="section-title">戦略・ペルソナ分析</h2></div>
      <div class="card">
        <div class="card-title">ターゲット層の詳細分析</div>
        <div class="table-wrapper"><table><thead><tr><th>分析軸</th><th>内容</th></tr></thead><tbody>
          <tr><td><strong>年代・職業</strong></td><td>${escHtml(d.strategy?.target?.age_job || '')}</td></tr>
          <tr><td><strong>属性・背景</strong></td><td>${escHtml(d.strategy?.target?.attributes || '')}</td></tr>
          <tr><td><strong>潜在的な悩み/欲求</strong></td><td>${escHtml(d.strategy?.target?.pain_points || '')}</td></tr>
        </tbody></table></div>
      </div>
      <div class="card">
        <div class="card-title">パワーワード抽出</div>
        <div style="margin-bottom:16px">${(d.strategy?.power_words || []).map(w => `<span class="pw" style="${pwColors[w.color] || pwColors.blue}">${escHtml(w.word)}</span>`).join('')}</div>
        <div class="table-wrapper"><table><thead><tr><th>ワード</th><th>訴求タイプ</th><th>効果</th></tr></thead><tbody>
          ${(d.strategy?.power_words || []).map(w => `<tr><td><span class="pw" style="${pwColors[w.color] || pwColors.blue}">${escHtml(w.word)}</span></td><td>${escHtml(w.type)}</td><td>${escHtml(w.effect)}</td></tr>`).join('')}
        </tbody></table></div>
      </div>
      <div class="card">
        <div class="card-title">流入経路の意図分析</div>
        ${(d.strategy?.traffic || []).map(t => `<div class="traffic-item"><span class="traffic-label">${escHtml(t.label)}</span><div class="star-bar">${stars(t.stars)}</div><span class="traffic-desc">${escHtml(t.description)}</span></div>`).join('')}
      </div>
      <div class="card">
        <div class="card-title">競争性・差別化</div>
        <ul>${(d.strategy?.differentiation || []).map(p => `<li>${escHtml(p)}</li>`).join('')}</ul>
      </div>
    </section>

    <!-- 3: Structure -->
    <section class="section">
      <div class="section-header"><div class="section-number">3</div><h2 class="section-title">動画構成の分析（編集者向け）</h2></div>
      <div class="card">
        <div class="card-title">構成パターン</div>
        <div class="highlight-box"><p><strong>${escHtml(d.structure?.pattern || '')}</strong></p><p style="margin-top:8px;font-size:14px;">${escHtml(d.structure?.pattern_description || '')}</p></div>
      </div>
      <div class="card">
        <div class="card-title">タイムライン構成</div>
        <div style="position:relative;padding-left:32px;">
          <div style="position:absolute;left:14px;top:8px;bottom:8px;width:2px;background:linear-gradient(to bottom,var(--accent-indigo),var(--accent-violet),var(--accent-rose));border-radius:2px;"></div>
          ${(d.structure?.timeline || []).map(t => `
            <div style="position:relative;padding:12px 0 24px 24px;">
              <div style="position:absolute;left:-24px;top:18px;width:10px;height:10px;border-radius:50%;background:var(--accent-indigo);border:2px solid var(--bg-primary);box-shadow:0 0 12px rgba(129,140,248,0.4);"></div>
              <div style="font-family:'Inter',monospace;font-size:13px;font-weight:600;color:var(--accent-indigo);margin-bottom:4px;">${escHtml(t.time)} <span style="color:var(--text-muted);font-weight:400;">≒${t.percent}%</span></div>
              <div style="font-size:14px;color:var(--text-secondary);"><strong>${escHtml(t.title)}</strong>${t.description ? ' — ' + escHtml(t.description) : ''}</div>
              <div style="margin-top:8px;height:6px;border-radius:3px;background:var(--gradient-subtle);overflow:hidden;"><div style="height:100%;border-radius:3px;background:var(--gradient-main);width:${t.percent}%;"></div></div>
            </div>`).join('')}
        </div>
      </div>
      <div class="card">
        <div class="card-title">冒頭のフック分析</div>
        <div class="table-wrapper"><table><thead><tr><th>分析項目</th><th>内容</th></tr></thead><tbody>
          <tr><td><strong>フックの手法</strong></td><td>${escHtml(d.structure?.hook?.method || '')}</td></tr>
          <tr><td><strong>離脱防止の工夫</strong></td><td>${escHtml(d.structure?.hook?.retention || '')}</td></tr>
        </tbody></table></div>
      </div>
      <div class="card">
        <div class="card-title">尺とテンポの分析</div>
        <div class="table-wrapper"><table><thead><tr><th>分析項目</th><th>評価</th></tr></thead><tbody>
          <tr><td><strong>情報密度</strong></td><td>${escHtml(d.structure?.tempo?.density || '')}</td></tr>
          <tr><td><strong>進行スピード</strong></td><td>${escHtml(d.structure?.tempo?.speed || '')}</td></tr>
          <tr><td><strong>各セクションのバランス</strong></td><td>${escHtml(d.structure?.tempo?.balance || '')}</td></tr>
        </tbody></table></div>
      </div>
    </section>

    <!-- 4: Template -->
    <section class="section">
      <div class="section-header"><div class="section-number">4</div><h2 class="section-title">再利用可能な台本テンプレート</h2></div>
      <div class="card" style="padding:0;overflow:hidden;"><div style="padding:20px 28px;background:var(--gradient-subtle);border-bottom:1px solid var(--border-accent);"><div class="card-title" style="margin:0;">${escHtml(d.template?.name || '台本テンプレート')}</div></div></div>
      <div class="template-block">
        ${(d.template?.sections || []).map(s => `
          <div class="template-section">
            <div class="template-time">${escHtml(s.time)}　${escHtml(s.title)} <span style="font-size:11px;color:var(--text-muted);font-weight:500;">≒${s.percent}%</span></div>
            <div class="template-label method">🎯 手法</div><p class="template-text">${escHtml(s.method)}</p>
            <div class="template-label effect">✨ 効果</div><p class="template-text">${escHtml(s.effect)}</p>
          </div>`).join('')}
      </div>
      <div class="card">
        <div class="card-title">別テーマへの転用例</div>
        <div class="table-wrapper"><table><thead><tr><th>#</th><th>転用テーマ</th><th>転用方法</th></tr></thead><tbody>
          ${(d.template?.transfers || []).map((t, i) => `<tr><td><span class="transfer-num">${i + 1}</span></td><td><strong>${escHtml(t.theme)}</strong></td><td>${escHtml(t.method)}</td></tr>`).join('')}
        </tbody></table></div>
      </div>
    </section>

    <!-- 5: Evaluation -->
    <section class="section">
      <div class="section-header"><div class="section-number">5</div><h2 class="section-title">総合評価 & 制作者への提言</h2></div>
      <h3 style="font-size:16px;font-weight:600;color:var(--accent-emerald);margin-bottom:16px;">✅ この動画の強み</h3>
      <div class="eval-grid" style="margin-bottom:32px;">
        ${(d.evaluation?.strengths || []).map(s => `<div class="eval-card strength"><div class="eval-card-title">${escHtml(s.title)}</div><p>${escHtml(s.description)}</p></div>`).join('')}
      </div>
      <h3 style="font-size:16px;font-weight:600;color:var(--accent-amber);margin-bottom:16px;">⚠️ 改善余地</h3>
      <div class="eval-grid">
        ${(d.evaluation?.improvements || []).map(s => `<div class="eval-card improve"><div class="eval-card-title">${escHtml(s.title)}</div><p>${escHtml(s.description)}</p></div>`).join('')}
      </div>
    </section>

    <footer class="footer">
      <p>分析日: ${new Date().toLocaleDateString('ja-JP')}</p>
      <p>分析対象: <a href="${escHtml(d.url)}" target="_blank">${escHtml(d.url)}</a></p>
      <p>分析者: 動画戦略コンサルタントAI (Gemini)</p>
    </footer>
  `;

  // Scroll animation
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); });
  }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
  el.querySelectorAll('.section').forEach(s => observer.observe(s));
}

// ======== Init ========
document.addEventListener('DOMContentLoaded', () => {
  renderHistory();
  document.getElementById('urlInput').addEventListener('keydown', e => { if (e.key === 'Enter') startAnalysis(); });
});
