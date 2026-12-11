// ===== 1. Состояние приложения =====
const state = {
  mode: 'focus',            // 'focus' | 'break'
  isRunning: false,
  // Целевое время окончания текущего отсчёта (мс). null — таймер стоит.
  endTime: null,
  // Оставшееся время в мс. Используется, когда таймер стоит.
  remainingMs: null,
  completedFocusSessions: 0,
};

const STORAGE_KEY = 'pomodoro-settings';
const SESSIONS_KEY = 'pomodoro-completed-sessions';
const THEME_KEY = 'pomodoro-theme';
const SOUND_KEY = 'pomodoro-sound';

// ===== 2. Настройки и localStorage =====
const settings = {
  focusMinutes: 25,
  focusSeconds: 0,
  breakMinutes: 5,
  breakSeconds: 0,
  soundEnabled: true,
  theme: 'light', // 'light' | 'dark'

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (Number.isFinite(data.focusMinutes)) this.focusMinutes = data.focusMinutes;
        if (Number.isFinite(data.focusSeconds)) this.focusSeconds = data.focusSeconds;
        if (Number.isFinite(data.breakMinutes)) this.breakMinutes = data.breakMinutes;
        if (Number.isFinite(data.breakSeconds)) this.breakSeconds = data.breakSeconds;
        if (typeof data.soundEnabled === 'boolean') this.soundEnabled = data.soundEnabled;
      }
      const savedTheme = localStorage.getItem(THEME_KEY);
      if (savedTheme === 'light' || savedTheme === 'dark') this.theme = savedTheme;
    } catch (err) {
      // Битые данные в localStorage игнорируем — берём значения по умолчанию.
    }
  },
  save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      focusMinutes: this.focusMinutes,
      focusSeconds: this.focusSeconds,
      breakMinutes: this.breakMinutes,
      breakSeconds: this.breakSeconds,
      soundEnabled: this.soundEnabled,
    }));
    localStorage.setItem(THEME_KEY, this.theme);
  },
};

