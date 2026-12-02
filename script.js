const STORAGE_KEY = "task-tracker-tasks";
const TIMER_STORAGE_KEY = "task-tracker-study-timer";
const COMPLETED_TASK_LIFETIME = 5 * 60 * 60 * 1000;
const DEFAULT_TIMER_DURATION = 25 * 60 * 1000;

const taskForm = document.querySelector("#task-form");
const taskNameInput = document.querySelector("#task-name");
const taskDueDateInput = document.querySelector("#task-due-date");
const taskSearchInput = document.querySelector("#task-search");
const taskFormTitle = document.querySelector("#task-form-title");
const taskSubmitButton = document.querySelector("#task-submit-button");
const taskSearchField = document.querySelector(".search-field");
const taskList = document.querySelector("#task-list");
const helpButton = document.querySelector("#help-button");
const helpPanel = document.querySelector("#help-panel");
const helpCloseButton = document.querySelector("#help-close-button");
const emptyState = document.querySelector("#empty-state");
const statusMessage = document.querySelector("#status-message");
const viewTitle = document.querySelector("#view-title");
const addTaskButton = document.querySelector("#add-task-button");
const addTaskHint = document.querySelector("#add-task-hint");
const tasksCount = document.querySelector("#tasks-count");
const completedCount = document.querySelector("#completed-count");
const dailyTotalValue = document.querySelector("#daily-total-value");
const dailyTotalNote = document.querySelector("#daily-total-note");
const timerPanel = document.querySelector("#timer-panel");
const timerDisplay = document.querySelector("#timer-display");
const timerHoursInput = document.querySelector("#timer-hours");
const timerMinutesInput = document.querySelector("#timer-minutes");
const timerSecondsInput = document.querySelector("#timer-seconds");
const timerMessage = document.querySelector("#timer-message");
const timerStartButton = document.querySelector("#timer-start-button");
const timerPauseButton = document.querySelector("#timer-pause-button");
const timerResetButton = document.querySelector("#timer-reset-button");
const timerClearButton = document.querySelector("#timer-clear-button");
const tabs = document.querySelectorAll(".tab");

let currentView = "tasks";
let shouldSaveLoadedTasks = false;
let cleanupTimer;
let countdownInterval;
let timerInterval;
let taskStudyInterval;
let editingTaskId = null;
let tasks = loadTasks();
let timerState = loadTimerState();

function showStatus(message) {
  statusMessage.textContent = message;
  statusMessage.hidden = false;
}

function setHelpVisible(isVisible) {
  helpPanel.hidden = !isVisible;
  helpButton.setAttribute("aria-expanded", String(isVisible));
  if (isVisible) {
    helpCloseButton.focus();
  } else {
    helpButton.focus();
  }
}

function loadTasks() {
  let savedTasks;
  try {
    savedTasks = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    if (!(error instanceof DOMException)) {
      throw error;
    }

    showStatus("Browser storage isn't available. You can still add tasks, but they might not stay after refresh.");
    return [];
  }

  if (savedTasks === null) {
    return [];
  }

  let parsedTasks;
  try {
    parsedTasks = JSON.parse(savedTasks);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }

    showStatus("Saved tasks couldn't be read because the saved data is damaged.");
    return [];
  }

  const isValidTask = (task) =>
    task !== null &&
    typeof task === "object" &&
    typeof task.id === "string" &&
    typeof task.title === "string" &&
    typeof task.dueDate === "string" &&
    typeof task.completed === "boolean" &&
    (task.pages === undefined ||
      task.pages === null ||
      (Number.isInteger(task.pages) && task.pages >= 1)) &&
    (task.difficulty === undefined ||
      task.difficulty === null ||
      ["easy", "medium", "hard"].includes(task.difficulty)) &&
    (task.studyDate === undefined || task.studyDate === null || typeof task.studyDate === "string") &&
    (task.studyTimeMs === undefined || (Number.isSafeInteger(task.studyTimeMs) && task.studyTimeMs >= 0)) &&
    (task.studyStartedAt === undefined ||
      task.studyStartedAt === null ||
      (typeof task.studyStartedAt === "string" && !Number.isNaN(Date.parse(task.studyStartedAt)))) &&
    (task.studyDays === undefined ||
      task.studyDays === null ||
      (Array.isArray(task.studyDays) &&
        task.studyDays.every((day) => Number.isInteger(day) && day >= 0 && day <= 6))) &&
    (task.completedAt === undefined ||
      task.completedAt === null ||
      (typeof task.completedAt === "string" && !Number.isNaN(Date.parse(task.completedAt))));

  if (!Array.isArray(parsedTasks) || !parsedTasks.every(isValidTask)) {
    showStatus("Saved tasks couldn't be loaded because the saved data is invalid.");
    return [];
  }

  return parsedTasks.map((task) => {
    const normalizedTask = { ...task };

    if (task.completed && !task.completedAt) {
      shouldSaveLoadedTasks = true;
      normalizedTask.completedAt = new Date().toISOString();
    } else if (!task.completed && task.completedAt !== null) {
      shouldSaveLoadedTasks = true;
      normalizedTask.completedAt = null;
    }

    if (task.pages === undefined) {
      shouldSaveLoadedTasks = true;
      normalizedTask.pages = null;
    }

    if (task.difficulty === undefined) {
      shouldSaveLoadedTasks = true;
      normalizedTask.difficulty = null;
    }

    if (task.studyDays === undefined) {
      shouldSaveLoadedTasks = true;
      normalizedTask.studyDays = [];
    }

    if (task.studyDate !== getTodayKey()) {
      shouldSaveLoadedTasks = true;
      normalizedTask.studyDate = getTodayKey();
      normalizedTask.studyTimeMs = 0;
      normalizedTask.studyStartedAt = null;
    } else {
      if (task.studyTimeMs === undefined) {
        shouldSaveLoadedTasks = true;
        normalizedTask.studyTimeMs = 0;
      }
      if (task.studyStartedAt === undefined) {
        shouldSaveLoadedTasks = true;
        normalizedTask.studyStartedAt = null;
      }
    }

    return normalizedTask;
  });
}

function saveTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    statusMessage.hidden = true;
  } catch (error) {
    if (!(error instanceof DOMException)) {
      throw error;
    }

    showStatus("Your change couldn't be saved on this device. Check your browser storage settings.");
  }
}

function defaultTimerState() {
  return {
    durationMs: DEFAULT_TIMER_DURATION,
    remainingMs: DEFAULT_TIMER_DURATION,
    endsAt: null,
    running: false,
    finished: false,
  };
}

function showTimerMessage(message) {
  timerMessage.textContent = message;
  timerMessage.hidden = false;
}

function clearTimerMessage() {
  timerMessage.textContent = "";
  timerMessage.hidden = true;
}

function loadTimerState() {
  let savedTimer;
  try {
    savedTimer = localStorage.getItem(TIMER_STORAGE_KEY);
  } catch (error) {
    if (!(error instanceof DOMException)) {
      throw error;
    }

    showTimerMessage("Timer state can't be saved in this browser.");
    return defaultTimerState();
  }

  if (savedTimer === null) {
    return defaultTimerState();
  }

  let parsedTimer;
  try {
    parsedTimer = JSON.parse(savedTimer);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }

    showTimerMessage("Saved timer data couldn't be read. Set a new timer to continue.");
    return defaultTimerState();
  }

  const isValidTimer = parsedTimer !== null &&
    typeof parsedTimer === "object" &&
    Number.isFinite(parsedTimer.durationMs) &&
    parsedTimer.durationMs >= 0 &&
    Number.isFinite(parsedTimer.remainingMs) &&
    parsedTimer.remainingMs >= 0 &&
    (parsedTimer.endsAt === null || (Number.isFinite(parsedTimer.endsAt) && parsedTimer.endsAt >= 0)) &&
    typeof parsedTimer.running === "boolean" &&
    typeof parsedTimer.finished === "boolean" &&
    (!parsedTimer.running || parsedTimer.endsAt !== null);

  if (!isValidTimer) {
    showTimerMessage("Saved timer data is invalid. Set a new timer to continue.");
    return defaultTimerState();
  }

  return parsedTimer;
}

function saveTimerState() {
  try {
    localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(timerState));
  } catch (error) {
    if (!(error instanceof DOMException)) {
      throw error;
    }

    showTimerMessage("The timer couldn't be saved on this device. Check your browser storage settings.");
  }
}

