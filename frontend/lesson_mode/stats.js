// [VIBE-CONTEXT]
// Role: Statistics page for TeachEye — teacher sees all lesson runs + per-student
//       engagement breakdown; student sees their own lesson history and progress.
// State: Session 18 — first stats page, reads from existing REST endpoints.
// Why: Separate window from the board so the teacher can review past lessons without
//      interrupting a live run. Student self-view supports the review-mode concept.

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function api(path) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" } });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try { detail = (await res.json()).detail || detail; } catch { /* ignore */ }
    throw new Error(detail);
  }
  return res.json();
}

function setStatus(text, kind = "ok") {
  const el = document.getElementById("global-status");
  el.textContent = text;
  el.className = `status-pill ${kind}`;
}

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit" })
    + " " + d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function formatStars(tenths) {
  return (Number(tenths || 0) / 10).toFixed(1);
}

// ---------------------------------------------------------------------------
// Engagement score — computed from participant data available in serialize_run()
// ---------------------------------------------------------------------------

/**
 * Computes a 0-100 engagement score from what we already store.
 *
 * Signals:
 *   - widget_completion  (40 pts max) — % of widgets completed
 *   - activity_points    (30 pts max) — capped at 20 activity points → full score
 *   - stars_tenths       (20 pts max) — normalised to max 30 stars (3.0 stars)
 *   - scene_coverage     (10 pts max) — student reached teacher's highest scene
 */
function engagementScore(participant, totalWidgets) {
  const completed = countCompletedWidgets(participant.progress || {});
  const widgetRatio = totalWidgets > 0 ? completed / totalWidgets : 0;

  const activityScore = Math.min(participant.activity_points / 20, 1);
  const starsScore = Math.min((participant.stars_tenths || 0) / 30, 1);
  const sceneScore = participant.highest_unlocked_scene_index >= (participant.current_scene_index)
    ? 1 : 0.5;

  return Math.round(
    widgetRatio  * 40 +
    activityScore * 30 +
    starsScore    * 20 +
    sceneScore    * 10
  );
}

function countCompletedWidgets(progress) {
  let count = 0;
  for (const sceneProgress of Object.values(progress)) {
    for (const widgetState of Object.values(sceneProgress)) {
      if (widgetState?.completed) count++;
    }
  }
  return count;
}

function engBadge(score) {
  if (score >= 65) return `<span class="eng-badge high">▲ Активен (${score})</span>`;
  if (score >= 35) return `<span class="eng-badge medium">◆ Средне (${score})</span>`;
  return `<span class="eng-badge low">▼ Халявил (${score})</span>`;
}

