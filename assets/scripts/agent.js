(() => {
  const DEFAULT_STEP_IDS = ["ms_bachelor", "ms_3tech", "ms_eventlab", "ms_aislab"];
  const STEP_DURATION = 4500;
  const TYPE_DELAY = 24;
  const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const STRINGS = {
    it: {
      kicker: "CONTROL ROOM // PORTFOLIO",
      heading: "Una carriera, quattro prove.",
      intro: "Dalle basi in informatica ai progetti immersivi: prove reali, in 30 secondi.",
      routeLabel: total => `PERCORSO // ${total} TAPPE`,
      currentStep: (index, total) => `Tappa ${index} di ${total}`,
      finaleRoute: "Prossima idea",
      finaleEyebrow: "FINE TRASMISSIONE // TOCCA A TE",
      finaleTitle: "Cosa dovremmo costruire insieme?",
      finaleIntro: "Scegli un punto di partenza. Il messaggio resta tuo.",
      organizationFallback: "",
      pause: "Pausa",
      resume: "Riprendi",
      restart: "Ricomincia",
      typingLabel: "Sto raccontando questa tappa",
      pausedLabel: "Tour in pausa",
      contact: "Scrivimi",
      contactIntro: "Cosa dovremmo costruire insieme?",
      empty: "Le tappe del percorso non sono disponibili al momento.",
      finished: "Percorso completato",
      soundOn: "Suoni: on",
      soundOff: "Suoni: off",
      soundAriaOn: "Disattiva suoni",
      soundAriaOff: "Attiva suoni",
      topics: [
        { value: "XR / VR", label: "XR / VR" },
        { value: "AI / software", label: "AI / software" },
        { value: "Ruolo / opportunità", label: "Ruolo / opportunità" },
        { value: "Un'altra idea", label: "Un'altra idea" }
      ],
      subject: topic => `Agent: ${topic}`,
      viewStep: title => `Apri ${title}`
    },
    en: {
      kicker: "CONTROL ROOM // PORTFOLIO",
      heading: "One career. Four proofs.",
      intro: "From computer science foundations to immersive projects: real work, in 30 seconds.",
      routeLabel: total => `SIGNAL PATH // ${total} STEPS`,
      currentStep: (index, total) => `Step ${index} of ${total}`,
      finaleRoute: "Next idea",
      finaleEyebrow: "TRANSMISSION COMPLETE // YOUR MOVE",
      finaleTitle: "What should we build together?",
      finaleIntro: "Choose a place to start. The message stays yours.",
      organizationFallback: "",
      pause: "Pause",
      resume: "Resume",
      restart: "Restart",
      typingLabel: "Presenting this milestone",
      pausedLabel: "Tour paused",
      contact: "Contact me",
      contactIntro: "What should we build next?",
      empty: "Journey milestones are not available right now.",
      finished: "Journey complete",
      soundOn: "Sound: on",
      soundOff: "Sound: off",
      soundAriaOn: "Turn sound off",
      soundAriaOff: "Turn sound on",
      topics: [
        { value: "XR / VR", label: "XR / VR" },
        { value: "AI / software", label: "AI / software" },
        { value: "Role / opportunity", label: "Role / opportunity" },
        { value: "Another idea", label: "Another idea" }
      ],
      subject: topic => `Agent: ${topic}`,
      viewStep: title => `Open ${title}`
    }
  };

  const elements = {};
  let phase = "idle";
  let steps = [];
  let currentIndex = 0;
  let finaleUnlocked = false;
  let typedCharacters = 0;
  let currentBody = "";
  let remainingTime = STEP_DURATION;
  let advanceTimeout = null;
  let typingInterval = null;
  let deadline = 0;
  let audioContext = null;
  let soundEnabled = false;

  function getLanguage() {
    return window.portfolioApp?.state?.lang === "en" ? "en" : "it";
  }

  function getStrings() {
    return STRINGS[getLanguage()];
  }

  function getAgentGuideConfig() {
    const data = window.portfolioApp?.state?.data;
    const milestones = Array.isArray(data?.milestones) ? data.milestones : [];
    const validIds = new Set(milestones.map(milestone => milestone.id));
    const requestedIds = Array.isArray(data?.agentGuide?.milestoneIds)
      ? data.agentGuide.milestoneIds
      : DEFAULT_STEP_IDS;
    const seen = new Set();
    const milestoneIds = requestedIds.filter(id => {
      if (typeof id !== "string" || !validIds.has(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    return { milestoneIds };
  }

  function saveAgentGuideConfig(candidate) {
    const state = window.portfolioApp?.state;
    if (!state?.adminUnlocked || !state.data) return false;

    const validIds = new Set((state.data.milestones || []).map(milestone => milestone.id));
    const requestedIds = Array.isArray(candidate?.milestoneIds) ? candidate.milestoneIds : [];
    const seen = new Set();
    const milestoneIds = requestedIds.filter(id => {
      if (typeof id !== "string" || !validIds.has(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (milestoneIds.length === 0) return false;

    state.data.agentGuide = { milestoneIds };
    refreshLanguage();
    return true;
  }

  function getSteps() {
    const milestones = window.portfolioApp?.state?.data?.milestones || [];
    const language = getLanguage();
    return getAgentGuideConfig().milestoneIds.flatMap(id => {
      const milestone = milestones.find(item => item.id === id);
      if (!milestone) return [];

      const story = language === "en"
        ? (String(milestone.agentStoryEn || "").trim() || String(milestone.summaryEn || "").trim() || String(milestone.agentStoryIt || "").trim() || String(milestone.summaryIt || "").trim())
        : (String(milestone.agentStoryIt || "").trim() || String(milestone.summaryIt || "").trim() || String(milestone.agentStoryEn || "").trim() || String(milestone.summaryEn || "").trim());
      const titleIt = milestone.titleIt || milestone.titleEn || milestone.id;
      const titleEn = milestone.titleEn || milestone.titleIt || milestone.id;
      return [{
        id,
        milestone,
        title: language === "en" ? titleEn : titleIt,
        body: String(story).trim(),
        media: {
          poster: String(milestone.mediaUrl || "").trim(),
          animated: String(milestone.agentMediaUrl || "").trim(),
          alt: { it: titleIt, en: titleEn },
          caption: { it: milestone.organization || "", en: milestone.organization || "" }
        },
        year: milestone.year || "",
        organization: milestone.organization || ""
      }];
    });
  }

  function getCurrentStep() {
    return steps[currentIndex];
  }

  function renderTopics() {
    const strings = getStrings();
    elements.topicList.replaceChildren();
    strings.topics.forEach((topic, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "agent-topic-button min-h-[42px] rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-mono font-semibold text-slate-700 transition hover:border-sky-500 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2";
      button.style.setProperty("--topic-index", index);
      button.disabled = phase !== "finale" || !elements.topicList.classList.contains("is-ready");
      button.textContent = topic.label;
      button.addEventListener("click", () => openContact(topic.value));
      elements.topicList.append(button);
    });
  }

  function typeFinaleText(element, text, onComplete) {
    if (REDUCED_MOTION) {
      element.textContent = text;
      element.dataset.typing = "false";
      onComplete();
      return;
    }

    let characterCount = 0;
    element.textContent = "";
    element.dataset.typing = "true";
    typingInterval = window.setInterval(() => {
      characterCount += 1;
      element.textContent = text.slice(0, characterCount);
      if (characterCount % 8 === 0) playKeyTick();
      if (characterCount >= text.length) {
        window.clearInterval(typingInterval);
        typingInterval = null;
        element.dataset.typing = "false";
        onComplete();
      }
    }, TYPE_DELAY);
  }

  function revealFinale() {
    const strings = getStrings();
    elements.topicList.classList.remove("is-ready");
    elements.finaleTitle.textContent = "";
    elements.finaleIntro.textContent = "";
    renderTopics();
    elements.announcement.textContent = "";

    typeFinaleText(elements.finaleTitle, strings.finaleTitle, () => {
      elements.announcement.textContent = strings.finaleTitle;
      typeFinaleText(elements.finaleIntro, strings.finaleIntro, () => {
        elements.announcement.textContent = `${strings.finaleTitle}. ${strings.finaleIntro}`;
        elements.topicList.classList.add("is-ready");
        elements.topicList.querySelectorAll("button").forEach(button => {
          button.disabled = false;
        });
      });
    });
  }

  function renderMedia(step) {
    if (!step?.media) return;
    const language = getLanguage();
    const source = phase === "running" && !REDUCED_MOTION && step.media.animated
      ? step.media.animated
      : step.media.poster;
    if (!source) {
      elements.mediaFrame.classList.add("hidden");
      elements.media.removeAttribute("src");
      return;
    }
    elements.mediaFrame.classList.remove("hidden");
    const encodedSource = encodeURI(source);
    if (elements.media.getAttribute("src") !== encodedSource) {
      elements.media.src = encodedSource;
    }
    elements.media.alt = step.media.alt[language];
    elements.mediaLabel.textContent = step.media.caption[language];
    elements.mediaIndex.textContent = `${String(currentIndex + 1).padStart(2, "0")} / ${String(steps.length).padStart(2, "0")}`;
  }

  function playKeyTick() {
    if (!soundEnabled || !audioContext || audioContext.state !== "running") return;
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(760 + Math.random() * 180, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.018, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.04);
  }

  async function toggleSound() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioContext) audioContext = new AudioContextClass();
    if (audioContext.state === "suspended") await audioContext.resume();
    soundEnabled = !soundEnabled;
    updateControls();
    playKeyTick();
  }

  function stopTimers() {
    window.clearTimeout(advanceTimeout);
    window.clearInterval(typingInterval);
    advanceTimeout = null;
    typingInterval = null;
  }

  function updateControls() {
    const strings = getStrings();
    const paused = phase === "paused";
    elements.toggle.textContent = paused ? strings.resume : strings.pause;
    elements.toggle.setAttribute("aria-pressed", String(paused));
    elements.toggle.disabled = phase === "idle" || phase === "complete" || phase === "finale" || steps.length === 0;
    elements.status.textContent = phase === "complete" || phase === "finale"
      ? strings.finished
      : paused
        ? strings.pausedLabel
        : strings.typingLabel;
    elements.restart.disabled = steps.length === 0;
    elements.soundToggle.setAttribute("aria-label", soundEnabled ? strings.soundAriaOn : strings.soundAriaOff);
    elements.soundToggle.title = soundEnabled ? strings.soundAriaOn : strings.soundAriaOff;
    elements.soundToggle.setAttribute("aria-pressed", String(soundEnabled));
    elements.soundToggle.classList.toggle("is-on", soundEnabled);
    elements.soundToggle.classList.toggle("is-muted", !soundEnabled);
  }

  function renderStepList() {
    const strings = getStrings();
    elements.stepList.replaceChildren();
    const route = steps.map((step, index) => ({ ...step, index, isFinale: false }));
    if (finaleUnlocked) {
      route.push({ title: strings.finaleRoute, year: "", index: steps.length, isFinale: true });
    }

    route.forEach(step => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "agent-step w-full flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3 text-left text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2";
      button.setAttribute("aria-label", step.isFinale ? step.title : strings.viewStep(step.title));
      button.setAttribute("aria-current", step.isFinale ? String(phase === "finale" ? "step" : "false") : String(step.index === currentIndex && phase !== "finale" ? "step" : "false"));
      button.dataset.agentStep = String(step.index);

      const number = document.createElement("span");
      number.className = "flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold";
      number.textContent = String(step.index + 1).padStart(2, "0");

      const text = document.createElement("span");
      text.className = "min-w-0 flex-1";

      const year = document.createElement("span");
      year.className = "block font-mono text-[10px] text-slate-500";
      year.textContent = step.isFinale ? strings.finaleEyebrow : step.year;

      const title = document.createElement("span");
      title.className = "block truncate text-xs font-semibold";
      title.textContent = step.title;

      text.append(year, title);
      button.append(number, text);
      button.addEventListener("click", () => step.isFinale ? showFinale() : selectStep(step.index));
      elements.stepList.append(button);
    });
  }

  function renderCurrentStep(animate = true) {
    const step = getCurrentStep();
    const strings = getStrings();
    const showingFinale = phase === "finale";

    elements.storyStage.hidden = showingFinale;
    elements.finale.hidden = !showingFinale;
    if (showingFinale) {
      stopTimers();
      elements.finaleEyebrow.textContent = strings.finaleEyebrow;
      elements.progressFill.style.width = "100%";
      elements.progress.setAttribute("aria-valuenow", String(steps.length));
      renderMedia(step);
      renderStepList();
      revealFinale();
      updateControls();
      return;
    }

    if (!step) {
      elements.title.textContent = strings.empty;
      elements.organization.textContent = "";
      elements.copy.textContent = "";
      elements.announcement.textContent = strings.empty;
      elements.progressFill.style.width = "0%";
      elements.progress.setAttribute("aria-valuenow", "0");
      elements.stepCount.textContent = "0 / 0";
      renderStepList();
      updateControls();
      return;
    }

    currentBody = step.body;
    typedCharacters = animate && !REDUCED_MOTION ? 0 : currentBody.length;
    elements.year.textContent = step.year;
    elements.title.textContent = step.title;
    elements.organization.textContent = step.organization;
    elements.copy.textContent = currentBody.slice(0, typedCharacters);
    elements.copy.dataset.typing = String(typedCharacters < currentBody.length);
    elements.announcement.textContent = `${step.title}. ${currentBody}`;
    elements.stepCount.textContent = strings.currentStep(currentIndex + 1, steps.length);
    elements.progressFill.style.width = `${((currentIndex + 1) / steps.length) * 100}%`;
    elements.progress.setAttribute("aria-valuenow", String(currentIndex + 1));
    renderMedia(step);
    renderStepList();
    renderTopics();
    updateControls();
  }

  function startTyping() {
    if (REDUCED_MOTION || typedCharacters >= currentBody.length || typingInterval) return;
    elements.copy.dataset.typing = "true";
    typingInterval = window.setInterval(() => {
      typedCharacters = Math.min(typedCharacters + 1, currentBody.length);
      elements.copy.textContent = currentBody.slice(0, typedCharacters);
      if (typedCharacters % 8 === 0) playKeyTick();
      if (typedCharacters >= currentBody.length) {
        window.clearInterval(typingInterval);
        typingInterval = null;
        elements.copy.dataset.typing = "false";
      }
    }, TYPE_DELAY);
  }

  function scheduleAdvance(delay = STEP_DURATION) {
    window.clearTimeout(advanceTimeout);
    remainingTime = delay;
    deadline = Date.now() + delay;
    advanceTimeout = window.setTimeout(advance, delay);
  }

  function beginStep(index, { animate = true, autoAdvance = true } = {}) {
    stopTimers();
    currentIndex = index;
    remainingTime = STEP_DURATION;
    renderCurrentStep(animate);
    startTyping();
    if (autoAdvance) {
      phase = "running";
      updateControls();
      scheduleAdvance();
    }
  }

  function advance() {
    advanceTimeout = null;
    if (phase !== "running") return;

    if (currentIndex < steps.length - 1) {
      beginStep(currentIndex + 1);
      return;
    }

    stopTimers();
    finaleUnlocked = true;
    phase = "finale";
    renderCurrentStep(false);
    updateControls();
  }

  function showFinale() {
    if (!finaleUnlocked) return;
    stopTimers();
    phase = "finale";
    renderCurrentStep(false);
  }

  function startTour() {
    stopTimers();
    elements.topicList.classList.remove("is-ready");
    steps = getSteps();
    currentIndex = 0;
    phase = steps.length ? "running" : "idle";
    renderCurrentStep(true);
    if (steps.length) {
      startTyping();
      scheduleAdvance();
    }
  }

  function pauseTour() {
    if (phase !== "running") return;
    remainingTime = Math.max(0, deadline - Date.now());
    phase = "paused";
    window.clearTimeout(advanceTimeout);
    window.clearInterval(typingInterval);
    advanceTimeout = null;
    typingInterval = null;
    renderMedia(getCurrentStep());
    updateControls();
  }

  function resumeTour() {
    if (phase !== "paused") return;
    phase = "running";
    renderMedia(getCurrentStep());
    startTyping();
    updateControls();
    scheduleAdvance(remainingTime || STEP_DURATION);
  }

  function selectStep(index) {
    if (!steps[index]) return;
    stopTimers();
    phase = "paused";
    beginStep(index, { animate: true, autoAdvance: false });
    phase = "paused";
    startTyping();
    updateControls();
  }

  function focusContactForm() {
    const panel = document.getElementById("contact-form-panel");
    const title = document.getElementById("cont-form-title");
    if (!panel) return;

    panel.classList.remove("agent-contact-highlight");
    void panel.offsetWidth;
    panel.classList.add("agent-contact-highlight");
    panel.scrollIntoView({ behavior: REDUCED_MOTION ? "auto" : "smooth", block: "center" });
    if (title) title.focus({ preventScroll: true });
  }

  function openContact(topic) {
    stopTimers();
    phase = "complete";
    if (topic) {
      const subject = document.getElementById("msg-subject");
      if (subject) subject.value = getStrings().subject(topic);
    }
    window.portfolioApp?.switchView("contatti", true, false);
    window.requestAnimationFrame(focusContactForm);
  }

  function toggleTour() {
    if (phase === "running") pauseTour();
    else if (phase === "paused") resumeTour();
  }

  function restartTour() {
    if (phase === "idle" && !steps.length) steps = getSteps();
    startTour();
  }

  function onViewChange(event) {
    const viewId = event.detail?.viewId;
    if (viewId === "agent" && phase === "idle") {
      document.body.classList.add("agent-mode");
      startTour();
      return;
    }
    document.body.classList.toggle("agent-mode", viewId === "agent");
    if (viewId !== "agent" && phase !== "idle") {
      stopTimers();
      phase = "idle";
      steps = [];
      elements.media.removeAttribute("src");
    }
  }

  function refreshLanguage() {
    if (!elements.root) return;
    const strings = getStrings();
    elements.kicker.textContent = strings.kicker;
    if (elements.heading) elements.heading.textContent = strings.heading;
    if (elements.intro) elements.intro.textContent = strings.intro;
    elements.soundToggle.setAttribute("aria-label", soundEnabled ? strings.soundAriaOn : strings.soundAriaOff);
    elements.soundToggle.title = soundEnabled ? strings.soundAriaOn : strings.soundAriaOff;
    if (phase !== "idle") {
      steps = getSteps();
      currentIndex = Math.min(currentIndex, Math.max(0, steps.length - 1));
      renderCurrentStep(true);
      if (phase === "running") {
        startTyping();
        scheduleAdvance(Math.max(0, deadline - Date.now()) || STEP_DURATION);
      } else if (phase === "paused") {
        startTyping();
      }
    } else {
      steps = getSteps();
      renderCurrentStep(false);
    }
    elements.routeLabel.textContent = strings.routeLabel(steps.length);
  }

  function init() {
    elements.root = document.getElementById("view-agent");
    if (!elements.root) return;

    elements.kicker = document.getElementById("agent-kicker");
    elements.heading = document.getElementById("agent-heading");
    elements.intro = document.getElementById("agent-intro");
    elements.routeLabel = document.getElementById("agent-route-label");
    elements.stepList = document.getElementById("agent-step-list");
    elements.status = document.getElementById("agent-status");
    elements.toggle = document.getElementById("agent-toggle");
    elements.restart = document.getElementById("agent-restart");
    elements.stepCount = document.getElementById("agent-step-count");
    elements.progress = document.getElementById("agent-progress");
    elements.progressFill = document.getElementById("agent-progress-fill");
    elements.year = document.getElementById("agent-year");
    elements.title = document.getElementById("agent-step-title");
    elements.organization = document.getElementById("agent-organization");
    elements.copy = document.getElementById("agent-copy");
    elements.announcement = document.getElementById("agent-announcement");
    elements.mediaFrame = document.getElementById("agent-media-frame");
    elements.topicList = document.getElementById("agent-topic-list");
    elements.storyStage = document.getElementById("agent-story-stage");
    elements.finale = document.getElementById("agent-finale");
    elements.finaleEyebrow = document.getElementById("agent-finale-eyebrow");
    elements.finaleTitle = document.getElementById("agent-finale-title");
    elements.finaleIntro = document.getElementById("agent-finale-intro");
    elements.media = document.getElementById("agent-media");
    elements.mediaLabel = document.getElementById("agent-media-label");
    elements.mediaIndex = document.getElementById("agent-media-index");
    elements.soundToggle = document.getElementById("agent-sound-toggle");

    elements.toggle.addEventListener("click", toggleTour);
    elements.restart.addEventListener("click", restartTour);
    elements.soundToggle.addEventListener("click", toggleSound);
    window.addEventListener("portfolio:viewchange", onViewChange);
    window.addEventListener("portfolio:languagechange", refreshLanguage);

    refreshLanguage();
    const isAgentActive = window.portfolioApp?.state?.activeView === "agent";
    document.body.classList.toggle("agent-mode", isAgentActive);
    if (isAgentActive) startTour();
  }

  window.portfolioAgent = { refreshLanguage, startTour, getAdminConfig: getAgentGuideConfig, saveAdminConfig: saveAgentGuideConfig};
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();