function formatTimerTime(milliseconds) {
  const totalSeconds = Math.ceil(Math.max(0, milliseconds) / 1000);
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function updateTimerDisplay() {
  if (timerState.running) {
    timerState.remainingMs = Math.max(0, timerState.endsAt - Date.now());
    if (timerState.remainingMs === 0) {
      timerState.running = false;
      timerState.endsAt = null;
      timerState.finished = true;
      clearInterval(timerInterval);
      showTimerMessage("Time's up!");
      saveTimerState();
    }
  }

  timerDisplay.textContent = formatTimerTime(timerState.remainingMs);
  timerHoursInput.disabled = timerState.running;
  timerMinutesInput.disabled = timerState.running;
  timerSecondsInput.disabled = timerState.running;
  timerStartButton.disabled = timerState.running;
  timerPauseButton.disabled = !timerState.running;
  timerStartButton.textContent = timerState.remainingMs < timerState.durationMs && !timerState.finished
    ? "Resume"
    : "Start";
}

function readTimerDuration() {
  const hours = timerHoursInput.value === "" ? 0 : Number(timerHoursInput.value);
  const minutes = timerMinutesInput.value === "" ? 0 : Number(timerMinutesInput.value);
  const seconds = timerSecondsInput.value === "" ? 0 : Number(timerSecondsInput.value);

  if (!Number.isSafeInteger(hours) || hours < 0) {
    timerHoursInput.setCustomValidity("Enter a whole number of hours, 0 or more.");
    timerHoursInput.reportValidity();
    return null;
  }

  timerHoursInput.setCustomValidity("");

  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 59) {
    timerMinutesInput.setCustomValidity("Enter a number of minutes from 0 to 59.");
    timerMinutesInput.reportValidity();
    return null;
  }

  timerMinutesInput.setCustomValidity("");

  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 59) {
    timerSecondsInput.setCustomValidity("Enter a number of seconds from 0 to 59.");
    timerSecondsInput.reportValidity();
    return null;
  }

  timerSecondsInput.setCustomValidity("");
  return ((hours * 60 + minutes) * 60 + seconds) * 1000;
}

function updateTimerDuration() {
  if (timerState.running) {
    return;
  }

  const durationMs = readTimerDuration();
  if (durationMs === null) {
    return;
  }

  timerState.durationMs = durationMs;
  timerState.remainingMs = durationMs;
  timerState.finished = false;
  clearTimerMessage();
  updateTimerDisplay();
  saveTimerState();
}

function startTimer() {
  const durationMs = readTimerDuration();
  if (durationMs === null) {
    return;
  }

  if (durationMs === 0) {
    showTimerMessage("Set a timer for at least one second.");
    return;
  }

  if (timerState.finished || timerState.remainingMs === 0) {
    timerState.durationMs = durationMs;
    timerState.remainingMs = durationMs;
    timerState.finished = false;
  } else {
    timerState.durationMs = durationMs;
  }

  clearTimerMessage();
  timerState.running = true;
  timerState.endsAt = Date.now() + timerState.remainingMs;
  saveTimerState();
  updateTimerDisplay();
  clearInterval(timerInterval);
  timerInterval = setInterval(updateTimerDisplay, 250);
}

function pauseTimer() {
  if (!timerState.running) {
    return;
  }

  timerState.remainingMs = Math.max(0, timerState.endsAt - Date.now());
  timerState.running = false;
  timerState.endsAt = null;
  if (timerState.remainingMs === 0) {
    timerState.finished = true;
    showTimerMessage("Time's up!");
  }
  clearInterval(timerInterval);
  saveTimerState();
  updateTimerDisplay();
}

function resetTimer() {
  const durationMs = readTimerDuration();
  if (durationMs === null) {
    return;
  }

  clearInterval(timerInterval);
  timerState = {
    durationMs,
    remainingMs: durationMs,
    endsAt: null,
    running: false,
    finished: false,
  };
  clearTimerMessage();
  saveTimerState();
  updateTimerDisplay();
}

function clearTimer() {
  clearInterval(timerInterval);
  timerHoursInput.value = "0";
  timerMinutesInput.value = "0";
  timerSecondsInput.value = "0";
  timerHoursInput.setCustomValidity("");
  timerMinutesInput.setCustomValidity("");
  timerSecondsInput.setCustomValidity("");
  timerState = {
    durationMs: 0,
    remainingMs: 0,
    endsAt: null,
    running: false,
    finished: false,
  };
  clearTimerMessage();
  saveTimerState();
  updateTimerDisplay();
}

function removeExpiredTasks() {
  const expirationTime = Date.now() - COMPLETED_TASK_LIFETIME;
  const remainingTasks = tasks.filter((task) =>
    !task.completed || !task.completedAt || Date.parse(task.completedAt) > expirationTime
  );
  const removedTasks = remainingTasks.length !== tasks.length;
  tasks = remainingTasks;
  return removedTasks;
}