function completionPct(participants, totalWidgets) {
  if (!participants.length || !totalWidgets) return 0;
  const total = participants.reduce((acc, p) => acc + countCompletedWidgets(p.progress || {}), 0);
  return Math.round((total / (participants.length * totalWidgets)) * 100);
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const state = {
  role: "teacher",           // "teacher" | "student"
  runs: [],                  // all lesson runs (teacher view)
  selectedRunId: null,
  selectedRunDetail: null,   // { run, lesson } from GET /lesson-runs/{id}
  studentSessionId: null,
  studentName: "",
};

// ---------------------------------------------------------------------------
// Teacher view — runs table
// ---------------------------------------------------------------------------

async function loadTeacherStats() {
  setStatus("Загрузка...", "ok");
  try {
    const runs = await api("/lesson-runs");
    state.runs = runs;
    renderRunsTable(runs);
    renderSummaryBar(runs);
    setStatus("Статистика загружена", "ok");
  } catch (err) {
    setStatus(`Ошибка: ${err.message}`, "bad");
    document.getElementById("runs-table-body").innerHTML =
      `<tr><td colspan="8" class="loading-state bad">Не удалось загрузить уроки: ${err.message}</td></tr>`;
  }
}

function totalWidgetsInLesson(lesson) {
  if (!lesson?.scenes) return 0;
  return lesson.scenes.reduce((acc, s) => acc + (s.widgets?.length || 0), 0);
}

// List endpoint (GET /lesson-runs → serialize_run) exposes total_widgets directly;
// no full scene tree is shipped there, so prefer the aggregate and fall back to a
// (rarely present) embedded lesson for safety.
function runTotalWidgets(run) {
  if (typeof run?.total_widgets === "number") return run.total_widgets;
  return totalWidgetsInLesson(run?._lesson);
}

function renderSummaryBar(runs) {
  const uniqueStudents = new Set();
  let totalCodeRuns = 0;
  let totalCompletion = 0;
  let lowEngCount = 0;
  let runsWithStudents = 0;

  for (const run of runs) {
    const participants = run.participants || [];
    const totalWidgets = runTotalWidgets(run);
    for (const p of participants) {
      uniqueStudents.add(`${p.student_name}|${p.class_name}`);
      totalCodeRuns += p.activity_points || 0;
      const score = engagementScore(p, totalWidgets);
      if (score < 35) lowEngCount++;
    }
    if (participants.length) {
      totalCompletion += completionPct(participants, totalWidgets);
      runsWithStudents++;
    }
  }

  document.getElementById("sum-total-runs").textContent = runs.length;
  document.getElementById("sum-total-students").textContent = uniqueStudents.size;
  document.getElementById("sum-avg-completion").textContent =
    runsWithStudents ? Math.round(totalCompletion / runsWithStudents) + "%" : "—";
  document.getElementById("sum-low-eng").textContent = lowEngCount;
  document.getElementById("sum-code-runs").textContent = totalCodeRuns;
}

function renderRunsTable(runs) {
  const tbody = document.getElementById("runs-table-body");
  if (!runs.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="loading-state">Уроков пока нет.</td></tr>`;
    return;
  }

  tbody.innerHTML = runs.map(run => {
    const participants = run.participants || [];
    const totalWidgets = runTotalWidgets(run);
    const pct = completionPct(participants, totalWidgets);
    const lowEng = participants.filter(p => engagementScore(p, totalWidgets) < 35).length;
    const engLabel = lowEng === 0
      ? `<span class="eng-badge high">Все активны</span>`
      : lowEng === participants.length && participants.length > 0
        ? `<span class="eng-badge low">Все халявили</span>`
        : `<span class="eng-badge medium">${lowEng} халявили</span>`;

    const isSelected = run.id === state.selectedRunId ? "selected" : "";

    return `
      <tr class="${isSelected}" data-run-id="${run.id}">
        <td><span class="muted">#${run.id}</span></td>
        <td><strong>${escHtml(run.lesson_title || "—")}</strong></td>
        <td>${escHtml(run.class_name || "—")}</td>
        <td class="muted">${formatDate(run.started_at)}</td>
        <td>${participants.length}</td>
        <td>
          <div style="display:flex;align-items:center;gap:8px">
            <div class="mini-bar"><span style="width:${pct}%"></span></div>
            <span style="font-size:13px">${pct}%</span>
          </div>
        </td>
        <td>${engLabel}</td>
        <td>
          <button class="secondary-btn review-btn" data-run-id="${run.id}">
            Детали
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

async function openRunDetail(runId) {
  state.selectedRunId = runId;
  renderRunsTable(state.runs);

  const card = document.getElementById("run-detail-card");
  card.style.display = "flex";
  card.scrollIntoView({ behavior: "smooth", block: "start" });

  document.getElementById("run-detail-title").textContent = "Загрузка...";
  document.getElementById("run-detail-stats").innerHTML = "";
  document.getElementById("run-detail-students").innerHTML =
    `<div class="loading-state">Загрузка...</div>`;

  try {
    const data = await api(`/lesson-runs/${runId}`);
    const run = data.run;
    const lesson = data.lesson;
    const participants = run.participants || [];
    const totalWidgets = totalWidgetsInLesson(lesson);

    document.getElementById("run-detail-title").textContent =
      `${lesson.title || "Урок"} — ${run.class_name || ""}`;

    const lowEng = participants.filter(p => engagementScore(p, totalWidgets) < 35).length;
    const avgStars = participants.length
      ? (participants.reduce((a, p) => a + (p.stars_tenths || 0), 0) / participants.length / 10).toFixed(1)
      : "—";

    document.getElementById("run-detail-stats").innerHTML = [
      ["Дата", formatDate(run.started_at)],
      ["Сцен в уроке", lesson.scenes?.length || "—"],
      ["Виджетов", totalWidgets],
      ["Участников", participants.length],
      ["Среднее завершение", completionPct(participants, totalWidgets) + "%"],
      ["Средние звёзды", avgStars],
      ["Халявили", `${lowEng} из ${participants.length}`],
    ].map(([label, val]) => `
      <div class="detail-stat-row">
        <span>${label}</span>
        <span class="val">${val}</span>
      </div>
    `).join("");

    if (!participants.length) {
      document.getElementById("run-detail-students").innerHTML =
        `<div class="empty-state">Никто не подключился к этому уроку.</div>`;
    } else {
      document.getElementById("run-detail-students").innerHTML = participants.map(p => {
        const score = engagementScore(p, totalWidgets);
        const completed = countCompletedWidgets(p.progress || {});
        return `
          <div class="focus-widget-item" style="display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <div>
                <strong>${escHtml(p.student_name || "Ученик")}</strong>
                <span class="muted" style="font-size:12px;margin-left:6px">${escHtml(p.class_name || "")}</span>
              </div>
              ${engBadge(score)}
            </div>
            <div class="tag-row">
              <span class="tag">⭐ ${formatStars(p.stars_tenths)}</span>
              <span class="tag">виджеты ${completed}/${totalWidgets}</span>
              <span class="tag">активность ${p.activity_points}</span>
              <span class="tag">сцена ${p.current_scene_index + 1}</span>
            </div>
            <div class="mini-bar" style="margin-top:2px">
              <span style="width:${totalWidgets ? Math.round(completed/totalWidgets*100) : 0}%"></span>
            </div>
          </div>
        `;
      }).join("");
    }
  } catch (err) {
    document.getElementById("run-detail-students").innerHTML =
      `<div class="empty-state bad">Ошибка: ${err.message}</div>`;
  }
}

// ---------------------------------------------------------------------------
// Student view
// ---------------------------------------------------------------------------

async function loadStudentStats(sessionId) {
  document.getElementById("student-stats-empty").style.display = "none";
  document.getElementById("student-summary-block").style.display = "none";

  try {
    const runs = await api("/lesson-runs");
    const myParticipations = [];

    for (const run of runs) {
      const participant = (run.participants || []).find(p => p.session_id === sessionId);
      if (participant) {
        myParticipations.push({ run, participant });
      }
    }

    if (!myParticipations.length) {
      document.getElementById("student-stats-empty").style.display = "block";
      document.getElementById("student-stats-empty").querySelector("p").textContent =
        "Ты пока не участвовал ни в одном уроке.";
      return;
    }

    const totalStars = myParticipations.reduce((a, { participant: p }) => a + (p.stars_tenths || 0), 0);
    const totalCodeRuns = myParticipations.reduce((a, { participant: p }) => a + (p.activity_points || 0), 0);
    const avgCompletion = Math.round(
      myParticipations.reduce((acc, { participant: p, run }) => {
        const tw = runTotalWidgets(run);
        return acc + (tw ? countCompletedWidgets(p.progress || {}) / tw * 100 : 0);
      }, 0) / myParticipations.length
    );

    document.getElementById("stu-total-lessons").textContent = myParticipations.length;
    document.getElementById("stu-total-stars").textContent = formatStars(totalStars);
    document.getElementById("stu-avg-completion").textContent = (avgCompletion || 0) + "%";
    document.getElementById("stu-total-code-runs").textContent = totalCodeRuns;

    document.getElementById("student-lessons-grid").innerHTML = myParticipations.map(({ run, participant }) => {
      const totalWidgets = runTotalWidgets(run);
      const completed = countCompletedWidgets(participant.progress || {});
      const pct = totalWidgets ? Math.round(completed / totalWidgets * 100) : 0;
      const score = engagementScore(participant, totalWidgets);

      return `
        <div class="lesson-history-card">
          <div>
            <div class="lesson-title">${escHtml(run.lesson_title || "Урок")}</div>
            <div class="lesson-date">${formatDate(run.started_at)}</div>
          </div>
          <div class="tag-row">
            <span class="tag">класс ${escHtml(run.class_name || "—")}</span>
            <span class="tag">⭐ ${formatStars(participant.stars_tenths)}</span>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px">
              <span class="muted">Завершение виджетов</span>
              <span>${completed} / ${totalWidgets} (${pct}%)</span>
            </div>
            <div class="mini-bar"><span style="width:${pct}%"></span></div>
          </div>
          ${engBadge(score)}
          <a class="nav-link review-btn" href="/lesson-mode/student?review_run=${run.id}">
            Пересмотреть урок
          </a>
        </div>
      `;
    }).join("");

    document.getElementById("student-summary-block").style.display = "block";
  } catch (err) {
    setStatus(`Ошибка: ${err.message}`, "bad");
  }
}

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

function escHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

function bindEvents() {
  document.getElementById("role-teacher-btn").addEventListener("click", () => {
    state.role = "teacher";
    document.getElementById("role-teacher-btn").classList.add("active");
    document.getElementById("role-student-btn").classList.remove("active");
    document.getElementById("teacher-stats-view").style.display = "block";
    document.getElementById("student-stats-view").style.display = "none";
    document.getElementById("student-login-block").style.display = "none";
    document.getElementById("stats-subtitle").textContent =
      "Все уроки, активность класса и engagement по каждому ученику.";
  });

  document.getElementById("role-student-btn").addEventListener("click", () => {
    state.role = "student";
    document.getElementById("role-student-btn").classList.add("active");
    document.getElementById("role-teacher-btn").classList.remove("active");
    document.getElementById("teacher-stats-view").style.display = "none";
    document.getElementById("student-stats-view").style.display = "block";
    document.getElementById("student-login-block").style.display = "block";
    document.getElementById("stats-subtitle").textContent =
      "Твои уроки, прогресс и история работы.";
  });

  document.getElementById("teacher-refresh-stats-btn").addEventListener("click", loadTeacherStats);

  document.getElementById("runs-table-body").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-run-id]");
    if (!btn) return;
    await openRunDetail(Number(btn.dataset.runId));
  });

  document.getElementById("run-detail-close-btn").addEventListener("click", () => {
    document.getElementById("run-detail-card").style.display = "none";
    state.selectedRunId = null;
    renderRunsTable(state.runs);
  });

  document.getElementById("stat-login-btn").addEventListener("click", async () => {
    const name = document.getElementById("stat-name-input").value.trim();
    const className = document.getElementById("stat-class-input").value.trim().toUpperCase();
    if (!name) {
      document.getElementById("stat-login-meta").textContent = "Введи своё имя";
      return;
    }
    try {
      const res = await fetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_name: name, class_name: className }),
      });
      const data = await res.json();
      state.studentSessionId = data.session_id;
      state.studentName = name;
      document.getElementById("stat-login-meta").textContent = `Вошёл как ${name}`;
      document.getElementById("student-stats-empty").style.display = "none";
      await loadStudentStats(data.session_id);
    } catch (err) {
      document.getElementById("stat-login-meta").textContent = `Ошибка: ${err.message}`;
    }
  });
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

async function init() {
  bindEvents();

  try {
    await api("/health");
    setStatus("API: на связи", "ok");
  } catch {
    setStatus("API: недоступен", "bad");
  }

  document.getElementById("stats-subtitle").textContent =
    "Все уроки, активность класса и engagement по каждому ученику.";

  await loadTeacherStats();
}

init();
