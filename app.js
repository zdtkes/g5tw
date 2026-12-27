/* =========================================================
   115上 翰林國小五年級國語 段考自主練習平台
   Vanilla JS App — iPad Touch-First + localStorage Progress
   ========================================================= */
(function () {
  "use strict";

  const STORAGE_KEY = "hanlin_g5s1_l7_12_progress_v1";
  const DAILY_GOAL = 20;
  const MARKERS = ["①", "②", "③", "④", "⑤"];

  const bank = window.QUIZ_BANK || { meta: {}, lessons: [], questions: [] };
  const lessons = bank.lessons || [];
  const questions = bank.questions || [];
  const lessonMap = {};
  lessons.forEach(l => { lessonMap[l.id] = l; });
  const questionMap = {};
  questions.forEach(q => { questionMap[q.id] = q; });

  function defaultState() {
    return {
      version: 1,
      stars: 0,
      streak: 0,
      lastPracticeDate: "",
      todayDate: todayStr(),
      todayCount: 0,
      fontClass: "font-md",
      soundOn: true,
      attempts: 0,
      correctAttempts: 0,
      questionStats: {}, // qId -> { attempts, correct, lastWrongOpt, inWrongBook, lastTs }
      history: []        // [{ ts, mode, total, correct, score, durationSec }]
    };
  }

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const merged = Object.assign(defaultState(), parsed);
      if (merged.todayDate !== todayStr()) {
        merged.todayDate = todayStr();
        merged.todayCount = 0;
      }
      return merged;
    } catch (e) {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) { /* ignore quota */ }
  }

  let state = loadState();
  let currentView = "home";
  let setupFilter = { lesson: "ALL", source: "ALL", qtype: "ALL", count: 15, mode: "smart" };
  let quiz = null; // active quiz session
  let timerHandle = null;

  // ---------- Sound FX (Web Audio API, no files needed) ----------
  let audioCtx = null;
  function playTone(ok) {
    if (!state.soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.type = ok ? "sine" : "triangle";
      osc.frequency.setValueAtTime(ok ? 587.33 : 260, audioCtx.currentTime);
      if (ok) osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.09);
      else osc.frequency.setValueAtTime(210, audioCtx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.28);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.3);
    } catch (e) { /* silent fallback */ }
  }

  // ---------- Helpers ----------
  function $(id) { return document.getElementById(id); }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatDuration(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function getWrongBookIds() {
    return Object.keys(state.questionStats).filter(id => {
      return state.questionStats[id].inWrongBook && questionMap[id];
    });
  }

  function getLessonStats(lessonId) {
    const list = questions.filter(q => q.lessonId === lessonId);
    let answered = 0;
    let attempts = 0;
    let correct = 0;
    list.forEach(q => {
      const st = state.questionStats[q.id];
      if (st && st.attempts > 0) {
        answered++;
        attempts += st.attempts;
        correct += st.correct;
      }
    });
    const coverage = list.length ? Math.round((answered / list.length) * 100) : 0;
    const accuracy = attempts ? Math.round((correct / attempts) * 100) : 0;
    let status = "new";
    if (coverage >= 60 && accuracy >= 80 && list.length > 0) status = "done";
    else if (answered > 0) status = "ing";
    return { total: list.length, answered, attempts, correct, coverage, accuracy, status };
  }

  function touchDailyProgress() {
    const today = todayStr();
    if (state.todayDate !== today) {
      state.todayDate = today;
      state.todayCount = 0;
    }
    state.todayCount++;
    if (state.lastPracticeDate !== today) {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      const yStr = y.getFullYear() + "-" + String(y.getMonth() + 1).padStart(2, "0") + "-" + String(y.getDate()).padStart(2, "0");
      state.streak = (state.lastPracticeDate === yStr) ? (state.streak + 1) : 1;
      state.lastPracticeDate = today;
    }
  }

  function switchView(name) {
    currentView = name;
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    const target = $("view-" + name);
    if (target) target.classList.add("active");
    document.querySelectorAll(".nav-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.view === name);
    });
    updateHeader();
    if (name === "home") renderHome();
    if (name === "practice") {
      if (!quiz) {
        $("practiceSetup").style.display = "block";
        $("quizRunner").style.display = "none";
        $("quizSummary").style.display = "none";
        updateSetupMatchCount();
      }
    }
    if (name === "progress") renderProgress();
    if (name === "wrong") renderWrongBook();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateHeader() {
    $("headerStreak").textContent = "🔥 連續 " + state.streak + " 天";
    $("headerStars").textContent = "⭐ " + state.stars + " 顆星";
    const wrongCount = getWrongBookIds().length;
    const badge = $("navWrongBadge");
    if (wrongCount > 0) {
      badge.style.display = "inline-flex";
      badge.textContent = wrongCount > 99 ? "99+" : String(wrongCount);
    } else {
      badge.style.display = "none";
    }
    $("soundToggleBtn").textContent = state.soundOn ? "🔔 音效：開" : "🔕 音效：關";
  }

  function applyFont(cls) {
    state.fontClass = cls;
    document.body.className = cls;
    document.querySelectorAll(".font-toggle button").forEach(b => {
      b.classList.toggle("active", b.dataset.font === cls);
    });
    saveState();
  }

  // ---------- HOME ----------
  function renderHome() {
    if (bank.meta.title) $("appTitle").textContent = bank.meta.title;
    if (bank.meta.subtitle) $("appSubtitle").textContent = bank.meta.subtitle;

    const doneToday = Math.min(state.todayCount, DAILY_GOAL);
    const pct = Math.min(1, state.todayCount / DAILY_GOAL);
    const circ = 251.3;
    $("dailyRing").style.strokeDashoffset = String(circ * (1 - pct));
    $("dailyCountText").textContent = state.todayCount + "/" + DAILY_GOAL;
    $("dailyMsg").textContent = state.todayCount >= DAILY_GOAL
      ? "太棒了！今天的練習目標已經達成了！🎉"
      : "再做 " + (DAILY_GOAL - doneToday) + " 題就能完成今天的自主目標！";

    const wrongCount = getWrongBookIds().length;
    $("quickWrongBtn").textContent = wrongCount > 0 ? "📕 錯題重練 (" + wrongCount + ")" : "📕 錯題重練";

    $("totalBankInfo").textContent = "題庫共 " + questions.length + " 題・" + lessons.length + " 個單元";

    const grid = $("lessonGrid");
    grid.innerHTML = "";
    lessons.forEach(l => {
      const st = getLessonStats(l.id);
      if (st.total === 0) return;
      const statusText = st.status === "done" ? "已精熟" : (st.status === "ing" ? "練習中" : "未開始");
      const statusClass = st.status === "done" ? "status-done" : (st.status === "ing" ? "status-ing" : "status-new");
      const card = document.createElement("button");
      card.className = "lesson-card";
      card.style.setProperty("--accent", l.color || "#1F7A6F");
      card.innerHTML =
        '<div class="lesson-top">' +
          '<span class="lesson-tag">' + escapeHtml(l.unit) + '</span>' +
          '<span class="status-chip ' + statusClass + '">' + statusText + '</span>' +
        '</div>' +
        '<h3>' + escapeHtml(l.name) + '｜' + escapeHtml(l.title) + '</h3>' +
        '<div class="lesson-meta">' +
          '<span>已練 ' + st.answered + ' / ' + st.total + ' 題</span>' +
          '<span>正確率 ' + (st.attempts ? st.accuracy + "%" : "—") + '</span>' +
        '</div>' +
        '<div class="progress-track"><div class="progress-fill" style="width:' + st.coverage + '%;"></div></div>';
      card.addEventListener("click", () => {
        setupFilter.lesson = l.id;
        $("setupLessonSelect").value = l.id;
        startQuizFromSetup(l.name + "｜" + l.title);
      });
      grid.appendChild(card);
    });
  }

  // ---------- SETUP ----------
  function populateSelects() {
    const lessonOpts = ['<option value="ALL">全部範圍（第7～12課＋統整＋閱讀二）</option>'];
    lessons.forEach(l => {
      const cnt = questions.filter(q => q.lessonId === l.id).length;
      if (cnt > 0) {
        lessonOpts.push('<option value="' + escapeHtml(l.id) + '">' + escapeHtml(l.name) + '：' + escapeHtml(l.title) + '（' + cnt + '題）</option>');
      }
    });
    $("setupLessonSelect").innerHTML = lessonOpts.join("");
    $("wrongLessonFilter").innerHTML = lessonOpts.join("");
  }

  function getFilteredSetupQuestions() {
    return questions.filter(q => {
      if (setupFilter.lesson !== "ALL" && q.lessonId !== setupFilter.lesson) return false;
      if (setupFilter.source !== "ALL" && q.source !== setupFilter.source) return false;
      if (setupFilter.qtype !== "ALL" && (q.type || "choice") !== setupFilter.qtype) return false;
      return true;
    });
  }

  function updateSetupMatchCount() {
    const list = getFilteredSetupQuestions();
    const cCnt = list.filter(q => (q.type || "choice") === "choice").length;
    const fCnt = list.filter(q => q.type === "flashcard").length;
    $("setupMatchCount").textContent = "符合條件：" + list.length + " 題（選擇 " + cCnt + " ／ 閃卡 " + fCnt + "）";
    $("startCustomQuizBtn").disabled = list.length === 0;
  }

  function startQuizFromSetup(customLabel) {
    let pool = getFilteredSetupQuestions();
    if (pool.length === 0) {
      alert("目前篩選條件沒有題目，請更換條件再試一次！");
      return;
    }
    if (setupFilter.mode === "smart") {
      const unseen = pool.filter(q => !state.questionStats[q.id] || state.questionStats[q.id].attempts === 0);
      const wrong = pool.filter(q => state.questionStats[q.id] && state.questionStats[q.id].inWrongBook);
      const rest = pool.filter(q => state.questionStats[q.id] && state.questionStats[q.id].attempts > 0 && !state.questionStats[q.id].inWrongBook);
      pool = shuffle(unseen).concat(shuffle(wrong), shuffle(rest));
    } else if (setupFilter.mode === "random") {
      pool = shuffle(pool);
    }
    const maxN = Number(setupFilter.count) || 15;
    const selected = pool.slice(0, Math.min(maxN, pool.length));
    const label = customLabel || (setupFilter.lesson === "ALL" ? "綜合自主練習" : (lessonMap[setupFilter.lesson]?.name || "課次練習"));
    launchQuiz(selected, label, false);
  }

  function launchQuiz(list, modeLabel, isMockExam, timeLimitSec) {
    stopTimer();
    quiz = {
      list,
      modeLabel,
      isMockExam: !!isMockExam,
      index: 0,
      answered: false,
      correctCount: 0,
      wrongItems: [],
      startTs: Date.now(),
      remainingSec: timeLimitSec || 0,
      earnedStars: 0
    };
    switchView("practice");
    $("practiceSetup").style.display = "none";
    $("quizSummary").style.display = "none";
    $("quizRunner").style.display = "block";
    $("quizModeLabel").textContent = modeLabel;

    if (quiz.remainingSec > 0) {
      $("quizTimer").style.display = "inline-block";
      $("quizTimer").textContent = formatDuration(quiz.remainingSec);
      timerHandle = setInterval(() => {
        if (!quiz) return stopTimer();
        quiz.remainingSec--;
        $("quizTimer").textContent = formatDuration(Math.max(0, quiz.remainingSec));
        if (quiz.remainingSec <= 0) {
          stopTimer();
          finishQuiz();
        }
      }, 1000);
    } else {
      $("quizTimer").style.display = "none";
    }

    renderQuestion();
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function renderQuestion() {
    const q = quiz.list[quiz.index];
    const isFlash = q.type === "flashcard";
    quiz.answered = false;
    const l = lessonMap[q.lessonId];

    $("quizCounter").textContent = (quiz.index + 1) + " / " + quiz.list.length;
    $("quizProgressFill").style.width = Math.round((quiz.index / quiz.list.length) * 100) + "%";

    $("qLessonBadge").textContent = l ? l.name : q.lessonId;
    $("qSourceBadge").textContent = q.source || "題庫";
    $("qCatBadge").textContent = q.category || "綜合";
    $("qTypeBadge").style.display = isFlash ? "inline-flex" : "none";

    if (q.passage && q.passage.trim()) {
      $("qPassage").style.display = "block";
      $("qPassage").textContent = q.passage;
    } else {
      $("qPassage").style.display = "none";
    }

    $("qStem").textContent = q.stem;

    const optContainer = $("qOptions");
    const fcArea = $("qFlashcard");
    if (isFlash) {
      optContainer.style.display = "none";
      optContainer.innerHTML = "";
      fcArea.style.display = "grid";
      $("fcUserInput").value = "";
      $("fcRevealBtn").style.display = "inline-flex";
      $("fcAnswerBox").style.display = "none";
      $("fcAnswerText").textContent = q.answerText || "";
      $("fcExplanation").textContent = q.explanation || "";
      $("fcWrongBtn").disabled = false;
      $("fcCorrectBtn").disabled = false;
      $("quizHint").textContent = "先思考或試寫答案，再按「顯示參考答案」自我評分";
    } else {
      fcArea.style.display = "none";
      optContainer.style.display = "grid";
      optContainer.innerHTML = "";
      q.options.forEach((optText, idx) => {
        const btn = document.createElement("button");
        btn.className = "option-btn";
        btn.innerHTML =
          '<span class="option-marker">' + (MARKERS[idx] || (idx + 1)) + '</span>' +
          '<span>' + escapeHtml(optText) + '</span>';
        btn.addEventListener("click", () => handleAnswer(idx));
        optContainer.appendChild(btn);
      });
      $("quizHint").textContent = "請點選一個最合適的答案";
    }

    $("qFeedback").style.display = "none";
    $("nextQuestionBtn").style.display = "none";
    $("skipQuestionBtn").style.display = quiz.isMockExam ? "inline-flex" : "none";
  }

  function handleFlashcardRate(isCorrect) {
    if (!quiz || quiz.answered) return;
    quiz.answered = true;
    const q = quiz.list[quiz.index];

    $("fcWrongBtn").disabled = true;
    $("fcCorrectBtn").disabled = true;

    const st = state.questionStats[q.id] || { attempts: 0, correct: 0, lastWrongOpt: null, inWrongBook: false, lastTs: 0 };
    st.attempts++;
    st.lastTs = Date.now();
    state.attempts++;
    if (isCorrect) {
      st.correct++;
      state.correctAttempts++;
      quiz.correctCount++;
      st.inWrongBook = false;
      state.stars += 1;
      quiz.earnedStars += 1;
    } else {
      st.lastWrongOpt = -1;
      st.inWrongBook = true;
      quiz.wrongItems.push({ q, selectedIdx: -1 });
    }
    state.questionStats[q.id] = st;
    touchDailyProgress();
    saveState();
    updateHeader();
    playTone(isCorrect);

    const fb = $("qFeedback");
    fb.className = "feedback-box " + (isCorrect ? "ok" : "ng");
    fb.innerHTML = isCorrect
      ? '<h4>🎉 太棒了！已標記為熟悉 (+1 顆星)</h4>'
      : '<h4>💪 已加入「錯題本」，考前記得再複習一次！</h4>';
    fb.style.display = "block";

    $("skipQuestionBtn").style.display = "none";
    const nextBtn = $("nextQuestionBtn");
    nextBtn.style.display = "inline-flex";
    nextBtn.textContent = (quiz.index + 1 >= quiz.list.length) ? "查看成績 🎉" : "下一題 →";
    $("quizHint").textContent = isCorrect ? "+1 顆星星 ✨" : "已加入錯題本 📕";
  }

  function handleAnswer(selectedIdx) {
    if (!quiz || quiz.answered) return;
    quiz.answered = true;
    const q = quiz.list[quiz.index];
    const isCorrect = selectedIdx === q.answer;

    const buttons = $("qOptions").querySelectorAll(".option-btn");
    buttons.forEach((b, idx) => {
      b.disabled = true;
      if (idx === q.answer) b.classList.add("correct");
      else if (idx === selectedIdx && !isCorrect) b.classList.add("wrong");
      else b.classList.add("dimmed");
    });

    // Update persistent stats
    const st = state.questionStats[q.id] || { attempts: 0, correct: 0, lastWrongOpt: null, inWrongBook: false, lastTs: 0 };
    st.attempts++;
    st.lastTs = Date.now();
    state.attempts++;
    if (isCorrect) {
      st.correct++;
      state.correctAttempts++;
      quiz.correctCount++;
      st.inWrongBook = false;
      state.stars += 1;
      quiz.earnedStars += 1;
    } else {
      st.lastWrongOpt = selectedIdx;
      st.inWrongBook = true;
      quiz.wrongItems.push({ q, selectedIdx });
    }
    state.questionStats[q.id] = st;
    touchDailyProgress();
    saveState();
    updateHeader();
    playTone(isCorrect);

    const fb = $("qFeedback");
    fb.className = "feedback-box " + (isCorrect ? "ok" : "ng");
    if (q.type === "open") {
      fb.innerHTML =
        '<h4>' + (isCorrect ? "🎉 已記錄為熟練！" : "💪 已加入錯題本，考前記得再練習一次！") + '</h4>';
    } else {
      const ansLabel = (MARKERS[q.answer] || "") + " " + q.options[q.answer];
      fb.innerHTML =
        '<h4>' + (isCorrect ? "🎉 答對了！太棒了！" : "💪 再加油！正確答案是：" + escapeHtml(ansLabel)) + '</h4>' +
        (q.explanation ? '<p>' + escapeHtml(q.explanation) + '</p>' : '<p>這題已經' + (isCorrect ? '記錄為熟練！' : '自動加入「錯題本」，方便考前重練。') + '</p>');
    }
    fb.style.display = "block";

    $("skipQuestionBtn").style.display = "none";
    const nextBtn = $("nextQuestionBtn");
    nextBtn.style.display = "inline-flex";
    nextBtn.textContent = (quiz.index + 1 >= quiz.list.length) ? "查看成績 🎉" : "下一題 →";
    $("quizHint").textContent = isCorrect ? "+1 顆星星 ✨" : "已加入錯題本 📕";
  }

  function advanceQuestion() {
    if (!quiz) return;
    if (quiz.index + 1 >= quiz.list.length) {
      finishQuiz();
    } else {
      quiz.index++;
      renderQuestion();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function finishQuiz() {
    stopTimer();
    const total = quiz.list.length;
    const correct = quiz.correctCount;
    const score = total ? Math.round((correct / total) * 100) : 0;
    const durationSec = Math.max(1, Math.round((Date.now() - quiz.startTs) / 1000));

    let bonus = 0;
    if (score === 100) bonus = 5;
    else if (score >= 85) bonus = 3;
    else if (score >= 70) bonus = 1;
    state.stars += bonus;
    quiz.earnedStars += bonus;

    state.history.unshift({
      ts: new Date().toISOString(),
      mode: quiz.modeLabel,
      total,
      correct,
      score,
      durationSec
    });
    if (state.history.length > 50) state.history = state.history.slice(0, 50);
    saveState();
    updateHeader();

    $("quizRunner").style.display = "none";
    $("quizSummary").style.display = "block";
    $("summarySubtitle").textContent = quiz.modeLabel + "・練習完成！";
    $("summaryScore").textContent = score + " 分";
    $("summaryStars").textContent = score >= 90 ? "⭐⭐⭐" : (score >= 70 ? "⭐⭐" : "⭐");
    $("summaryMessage").textContent = score === 100
      ? "滿分大滿貫！你已經把這回合完全掌握了！"
      : (score >= 80 ? "表現非常優秀！把少數錯題再看一次就完美了！" : "很棒的練習！點擊下方「重練本次錯題」就能迅速進步！");
    $("sumCorrect").textContent = correct + " / " + total;
    $("sumTime").textContent = formatDuration(durationSec);
    $("sumNewStars").textContent = "+" + quiz.earnedStars;

    const retryBtn = $("retryWrongSessionBtn");
    const wrongQs = quiz.wrongItems.map(x => x.q);
    if (wrongQs.length > 0) {
      retryBtn.style.display = "inline-flex";
      retryBtn.textContent = "📕 重練本次錯題 (" + wrongQs.length + ")";
      retryBtn.onclick = () => launchQuiz(shuffle(wrongQs), "重練本次錯題", false);
    } else {
      retryBtn.style.display = "none";
    }

    const wList = $("summaryWrongList");
    wList.innerHTML = "";
    quiz.wrongItems.forEach(item => {
      const div = document.createElement("div");
      div.className = "wrong-item";
      const l = lessonMap[item.q.lessonId];
      const isFlash = item.q.type === "flashcard";
      const ansLine = isFlash
        ? '<span style="color:var(--success); font-weight:700;">參考答案：' + escapeHtml(item.q.answerText || "") + '</span>'
        : '<span style="color:var(--danger);">你的答案：' + escapeHtml((item.q.options && item.q.options[item.selectedIdx]) || "未作答") + '</span>' +
          '<span style="color:var(--success); font-weight:700;">正解：' + escapeHtml((item.q.options && item.q.options[item.q.answer]) || "") + '</span>';
      div.innerHTML =
        '<div class="wrong-item-head">' +
          '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
            '<span class="badge badge-lesson">' + escapeHtml(l ? l.name : item.q.lessonId) + '</span>' +
            (isFlash ? '<span class="badge badge-flash">閃卡</span>' : '') +
          '</div>' +
          '<span class="muted">' + escapeHtml(item.q.source) + '</span>' +
        '</div>' +
        '<div style="font-weight:700;">' + escapeHtml(item.q.stem) + '</div>' +
        '<div class="wrong-ans-line">' + ansLine + '</div>';
      wList.appendChild(div);
    });

    quiz = null;
  }

  // ---------- PROGRESS DASHBOARD ----------
  function renderProgress() {
    const answeredTotal = questions.filter(q => state.questionStats[q.id] && state.questionStats[q.id].attempts > 0).length;
    const coverage = questions.length ? Math.round((answeredTotal / questions.length) * 100) : 0;
    const accuracy = state.attempts ? Math.round((state.correctAttempts / state.attempts) * 100) : 0;
    const activeLessons = lessons.filter(l => questions.some(q => q.lessonId === l.id));
    const masteredCount = activeLessons.filter(l => getLessonStats(l.id).status === "done").length;

    $("kpiCoverage").textContent = coverage + "%";
    $("kpiCoverageSub").textContent = "已練習 " + answeredTotal + " / " + questions.length + " 題";
    $("kpiAccuracy").textContent = accuracy + "%";
    $("kpiAccuracySub").textContent = "累計作答 " + state.attempts + " 次";
    $("kpiMastered").textContent = masteredCount + " / " + activeLessons.length;
    $("kpiWrong").textContent = String(getWrongBookIds().length);
    $("progressLastActive").textContent = state.lastPracticeDate ? ("最近練習：" + state.lastPracticeDate) : "尚無作答紀錄";

    // Lesson rows
    const lRows = $("lessonProgressRows");
    lRows.innerHTML = "";
    activeLessons.forEach(l => {
      const st = getLessonStats(l.id);
      const row = document.createElement("div");
      row.className = "progress-row";
      row.innerHTML =
        '<div><div class="row-title">' + escapeHtml(l.name) + '</div><div class="row-sub">' + escapeHtml(l.title) + '</div></div>' +
        '<div class="progress-track"><div class="progress-fill" style="width:' + st.coverage + '%; background:' + (l.color || "#1F7A6F") + ';"></div></div>' +
        '<div class="row-stat">' + st.answered + '/' + st.total + ' · ' + (st.attempts ? st.accuracy + '%' : '—') + '</div>';
      lRows.appendChild(row);
    });

    // Category rows
    const cats = {};
    questions.forEach(q => {
      const c = q.category || "綜合";
      if (!cats[c]) cats[c] = { total: 0, attempts: 0, correct: 0 };
      cats[c].total++;
      const st = state.questionStats[q.id];
      if (st) {
        cats[c].attempts += st.attempts;
        cats[c].correct += st.correct;
      }
    });
    const cRows = $("categoryProgressRows");
    cRows.innerHTML = "";
    Object.keys(cats).forEach(c => {
      const d = cats[c];
      const acc = d.attempts ? Math.round((d.correct / d.attempts) * 100) : 0;
      const barColor = acc >= 80 ? "#2A9364" : (acc >= 60 ? "#D9822B" : (d.attempts ? "#CF4B5C" : "#C9C2B6"));
      const row = document.createElement("div");
      row.className = "progress-row";
      row.innerHTML =
        '<div><div class="row-title">' + escapeHtml(c) + '</div><div class="row-sub">共 ' + d.total + ' 題</div></div>' +
        '<div class="progress-track"><div class="progress-fill" style="width:' + (d.attempts ? acc : 0) + '%; background:' + barColor + ';"></div></div>' +
        '<div class="row-stat">' + (d.attempts ? ('正確率 ' + acc + '%') : '尚未作答') + '</div>';
      cRows.appendChild(row);
    });

    // Source rows
    const sources = ["試題", "習作", "素養題"];
    const sRows = $("sourceProgressRows");
    sRows.innerHTML = "";
    sources.forEach(src => {
      const list = questions.filter(q => q.source === src);
      if (list.length === 0) return;
      let ans = 0, att = 0, cor = 0;
      list.forEach(q => {
        const st = state.questionStats[q.id];
        if (st && st.attempts > 0) { ans++; att += st.attempts; cor += st.correct; }
      });
      const cov = Math.round((ans / list.length) * 100);
      const acc = att ? Math.round((cor / att) * 100) : 0;
      const row = document.createElement("div");
      row.className = "progress-row";
      row.innerHTML =
        '<div><div class="row-title">' + escapeHtml(src) + '</div><div class="row-sub">已練 ' + ans + ' / ' + list.length + ' 題</div></div>' +
        '<div class="progress-track"><div class="progress-fill" style="width:' + cov + '%; background:#356EA5;"></div></div>' +
        '<div class="row-stat">' + cov + '% · ' + (att ? acc + '%' : '—') + '</div>';
      sRows.appendChild(row);
    });

    // History table
    const tbody = $("historyTableBody");
    if (state.history.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--ink-muted); padding:20px;">還沒有練習紀錄，快去首頁開始第一回合吧！</td></tr>';
    } else {
      tbody.innerHTML = state.history.slice(0, 15).map(h => {
        const dt = new Date(h.ts);
        const tsText = (dt.getMonth() + 1) + "/" + dt.getDate() + " " + String(dt.getHours()).padStart(2, "0") + ":" + String(dt.getMinutes()).padStart(2, "0");
        return '<tr>' +
          '<td>' + tsText + '</td>' +
          '<td>' + escapeHtml(h.mode) + '</td>' +
          '<td><strong>' + h.score + ' 分</strong></td>' +
          '<td>' + h.correct + ' / ' + h.total + '</td>' +
          '<td>' + formatDuration(h.durationSec) + '</td>' +
        '</tr>';
      }).join("");
    }
  }

  // ---------- WRONG BOOK ----------
  function renderWrongBook() {
    const filter = $("wrongLessonFilter").value || "ALL";
    const ids = getWrongBookIds().filter(id => filter === "ALL" || questionMap[id].lessonId === filter);
    $("wrongCountLabel").textContent = "共 " + ids.length + " 題待複習";
    $("startWrongBookQuizBtn").disabled = ids.length === 0;

    const container = $("wrongListContainer");
    if (ids.length === 0) {
      container.innerHTML = '<div class="card empty-state"><div class="empty-icon">🎊</div><h3>目前沒有待複習的錯題！</h3><p>保持下去，你已經非常厲害了！</p></div>';
      return;
    }

    container.innerHTML = "";
    ids.forEach(id => {
      const q = questionMap[id];
      const st = state.questionStats[id];
      const l = lessonMap[q.lessonId];
      const div = document.createElement("div");
      div.className = "wrong-item";
      const isFlash = q.type === "flashcard";
      const ansLine = isFlash
        ? '<span style="color:var(--success); font-weight:700;">參考答案：' + escapeHtml(q.answerText || "") + '</span>'
        : '<span style="color:var(--danger);">上次選：' + escapeHtml((q.options && q.options[st.lastWrongOpt]) || "—") + '</span>' +
          '<span style="color:var(--success); font-weight:700;">正確答案：' + escapeHtml((q.options && q.options[q.answer]) || "") + '</span>';
      div.innerHTML =
        '<div class="wrong-item-head">' +
          '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
            '<span class="badge badge-lesson">' + escapeHtml(l ? l.name : q.lessonId) + '</span>' +
            '<span class="badge badge-source">' + escapeHtml(q.source) + '</span>' +
            (isFlash ? '<span class="badge badge-flash">閃卡</span>' : '') +
          '</div>' +
          '<button class="btn btn-outline btn-sm" data-clear="' + escapeHtml(id) + '">✓ 已學會，移出</button>' +
        '</div>' +
        '<div style="font-weight:700; line-height:1.55;">' + escapeHtml(q.stem) + '</div>' +
        '<div class="wrong-ans-line">' + ansLine + '</div>';
      div.querySelector("[data-clear]").addEventListener("click", () => {
        state.questionStats[id].inWrongBook = false;
        saveState();
        updateHeader();
        renderWrongBook();
      });
      container.appendChild(div);
    });
  }

  // ---------- Event Wiring ----------
  function wireEvents() {
    $("brandHomeBtn").addEventListener("click", () => switchView("home"));
    document.querySelectorAll(".nav-btn").forEach(btn => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    $("goProgressFromHome").addEventListener("click", () => switchView("progress"));

    $("quickContinueBtn").addEventListener("click", () => {
      setupFilter.lesson = "ALL";
      setupFilter.source = "ALL";
      setupFilter.count = 15;
      setupFilter.mode = "smart";
      startQuizFromSetup("今日智慧複習");
    });

    $("quickMockBtn").addEventListener("click", () => {
      const choicePool = questions.filter(q => (q.type || "choice") === "choice");
      const pool = shuffle(choicePool).slice(0, Math.min(25, choicePool.length));
      if (pool.length === 0) return;
      launchQuiz(pool, "模擬段考（限時30分）", true, 30 * 60);
    });

    $("quickWrongBtn").addEventListener("click", () => {
      const ids = getWrongBookIds();
      if (ids.length === 0) {
        switchView("wrong");
        return;
      }
      launchQuiz(shuffle(ids.map(id => questionMap[id])), "錯題特訓", false);
    });

    $("setupLessonSelect").addEventListener("change", e => {
      setupFilter.lesson = e.target.value;
      updateSetupMatchCount();
    });

    function bindChips(containerId, key) {
      $(containerId).querySelectorAll(".choice-chip").forEach(chip => {
        chip.addEventListener("click", () => {
          $(containerId).querySelectorAll(".choice-chip").forEach(c => c.classList.remove("active"));
          chip.classList.add("active");
          setupFilter[key] = chip.dataset.value;
          updateSetupMatchCount();
        });
      });
    }
    bindChips("setupSourceChips", "source");
    bindChips("setupTypeChips", "qtype");
    bindChips("setupCountChips", "count");
    bindChips("setupModeChips", "mode");

    $("fcRevealBtn").addEventListener("click", () => {
      $("fcRevealBtn").style.display = "none";
      $("fcAnswerBox").style.display = "block";
    });
    $("fcWrongBtn").addEventListener("click", () => handleFlashcardRate(false));
    $("fcCorrectBtn").addEventListener("click", () => handleFlashcardRate(true));

    $("startCustomQuizBtn").addEventListener("click", () => startQuizFromSetup());
    $("exitQuizBtn").addEventListener("click", () => {
      stopTimer();
      quiz = null;
      $("practiceSetup").style.display = "block";
      $("quizRunner").style.display = "none";
      $("quizSummary").style.display = "none";
      updateSetupMatchCount();
    });
    $("nextQuestionBtn").addEventListener("click", advanceQuestion);
    $("skipQuestionBtn").addEventListener("click", () => {
      if (!quiz) return;
      quiz.wrongItems.push({ q: quiz.list[quiz.index], selectedIdx: -1 });
      advanceQuestion();
    });

    $("practiceAgainBtn").addEventListener("click", () => {
      $("practiceSetup").style.display = "block";
      $("quizSummary").style.display = "none";
      updateSetupMatchCount();
    });
    $("summaryGoProgressBtn").addEventListener("click", () => switchView("progress"));

    $("soundToggleBtn").addEventListener("click", () => {
      state.soundOn = !state.soundOn;
      saveState();
      updateHeader();
    });

    document.querySelectorAll(".font-toggle button").forEach(b => {
      b.addEventListener("click", () => applyFont(b.dataset.font));
    });

    $("wrongLessonFilter").addEventListener("change", renderWrongBook);
    $("startWrongBookQuizBtn").addEventListener("click", () => {
      const filter = $("wrongLessonFilter").value || "ALL";
      const qs = getWrongBookIds()
        .filter(id => filter === "ALL" || questionMap[id].lessonId === filter)
        .map(id => questionMap[id]);
      if (qs.length > 0) launchQuiz(shuffle(qs), "錯題本特訓", false);
    });

    // Export / Import / Reset
    $("exportDataBtn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "國語段考練習進度_" + todayStr() + ".json";
      a.click();
      URL.revokeObjectURL(url);
    });

    $("importDataInput").addEventListener("change", e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = JSON.parse(String(reader.result));
          if (!imported || typeof imported !== "object") throw new Error("bad format");
          state = Object.assign(defaultState(), imported);
          saveState();
          updateHeader();
          renderProgress();
          alert("已成功匯入學習進度！");
        } catch (err) {
          alert("匯入失敗，請確認檔案格式是否正確。");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    $("resetDataBtn").addEventListener("click", () => {
      if (confirm("確定要清除所有作答紀錄、星星與錯題本嗎？建議先「匯出進度」備份。")) {
        state = defaultState();
        saveState();
        updateHeader();
        renderProgress();
        renderHome();
      }
    });

    // Keyboard shortcuts (desktop convenience)
    document.addEventListener("keydown", e => {
      if (!quiz || currentView !== "practice") return;
      const cur = quiz.list[quiz.index];
      if (!quiz.answered && cur.type !== "flashcard" && ["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < cur.options.length) handleAnswer(idx);
      } else if (quiz.answered && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        advanceQuestion();
      }
    });
  }

  // ---------- Init ----------
  applyFont(state.fontClass || "font-md");
  populateSelects();
  wireEvents();
  updateHeader();
  renderHome();
  updateSetupMatchCount();
})();