function scheduleTaskCleanup() {
  clearTimeout(cleanupTimer);
  const nextExpiration = tasks
    .filter((task) => task.completed && task.completedAt)
    .reduce((earliest, task) => {
      const expiration = Date.parse(task.completedAt) + COMPLETED_TASK_LIFETIME;
      return Math.min(earliest, expiration);
    }, Infinity);

  if (nextExpiration === Infinity) {
    return;
  }

  cleanupTimer = setTimeout(() => {
    if (removeExpiredTasks()) {
      saveTasks();
      renderTasks();
    }
    scheduleTaskCleanup();
  }, Math.max(0, nextExpiration - Date.now()));
}

function updateTaskCountdowns() {
  document.querySelectorAll(".task-countdown").forEach((countdown) => {
    const elapsed = Date.now() - Date.parse(countdown.dataset.completedAt);
    const remainingSeconds = Math.max(0, Math.ceil((COMPLETED_TASK_LIFETIME - elapsed) / 1000));
    const hours = String(Math.floor(remainingSeconds / 3600)).padStart(2, "0");
    const minutes = String(Math.floor((remainingSeconds % 3600) / 60)).padStart(2, "0");
    const seconds = String(remainingSeconds % 60).padStart(2, "0");
    countdown.textContent = `Deletes in ${hours}:${minutes}:${seconds}`;
  });
}

function startCountdownUpdates() {
  clearInterval(countdownInterval);
  if (!document.querySelectorAll(".task-countdown").length) {
    return;
  }

  updateTaskCountdowns();
  countdownInterval = setInterval(updateTaskCountdowns, 1000);
}

function getDaysUntilDue(dueDate) {
  const [year, month, day] = dueDate.split("-").map(Number);
  const due = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - today.getTime()) / 86400000);
}

function getTodayKey() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

function getStudyDays(task) {
  if (Array.isArray(task.studyDays) && task.studyDays.length > 0) {
    return task.studyDays;
  }
  return [];
}

function getScheduledDaysUntilDue(dueDate, studyDays) {
  const [year, month, day] = dueDate.split("-").map(Number);
  const due = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (due < today) {
    return 0;
  }

  let scheduledDays = 0;
  const date = new Date(today);
  while (date <= due) {
    if (studyDays.length === 0 || studyDays.includes(date.getDay())) {
      scheduledDays += 1;
    }
    date.setDate(date.getDate() + 1);
  }
  return scheduledDays;
}

function formatStudyDays(studyDays) {
  if (studyDays.length === 0) {
    return "Every day";
  }
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const sortedDays = [...new Set(studyDays)].sort((a, b) => a - b);
  return sortedDays.map((day) => names[day]).join(", ");
}

function ensureStudyTimerIsToday(task) {
  const today = getTodayKey();
  if (task.studyDate === today) {
    return false;
  }

  task.studyDate = today;
  task.studyTimeMs = 0;
  task.studyStartedAt = null;
  return true;
}