function loadCompletedSessions() {
  const value = Number(localStorage.getItem(SESSIONS_KEY));
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function saveCompletedSessions(value) {
  localStorage.setItem(SESSIONS_KEY, String(value));
}

// ===== 3. Логика таймера =====
let timerInterval = null;
const INTERVAL_MS = 250;

// Полная длительность текущего режима в мс
function getModeDurationMs(mode) {
  if (mode === 'focus') {
    return settings.focusMinutes * 60000 + settings.focusSeconds * 1000;
  }
  return settings.breakMinutes * 60000 + settings.breakSeconds * 1000;
}

function toggleTimer() {
  if (state.isRunning) {
    pauseTimer();
  } else {
    startTimer();
  }
}

function startTimer() {
  if (state.isRunning) return;

  // Первый запуск режима — берём полную длительность из настроек
  if (state.remainingMs === null) {
    state.remainingMs = getModeDurationMs(state.mode);
  }

  // Устойчивый к рассинхронизации отсчёт: сохраняем момент окончания
  state.endTime = Date.now() + state.remainingMs;
  state.isRunning = true;
  clearInterval(timerInterval);
  timerInterval = setInterval(onTick, INTERVAL_MS);
  renderAll();
}

function pauseTimer() {
  if (!state.isRunning) return;
  state.remainingMs = Math.max(0, state.endTime - Date.now());
  state.endTime = null;
  state.isRunning = false;
  clearInterval(timerInterval);
  renderAll();
}

function resetTimer() {
  clearInterval(timerInterval);
  state.isRunning = false;
  state.endTime = null;
  state.remainingMs = getModeDurationMs(state.mode);
  renderAll();
}

function skipMode() {
  switchToMode(state.mode === 'focus' ? 'break' : 'focus');
}

function switchToMode(mode) {
  clearInterval(timerInterval);
  state.mode = mode;
  state.isRunning = false;
  state.endTime = null;
  state.remainingMs = getModeDurationMs(state.mode);
  renderAll();
}

function onTick() {
  updateDisplay(getRemainingMs());
  if (getRemainingMs() <= 0) {
    finishSession();
  }
}

// Оставшееся время в мс: по endTime во время работы, иначе по remainingMs
function getRemainingMs() {
  if (state.endTime !== null) {
    return Math.max(0, state.endTime - Date.now());
  }
  return state.remainingMs ?? 0;
}

// Завершение сессии: счётчик, звук, автоматический переход на следующий режим
function finishSession() {
  if (state.mode === 'focus') {
    state.completedFocusSessions += 1;
    saveCompletedSessions(state.completedFocusSessions);
  }

  if (settings.soundEnabled) playEndSound();
  switchToModeAndStart(state.mode === 'focus' ? 'break' : 'focus');
}

function switchToModeAndStart(mode) {
  clearInterval(timerInterval);
  state.mode = mode;
  state.isRunning = false;
  state.endTime = null;
  state.remainingMs = getModeDurationMs(state.mode);
  startTimer();
}

// Применение изменённых настроек к текущему режиму.
// Новая длительность применяется сразу: если таймер идёт, отсчёт перезапускается с новой длительностью.
function applySettingsToTimer() {
  const newDuration = getModeDurationMs(state.mode);
  state.remainingMs = newDuration;

  if (state.isRunning) {
    state.endTime = Date.now() + state.remainingMs;
  }

  renderAll();
}

// ===== 4. Обновление DOM =====
const elements = {};

function collectElements() {
  elements.timeDisplay = document.getElementById('timeDisplay');
  elements.sessionCount = document.getElementById('sessionCount');
  elements.progressFill = document.getElementById('progressFill');
  elements.timerCard = document.querySelector('.timer-card');
  elements.startPauseBtn = document.getElementById('startPauseBtn');
  elements.resetBtn = document.getElementById('resetBtn');
  elements.skipBtn = document.getElementById('skipBtn');
  elements.focusTab = document.getElementById('focusTab');
  elements.breakTab = document.getElementById('breakTab');
  elements.themeBtn = document.getElementById('themeBtn');
  elements.themeIcon = document.getElementById('themeIcon');
  elements.soundBtn = document.getElementById('soundBtn');
  elements.soundIcon = document.getElementById('soundIcon');
  elements.soundToggle = document.getElementById('soundToggle');

  elements.inputs = {
    focusMinutes: document.getElementById('focusMinutes'),
    focusSeconds: document.getElementById('focusSeconds'),
    breakMinutes: document.getElementById('breakMinutes'),
    breakSeconds: document.getElementById('breakSeconds'),
  };
}

function formatTime(ms) {
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
}

function updateDisplay(ms) {
  const text = formatTime(ms);
  elements.timeDisplay.textContent = text;
  document.title = text + ' — ' + (state.mode === 'focus' ? 'Фокус' : 'Перерыв');
}

function updateProgress() {
  const total = getModeDurationMs(state.mode);
  const remaining = getRemainingMs();
  const percent = total > 0 ? (remaining / total) * 100 : 0;
  elements.progressFill.style.width = percent + '%';
}

function renderAll() {
  elements.timerCard.classList.toggle('timer-card--focus', state.mode === 'focus');
  elements.timerCard.classList.toggle('timer-card--break', state.mode === 'break');
  elements.focusTab.setAttribute('aria-selected', String(state.mode === 'focus'));
  elements.breakTab.setAttribute('aria-selected', String(state.mode === 'break'));
  elements.sessionCount.textContent = String(state.completedFocusSessions);

  updateDisplay(getRemainingMs());
  updateProgress();
  updateControls();
}

function updateControls() {
  elements.startPauseBtn.textContent = state.isRunning ? 'Пауза' : 'Старт';
}

function setTheme(theme) {
  settings.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', settings.theme);
  elements.themeIcon.textContent = settings.theme === 'dark' ? '☀️' : '🌙';
  settings.save();
}

function setSoundToggle() {
  elements.soundIcon.textContent = settings.soundEnabled ? '🔔' : '🔕';
  elements.soundToggle.textContent = settings.soundEnabled ? 'Вкл' : 'Выкл';
  settings.save();
}

function syncSettingsInputs() {
  elements.inputs.focusMinutes.value = String(settings.focusMinutes);
  elements.inputs.focusSeconds.value = String(settings.focusSeconds);
  elements.inputs.breakMinutes.value = String(settings.breakMinutes);
  elements.inputs.breakSeconds.value = String(settings.breakSeconds);
}

// ===== 5. Обработчики событий =====
function onStartPause() { toggleTimer(); }
function onReset() { resetTimer(); }
function onSkip() { skipMode(); }

function onThemeToggle() {
  setTheme(settings.theme === 'dark' ? 'light' : 'dark');
}

function onSoundToggle() {
  settings.soundEnabled = !settings.soundEnabled;
  setSoundToggle();
}

// Читает число из поля ввода
function readInput(name) {
  const value = Number(elements.inputs[name].value);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

function onSettingChange() {
  let focusMinutes = readInput('focusMinutes') ?? settings.focusMinutes;
  let focusSeconds = readInput('focusSeconds') ?? settings.focusSeconds;
  let breakMinutes = readInput('breakMinutes') ?? settings.breakMinutes;
  let breakSeconds = readInput('breakSeconds') ?? settings.breakSeconds;

  focusMinutes = Math.min(180, focusMinutes);
  breakMinutes = Math.min(180, breakMinutes);
  focusSeconds = Math.min(59, focusSeconds);
  breakSeconds = Math.min(59, breakSeconds);

  settings.focusMinutes = focusMinutes;
  settings.focusSeconds = focusSeconds;
  settings.breakMinutes = breakMinutes;
  settings.breakSeconds = breakSeconds;

  settings.save();
  syncSettingsInputs();
  applySettingsToTimer();
}

function onSelectMode(mode) {
  if (mode === state.mode && state.remainingMs === getModeDurationMs(state.mode)) return;
  switchToMode(mode);
}

// Звук окончания сессии через Web Audio API, без внешних файлов
function playEndSound() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();

    const playBeep = (startTime) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + startTime);
      gain.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startTime + 0.3);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(ctx.currentTime + startTime);
      oscillator.stop(ctx.currentTime + startTime + 0.35);
    };

    playBeep(0);
    playBeep(0.4);
  } catch (err) {
    // Звук не критичен — если Web Audio недоступен, пропускаем.
  }
}

function init() {
  settings.load();
  state.completedFocusSessions = loadCompletedSessions();

  collectElements();
  syncSettingsInputs();
  state.remainingMs = getModeDurationMs(state.mode);

  document.documentElement.setAttribute('data-theme', settings.theme);
  renderAll();
  setTheme(settings.theme);
  setSoundToggle();

  elements.startPauseBtn.addEventListener('click', onStartPause);
  elements.resetBtn.addEventListener('click', onReset);
  elements.skipBtn.addEventListener('click', onSkip);
  elements.focusTab.addEventListener('click', () => onSelectMode('focus'));
  elements.breakTab.addEventListener('click', () => onSelectMode('break'));
  elements.themeBtn.addEventListener('click', onThemeToggle);
  elements.soundBtn.addEventListener('click', onSoundToggle);
  elements.soundToggle.addEventListener('click', onSoundToggle);

  Object.keys(elements.inputs).forEach((name) => {
    elements.inputs[name].addEventListener('change', onSettingChange);
  });
}

document.addEventListener('DOMContentLoaded', init);