function getTaskTimeEstimate(task) {
  if (task.pages === null) {
    return { text: "Enter the total page count first", minutes: null };
  }
  if (task.difficulty === null) {
    return { text: "Choose a page difficulty", minutes: null };
  }

  const daysUntilDue = getDaysUntilDue(task.dueDate);
  if (daysUntilDue < 0) {
    return { text: "Due date passed — no daily estimate", minutes: null };
  }

  const studyDays = getStudyDays(task);
  const daysToWork = Math.max(1, getScheduledDaysUntilDue(task.dueDate, studyDays));
  const pagesPerDay = Math.ceil(task.pages / daysToWork);
  const minutesPerPage = { easy: 5, medium: 10, hard: 20 }[task.difficulty];
  const minutes = pagesPerDay * minutesPerPage;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  const estimate = hours > 0
    ? remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`
    : `${remainingMinutes} min`;
  const pageLabel = pagesPerDay === 1 ? "page" : "pages";
  return { text: `Estimated daily time: ${estimate} (${pagesPerDay} ${pageLabel}/day)`, minutes };
}

function formatEstimatedMinutes(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours > 0) {
    return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
  }
  return `${remainingMinutes} min`;
}

function updateDailyTotal() {
  const unfinishedTasks = tasks.filter((task) => !task.completed);
  const estimates = unfinishedTasks
    .map(getTaskTimeEstimate)
    .filter((estimate) => estimate.minutes !== null);
  const totalMinutes = estimates.reduce((total, estimate) => total + estimate.minutes, 0);

  dailyTotalValue.textContent = formatEstimatedMinutes(totalMinutes);
  if (unfinishedTasks.length === 0) {
    dailyTotalNote.textContent = "No unfinished tasks.";
    return;
  }

  const notEstimated = unfinishedTasks.length - estimates.length;
  dailyTotalNote.textContent = estimates.length === 0
    ? "Add page counts and choose difficulty to calculate."
    : `${estimates.length} task${estimates.length === 1 ? "" : "s"} included${notEstimated > 0 ? ` · ${notEstimated} not estimated yet` : ""}`;
}

function formatStudyDuration(milliseconds) {
  const totalSeconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function updateTaskStudyTimers() {
  let resetForNewDay = false;
  for (const task of tasks) {
    if (ensureStudyTimerIsToday(task)) {
      resetForNewDay = true;
    }
  }

  if (resetForNewDay) {
    saveTasks();
    renderTasks();
    startTaskStudyTimerUpdates();
    return;
  }

  document.querySelectorAll(".task-study-time").forEach((display) => {
    const task = tasks.find((savedTask) => savedTask.id === display.dataset.taskId);
    if (!task) {
      return;
    }

    const runningTime = task.studyStartedAt
      ? Math.max(0, Date.now() - Date.parse(task.studyStartedAt))
      : 0;
    display.textContent = formatStudyDuration(task.studyTimeMs + runningTime);
  });
}

function startTaskStudyTimerUpdates() {
  clearInterval(taskStudyInterval);
  if (!tasks.some((task) => task.studyStartedAt)) {
    return;
  }

  taskStudyInterval = setInterval(updateTaskStudyTimers, 1000);
}

function toggleTaskStudyTimer(task) {
  ensureStudyTimerIsToday(task);
  if (task.studyStartedAt) {
    task.studyTimeMs += Math.max(0, Date.now() - Date.parse(task.studyStartedAt));
    task.studyStartedAt = null;
  } else {
    task.studyStartedAt = new Date().toISOString();
  }

  saveTasks();
  renderTasks();
  startTaskStudyTimerUpdates();
}

function getPriority(pages) {
  if (pages <= 3) {
    return "low";
  }
  if (pages <= 6) {
    return "medium";
  }
  return "high";
}

function updatePriorityDisplay(task, priority) {
  if (task.pages === null) {
    priority.className = "task-priority priority-unset";
    priority.textContent = "Priority not set";
    return;
  }

  const level = getPriority(task.pages);
  priority.className = `task-priority priority-${level}`;
  priority.textContent = `${level[0].toUpperCase()}${level.slice(1)} priority · ${task.pages} page${task.pages === 1 ? "" : "s"}`;
}

function updateDailyGoal(task, dailyGoal) {
  const daysUntilDue = getDaysUntilDue(task.dueDate);

  if (task.pages === null) {
    dailyGoal.textContent = "Enter pages to calculate a daily goal";
    return;
  }

  if (daysUntilDue < 0) {
    dailyGoal.textContent = "Due date passed — no daily goal";
    return;
  }

  const studyDays = getStudyDays(task);
  const daysToWork = Math.max(1, getScheduledDaysUntilDue(task.dueDate, studyDays));
  const pagesPerDay = Math.ceil(task.pages / daysToWork);
  dailyGoal.textContent = `Do ${pagesPerDay} page${pagesPerDay === 1 ? "" : "s"} per day`;
}

function makeTaskElement(task) {
  const item = document.createElement("li");
  const daysUntilDue = getDaysUntilDue(task.dueDate);
  const urgency = !task.completed && daysUntilDue < 0
    ? " overdue"
    : !task.completed && daysUntilDue <= 3
      ? " due-soon"
      : "";
  item.className = `task-card${urgency}${task.completed ? " completed" : ""}`;

  const checkbox = document.createElement("input");
  checkbox.className = "task-checkbox";
  checkbox.type = "checkbox";
  checkbox.checked = task.completed;
  checkbox.setAttribute("aria-label", `Mark ${task.title} as completed`);
  checkbox.addEventListener("change", () => {
    task.completed = checkbox.checked;
    task.completedAt = task.completed ? new Date().toISOString() : null;
    saveTasks();
    renderTasks();
    scheduleTaskCleanup();
  });

  const editButton = document.createElement("button");
  editButton.className = "edit-button";
  editButton.type = "button";
  editButton.textContent = "✎";
  editButton.setAttribute("aria-label", `Edit ${task.title}`);
  editButton.addEventListener("click", () => openTaskForm(task));

  const details = document.createElement("div");
  details.className = "task-details";

  const name = document.createElement("span");
  name.className = "task-name";
  name.textContent = task.title;

  const due = document.createElement("span");
  due.className = "task-due";
  due.textContent = `Due ${new Date(`${task.dueDate}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;

  if (!task.completed && daysUntilDue < 0) {
    due.textContent += " · Overdue";
  } else if (!task.completed && daysUntilDue <= 3) {
    due.textContent += daysUntilDue === 0 ? " · Due today" : ` · Due in ${daysUntilDue} day${daysUntilDue === 1 ? "" : "s"}`;
  }

  details.append(name, due);

  if (task.completed) {
    const countdown = document.createElement("span");
    countdown.className = "task-countdown";
    countdown.dataset.completedAt = task.completedAt;
    details.append(countdown);
  }

  const deleteButton = document.createElement("button");
  deleteButton.className = "delete-button";
  deleteButton.type = "button";
  deleteButton.textContent = "Delete";
  deleteButton.setAttribute("aria-label", `Delete ${task.title}`);
  deleteButton.addEventListener("click", () => {
    tasks = tasks.filter((savedTask) => savedTask.id !== task.id);
    saveTasks();
    renderTasks();
    scheduleTaskCleanup();
  });

  const pagesLabel = document.createElement("label");
  pagesLabel.className = "task-pages-field";

  const pagesLabelText = document.createElement("span");
  pagesLabelText.textContent = "Pages";

  const pagesInput = document.createElement("input");
  pagesInput.className = "task-pages-input";
  pagesInput.type = "number";
  pagesInput.min = "1";
  pagesInput.step = "1";
  pagesInput.value = task.pages ?? "";
  pagesInput.placeholder = "Enter pages";
  pagesInput.setAttribute("aria-label", `Page count for ${task.title}`);

  const priority = document.createElement("span");
  updatePriorityDisplay(task, priority);

  const dailyGoal = document.createElement("span");
  dailyGoal.className = "task-daily-goal";
  updateDailyGoal(task, dailyGoal);

  const schedule = document.createElement("span");
  schedule.className = "task-study-schedule";
  schedule.textContent = `Study days: ${formatStudyDays(getStudyDays(task))}`;

  const scheduleControl = document.createElement("div");
  scheduleControl.className = "task-schedule-control";

  const scheduleButton = document.createElement("button");
  scheduleButton.className = "task-schedule-button";
  scheduleButton.type = "button";
  scheduleButton.textContent = "Choose days to study (optional)";
  scheduleButton.setAttribute("aria-expanded", "false");

  const schedulePicker = document.createElement("div");
  schedulePicker.className = "task-schedule-picker";
  schedulePicker.hidden = true;
  schedulePicker.setAttribute("aria-label", `Choose study days for ${task.title}`);

  const scheduleLabel = document.createElement("strong");
  scheduleLabel.textContent = "Study on";
  schedulePicker.append(scheduleLabel);

  const dayNames = [
    ["1", "Mon"],
    ["2", "Tue"],
    ["3", "Wed"],
    ["4", "Thu"],
    ["5", "Fri"],
    ["6", "Sat"],
    ["0", "Sun"],
  ];

  dayNames.forEach(([value, label]) => {
    const dayLabel = document.createElement("label");
    dayLabel.className = "task-schedule-day";
    const dayInput = document.createElement("input");
    dayInput.type = "checkbox";
    dayInput.value = value;
    dayInput.checked = getStudyDays(task).includes(Number(value));
    dayInput.setAttribute("aria-label", label);
    dayInput.addEventListener("change", () => {
      task.studyDays = [...schedulePicker.querySelectorAll('input[type="checkbox"]:checked')]
        .map((input) => Number(input.value));
      schedule.textContent = `Study days: ${formatStudyDays(task.studyDays)}`;
      updateDailyGoal(task, dailyGoal);
      updateTimeEstimate();
      updateDailyTotal();
      saveTasks();
    });
    dayLabel.append(dayInput, document.createTextNode(label));
    schedulePicker.append(dayLabel);
  });

  scheduleButton.addEventListener("click", () => {
    const isOpening = schedulePicker.hidden;
    document.querySelectorAll(".task-schedule-picker").forEach((picker) => {
      picker.hidden = true;
    });
    document.querySelectorAll(".task-schedule-button").forEach((button) => {
      button.setAttribute("aria-expanded", "false");
    });
    schedulePicker.hidden = !isOpening;
    scheduleButton.setAttribute("aria-expanded", String(isOpening));
  });

  scheduleControl.append(schedule, scheduleButton, schedulePicker);

  pagesInput.addEventListener("input", () => {
    const pages = pagesInput.value === "" ? null : Number(pagesInput.value);
    if (pages !== null && (!Number.isInteger(pages) || pages < 1)) {
      pagesInput.setCustomValidity("Enter a whole number of 1 or more.");
      return;
    }

    pagesInput.setCustomValidity("");
    task.pages = pages;
    updatePriorityDisplay(task, priority);
    updateDailyGoal(task, dailyGoal);
    updateTimeEstimate();
    updateDailyTotal();
    saveTasks();
  });
  pagesInput.addEventListener("change", () => {
    if (!pagesInput.checkValidity()) {
      pagesInput.reportValidity();
    }
  });

  pagesLabel.append(pagesLabelText, pagesInput);

  const difficultyLabel = document.createElement("label");
  difficultyLabel.className = "task-difficulty-field";
  difficultyLabel.textContent = "Page difficulty";

  const difficultySelect = document.createElement("select");
  difficultySelect.className = "task-difficulty-select";
  difficultySelect.setAttribute("aria-label", `Page difficulty for ${task.title}`);
  const difficultyOptions = [
    ["", "Choose difficulty"],
    ["easy", "Easy · 5 min/page"],
    ["medium", "Medium · 10 min/page"],
    ["hard", "Hard · 20 min/page"],
  ];
  difficultyOptions.forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    difficultySelect.append(option);
  });
  difficultySelect.value = task.difficulty ?? "";
  difficultySelect.addEventListener("change", () => {
    task.difficulty = difficultySelect.value || null;
    updateTimeEstimate();
    updateDailyTotal();
    saveTasks();
  });
  difficultyLabel.append(difficultySelect);

  const estimate = document.createElement("span");
  estimate.className = "task-time-estimate";

  function updateTimeEstimate() {
    const result = getTaskTimeEstimate(task);
    estimate.textContent = result.text;
    estimate.classList.toggle("estimate-unavailable", result.minutes === null);
  }

  updateTimeEstimate();

  const studySession = document.createElement("div");
  studySession.className = "task-study-session";

  const studyTimeLabel = document.createElement("span");
  studyTimeLabel.className = "task-study-label";
  studyTimeLabel.textContent = "Today's study time";

  const studyTime = document.createElement("span");
  studyTime.className = "task-study-time";
  studyTime.dataset.taskId = task.id;

  const studyButton = document.createElement("button");
  studyButton.className = "button button-quiet task-study-button";
  studyButton.type = "button";
  studyButton.textContent = task.studyStartedAt ? "Stop today's timer" : "Start today's timer";
  studyButton.setAttribute("aria-label", `${task.studyStartedAt ? "Stop" : "Start"} today's study timer for ${task.title}`);
  studyButton.addEventListener("click", () => toggleTaskStudyTimer(task));

  studySession.append(estimate, studyTimeLabel, studyTime, studyButton);

  const sideActions = document.createElement("div");
  sideActions.className = "task-side-actions";
  sideActions.append(studySession, deleteButton);

  const mainRow = document.createElement("div");
  mainRow.className = "task-main-row";
  mainRow.append(editButton, checkbox, details, sideActions);

  const taskFooter = document.createElement("div");
  taskFooter.className = "task-footer";
  taskFooter.append(pagesLabel, priority, dailyGoal, difficultyLabel, scheduleControl);

  item.append(mainRow, taskFooter);
  return item;
}

function renderTasks() {
  const tasksInView = tasks
    .filter((task) => task.completed === (currentView === "completed"))
    .sort((first, second) => first.dueDate.localeCompare(second.dueDate));
  const searchTerm = taskSearchInput.value.trim().toLowerCase();
  const visibleTasks = tasksInView.filter((task) => task.title.toLowerCase().includes(searchTerm));
  taskList.replaceChildren(...visibleTasks.map(makeTaskElement));
  const isTimerView = currentView === "timer";
  taskSearchField.hidden = isTimerView;
  taskList.hidden = isTimerView;
  emptyState.hidden = isTimerView || visibleTasks.length > 0;
  emptyState.textContent = tasksInView.length > 0 && visibleTasks.length === 0
    ? "No tasks match your search."
    : currentView === "completed"
      ? "No completed work yet. Check off a task when you're done!"
      : "No tasks yet. Add one to get started!";
  timerPanel.hidden = !isTimerView;

  tasksCount.textContent = tasks.filter((task) => !task.completed).length;
  completedCount.textContent = tasks.filter((task) => task.completed).length;
  updateDailyTotal();
  viewTitle.textContent = isTimerView ? "Timer" : currentView === "completed" ? "Completed Work" : "Tasks";
  addTaskButton.hidden = currentView !== "tasks";
  addTaskHint.hidden = currentView !== "tasks";

  tabs.forEach((tab) => {
    const isActive = tab.dataset.view === currentView;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-pressed", String(isActive));
  });

  startCountdownUpdates();
  updateTaskStudyTimers();
  startTaskStudyTimerUpdates();
  setInterval(updateDailyTotal, 60000);
  updateTimerDisplay();
}

function closeTaskForm() {
  taskForm.hidden = true;
  taskForm.reset();
  taskNameInput.setCustomValidity("");
  editingTaskId = null;
  taskFormTitle.textContent = "Add a task";
  taskSubmitButton.textContent = "Save task";
}

function openTaskForm(task = null) {
  editingTaskId = task?.id ?? null;
  taskFormTitle.textContent = editingTaskId === null ? "Add a task" : "Edit task";
  taskSubmitButton.textContent = editingTaskId === null ? "Save task" : "Save changes";
  taskNameInput.value = task?.title ?? "";
  taskDueDateInput.value = task?.dueDate ?? "";
  taskForm.hidden = false;
  taskNameInput.focus();
}

addTaskButton.addEventListener("click", () => {
  openTaskForm();
});

helpButton.addEventListener("click", () => {
  setHelpVisible(helpPanel.hidden);
});

helpCloseButton.addEventListener("click", () => {
  setHelpVisible(false);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !helpPanel.hidden) {
    setHelpVisible(false);
  }
  if (event.key === "Escape") {
    document.querySelectorAll(".task-schedule-picker").forEach((picker) => {
      picker.hidden = true;
    });
    document.querySelectorAll(".task-schedule-button").forEach((button) => {
      button.setAttribute("aria-expanded", "false");
    });
  }
});

document.addEventListener("click", (event) => {
  if (event.target.closest(".task-schedule-control")) {
    return;
  }
  document.querySelectorAll(".task-schedule-picker").forEach((picker) => {
    picker.hidden = true;
  });
  document.querySelectorAll(".task-schedule-button").forEach((button) => {
    button.setAttribute("aria-expanded", "false");
  });
});

document.querySelector("#cancel-task-button").addEventListener("click", closeTaskForm);

taskNameInput.addEventListener("input", () => {
  taskNameInput.setCustomValidity("");
});

taskSearchInput.addEventListener("input", renderTasks);

timerHoursInput.addEventListener("input", updateTimerDuration);
timerMinutesInput.addEventListener("input", updateTimerDuration);
timerSecondsInput.addEventListener("input", updateTimerDuration);
timerStartButton.addEventListener("click", startTimer);
timerPauseButton.addEventListener("click", pauseTimer);
timerResetButton.addEventListener("click", resetTimer);
timerClearButton.addEventListener("click", clearTimer);

taskForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = taskNameInput.value.trim();

  if (!title) {
    taskNameInput.setCustomValidity("Enter a task name.");
    taskNameInput.reportValidity();
    return;
  }

  if (editingTaskId !== null) {
    const task = tasks.find((savedTask) => savedTask.id === editingTaskId);
    if (!task) {
      showStatus("That task couldn't be found. Close the form and try again.");
      closeTaskForm();
      return;
    }

    task.title = title;
    task.dueDate = taskDueDateInput.value;
  } else {
    let id;
    do {
      id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    } while (tasks.some((task) => task.id === id));

    tasks.push({
      id,
      title,
      dueDate: taskDueDateInput.value,
      pages: null,
      difficulty: null,
      completed: false,
      completedAt: null,
      studyDate: getTodayKey(),
      studyTimeMs: 0,
      studyStartedAt: null,
      studyDays: [],
    });
  }

  saveTasks();
  closeTaskForm();
  renderTasks();
  scheduleTaskCleanup();
});

tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    currentView = tab.dataset.view;
    closeTaskForm();
    renderTasks();
  });
});

if (removeExpiredTasks() || shouldSaveLoadedTasks) {
  saveTasks();
}

timerHoursInput.value = Math.floor(timerState.durationMs / (60 * 60 * 1000));
timerMinutesInput.value = Math.floor((timerState.durationMs % (60 * 60 * 1000)) / (60 * 1000));
timerSecondsInput.value = Math.floor((timerState.durationMs % (60 * 1000)) / 1000);
renderTasks();
scheduleTaskCleanup();
updateTimerDisplay();
if (timerState.running) {
  timerInterval = setInterval(updateTimerDisplay, 250);
}
startTaskStudyTimerUpdates();
