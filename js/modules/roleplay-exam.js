/* ==========================================================================
   QEnglish - PEN301 Speaking Role Play Examination Simulator (Mode 4)
   - 10 Official PEN301 Units & Cards (2-column authentic textbook layout)
   - True Cryptographic Random Role Assignment (Student A / Student B)
   - Strict 2-Minute Preparation Timer (NEVER auto-starts speaking at 00:00)
   - Part 1: Student A / Student B Interactive Role Play (Isolated AI Context)
   - Part 2: Teacher Examiner Interview (Isolated AI Context + Full Part 1 Memory)
   - Live Synchronized AI Subtitles + Real 0.5x–2.0x Voice Speed + Manual Record-to-Send
   - Comprehensive 10-Section PEN301 Evaluation (/10 + CEFR + Grammar Table + Model Answers)
   - My Role Play History with Cloud Multi-Device Sync (Supabase Snapshot + Realtime CDC)
   ========================================================================== */

const RP_STEPS = [
    { key: "units", label: "SELECT UNIT" },
    { key: "topics", label: "SELECT TOPIC" },
    { key: "role", label: "ASSIGN ROLE" },
    { key: "prep", label: "PREPARATION" },
    { key: "part1", label: "PART 1" },
    { key: "part2", label: "PART 2" },
    { key: "results", label: "RESULTS" }
];

const RP_PREP_DEFAULT_SECONDS = 120;
const RP_MAX_REC_DURATION_SEC = 300;
const RP_WARN_REC_DURATION_SEC = 270;

let rpState = {
    screen: "units", // 'units' | 'topics' | 'prep' | 'part1' | 'part1-done' | 'part2' | 'results' | 'history'
    selectedUnitNumber: null,
    selectedTopicId: null,
    userRole: null, // 'A' | 'B' (immutable for the active exam)
    aiRole: null,   // 'B' | 'A'
    roleLocked: false,

    // Preparation Timer
    prepStatus: "idle", // 'idle' | 'running' | 'finished'
    prepRemainingSec: RP_PREP_DEFAULT_SECONDS,
    prepTimerId: null,
    showFullOriginalCard: false,
    checkedPromptIndices: [],

    // Exam Transcripts (never cleared when moving Part 1 -> Part 2!)
    part1Turns: [], // { role: 'ai'|'user', speakerLabel, text, at, durationSec, confidence }
    part2Turns: [], // { role: 'teacher'|'user', speakerLabel, text, at, durationSec, confidence }
    part1StartedAt: 0,
    part1EndedAt: 0,
    part2StartedAt: 0,
    part2EndedAt: 0,

    // Offline fallback counters
    aiOfflinePromptIdx: 0,
    teacherOfflineQIdx: 0,

    // Active Voice Turn State Machine: IDLE | RECORDING | PROCESSING | AI_SPEAKING | READY | ERROR
    voiceState: "IDLE",
    voiceError: null,
    pendingRetryTurn: null,

    // Live Synchronized AI Subtitle state
    subtitleSpeaker: "",
    subtitleText: "",
    subtitleHighlightChar: 0,
    subtitleFallbackTimer: null,
    subtitleHasBoundaryEvent: false,

    // Evaluation & History viewing
    currentEval: null,
    currentAttemptRecord: null,
    viewingHistoryAttemptId: null,
    historyUnitFilter: "all",
    isEvaluating: false,

    // Role Play V2: Fixed Mic Dock & Smart Q&A Builder (A1-C2)
    mobileTextInputOpen: false,
    qaBuilderActiveLevel: "A1", // 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | 'FAV'
    qaBuilderLoading: false,
    qaBuilderLoadingLevels: [],
    qaBuilderError: ""
};

// Isolated Manual Recording Handles for Role Play (silence-proof, zero auto-send)
let rpRecSessionId = 0;
let rpRecInstance = null;
let rpRecMediaStream = null;
let rpRecMediaRecorder = null;
let rpRecAudioChunks = [];
let rpRecStoppingAction = null; // null | 'send' | 'cancel' | 'cap'
let rpRecRestartTimer = null;
let rpRecDurationTimer = null;
let rpRecStartMs = 0;
let rpRecElapsedSec = 0;
let rpRecCapReached = false;
let rpCommittedChunks = [];
let rpSegmentFinal = "";
let rpSegmentInterim = "";
let rpConfidenceSum = 0;
let rpConfidenceCount = 0;
let rpSendFlushResolver = null;
let rpSendLock = false;

/* ==================== STORAGE & CLOUD SYNC HELPERS ==================== */
function getRolePlayUnits() {
    return typeof PEN301_ROLEPLAY_UNITS !== "undefined" && Array.isArray(PEN301_ROLEPLAY_UNITS)
        ? PEN301_ROLEPLAY_UNITS
        : [];
}

function getRolePlayUnitByNumber(unitNum) {
    return getRolePlayUnits().find(u => Number(u.unitNumber) === Number(unitNum)) || null;
}

function getRolePlayTopicById(topicId) {
    for (const u of getRolePlayUnits()) {
        const found = (u.topics || []).find(t => t.id === topicId);
        if (found) return { unit: u, topic: found };
    }
    const aiCard = getCustomRolePlayCards().find(c => c && c.id === topicId);
    if (aiCard) {
        return {
            unit: {
                unitNumber: 0,
                id: aiCard.id,
                unitTitle: aiCard.unitTitle || `AI ROLE PLAY – ${String(aiCard.shortTitle || "CUSTOM").toUpperCase()}`,
                shortTitle: aiCard.shortTitle || aiCard.cardTitle,
                cefrLevel: aiCard.cefrLevel || "B1",
                isAiGenerated: true
            },
            topic: aiCard
        };
    }
    return { unit: null, topic: null };
}

function getCustomRolePlayCards() {
    const sp = typeof getSpeakingState === "function" ? getSpeakingState() : {};
    const delSet = new Set((Array.isArray(sp.deletedCustomRolePlayCardIds) ? sp.deletedCustomRolePlayCardIds : []).map(String));
    const list = Array.isArray(sp.customRolePlayCards) ? sp.customRolePlayCards : [];
    return list
        .filter(c => c && c.id && !delSet.has(String(c.id)))
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

function saveCustomRolePlayCard(card) {
    if (!card || !card.id) return;
    const sp = typeof getSpeakingState === "function" ? getSpeakingState() : { history: [] };
    if (!Array.isArray(sp.customRolePlayCards)) sp.customRolePlayCards = [];
    if (!Array.isArray(sp.deletedCustomRolePlayCardIds)) sp.deletedCustomRolePlayCardIds = [];
    sp.deletedCustomRolePlayCardIds = sp.deletedCustomRolePlayCardIds.filter(id => String(id) !== String(card.id));
    sp.customRolePlayCards = [
        card,
        ...sp.customRolePlayCards.filter(c => c && String(c.id) !== String(card.id))
    ].slice(0, 100);
    if (typeof saveSpeakingState === "function") saveSpeakingState(sp);
}

function deleteCustomRolePlayCard(cardId) {
    if (!cardId) return;
    if (!confirm("Bạn có chắc muốn xóa đề Role Play AI này khỏi thư viện (đồng bộ đa thiết bị)?")) return;
    const sp = typeof getSpeakingState === "function" ? getSpeakingState() : { history: [] };
    if (!Array.isArray(sp.customRolePlayCards)) sp.customRolePlayCards = [];
    if (!Array.isArray(sp.deletedCustomRolePlayCardIds)) sp.deletedCustomRolePlayCardIds = [];
    sp.customRolePlayCards = sp.customRolePlayCards.filter(c => c && String(c.id) !== String(cardId));
    if (!sp.deletedCustomRolePlayCardIds.includes(String(cardId))) {
        sp.deletedCustomRolePlayCardIds.push(String(cardId));
    }
    if (typeof saveSpeakingState === "function") saveSpeakingState(sp);
    showToast("🗑️ Đã xóa đề Role Play AI khỏi thư viện.", "warning");
    renderRolePlayScreen();
}

function getRolePlayHistory() {
    const sp = typeof getSpeakingState === "function" ? getSpeakingState() : { history: [] };
    const delSet = new Set((Array.isArray(sp.deletedRolePlayIds) ? sp.deletedRolePlayIds : []).map(String));
    const list = Array.isArray(sp.rolePlayHistory) ? sp.rolePlayHistory : [];
    return list
        .filter(item => item && item.id && !delSet.has(String(item.id)))
        .sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0));
}

function saveRolePlayAttemptToHistory(attemptRecord) {
    const sp = typeof getSpeakingState === "function" ? getSpeakingState() : { history: [] };
    if (!Array.isArray(sp.rolePlayHistory)) sp.rolePlayHistory = [];
    if (!Array.isArray(sp.deletedRolePlayIds)) sp.deletedRolePlayIds = [];
    // Prevent duplicate by id
    sp.rolePlayHistory = [
        attemptRecord,
        ...sp.rolePlayHistory.filter(x => x && x.id !== attemptRecord.id)
    ].slice(0, 150);
    // Also mirror a compact entry in legacy speaking history so Dashboard counts update naturally
    if (!Array.isArray(sp.history)) sp.history = [];
    sp.history.unshift({
        id: attemptRecord.id,
        title: `[PEN301 Role Play] ${attemptRecord.cardTitle}`,
        mode: "role-play",
        level: attemptRecord.cefrEstimate || "B1",
        transcript: attemptRecord.userFullTranscript || "",
        overallScore: Math.round((Number(attemptRecord.overallScore) || 0) * 10),
        wpm: attemptRecord.metrics?.wpm || 0,
        turnCount: attemptRecord.metrics?.totalUserTurns || 0,
        at: attemptRecord.completedAt
    });
    if (typeof saveSpeakingState === "function") {
        saveSpeakingState(sp); // Persists to RAM + IndexedDB + localStorage & triggers CloudClient.scheduleCloudSync()
    }
    _syncRolePlayAttemptToNormalizedTable(attemptRecord).catch(() => {});
}

function deleteRolePlayAttemptById(attemptId) {
    if (!attemptId) return;
    if (!confirm("Bạn có chắc chắn muốn xóa bài thi Role Play này khỏi lịch sử (đồng bộ trên tất cả thiết bị)?")) return;
    const sp = typeof getSpeakingState === "function" ? getSpeakingState() : { history: [] };
    if (!Array.isArray(sp.rolePlayHistory)) sp.rolePlayHistory = [];
    if (!Array.isArray(sp.deletedRolePlayIds)) sp.deletedRolePlayIds = [];
    sp.rolePlayHistory = sp.rolePlayHistory.filter(x => x && String(x.id) !== String(attemptId));
    if (!sp.deletedRolePlayIds.includes(String(attemptId))) {
        sp.deletedRolePlayIds.push(String(attemptId));
    }
    if (typeof saveSpeakingState === "function") saveSpeakingState(sp);
    _deleteRolePlayAttemptFromNormalizedTable(attemptId).catch(() => {});
    if (rpState.viewingHistoryAttemptId === attemptId) {
        rpState.viewingHistoryAttemptId = null;
        rpState.screen = "history";
    }
    showToast("Đã xóa bài thi khỏi lịch sử Role Play.", "warning");
    renderRolePlayScreen();
}

function clearAllRolePlayHistory() {
    const existing = getRolePlayHistory();
    if (!existing.length) return;
    if (!confirm(`Xóa toàn bộ ${existing.length} bài thi trong Lịch sử Role Play? Hành động này sẽ đồng bộ trên các thiết bị của bạn.`)) return;
    const sp = typeof getSpeakingState === "function" ? getSpeakingState() : { history: [] };
    const delIds = new Set((Array.isArray(sp.deletedRolePlayIds) ? sp.deletedRolePlayIds : []).map(String));
    existing.forEach(item => delIds.add(String(item.id)));
    sp.deletedRolePlayIds = Array.from(delIds).slice(-300);
    sp.rolePlayHistory = [];
    if (typeof saveSpeakingState === "function") saveSpeakingState(sp);
    showToast("Đã xóa toàn bộ lịch sử Role Play.", "warning");
    renderRolePlayScreen();
}

async function _syncRolePlayAttemptToNormalizedTable(record) {
    if (typeof CloudClient === "undefined" || !CloudClient.isCloudMode() || !CloudClient.session?.access_token) return;
    const uid = window.__QENGLISH_ACTIVE_UID || CloudClient.session?.user?.id;
    if (!uid || !CloudClient.config?.supabaseUrl || !CloudClient.config?.supabaseAnonKey) return;
    try {
        await fetch(`${CloudClient.config.supabaseUrl}/rest/v1/user_roleplay_attempts`, {
            method: "POST",
            headers: {
                apikey: CloudClient.config.supabaseAnonKey,
                Authorization: `Bearer ${CloudClient.session.access_token}`,
                "Content-Type": "application/json",
                Prefer: "resolution=merge-duplicates"
            },
            body: JSON.stringify({
                id: record.id,
                user_id: uid,
                unit_number: record.unitNumber,
                unit_title: record.unitTitle,
                topic_id: record.topicId,
                topic_title: record.topicTitle,
                user_role: record.userRole,
                ai_role: record.aiRole,
                part1_score: record.part1Score,
                part2_score: record.part2Score,
                overall_score: record.overallScore,
                cefr_estimate: record.cefrEstimate || "B1",
                summary_vi: record.summaryVi || "",
                part1_transcript: record.part1Turns || [],
                part2_transcript: record.part2Turns || [],
                evaluation_payload: record.evaluation || {},
                duration_sec: record.metrics?.totalDurationSec || 0,
                completed_at: record.completedAt
            })
        });
    } catch (e) {
        // Primary multi-device sync is always guaranteed by user_study_snapshots.speaking_state
    }
}

async function _deleteRolePlayAttemptFromNormalizedTable(attemptId) {
    if (typeof CloudClient === "undefined" || !CloudClient.isCloudMode() || !CloudClient.session?.access_token) return;
    const uid = window.__QENGLISH_ACTIVE_UID || CloudClient.session?.user?.id;
    if (!uid || !CloudClient.config?.supabaseUrl || !CloudClient.config?.supabaseAnonKey) return;
    try {
        await fetch(`${CloudClient.config.supabaseUrl}/rest/v1/user_roleplay_attempts?id=eq.${encodeURIComponent(attemptId)}&user_id=eq.${encodeURIComponent(uid)}`, {
            method: "DELETE",
            headers: {
                apikey: CloudClient.config.supabaseAnonKey,
                Authorization: `Bearer ${CloudClient.session.access_token}`
            }
        });
    } catch (e) {}
}

/* ==================== RANDOM ROLE ASSIGNMENT (CRYPTO-GRADE) ==================== */
function assignRandomRolePlayRoles() {
    let pickA = false;
    try {
        if (window.crypto && typeof window.crypto.getRandomValues === "function") {
            const arr = new Uint32Array(1);
            window.crypto.getRandomValues(arr);
            pickA = (arr[0] & 1) === 0;
        } else {
            pickA = Math.random() < 0.5;
        }
    } catch (e) {
        pickA = Math.random() < 0.5;
    }
    return pickA
        ? { userRole: "A", aiRole: "B" }
        : { userRole: "B", aiRole: "A" };
}

/* ==================== CLEANUP & LIFECYCLE ==================== */
function stopRolePlayPrepTimer() {
    if (rpState.prepTimerId) {
        clearInterval(rpState.prepTimerId);
        rpState.prepTimerId = null;
    }
}

function stopRolePlaySubtitleTimer() {
    if (rpState.subtitleFallbackTimer) {
        clearInterval(rpState.subtitleFallbackTimer);
        rpState.subtitleFallbackTimer = null;
    }
}

function _cleanupRpRecordingHandles(releaseMic = true) {
    if (rpRecRestartTimer) {
        clearTimeout(rpRecRestartTimer);
        rpRecRestartTimer = null;
    }
    if (rpRecDurationTimer) {
        clearInterval(rpRecDurationTimer);
        rpRecDurationTimer = null;
    }
    if (rpRecInstance) {
        try {
            rpRecInstance.onresult = null;
            rpRecInstance.onerror = null;
            rpRecInstance.onend = null;
            rpRecInstance.abort();
        } catch (e) {}
        rpRecInstance = null;
    }
    if (releaseMic) {
        if (rpRecMediaRecorder && rpRecMediaRecorder.state === "recording") {
            try { rpRecMediaRecorder.stop(); } catch (e) {}
        }
        rpRecMediaRecorder = null;
        if (rpRecMediaStream) {
            try { rpRecMediaStream.getTracks().forEach(t => t.stop()); } catch (e) {}
            rpRecMediaStream = null;
        }
    }
}

function stopRolePlayCaptureAndTimers() {
    stopRolePlayPrepTimer();
    stopRolePlaySubtitleTimer();
    rpRecStoppingAction = "cancel";
    rpRecSessionId++;
    _cleanupRpRecordingHandles(true);
    rpRecStoppingAction = null;
    rpSendLock = false;
}

function initRolePlayMode() {
    stopRolePlayCaptureAndTimers();
    if (typeof stopSpeech === "function") stopSpeech();
    rpState.screen = "units";
    rpState.selectedUnitNumber = null;
    rpState.selectedTopicId = null;
    rpState.userRole = null;
    rpState.aiRole = null;
    rpState.roleLocked = false;
    rpState.viewingHistoryAttemptId = null;
    rpState.currentEval = null;
    rpState.currentAttemptRecord = null;
    renderRolePlayScreen();
}

/* ==================== PROGRESS STEPPER ==================== */
function _getActiveStepIndex() {
    switch (rpState.screen) {
        case "units": return 0;
        case "topics": return 1;
        case "prep": return rpState.prepStatus === "idle" ? 2 : 3;
        case "part1":
        case "part1-done": return 4;
        case "part2": return 5;
        case "results": return 6;
        default: return -1;
    }
}

function _renderRolePlayStepper() {
    const activeIdx = _getActiveStepIndex();
    if (activeIdx < 0) return "";
    return `
        <div class="glass-panel rounded-2xl p-3 sm:p-4 border border-white/10 overflow-x-auto">
            <div class="flex items-center justify-between gap-1.5 min-w-[600px]">
                ${RP_STEPS.map((step, idx) => {
                    const done = idx < activeIdx;
                    const active = idx === activeIdx;
                    return `
                        <div class="flex items-center flex-1 ${idx < RP_STEPS.length - 1 ? "gap-1.5" : ""}">
                            <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[10px] sm:text-[11px] font-extrabold tracking-wide whitespace-nowrap border transition ${
                                active
                                    ? "bg-amber-500/20 border-amber-400/60 text-amber-200 shadow-lg shadow-amber-500/15"
                                    : (done
                                        ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                                        : "bg-slate-950/70 border-white/10 text-slate-500")
                            }">
                                <span>${done ? "✓" : (idx + 1)}</span>
                                <span>${escHtml(step.label)}</span>
                            </div>
                            ${idx < RP_STEPS.length - 1 ? `<div class="h-0.5 flex-1 rounded ${done ? "bg-emerald-500/50" : "bg-white/10"}"></div>` : ""}
                        </div>
                    `;
                }).join("")}
            </div>
        </div>
    `;
}

function _getSpeedOptionsHtml() {
    const currentSpeedNorm = typeof normalizeSpeechRate === "function" ? normalizeSpeechRate(speechRate) : 1;
    const opts = typeof SPEECH_RATE_OPTIONS !== "undefined" ? SPEECH_RATE_OPTIONS : [
        { value: 0.5, label: "0.5x (Rất chậm)" },
        { value: 0.75, label: "0.75x (Chậm)" },
        { value: 1, label: "1.0x (Chuẩn)" },
        { value: 1.25, label: "1.25x (Hơi nhanh)" },
        { value: 1.5, label: "1.5x (Nhanh)" },
        { value: 1.75, label: "1.75x (Rất nhanh)" },
        { value: 2, label: "2.0x (Cực nhanh)" }
    ];
    return opts.map(o => `<option value="${o.value}" ${o.value === currentSpeedNorm ? "selected" : ""}>${escHtml(o.label)}</option>`).join("");
}

/* ==================== MAIN SCREEN ROUTER ==================== */
function renderRolePlayScreen() {
    const container = document.getElementById("speaking-content");
    if (!container) return;

    if (rpState.screen === "units") {
        container.innerHTML = _renderUnitsScreen();
    } else if (rpState.screen === "topics") {
        container.innerHTML = _renderTopicsScreen();
    } else if (rpState.screen === "prep") {
        container.innerHTML = _renderPrepScreen();
    } else if (rpState.screen === "part1") {
        container.innerHTML = _renderPart1Screen();
        _hydrateRolePlayChatAndControls(1);
    } else if (rpState.screen === "part1-done") {
        container.innerHTML = _renderPart1CompletedScreen();
    } else if (rpState.screen === "part2") {
        container.innerHTML = _renderPart2Screen();
        _hydrateRolePlayChatAndControls(2);
    } else if (rpState.screen === "results") {
        container.innerHTML = _renderResultsScreen();
    } else if (rpState.screen === "history") {
        container.innerHTML = _renderHistoryScreen();
    }

    if (typeof syncSpeedSelectorsUI === "function") syncSpeedSelectorsUI();
}

/* ==================== SCREEN 2: SELECT UNIT (10 UNITS PEN301) ==================== */
function _renderUnitsScreen() {
    const units = getRolePlayUnits();
    const history = getRolePlayHistory();
    const aiCards = getCustomRolePlayCards();
    const practicedUnits = new Set(history.filter(h => Number(h.unitNumber) >= 1).map(h => Number(h.unitNumber)));
    const avgScore = history.length
        ? (history.reduce((s, h) => s + (Number(h.overallScore) || 0), 0) / history.length).toFixed(1)
        : "—";
    const cloudSynced = typeof CloudClient !== "undefined" && CloudClient.isCloudMode();

    return `
        <div class="space-y-5">
            ${_renderRolePlayStepper()}

            <!-- Hero Header -->
            <div class="glass-panel rounded-3xl p-5 sm:p-7 border border-amber-500/30 space-y-4">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div class="space-y-1.5">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-extrabold uppercase tracking-wider">
                                🎭 PEN301 Speaking Role Play Simulator
                            </span>
                            <span class="px-2.5 py-1 rounded-full text-[11px] font-bold border ${cloudSynced ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300" : "bg-slate-900 border-white/10 text-slate-300"}">
                                ${cloudSynced ? "☁️ Đồng bộ đa thiết bị" : "💾 Lưu cục bộ"}
                            </span>
                        </div>
                        <h2 class="text-2xl sm:text-3xl font-black text-white">ROLE PLAY EXAMINATION</h2>
                        <p class="text-xs sm:text-sm text-slate-300 max-w-2xl">
                            Chọn 1 trong <strong>10 Units PEN301 chính thức</strong> hoặc <strong>✨ Tạo Đề Role Play Mới Bằng AI (A1–C2)</strong> bên dưới. Mỗi lượt thi phân vai ngẫu nhiên <strong>Student A / Student B</strong>, chuẩn bị 2 phút, Part 1 hội thoại cùng bạn học AI, Part 2 Giám khảo AI và chấm điểm chi tiết /10 + Smart Q&amp;A Builder.
                        </p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2.5 shrink-0">
                        <button type="button" onclick="scrollToRolePlayAiGenerator()" class="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white text-xs font-extrabold shadow-lg transition flex items-center gap-2 cursor-pointer">
                            <span>✨</span>
                            <span>Tạo đề mới bằng AI (${aiCards.length})</span>
                        </button>
                        <button type="button" onclick="openRolePlayHistory()" class="px-4 py-2.5 rounded-2xl bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-400/40 text-indigo-200 text-xs font-extrabold transition flex items-center gap-2 cursor-pointer">
                            <span>📚</span>
                            <span>MY ROLE PLAY HISTORY (${history.length})</span>
                        </button>
                    </div>
                </div>

                <!-- Quick Stats Strip -->
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/10 text-center">
                    <div class="p-3 rounded-2xl bg-slate-950/75 border border-white/10">
                        <p class="text-[11px] text-slate-400 font-bold">Units PEN301 đã luyện</p>
                        <p class="text-lg sm:text-xl font-black text-amber-300 mt-0.5">${practicedUnits.size}/${units.length}</p>
                    </div>
                    <div class="p-3 rounded-2xl bg-slate-950/75 border border-white/10">
                        <p class="text-[11px] text-slate-400 font-bold">Đề AI đã tạo</p>
                        <p class="text-lg sm:text-xl font-black text-emerald-300 mt-0.5">${aiCards.length}</p>
                    </div>
                    <div class="p-3 rounded-2xl bg-slate-950/75 border border-white/10">
                        <p class="text-[11px] text-slate-400 font-bold">Tổng lượt thi</p>
                        <p class="text-lg sm:text-xl font-black text-cyan-300 mt-0.5">${history.length}</p>
                    </div>
                    <div class="p-3 rounded-2xl bg-slate-950/75 border border-white/10">
                        <p class="text-[11px] text-slate-400 font-bold">Điểm TB (/10)</p>
                        <p class="text-lg sm:text-xl font-black text-violet-300 mt-0.5">${avgScore}</p>
                    </div>
                </div>
            </div>

            <!-- 10 Units Grid -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-2 gap-4" id="rp-units-grid">
                ${units.map(u => {
                    const unitAttempts = history.filter(h => Number(h.unitNumber) === Number(u.unitNumber));
                    const practiced = unitAttempts.length > 0;
                    const best = practiced ? Math.max(...unitAttempts.map(a => Number(a.overallScore) || 0)).toFixed(1) : null;
                    const firstTopic = (u.topics || [])[0];
                    return `
                        <button
                            type="button"
                            data-rp-unit="${u.unitNumber}"
                            onclick="selectRolePlayUnit(${u.unitNumber})"
                            class="glass-card p-5 rounded-3xl text-left border ${practiced ? "border-emerald-500/35 hover:border-emerald-400/70" : "border-white/10 hover:border-amber-400/60"} transition flex flex-col justify-between gap-3.5 group cursor-pointer"
                        >
                            <div class="space-y-2.5 w-full">
                                <div class="flex items-center justify-between gap-2">
                                    <div class="flex items-center gap-2">
                                        <span class="text-xl">${u.icon || "🎭"}</span>
                                        <span class="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200 text-[11px] font-black">UNIT ${u.unitNumber}</span>
                                        <span class="px-2 py-0.5 rounded-full bg-slate-900 border border-white/10 text-[10px] font-bold text-slate-300">${escHtml(u.cefrLevel)}</span>
                                    </div>
                                    <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${practiced ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300" : "bg-slate-900/90 border-white/10 text-slate-400"}">
                                        ${practiced ? `✓ Đã luyện (${unitAttempts.length})` : "Chưa luyện"}
                                    </span>
                                </div>
                                <div>
                                    <h3 class="text-base sm:text-lg font-black text-white group-hover:text-amber-200 transition">${escHtml(u.unitTitle)}</h3>
                                    <p class="text-xs text-slate-300 mt-1 leading-relaxed">${escHtml(u.descriptionVi)}</p>
                                </div>
                                ${firstTopic ? `
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                                        <div class="px-2.5 py-1.5 rounded-xl bg-slate-950/75 border border-white/5 text-[11px] text-cyan-200 truncate">
                                            <span class="text-slate-500 font-bold">A:</span> ${escHtml(firstTopic.studentA.posterTitle)}
                                        </div>
                                        <div class="px-2.5 py-1.5 rounded-xl bg-slate-950/75 border border-white/5 text-[11px] text-violet-200 truncate">
                                            <span class="text-slate-500 font-bold">B:</span> ${escHtml(firstTopic.studentB.posterTitle)}
                                        </div>
                                    </div>
                                ` : ""}
                            </div>
                            <div class="flex items-center justify-between w-full pt-2.5 border-t border-white/5 text-xs">
                                <span class="text-slate-400">
                                    ${(u.topics || []).length} đề thi PEN301 • ${best ? `<strong class="text-emerald-300">Cao nhất: ${best}/10</strong>` : "2 phút chuẩn bị"}
                                </span>
                                <span class="font-extrabold text-amber-300 group-hover:translate-x-0.5 transition">Chọn Unit ${u.unitNumber} →</span>
                            </div>
                        </button>
                    `;
                }).join("")}
            </div>

            <!-- AI – GENERATE NEW ROLE PLAY EXAM CARD PANEL (Matching QEnglish Skills AI Generator) -->
            <div id="rp-ai-gen-panel">
                ${_renderRolePlayAiGeneratorPanel()}
            </div>
        </div>
    `;
}

function selectRolePlayUnit(unitNumber) {
    const unit = getRolePlayUnitByNumber(unitNumber);
    if (!unit) return;
    rpState.selectedUnitNumber = unit.unitNumber;
    rpState.screen = "topics";
    renderRolePlayScreen();
}

/* ==================== SCREEN 3: SELECT TOPIC IN UNIT ==================== */
function _renderTopicsScreen() {
    const unit = getRolePlayUnitByNumber(rpState.selectedUnitNumber);
    if (!unit) {
        rpState.screen = "units";
        return _renderUnitsScreen();
    }
    const history = getRolePlayHistory();

    return `
        <div class="space-y-5">
            ${_renderRolePlayStepper()}

            <div class="flex flex-wrap items-center justify-between gap-3">
                <button type="button" onclick="backToRolePlayUnits()" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 transition">
                    ← Quay lại danh sách 10 Units
                </button>
                <button type="button" onclick="openRolePlayHistory(${unit.unitNumber})" class="px-4 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-400/35 text-xs font-bold text-indigo-200 transition">
                    📚 Lịch sử thi Unit ${unit.unitNumber}
                </button>
            </div>

            <div class="glass-panel rounded-3xl p-5 sm:p-7 border border-amber-500/30 space-y-2">
                <div class="flex items-center gap-2.5">
                    <span class="text-2xl">${unit.icon || "🎭"}</span>
                    <span class="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-black">UNIT ${unit.unitNumber} • PEN301</span>
                    <span class="px-2.5 py-1 rounded-full bg-slate-900 border border-white/10 text-xs font-bold text-cyan-300">${escHtml(unit.cefrLevel)}</span>
                </div>
                <h2 class="text-2xl font-black text-white">${escHtml(unit.unitTitle)}</h2>
                <p class="text-xs sm:text-sm text-slate-300">${escHtml(unit.descriptionVi)}</p>
            </div>

            <!-- Topics list extracted from PEN301 PDF -->
            <div class="space-y-4">
                ${(unit.topics || []).map((topic, idx) => {
                    const topicAttempts = history.filter(h => h.topicId === topic.id);
                    const practiced = topicAttempts.length > 0;
                    const best = practiced ? Math.max(...topicAttempts.map(a => Number(a.overallScore) || 0)).toFixed(1) : null;

                    return `
                        <div class="glass-panel rounded-3xl p-5 sm:p-6 border ${practiced ? "border-emerald-500/35" : "border-white/15"} space-y-4">
                            <div class="flex flex-col md:flex-row md:items-start justify-between gap-4">
                                <div class="space-y-2">
                                    <div class="flex flex-wrap items-center gap-2">
                                        <span class="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[11px] font-extrabold">
                                            Topic ${idx + 1} • ${escHtml(topic.cardTitle)}
                                        </span>
                                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${practiced ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300" : "bg-slate-900 border-white/10 text-slate-400"}">
                                            ${practiced ? `✓ Đã luyện (${topicAttempts.length} lần${best ? ` • Cao nhất ${best}/10` : ""})` : "Chưa luyện"}
                                        </span>
                                    </div>
                                    <h3 class="text-xl font-black text-white">${escHtml(topic.title)}</h3>
                                    <p class="text-xs text-slate-300 leading-relaxed max-w-3xl">${escHtml(topic.shortDescVi)}</p>
                                    <p class="text-[11px] text-amber-300 font-bold">⏱ ${escHtml(topic.timingNote)} • Part 2: ${topic.part2Questions.length} câu hỏi thảo luận gốc + câu hỏi mở rộng</p>
                                </div>
                                <button
                                    type="button"
                                    data-rp-start-topic="${escHtml(topic.id)}"
                                    onclick='startRolePlayTopicExam(${JSON.stringify(topic.id)})'
                                    class="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:brightness-110 active:scale-[0.99] text-slate-950 font-black text-xs sm:text-sm shadow-xl shadow-amber-500/20 transition shrink-0 cursor-pointer"
                                >
                                    🎲 Phân vai ngẫu nhiên &amp; Chuẩn bị thi →
                                </button>
                            </div>

                            <!-- Two Poster Situations Overview -->
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-white/10 text-xs">
                                <div class="p-3.5 rounded-2xl bg-slate-950/75 border border-cyan-500/20 space-y-1">
                                    <span class="text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">Vai trò Student A — Poster Information</span>
                                    <p class="font-extrabold text-white">${escHtml(topic.studentA.posterTitle)}</p>
                                    <p class="text-slate-400 italic">${escHtml(topic.studentA.posterTagline)}</p>
                                    <p class="text-[11px] text-slate-400 pt-1">Đặt ${topic.studentA.questionPrompts.length} câu hỏi về <strong>${escHtml(topic.studentA.promptsTargetTitle)}</strong></p>
                                </div>
                                <div class="p-3.5 rounded-2xl bg-slate-950/75 border border-violet-500/20 space-y-1">
                                    <span class="text-[10px] font-extrabold uppercase tracking-wider text-violet-300">Vai trò Student B — Poster Information</span>
                                    <p class="font-extrabold text-white">${escHtml(topic.studentB.posterTitle)}</p>
                                    <p class="text-slate-400 italic">${escHtml(topic.studentB.posterTagline)}</p>
                                    <p class="text-[11px] text-slate-400 pt-1">Đặt ${topic.studentB.questionPrompts.length} câu hỏi về <strong>${escHtml(topic.studentB.promptsTargetTitle)}</strong></p>
                                </div>
                            </div>

                            <!-- Past Attempts History for this Topic -->
                            ${topicAttempts.length > 0 ? `
                                <div class="pt-3 border-t border-white/10 space-y-2">
                                    <p class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">🕒 Lịch sử các lần thi chủ đề này (${topicAttempts.length}):</p>
                                    <div class="space-y-2 max-h-48 overflow-y-auto pr-1">
                                        ${topicAttempts.slice(0, 5).map(att => `
                                            <div class="p-3 rounded-2xl bg-slate-950/80 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                                                <div class="flex flex-wrap items-center gap-2">
                                                    <span class="px-2 py-0.5 rounded-lg bg-slate-900 border border-white/10 font-bold text-amber-300">Student ${escHtml(att.userRole)}</span>
                                                    <span class="font-black text-emerald-300">${Number(att.overallScore || 0).toFixed(1)}/10</span>
                                                    <span class="text-slate-400">(P1: ${Number(att.part1Score || 0).toFixed(1)} • P2: ${Number(att.part2Score || 0).toFixed(1)})</span>
                                                    <span class="text-slate-500 text-[11px]">${new Date(att.completedAt).toLocaleString("vi-VN")}</span>
                                                </div>
                                                <button type="button" onclick='viewSavedRolePlayAttempt(${JSON.stringify(att.id)})' class="px-3 py-1 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 font-bold text-[11px] transition">
                                                    Xem chi tiết →
                                                </button>
                                            </div>
                                        `).join("")}
                                    </div>
                                </div>
                            ` : ""}
                        </div>
                    `;
                }).join("")}
            </div>
        </div>
    `;
}

function backToRolePlayUnits() {
    stopRolePlayCaptureAndTimers();
    if (typeof stopSpeech === "function") stopSpeech();
    rpState.screen = "units";
    renderRolePlayScreen();
}

/* ==================== SCREENS 4, 5, 6: RANDOM ROLE + 2-COLUMN PEN301 SHEET + 2-MIN PREP ==================== */
function startRolePlayTopicExam(topicId) {
    const { unit, topic } = getRolePlayTopicById(topicId);
    if (!unit || !topic) return;

    stopRolePlayCaptureAndTimers();
    if (typeof stopSpeech === "function") stopSpeech();

    const assigned = assignRandomRolePlayRoles();
    rpState.selectedUnitNumber = unit.unitNumber;
    rpState.selectedTopicId = topic.id;
    rpState.userRole = assigned.userRole;
    rpState.aiRole = assigned.aiRole;
    rpState.roleLocked = true;

    // Reset prep timer & transcripts cleanly for the new exam
    rpState.prepStatus = "idle";
    rpState.prepRemainingSec = Number(topic.prepSeconds) || RP_PREP_DEFAULT_SECONDS;
    rpState.showFullOriginalCard = false;
    rpState.checkedPromptIndices = [];

    rpState.part1Turns = [];
    rpState.part2Turns = [];
    rpState.part1StartedAt = 0;
    rpState.part1EndedAt = 0;
    rpState.part2StartedAt = 0;
    rpState.part2EndedAt = 0;
    rpState.aiOfflinePromptIdx = 0;
    rpState.teacherOfflineQIdx = 0;
    rpState.voiceState = "IDLE";
    rpState.voiceError = null;
    rpState.pendingRetryTurn = null;
    rpState.subtitleSpeaker = "";
    rpState.subtitleText = "";
    rpState.subtitleHighlightChar = 0;
    rpState.currentEval = null;
    rpState.currentAttemptRecord = null;
    rpState.viewingHistoryAttemptId = null;

    rpState.screen = "prep";
    renderRolePlayScreen();
}

function _getUserAndAiCards(topic) {
    const isUserA = rpState.userRole === "A";
    return {
        userCard: isUserA ? topic.studentA : topic.studentB,
        aiCard: isUserA ? topic.studentB : topic.studentA
    };
}

function _renderPen301TwoColumnSheet(topic, options = {}) {
    const compact = Boolean(options.compact);
    const interactivePrompts = Boolean(options.interactivePrompts);
    const { userCard } = _getUserAndAiCards(topic);
    const userRoleLabel = `STUDENT ${rpState.userRole}`;
    const aiRoleLabel = `STUDENT ${rpState.aiRole}`;

    return `
        <div class="rp-exam-sheet rounded-3xl border border-amber-400/35 bg-slate-950/90 overflow-hidden shadow-2xl">
            <!-- PEN301 Book Header -->
            <div class="px-4 sm:px-6 py-3.5 bg-gradient-to-r from-slate-900 via-slate-900 to-amber-950/30 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p class="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">${escHtml(topic.unitTitle)} • PEN301 OFFICIAL CARD</p>
                    <h3 class="text-base sm:text-lg font-black text-white">${escHtml(topic.cardTitle)}</h3>
                    <p class="text-[11px] text-slate-300">${escHtml(topic.timingNote)}</p>
                </div>
                <span class="px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-xs font-extrabold">
                    Phiếu của bạn: 🎓 ${userRoleLabel}
                </span>
            </div>

            <!-- Authentic 2-Column Table Layout -->
            <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/15">
                <!-- LEFT COLUMN: TOPIC / SITUATION & POSTER INFORMATION -->
                <div class="p-4 sm:p-6 space-y-3.5 ${compact ? "max-h-72 overflow-y-auto" : ""}">
                    <div class="pb-2.5 border-b border-white/10">
                        <span class="text-[11px] font-black uppercase tracking-wider text-cyan-300">CỘT TRÁI • TOPIC / SITUATION</span>
                        <h4 class="text-sm sm:text-base font-extrabold text-white mt-0.5">${escHtml(userCard.posterHeader)}</h4>
                        <p class="text-[11px] text-slate-400 mt-0.5">
                            Bạn đóng vai <strong class="text-cyan-200">${userRoleLabel}</strong> nắm giữ thông tin Poster này để trả lời câu hỏi của <strong class="text-violet-200">${aiRoleLabel}</strong>.
                        </p>
                    </div>

                    <div class="p-4 rounded-2xl bg-slate-900/90 border border-cyan-500/25 space-y-3">
                        <div class="space-y-1 border-b border-white/10 pb-2.5">
                            <p class="text-base sm:text-lg font-black text-amber-200 tracking-wide">${escHtml(userCard.posterTitle)}</p>
                            <p class="text-xs sm:text-sm italic text-cyan-200">${escHtml(userCard.posterTagline)}</p>
                        </div>
                        <ul class="space-y-2 text-xs sm:text-sm text-slate-100 leading-relaxed">
                            ${(userCard.posterDetails || []).map(item => `
                                <li class="flex items-start gap-2">
                                    <span class="text-amber-400 font-black mt-0.5">•</span>
                                    <span><strong class="text-white">${escHtml(item.label)}:</strong> ${escHtml(item.value)}</span>
                                </li>
                            `).join("")}
                        </ul>
                    </div>

                    <div class="p-3 rounded-xl bg-slate-900/70 border border-white/10 text-[11px] text-slate-300 leading-relaxed">
                        <strong class="text-amber-300">Tình huống giao tiếp:</strong>
                        ${rpState.userRole === "A"
                            ? `Bạn là <strong>Student A</strong> — hãy chủ động bắt đầu hội thoại bằng cách đặt câu hỏi cho bạn học AI (<strong>Student B</strong>) về <strong>${escHtml(userCard.promptsTargetTitle)}</strong>, đồng thời trả lời khi bạn ấy hỏi về <strong>${escHtml(userCard.posterTitle)}</strong>.`
                            : `Bạn là <strong>Student B</strong> — bạn học AI (<strong>Student A</strong>) sẽ đặt câu hỏi mở đầu cho bạn về <strong>${escHtml(userCard.posterTitle)}</strong>. Hãy trả lời dựa trên Poster bên trên và chủ động đặt câu hỏi ngược lại cho AI về <strong>${escHtml(userCard.promptsTargetTitle)}</strong>.`}
                    </div>
                </div>

                <!-- RIGHT COLUMN: SUGGESTED QUESTIONS / PROMPTS -->
                <div class="p-4 sm:p-6 space-y-3.5 ${compact ? "max-h-72 overflow-y-auto" : ""}">
                    <div class="pb-2.5 border-b border-white/10">
                        <span class="text-[11px] font-black uppercase tracking-wider text-violet-300">CỘT PHẢI • SUGGESTED QUESTIONS / PROMPTS</span>
                        <h4 class="text-sm sm:text-base font-extrabold text-white mt-0.5">${escHtml(userCard.promptsHeader)}</h4>
                        <p class="text-[11px] text-slate-400 mt-0.5">
                            Dùng các gợi ý nguyên gốc sau để đặt câu hỏi cho <strong class="text-violet-200">${aiRoleLabel}</strong> về <strong>${escHtml(userCard.promptsTargetTitle)}</strong>:
                        </p>
                    </div>

                    <div class="p-4 rounded-2xl bg-slate-900/90 border border-violet-500/25 space-y-2.5">
                        <p class="text-xs font-extrabold uppercase tracking-wider text-violet-300">Hỏi về: ${escHtml(userCard.promptsTargetTitle)}</p>
                        <ul class="space-y-2.5">
                            ${(userCard.questionPrompts || []).map((promptText, idx) => {
                                const checked = rpState.checkedPromptIndices.includes(idx);
                                if (interactivePrompts) {
                                    return `
                                        <li>
                                            <button type="button" onclick="toggleRolePlayPromptChecked(${idx})" class="w-full text-left flex items-center gap-2.5 p-2.5 rounded-xl border transition ${checked ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200 line-through opacity-85" : "bg-slate-950/80 border-white/10 hover:border-violet-400/50 text-white"}">
                                                <span class="w-5 h-5 rounded-md flex items-center justify-center text-xs font-black border shrink-0 ${checked ? "bg-emerald-500 border-emerald-400 text-slate-950" : "border-white/25 text-slate-400"}">${checked ? "✓" : (idx + 1)}</span>
                                                <span class="text-sm font-bold">• ${escHtml(promptText)}</span>
                                            </button>
                                        </li>
                                    `;
                                }
                                return `
                                    <li class="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950/80 border border-white/10 text-sm text-white font-semibold">
                                        <span class="text-violet-400 font-black">•</span>
                                        <span>${escHtml(promptText)}</span>
                                    </li>
                                `;
                            }).join("")}
                        </ul>
                    </div>

                    <div class="p-3 rounded-xl bg-indigo-500/10 border border-indigo-400/25 text-[11px] text-indigo-200 leading-relaxed">
                        💡 <strong>Mẹo thi PEN301:</strong> Đặt câu hỏi hoàn chỉnh bằng tiếng Anh (VD: <em>"Where is the café located?"</em>, <em>"How much does it cost?"</em>), lắng nghe phản hồi của đối phương và thêm câu phản ứng tự nhiên trước khi hỏi ý tiếp theo!
                    </div>
                </div>
            </div>
        </div>
    `;
}

function _renderFullOriginalBookCardPreview(topic) {
    return `
        <div class="rounded-3xl border border-white/15 bg-slate-950/95 p-4 sm:p-6 space-y-4 text-xs">
            <div class="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <p class="font-extrabold text-amber-300 uppercase">📄 Phiếu đề gốc nguyên bản trong PDF PEN301 (${escHtml(topic.cardTitle)})</p>
                <button type="button" onclick="toggleFullOriginalCardPreview()" class="px-3 py-1 rounded-lg bg-slate-800 text-slate-300 font-bold">Ẩn</button>
            </div>
            <div class="overflow-x-auto">
                <table class="w-full border-collapse border border-white/15 text-left text-xs sm:text-sm">
                    <thead>
                        <tr class="bg-slate-900">
                            <th class="border border-white/15 p-3 font-extrabold text-cyan-300 w-1/2">${escHtml(topic.studentA.posterHeader)}</th>
                            <th class="border border-white/15 p-3 font-extrabold text-violet-300 w-1/2">${escHtml(topic.studentB.promptsHeader)}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td class="border border-white/15 p-3.5 align-top space-y-1.5">
                                <p class="font-black text-white">${escHtml(topic.studentA.posterTitle)}</p>
                                <p class="italic text-slate-300">${escHtml(topic.studentA.posterTagline)}</p>
                                ${topic.studentA.posterDetails.map(d => `<p class="text-slate-200">• <strong>${escHtml(d.label)}:</strong> ${escHtml(d.value)}</p>`).join("")}
                            </td>
                            <td class="border border-white/15 p-3.5 align-top space-y-1.5 text-slate-200">
                                ${topic.studentB.questionPrompts.map(q => `<p>• ${escHtml(q)}</p>`).join("")}
                            </td>
                        </tr>
                        <tr class="bg-slate-900">
                            <th class="border border-white/15 p-3 font-extrabold text-cyan-300">${escHtml(topic.studentB.posterHeader)}</th>
                            <th class="border border-white/15 p-3 font-extrabold text-violet-300">${escHtml(topic.studentA.promptsHeader)}</th>
                        </tr>
                        <tr>
                            <td class="border border-white/15 p-3.5 align-top space-y-1.5">
                                <p class="font-black text-white">${escHtml(topic.studentB.posterTitle)}</p>
                                <p class="italic text-slate-300">${escHtml(topic.studentB.posterTagline)}</p>
                                ${topic.studentB.posterDetails.map(d => `<p class="text-slate-200">• <strong>${escHtml(d.label)}:</strong> ${escHtml(d.value)}</p>`).join("")}
                            </td>
                            <td class="border border-white/15 p-3.5 align-top space-y-1.5 text-slate-200">
                                ${topic.studentA.questionPrompts.map(q => `<p>• ${escHtml(q)}</p>`).join("")}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <div class="p-3.5 rounded-2xl bg-slate-900/80 border border-white/10 space-y-1">
                <p class="font-extrabold text-amber-300">Part 2. Discussion (Câu hỏi gốc giáo trình):</p>
                <ul class="list-disc pl-5 text-slate-200 space-y-1">
                    ${topic.part2Questions.map(q => `<li>${escHtml(q)}</li>`).join("")}
                </ul>
            </div>
        </div>
    `;
}

function _renderPrepScreen() {
    const { unit, topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (!unit || !topic) {
        rpState.screen = "units";
        return _renderUnitsScreen();
    }

    const mmss = _formatTimerMMSS(rpState.prepRemainingSec);
    const isIdle = rpState.prepStatus === "idle";
    const isRunning = rpState.prepStatus === "running";
    const isFinished = rpState.prepStatus === "finished";

    return `
        <div class="space-y-5">
            ${_renderRolePlayStepper()}

            <div class="flex flex-wrap items-center justify-between gap-2">
                ${topic.isAiGenerated
                    ? `<button type="button" onclick="backToRolePlayUnits()" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 transition cursor-pointer">← Quay lại Danh sách Unit &amp; Đề AI</button>`
                    : `<button type="button" onclick="selectRolePlayUnit(${unit.unitNumber})" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 transition cursor-pointer">← Quay lại ${escHtml(unit.unitTitle)}</button>`
                }
                <button type="button" onclick="toggleFullOriginalCardPreview()" class="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold text-amber-300 transition cursor-pointer">
                    ${rpState.showFullOriginalCard ? "🙈 Ẩn phiếu đề gốc A & B" : "📄 Xem toàn bộ phiếu đề gốc PEN301 (A & B)"}
                </button>
            </div>

            <!-- SCREEN 4: ROLE ASSIGNMENT BANNER -->
            <div class="glass-panel rounded-3xl p-5 sm:p-6 border border-cyan-500/35">
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                    <div class="p-4 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-indigo-600/20 border border-cyan-400/45 flex items-center justify-between gap-3">
                        <div>
                            <p class="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">YOUR ROLE (VAI CỦA BẠN)</p>
                            <p id="rp-user-role-display" class="text-2xl sm:text-3xl font-black text-white mt-1">🎓 STUDENT ${rpState.userRole}</p>
                            <p class="text-[11px] text-cyan-100/90 mt-1">
                                ${rpState.userRole === "A" ? "Bạn chủ động đặt câu hỏi trước & trả lời về Poster A." : "AI (Student A) sẽ hỏi trước, bạn trả lời Poster B & hỏi lại AI."}
                            </p>
                        </div>
                        <span class="px-2.5 py-1 rounded-full bg-slate-950/70 border border-cyan-400/30 text-[10px] font-extrabold text-cyan-200 shrink-0">🔒 Cố định cả bài</span>
                    </div>

                    <div class="p-4 rounded-2xl bg-gradient-to-br from-violet-500/20 to-fuchsia-600/15 border border-violet-400/40 flex items-center justify-between gap-3">
                        <div>
                            <p class="text-[11px] font-extrabold uppercase tracking-wider text-violet-300">AI PARTNER (BẠN HỌC AI)</p>
                            <p id="rp-ai-role-display" class="text-2xl sm:text-3xl font-black text-white mt-1">🤖 STUDENT ${rpState.aiRole}</p>
                            <p class="text-[11px] text-violet-100/90 mt-1">
                                AI giữ đúng vai Student ${rpState.aiRole} trong suốt Part 1 và không trả lời thay phần của bạn.
                            </p>
                        </div>
                        <span class="px-2.5 py-1 rounded-full bg-slate-950/70 border border-violet-400/30 text-[10px] font-extrabold text-violet-200 shrink-0">Ngẫu nhiên</span>
                    </div>
                </div>
            </div>

            <!-- SCREEN 5: TWO-COLUMN PEN301 EXAM SHEET -->
            ${_renderPen301TwoColumnSheet(topic, { compact: false, interactivePrompts: false })}

            ${rpState.showFullOriginalCard ? _renderFullOriginalBookCardPreview(topic) : ""}

            <!-- SCREEN 6: PART 1 PREPARATION TIMER (2 MINUTES — STRICT NO AUTO-START!) -->
            <div class="glass-panel rounded-3xl p-6 sm:p-8 border ${isFinished ? "border-emerald-400/50 bg-emerald-950/20" : "border-amber-500/35"} text-center space-y-4">
                <div class="space-y-1">
                    <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider ${
                        isFinished
                            ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-200"
                            : (isRunning
                                ? "bg-amber-500/20 border border-amber-400/40 text-amber-200 animate-pulse"
                                : "bg-slate-900 border border-white/15 text-slate-300")
                    }">
                        ⏱ PART 1 – PREPARATION TIME (2 PHÚT)
                    </span>
                    <div id="rp-prep-clock" class="text-5xl sm:text-6xl font-mono font-black tracking-widest mt-2 ${
                        isFinished ? "text-emerald-300" : (rpState.prepRemainingSec <= 20 && isRunning ? "text-rose-300" : "text-white")
                    }">${mmss}</div>
                </div>

                ${isIdle ? `
                    <p class="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto">
                        Đọc kỹ vai trò <strong>Student ${rpState.userRole}</strong> và đề thi 2 cột ở trên. Nhấn <strong>START PREPARATION</strong> để bắt đầu đếm ngược 02:00. Khi hết giờ, hệ thống sẽ <strong>dừng yên tại đây</strong> cho đến khi bạn tự bấm <strong>START SPEAKING</strong>.
                    </p>
                    <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                        <button id="btn-rp-start-prep" type="button" onclick="startRolePlayPreparation()" class="w-full sm:w-auto px-8 py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 hover:brightness-110 text-slate-950 font-black text-sm sm:text-base shadow-xl shadow-amber-500/25 transition cursor-pointer">
                            ⏱ START PREPARATION
                        </button>
                    </div>
                ` : ""}

                ${isRunning ? `
                    <p class="text-xs sm:text-sm text-amber-200 max-w-xl mx-auto">
                        Đang chuẩn bị nội dung câu hỏi và câu trả lời... Khi đồng hồ về <strong>00:00</strong>, micro sẽ <strong>KHÔNG</strong> tự động bật — bạn hoàn toàn chủ động quyết định lúc nào bắt đầu nói.
                    </p>
                    <div class="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button type="button" onclick="finishPreparationEarly()" class="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-emerald-500/35 text-emerald-300 font-extrabold text-xs transition cursor-pointer">
                            ✓ Đã chuẩn bị xong — Hiển thị nút START SPEAKING
                        </button>
                    </div>
                ` : ""}

                ${isFinished ? `
                    <div class="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/35 max-w-xl mx-auto text-xs sm:text-sm text-emerald-200 font-semibold">
                        ✅ Hết thời gian chuẩn bị (00:00). Hệ thống đang đứng yên để bạn đọc kỹ đề bao lâu tùy ý — micro và AI chỉ bắt đầu khi bạn nhấn nút bên dưới!
                    </div>
                    <div class="pt-1">
                        <button id="btn-rp-start-speaking" type="button" onclick="startRolePlayPart1Speaking()" class="w-full sm:w-auto px-10 py-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:brightness-110 active:scale-[0.99] text-slate-950 font-black text-base sm:text-lg shadow-2xl shadow-emerald-500/30 transition cursor-pointer">
                            🎙️ START SPEAKING
                        </button>
                    </div>
                ` : ""}
            </div>
        </div>
    `;
}

function toggleFullOriginalCardPreview() {
    rpState.showFullOriginalCard = !rpState.showFullOriginalCard;
    renderRolePlayScreen();
}

function toggleRolePlayPromptChecked(idx) {
    const pos = rpState.checkedPromptIndices.indexOf(idx);
    if (pos >= 0) rpState.checkedPromptIndices.splice(pos, 1);
    else rpState.checkedPromptIndices.push(idx);
    // Re-render only the sheet container if inside Part 1 so chat & mic stay untouched!
    const sheetWrap = document.getElementById("rp-part1-sheet-wrap");
    const { topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (sheetWrap && topic) {
        sheetWrap.innerHTML = _renderPen301TwoColumnSheet(topic, { compact: true, interactivePrompts: true });
    }
}

function startRolePlayPreparation() {
    if (rpState.prepStatus === "running") return;
    stopRolePlayPrepTimer();
    rpState.prepStatus = "running";
    if (rpState.prepRemainingSec <= 0) rpState.prepRemainingSec = RP_PREP_DEFAULT_SECONDS;
    renderRolePlayScreen();

    rpState.prepTimerId = setInterval(() => {
        if (rpState.screen !== "prep" || rpState.prepStatus !== "running") {
            stopRolePlayPrepTimer();
            return;
        }
        rpState.prepRemainingSec = Math.max(0, rpState.prepRemainingSec - 1);
        const clockEl = document.getElementById("rp-prep-clock");
        if (clockEl) {
            clockEl.textContent = _formatTimerMMSS(rpState.prepRemainingSec);
            if (rpState.prepRemainingSec <= 20) {
                clockEl.classList.remove("text-white");
                clockEl.classList.add("text-rose-300");
            }
        }
        if (rpState.prepRemainingSec === 0) {
            // CRITICAL RULE: Stop calmly at 00:00, reveal START SPEAKING, NEVER auto-activate mic or AI!
            stopRolePlayPrepTimer();
            rpState.prepStatus = "finished";
            renderRolePlayScreen();
            showToast("Hết 2 phút chuẩn bị (00:00). Bạn có thể tiếp tục đọc đề và nhấn START SPEAKING khi sẵn sàng!", "success");
        }
    }, 1000);
}

function finishPreparationEarly() {
    stopRolePlayPrepTimer();
    rpState.prepRemainingSec = 0;
    rpState.prepStatus = "finished";
    renderRolePlayScreen();
}

/* ==================== LIVE SYNCHRONIZED SUBTITLE ENGINE ==================== */
function _renderSubtitleHtml(text, highlightChar) {
    const clean = String(text || "").trim();
    if (!clean) {
        return `<span class="text-slate-500 italic">Phụ đề đồng bộ sẽ hiển thị trực tiếp tại đây khi AI nói...</span>`;
    }
    const idx = Math.max(0, Math.min(clean.length, Number(highlightChar) || 0));
    if (idx <= 0) {
        return `<span class="text-slate-100">${escHtml(clean)}</span>`;
    }
    // Highlight spoken portion + active word cleanly
    let wordEnd = idx;
    while (wordEnd < clean.length && !/\s/.test(clean[wordEnd])) wordEnd++;
    const spokenBefore = clean.slice(0, idx);
    const activeWord = clean.slice(idx, wordEnd);
    const remaining = clean.slice(wordEnd);
    return `<span class="text-emerald-300 font-semibold">${escHtml(spokenBefore)}</span><span class="bg-amber-400/25 text-amber-200 font-extrabold px-1 rounded">${escHtml(activeWord)}</span><span class="text-slate-300">${escHtml(remaining)}</span>`;
}

function _updateSubtitleBarUI() {
    const speakerEl = document.getElementById("rp-subtitle-speaker");
    const textEl = document.getElementById("rp-subtitle-text");
    if (speakerEl) {
        speakerEl.textContent = rpState.subtitleSpeaker || (rpState.screen === "part2" ? "👨‍🏫 Teacher Examiner" : `🤖 Student ${rpState.aiRole}`);
    }
    if (textEl) {
        textEl.innerHTML = _renderSubtitleHtml(rpState.subtitleText, rpState.subtitleHighlightChar);
    }
}

function _playRolePlayAiVoice(replyText, speakerLabel) {
    stopRolePlaySubtitleTimer();
    rpState.subtitleSpeaker = speakerLabel;
    rpState.subtitleText = String(replyText || "").trim();
    rpState.subtitleHighlightChar = 0;
    rpState.subtitleHasBoundaryEvent = false;
    _updateSubtitleBarUI();

    if (!rpState.subtitleText) {
        setRpVoiceState("READY");
        return;
    }

    setRpVoiceState("AI_SPEAKING");
    const fullLen = rpState.subtitleText.length;
    const effectiveRate = typeof normalizeSpeechRate === "function" ? normalizeSpeechRate(speechRate) : 1.0;
    const estCharsPerSec = Math.max(8, effectiveRate * 14.5);
    const startedAt = Date.now();

    // Progressive fallback timer in case browser SpeechSynthesis doesn't fire onboundary frequently
    rpState.subtitleFallbackTimer = setInterval(() => {
        if (rpState.voiceState !== "AI_SPEAKING") {
            stopRolePlaySubtitleTimer();
            return;
        }
        if (!rpState.subtitleHasBoundaryEvent) {
            const elapsedSec = (Date.now() - startedAt) / 1000;
            const rateNow = typeof normalizeSpeechRate === "function" ? normalizeSpeechRate(speechRate) : 1.0;
            const estPos = Math.min(fullLen, Math.floor(elapsedSec * Math.max(8, rateNow * 14.5)));
            rpState.subtitleHighlightChar = estPos;
            _updateSubtitleBarUI();
        }
    }, 120);

    const started = typeof speakText === "function"
        ? speakText(
            rpState.subtitleText,
            null,
            () => {
                stopRolePlaySubtitleTimer();
                rpState.subtitleHighlightChar = fullLen;
                _updateSubtitleBarUI();
                if (rpState.voiceState === "AI_SPEAKING") {
                    setRpVoiceState("READY");
                }
            },
            null,
            (charIdx) => {
                rpState.subtitleHasBoundaryEvent = true;
                rpState.subtitleHighlightChar = charIdx;
                _updateSubtitleBarUI();
            }
        )
        : false;

    if (!started) {
        stopRolePlaySubtitleTimer();
        rpState.subtitleHighlightChar = fullLen;
        _updateSubtitleBarUI();
        setRpVoiceState("READY");
    }
}

function interruptRolePlayAiVoice() {
    stopRolePlaySubtitleTimer();
    if (typeof stopSpeech === "function") stopSpeech();
    rpState.subtitleHighlightChar = rpState.subtitleText.length;
    _updateSubtitleBarUI();
    if (rpState.voiceState === "AI_SPEAKING") {
        setRpVoiceState("READY");
    }
}

/* ==================== SCREEN 7: PART 1 – STUDENT ROLE PLAY ==================== */
async function startRolePlayPart1Speaking() {
    stopRolePlayPrepTimer();
    const { topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (!topic) return;

    rpState.screen = "part1";
    rpState.part1StartedAt = Date.now();
    rpState.voiceState = "IDLE";
    rpState.voiceError = null;
    rpState.pendingRetryTurn = null;
    rpState.subtitleSpeaker = `🤖 Student ${rpState.aiRole}`;
    rpState.subtitleText = "";
    rpState.subtitleHighlightChar = 0;

    renderRolePlayScreen();

    // STRICT ROLE TURN LOGIC:
    // If User = Student B (AI = Student A) -> AI speaks FIRST and asks question #1!
    // If User = Student A (AI = Student B) -> User starts by asking AI (Student B)!
    if (rpState.userRole === "B" && rpState.part1Turns.length === 0) {
        await _triggerPart1AiOpeningAsStudentA();
    } else {
        setRpVoiceState("READY");
    }
}

function _renderPart1Screen() {
    const { unit, topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (!unit || !topic) return _renderUnitsScreen();
    const aiConnected = typeof AIClient !== "undefined" && AIClient.status.connected;

    return `
        <div class="space-y-4">
            ${_renderRolePlayStepper()}

            <!-- Part 1 Header Banner -->
            <div class="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-cyan-500/15 via-slate-900 to-violet-500/15 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <div class="flex flex-wrap items-center gap-2">
                    <span class="px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-black">🎭 PART 1 – STUDENT ROLE PLAY</span>
                    <span class="px-2.5 py-1 rounded-full bg-slate-950/90 border border-cyan-400/30 text-white font-extrabold">🎓 Bạn: Student ${rpState.userRole}</span>
                    <span class="px-2.5 py-1 rounded-full bg-slate-950/90 border border-violet-400/30 text-violet-200 font-extrabold">🤖 AI: Student ${rpState.aiRole}</span>
                    <span class="px-2.5 py-1 rounded-full font-bold ${aiConnected ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}">
                        ${aiConnected ? "🟢 AI Live" : "🟡 Guided Offline"}
                    </span>
                </div>
                <div class="flex items-center flex-wrap gap-2">
                    <div class="flex items-center gap-1.5 bg-slate-950/90 px-2.5 py-1 rounded-xl border border-cyan-500/25" title="Tốc độ giọng nói AI">
                        <span class="text-xs text-cyan-400">🔊</span>
                        <select data-speech-rate-select="1" onchange="updateSpeechRate(this.value)" class="bg-transparent text-xs font-bold text-cyan-300 focus:outline-none cursor-pointer">
                            ${_getSpeedOptionsHtml()}
                        </select>
                    </div>
                    <button id="btn-rp-end-part1" type="button" onclick="endRolePlayPart1()" class="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-lg transition cursor-pointer">
                        ⏹ END PART 1
                    </button>
                </div>
            </div>

            <!-- V2 Split Workspace: Scrollable Exam + Subtitles + Chat (Left) & Fixed/Sticky Mic Dock (Right Desktop / Bottom Mobile) -->
            <div class="rp-live-layout">
                <div class="rp-live-main space-y-4">
                    <!-- Collapsible / Interactive 2-Column Reference Sheet (User can tick off prompts live!) -->
                    <div id="rp-part1-sheet-wrap">
                        ${_renderPen301TwoColumnSheet(topic, { compact: true, interactivePrompts: true })}
                    </div>

                    <!-- Live Synchronized AI Subtitle Bar -->
                    <div class="p-4 rounded-2xl bg-slate-950/95 border border-amber-400/30 space-y-1.5">
                        <div class="flex items-center justify-between gap-2 text-[11px]">
                            <span class="font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                                <span>💬</span>
                                <span id="rp-subtitle-speaker">🤖 Student ${rpState.aiRole}</span>
                                <span class="text-slate-400 font-semibold">(Phụ đề đồng bộ)</span>
                            </span>
                            <span class="text-cyan-300 font-bold" data-speech-rate-label="1">${typeof formatSpeechRateLabel === "function" ? formatSpeechRateLabel(speechRate) : "1.0x"}</span>
                        </div>
                        <p id="rp-subtitle-text" class="text-sm sm:text-base leading-relaxed min-h-[28px] break-words">
                            ${_renderSubtitleHtml(rpState.subtitleText, rpState.subtitleHighlightChar)}
                        </p>
                    </div>

                    <!-- Part 1 Conversation Log -->
                    <div id="rp-chat-messages" class="p-4 rounded-2xl bg-slate-950/90 border border-white/10 max-h-80 sm:max-h-96 overflow-y-auto space-y-3"></div>
                </div>

                <!-- Fixed (Mobile/Tablet) / Sticky (Laptop/PC) Microphone Control Dock -->
                ${_renderRolePlayVoiceControlPanel(1)}
            </div>
        </div>
    `;
}

async function _triggerPart1AiOpeningAsStudentA() {
    const { topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (!topic) return;
    setRpVoiceState("PROCESSING");

    const { aiCard } = _getUserAndAiCards(topic);
    let reply = "";

    if (typeof AIClient !== "undefined" && AIClient.status.connected && appSettings?.aiConsentAccepted && navigator.onLine) {
        const res = await AIClient.request("roleplay-part1", {
            unitNumber: topic.unitNumber,
            unitTitle: topic.unitTitle,
            cardTitle: topic.cardTitle,
            userRole: rpState.userRole,
            aiRole: rpState.aiRole,
            aiPoster: aiCard,
            aiPrompts: aiCard.questionPrompts,
            aiPromptsTargetTitle: aiCard.promptsTargetTitle,
            history: [],
            isOpening: true,
            level: (topic.cefrLevel && ["A1", "A2", "B1", "B2", "C1", "C2"].includes(String(topic.cefrLevel).toUpperCase())) ? String(topic.cefrLevel).toUpperCase() : "B1"
        });
        if (res.ok && res.data && res.data.reply) {
            reply = String(res.data.reply).trim();
        }
    }

    if (!reply) {
        const p0 = (aiCard.questionPrompts || [])[0] || "tell me more about it?";
        rpState.aiOfflinePromptIdx = 1;
        reply = `Hi! I'm Student A. I heard you have some information about ${aiCard.promptsTargetTitle}. Could you tell me: ${_promptToNaturalQuestion(p0, aiCard.promptsTargetTitle)}`;
    }

    _appendRolePlayBubble(1, "ai", `🤖 Student ${rpState.aiRole}`, reply);
    _playRolePlayAiVoice(reply, `🤖 Student ${rpState.aiRole}`);
}

function _promptToNaturalQuestion(promptCue, targetTitle) {
    const clean = String(promptCue || "").trim().replace(/\?+$/, "");
    const parts = clean.split("/").map(s => s.trim()).filter(Boolean);
    if (parts.length === 2) {
        const [qWord, subj] = parts;
        const ql = qWord.toLowerCase();
        if (ql === "where") return `Where is the ${subj}?`;
        if (ql === "when") return `When is the ${subj}?`;
        if (ql === "how much") return `How much is the ${subj}?`;
        if (ql === "how long") return `How long is the ${subj}?`;
        if (ql === "how far") return `How far is it ${subj}?`;
        if (ql === "how many people") return `How many people can ${subj}?`;
        if (ql === "how") return `How can I ${subj}?`;
        if (ql === "who") return `Who is the ${subj}?`;
        if (ql === "what time") return `What time does the ${subj}?`;
        if (ql === "what kind") return `What kind of ${subj} is it?`;
        if (ql === "what services") return `What services do they ${subj}?`;
        if (ql === "what classes") return `What classes do they ${subj}?`;
        if (ql === "what activities") return `What activities can we ${subj}?`;
        if (ql === "what documents") return `What documents do I ${subj}?`;
        return `${qWord.charAt(0).toUpperCase() + qWord.slice(1)} about ${subj} for ${targetTitle}?`;
    }
    return `${clean}?`;
}

function _buildOfflinePart1Reply(userText, topic) {
    const { aiCard } = _getUserAndAiCards(topic);
    const low = String(userText || "").toLowerCase();
    const details = aiCard.posterDetails || [];
    const matchedAnswers = [];

    for (const d of details) {
        const lbl = d.label.toLowerCase();
        const isMatch =
            ((low.includes("where") || low.includes("address") || low.includes("location") || low.includes("place") || low.includes("venue") || low.includes("drop")) &&
                (lbl.includes("location") || lbl.includes("address") || lbl.includes("place") || lbl.includes("where") || lbl.includes("venue") || lbl.includes("meeting") || lbl.includes("drop"))) ||
            ((low.includes("when") || low.includes("time") || low.includes("open") || low.includes("date") || low.includes("schedule") || low.includes("showtime") || low.includes("deadline") || low.includes("class")) &&
                (lbl.includes("open") || lbl.includes("time") || lbl.includes("date") || lbl.includes("when") || lbl.includes("schedule") || lbl.includes("showtime") || lbl.includes("check") || lbl.includes("breakfast") || lbl.includes("deadline") || lbl.includes("collection"))) ||
            ((low.includes("much") || low.includes("price") || low.includes("cost") || low.includes("fee") || low.includes("ticket") || low.includes("admission") || low.includes("membership") || low.includes("room") || low.includes("suv")) &&
                (lbl.includes("price") || lbl.includes("fee") || lbl.includes("cost") || lbl.includes("admission") || lbl.includes("membership") || lbl.includes("room") || lbl.includes("car"))) ||
            ((low.includes("how long") || low.includes("duration") || low.includes("length") || low.includes("warranty")) &&
                (lbl.includes("duration") || lbl.includes("length") || lbl.includes("warranty"))) ||
            ((low.includes("discount") || low.includes("special") || low.includes("deal") || low.includes("gift") || low.includes("free") || low.includes("note") || low.includes("bring") || low.includes("pack") || low.includes("reminder")) &&
                (lbl.includes("note") || lbl.includes("special") || lbl.includes("deal") || lbl.includes("gift") || lbl.includes("discount") || lbl.includes("bring") || lbl.includes("pack") || lbl.includes("reminder"))) ||
            ((low.includes("book") || low.includes("register") || low.includes("contact") || low.includes("sign up") || low.includes("reserv") || low.includes("speak")) &&
                (lbl.includes("book") || lbl.includes("regist") || lbl.includes("contact") || lbl.includes("sign") || lbl.includes("reserv") || lbl.includes("speak"))) ||
            ((low.includes("menu") || low.includes("service") || low.includes("learn") || low.includes("activit") || low.includes("facilit") || low.includes("includ") || low.includes("highlight") || low.includes("see") || low.includes("paint") || low.includes("donate") || low.includes("document") || low.includes("require") || low.includes("director") || low.includes("movie") || low.includes("class") || low.includes("far") || low.includes("many")) &&
                (lbl.includes("menu") || lbl.includes("service") || lbl.includes("learn") || lbl.includes("activit") || lbl.includes("facilit") || lbl.includes("includ") || lbl.includes("highlight") || lbl.includes("topic") || lbl.includes("donate") || lbl.includes("require") || lbl.includes("director") || lbl.includes("class") || lbl.includes("distance") || lbl.includes("group")));
        if (isMatch) {
            matchedAnswers.push(`${d.label} is ${d.value}`);
        }
    }

    const answerPart = matchedAnswers.length > 0
        ? `Sure! For ${aiCard.posterTitle}, ${matchedAnswers.slice(0, 2).join(", and ")}.`
        : (low.includes("?")
            ? `Good question! At ${aiCard.posterTitle} (${aiCard.posterTagline}), ${details[0] ? `${details[0].label} is ${details[0].value}` : "there are lots of great options"}.`
            : `Oh, that sounds really interesting! Thanks for letting me know.`);

    const prompts = aiCard.questionPrompts || [];
    if (rpState.aiOfflinePromptIdx < prompts.length) {
        const nextCue = prompts[rpState.aiOfflinePromptIdx++];
        return `${answerPart} By the way, ${_promptToNaturalQuestion(nextCue, aiCard.promptsTargetTitle)}`;
    }
    return `${answerPart} That sounds awesome! Do you have any other questions about ${aiCard.posterTitle}?`;
}

/* ==================== TRANSITION: PART 1 COMPLETED -> PART 2 ==================== */
function endRolePlayPart1() {
    // Preserve any in-progress voice recording before ending Part 1!
    if (rpState.voiceState === "RECORDING") {
        _commitRpActiveSegmentBuffers();
        const partial = _getRpCurrentTranscript();
        if (partial) {
            _appendRolePlayBubble(1, "user", `🎓 Student ${rpState.userRole} (Bạn)`, partial, {
                confidence: rpConfidenceCount > 0 ? (rpConfidenceSum / rpConfidenceCount) : 0.85,
                durationSec: Math.max(2, rpRecElapsedSec)
            });
        }
    }

    stopRolePlayCaptureAndTimers();
    if (typeof stopSpeech === "function") stopSpeech();

    rpState.part1EndedAt = Date.now();
    rpState.voiceState = "IDLE";
    rpState.voiceError = null;
    rpState.pendingRetryTurn = null;
    rpState.screen = "part1-done";
    renderRolePlayScreen();
}

function _renderPart1CompletedScreen() {
    const { topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (!topic) return _renderUnitsScreen();
    const userP1Turns = rpState.part1Turns.filter(t => t.role === "user");
    const elapsedSec = rpState.part1StartedAt ? Math.max(1, Math.round((rpState.part1EndedAt - rpState.part1StartedAt) / 1000)) : 0;

    return `
        <div class="space-y-5 max-w-3xl mx-auto">
            ${_renderRolePlayStepper()}

            <div class="glass-panel rounded-3xl p-6 sm:p-10 border border-emerald-500/40 text-center space-y-6">
                <div class="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-3xl mx-auto">
                    ✓
                </div>
                <div class="space-y-2">
                    <span class="px-3.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-black tracking-wider">
                        PART 1 COMPLETED ✓
                    </span>
                    <h2 class="text-2xl sm:text-3xl font-black text-white mt-2">Hoàn thành Part 1 – Student Role Play</h2>
                    <p class="text-xs sm:text-sm text-slate-300">
                        Toàn bộ hội thoại Part 1 của bạn (<strong class="text-cyan-300">Student ${rpState.userRole}</strong> • <strong>${userP1Turns.length}</strong> lượt nói • <strong>${_formatTimerMMSS(elapsedSec)}</strong>) đã được lưu an toàn để chấm điểm cuối bài.
                    </p>
                </div>

                <div class="p-5 rounded-2xl bg-slate-950/85 border border-amber-400/35 text-left space-y-2.5">
                    <div class="flex items-center gap-2">
                        <span class="text-2xl">👨‍🏫</span>
                        <div>
                            <p class="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">TIẾP THEO</p>
                            <h3 class="text-lg font-black text-white">PART 2 – TEACHER INTERVIEW</h3>
                        </div>
                    </div>
                    <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
                        AI sẽ chuyển hẳn sang vai <strong>Giáo viên Giám khảo (Teacher Examiner)</strong> và đặt các câu hỏi thảo luận mở liên quan trực tiếp đến chủ đề <strong>${escHtml(topic.cardTitle)}</strong> cũng như nội dung bạn vừa trao đổi ở Part 1.
                    </p>
                </div>

                <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button id="btn-rp-start-part2" type="button" onclick="startRolePlayPart2()" class="w-full sm:w-auto px-10 py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:brightness-110 text-slate-950 font-black text-sm sm:text-base shadow-2xl shadow-amber-500/25 transition cursor-pointer">
                        👨‍🏫 START PART 2
                    </button>
                </div>
            </div>
        </div>
    `;
}

/* ==================== SCREEN 8: PART 2 – TEACHER INTERVIEW ==================== */
async function startRolePlayPart2() {
    const { topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (!topic) return;

    stopRolePlayCaptureAndTimers();
    if (typeof stopSpeech === "function") stopSpeech();

    rpState.screen = "part2";
    rpState.part2StartedAt = Date.now();
    rpState.voiceState = "IDLE";
    rpState.voiceError = null;
    rpState.pendingRetryTurn = null;
    rpState.teacherOfflineQIdx = 0;
    rpState.subtitleSpeaker = "👨‍🏫 Teacher Examiner";
    rpState.subtitleText = "";
    rpState.subtitleHighlightChar = 0;

    renderRolePlayScreen();

    if (rpState.part2Turns.length === 0) {
        await _triggerPart2TeacherOpening();
    } else {
        setRpVoiceState("READY");
    }
}

function _renderPart2Screen() {
    const { unit, topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (!unit || !topic) return _renderUnitsScreen();
    const aiConnected = typeof AIClient !== "undefined" && AIClient.status.connected;

    return `
        <div class="space-y-4">
            ${_renderRolePlayStepper()}

            <!-- Part 2 Teacher Header Banner -->
            <div class="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-slate-900 to-rose-500/15 border border-amber-400/35 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <div class="flex flex-wrap items-center gap-2">
                    <span class="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200 font-black">👨‍🏫 PART 2 – TEACHER INTERVIEW</span>
                    <span class="px-2.5 py-1 rounded-full bg-slate-950/90 border border-white/10 text-white font-bold">${escHtml(topic.cardTitle)}</span>
                    <span class="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold">✓ Part 1 đã lưu (${rpState.part1Turns.length} lượt)</span>
                    <span class="px-2.5 py-1 rounded-full font-bold ${aiConnected ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}">
                        ${aiConnected ? "🟢 Teacher AI Live" : "🟡 Guided Examiner"}
                    </span>
                </div>
                <div class="flex items-center flex-wrap gap-2">
                    <div class="flex items-center gap-1.5 bg-slate-950/90 px-2.5 py-1 rounded-xl border border-cyan-500/25">
                        <span class="text-xs text-cyan-400">🔊</span>
                        <select data-speech-rate-select="1" onchange="updateSpeechRate(this.value)" class="bg-transparent text-xs font-bold text-cyan-300 focus:outline-none cursor-pointer">
                            ${_getSpeedOptionsHtml()}
                        </select>
                    </div>
                    <button id="btn-rp-end-part2" type="button" onclick="endRolePlayPart2AndEvaluate()" class="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-slate-950 font-black text-xs shadow-lg transition cursor-pointer">
                        ⏹ KẾT THÚC PART 2 &amp; CHẤM ĐIỂM
                    </button>
                </div>
            </div>

            <!-- V2 Split Workspace: Scrollable Teacher Context + Subtitles + Chat & Fixed/Sticky Mic Dock -->
            <div class="rp-live-layout">
                <div class="rp-live-main space-y-4">
                    <!-- Examiner Context Strip -->
                    <div class="p-4 rounded-2xl bg-slate-950/80 border border-white/10 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div class="space-y-0.5">
                            <p class="font-extrabold text-amber-300">👨‍🏫 Vai trò hiện tại của AI: GIÁO VIÊN GIÁM KHẢO (TEACHER EXAMINER)</p>
                            <p class="text-slate-300">Giáo viên sẽ đặt các câu hỏi mở về <strong>${escHtml(topic.unitTitle)}</strong> và nội dung Part 1. Hãy giải thích rõ quan điểm, đưa lý do ("Because...") và ví dụ thực tế!</p>
                        </div>
                        <span class="text-[11px] text-slate-400 shrink-0">Chủ động trả lời → bấm <strong>GỬI</strong></span>
                    </div>

                    <!-- Live Synchronized Teacher Subtitle Bar -->
                    <div class="p-4 rounded-2xl bg-slate-950/95 border border-amber-400/35 space-y-1.5">
                        <div class="flex items-center justify-between gap-2 text-[11px]">
                            <span class="font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                                <span>💬</span>
                                <span id="rp-subtitle-speaker">👨‍🏫 Teacher Examiner</span>
                                <span class="text-slate-400 font-semibold">(Phụ đề đồng bộ)</span>
                            </span>
                            <span class="text-cyan-300 font-bold" data-speech-rate-label="1">${typeof formatSpeechRateLabel === "function" ? formatSpeechRateLabel(speechRate) : "1.0x"}</span>
                        </div>
                        <p id="rp-subtitle-text" class="text-sm sm:text-base leading-relaxed min-h-[28px] break-words">
                            ${_renderSubtitleHtml(rpState.subtitleText, rpState.subtitleHighlightChar)}
                        </p>
                    </div>

                    <!-- Part 2 Interview Transcript -->
                    <div id="rp-chat-messages" class="p-4 rounded-2xl bg-slate-950/90 border border-white/10 max-h-80 sm:max-h-[28rem] overflow-y-auto space-y-3"></div>
                </div>

                <!-- Fixed (Mobile/Tablet) / Sticky (Laptop/PC) Microphone Control Dock -->
                ${_renderRolePlayVoiceControlPanel(2)}
            </div>
        </div>
    `;
}

async function _triggerPart2TeacherOpening() {
    const { topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (!topic) return;
    setRpVoiceState("PROCESSING");

    let reply = "";
    if (typeof AIClient !== "undefined" && AIClient.status.connected && appSettings?.aiConsentAccepted && navigator.onLine) {
        const res = await AIClient.request("roleplay-part2", {
            unitNumber: topic.unitNumber,
            unitTitle: topic.unitTitle,
            cardTitle: topic.cardTitle,
            posterATitle: topic.studentA.posterTitle,
            posterBTitle: topic.studentB.posterTitle,
            officialPart2Questions: topic.part2Questions,
            userRole: rpState.userRole,
            part1Transcript: rpState.part1Turns.map(t => ({ role: t.role, speaker: t.speakerLabel, text: t.text })),
            part2History: [],
            askedCount: 0,
            isOpening: true
        });
        if (res.ok && res.data && res.data.reply) {
            reply = String(res.data.reply).trim();
        }
    }

    if (!reply) {
        const q1 = topic.part2Questions[0] || `What do you think about ${topic.cardTitle}?`;
        rpState.teacherOfflineQIdx = 1;
        reply = `Thank you for completing Part 1! Now let's move on to Part 2 discussion. ${q1}`;
    }

    _appendRolePlayBubble(2, "teacher", "👨‍🏫 Teacher Examiner", reply);
    _playRolePlayAiVoice(reply, "👨‍🏫 Teacher Examiner");
}

function _buildOfflinePart2Reply(topic) {
    const official = topic.part2Questions || [];
    if (rpState.teacherOfflineQIdx < official.length) {
        const q = official[rpState.teacherOfflineQIdx++];
        return `That's a very clear point, thank you! Here is my next question: ${q}`;
    }
    const extensions = [
        `Could you give a specific example from your own life related to ${topic.unitTitle.replace(/^UNIT \d+\s*[–-]\s*/i, "")}?`,
        `Why do you think this topic is important for university students today?`,
        `Would your opinion change in the future? Why or why not?`
    ];
    const extIdx = (rpState.teacherOfflineQIdx - official.length) % extensions.length;
    rpState.teacherOfflineQIdx++;
    return `Interesting perspective! ${extensions[extIdx]}`;
}

/* ==================== SHARED FIXED/STICKY MICROPHONE DOCK (PART 1 & PART 2) ==================== */
function _renderRolePlayVoiceControlPanel(partNum) {
    const endLabel = partNum === 1 ? "⏹ END PART 1" : "⏹ KẾT THÚC PART 2";
    const endAction = partNum === 1 ? "endRolePlayPart1()" : "endRolePlayPart2AndEvaluate()";
    const endCls = partNum === 1
        ? "bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/45 text-amber-300"
        : "bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/45 text-emerald-300";

    return `
        <aside id="rp-control-panel" data-rp-mic-dock="1" class="rp-mic-dock flex flex-col gap-2.5 lg:gap-3.5 text-center">
            <!-- Dock Header (Desktop Label + Live State Pill + Timer) -->
            <div class="flex items-center justify-between gap-2 lg:flex-col lg:items-center">
                <div class="hidden lg:flex items-center justify-between w-full pb-2 border-b border-white/10 text-[11px]">
                    <span class="font-extrabold uppercase tracking-wider text-violet-300 flex items-center gap-1.5">
                        <span>🎙️</span>
                        <span>Điều khiển Micro cố định</span>
                    </span>
                    <span class="px-2 py-0.5 rounded-full bg-slate-900 border border-white/10 text-[10px] font-bold text-slate-300">Part ${partNum}</span>
                </div>
                <div id="rp-state-bar" class="flex flex-wrap items-center justify-start lg:justify-center gap-1.5 min-h-[24px] flex-1 lg:flex-none"></div>
                <div class="flex items-center gap-1.5 lg:hidden shrink-0">
                    <button type="button" onclick="toggleRpMobileTextFallback()" class="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-[11px] font-bold text-cyan-300 transition cursor-pointer" title="Mở/ẩn ô nhập văn bản dự phòng">
                        ⌨️
                    </button>
                    <button type="button" onclick="${endAction}" class="px-2.5 py-1.5 rounded-xl border ${endCls} text-[11px] font-black transition cursor-pointer whitespace-nowrap">
                        ${partNum === 1 ? "⏹ End P1" : "⏹ End P2"}
                    </button>
                </div>
            </div>

            <!-- Live Captured Speech Preview (compact above action on mobile, full card on desktop) -->
            <div id="rp-live-preview-box" class="hidden w-full p-2.5 lg:p-3 rounded-2xl bg-slate-900/95 border border-emerald-500/35 text-left space-y-1 max-h-24 lg:max-h-36 overflow-y-auto">
                <div class="flex items-center justify-between text-[10px] lg:text-[11px]">
                    <span class="font-extrabold text-emerald-300">📝 Đang ghi nhận (chỉ gửi khi bấm GỬI):</span>
                    <span id="rp-live-wordcount" class="text-slate-400 font-bold">0 từ</span>
                </div>
                <p id="rp-live-preview-text" class="text-xs lg:text-sm text-white leading-relaxed min-h-[20px] break-words">
                    <span class="text-slate-500 italic">Đang lắng nghe... Khoảng lặng sẽ KHÔNG tự động ngắt.</span>
                </p>
            </div>

            <!-- Error Recovery Banner -->
            <div id="rp-error-box" class="hidden w-full p-3 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-left space-y-2 max-h-36 overflow-y-auto"></div>

            <!-- Primary Action Row (BẤM ĐỂ NÓI / GỬI + HỦY / AI SPEAKING) -->
            <div id="rp-primary-action" class="w-full flex flex-col items-center justify-center gap-2"></div>

            <!-- Compact Animated Waveform -->
            <div id="rp-waveform" class="hidden flex items-center justify-center gap-1.5 h-5 lg:h-7">
                <span class="wave-bar" style="animation-delay:0s"></span>
                <span class="wave-bar" style="animation-delay:0.15s"></span>
                <span class="wave-bar" style="animation-delay:0.3s"></span>
                <span class="wave-bar" style="animation-delay:0.45s"></span>
                <span class="wave-bar" style="animation-delay:0.2s"></span>
            </div>

            <!-- Helper Hint (Desktop only to keep mobile dock sleek & non-obstructive) -->
            <p id="rp-live-hint" class="hidden lg:block text-[11px] text-slate-400 leading-relaxed">
                Bấm <strong>Bấm để nói</strong> → nói tự nhiên (không tự gửi khi im lặng) → bấm <strong class="text-emerald-300">GỬI</strong>.
            </p>

            <!-- Fallback Text Input (Always visible on Desktop sticky dock; collapsible via ⌨️ on Mobile/Tablet) -->
            <div id="rp-text-fallback-wrap" class="${rpState.mobileTextInputOpen ? "flex" : "hidden lg:flex"} flex-col gap-2 w-full pt-2 border-t border-white/10">
                <div class="flex gap-1.5 w-full">
                    <input
                        id="rp-text-fallback"
                        type="text"
                        placeholder="Nhập tiếng Anh dự phòng..."
                        onkeydown="if(event.key==='Enter')submitRolePlayTextTurn(${partNum})"
                        class="flex-1 min-w-0 bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <button id="btn-rp-text-send" type="button" onclick="submitRolePlayTextTurn(${partNum})" class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-cyan-300 transition cursor-pointer shrink-0">
                        Gửi
                    </button>
                </div>
            </div>

            <!-- Desktop End Part Button (always pinned at bottom of sticky dock) -->
            <button type="button" onclick="${endAction}" class="hidden lg:flex w-full py-2.5 px-4 rounded-xl border ${endCls} text-xs font-black items-center justify-center gap-1.5 transition cursor-pointer">
                ${endLabel}
            </button>
        </aside>
    `;
}

function toggleRpMobileTextFallback() {
    rpState.mobileTextInputOpen = !rpState.mobileTextInputOpen;
    const wrap = document.getElementById("rp-text-fallback-wrap");
    if (wrap) {
        if (rpState.mobileTextInputOpen) {
            wrap.classList.remove("hidden");
            wrap.classList.add("flex");
            setTimeout(() => document.getElementById("rp-text-fallback")?.focus(), 40);
        } else {
            wrap.classList.add("hidden");
            wrap.classList.remove("flex");
        }
    }
}

function _hydrateRolePlayChatAndControls(partNum) {
    const box = document.getElementById("rp-chat-messages");
    if (box) {
        const turns = partNum === 1 ? rpState.part1Turns : rpState.part2Turns;
        box.innerHTML = "";
        if (!turns.length && partNum === 1 && rpState.userRole === "A") {
            box.innerHTML = `
                <div class="p-3.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/25 text-xs text-cyan-200 text-center">
                    🎓 Bạn được phân vai <strong>Student A</strong> — hãy nhấn <strong>Bấm để nói</strong> để chào và đặt câu hỏi đầu tiên cho bạn học AI (<strong>Student B</strong>)!
                </div>
            `;
        } else {
            turns.forEach(t => _renderSingleChatBubbleToDOM(box, t));
        }
    }
    updateRpControlUI();
}

function _renderSingleChatBubbleToDOM(box, turn) {
    const isUser = turn.role === "user";
    const isTeacher = turn.role === "teacher";
    const div = document.createElement("div");
    div.className = `flex ${isUser ? "justify-end" : "justify-start"}`;
    const bubbleCls = isUser
        ? "bg-gradient-to-r from-cyan-600/85 to-indigo-600/85 text-white"
        : (isTeacher
            ? "bg-amber-950/60 border border-amber-400/35 text-amber-50"
            : "bg-slate-900 border border-violet-400/30 text-slate-100");
    div.innerHTML = `
        <div class="max-w-[88%] sm:max-w-[82%] p-3.5 rounded-2xl text-xs space-y-1 ${bubbleCls}">
            <div class="flex items-center justify-between gap-3 text-[10px] opacity-85 font-bold">
                <span>${escHtml(turn.speakerLabel || (isUser ? `🎓 Student ${rpState.userRole}` : "🤖 AI"))}</span>
                <div class="flex items-center gap-2">
                    <span class="opacity-70">${new Date(turn.at || Date.now()).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                    <button type="button" onclick='speakText(${JSON.stringify(turn.text)})' class="hover:text-cyan-300 transition" title="Nghe lại">🔊</button>
                </div>
            </div>
            <p class="leading-relaxed text-sm break-words">${escHtml(turn.text)}</p>
        </div>
    `;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}

function _appendRolePlayBubble(partNum, role, speakerLabel, text, extra = {}) {
    const turn = {
        part: partNum,
        role,
        speakerLabel,
        text: String(text || "").trim(),
        at: Date.now(),
        durationSec: extra.durationSec || 0,
        confidence: extra.confidence || 0.88
    };
    if (partNum === 1) rpState.part1Turns.push(turn);
    else rpState.part2Turns.push(turn);

    const box = document.getElementById("rp-chat-messages");
    if (box) {
        if ((partNum === 1 && rpState.part1Turns.length === 1) || (partNum === 2 && rpState.part2Turns.length === 1)) {
            box.innerHTML = "";
        }
        _renderSingleChatBubbleToDOM(box, turn);
    }
    return turn;
}

function setRpVoiceState(newState, errorObj = null) {
    rpState.voiceState = newState;
    rpState.voiceError = newState === "ERROR" ? errorObj : null;
    updateRpControlUI();
}

function updateRpControlUI() {
    const stateBar = document.getElementById("rp-state-bar");
    const primaryBox = document.getElementById("rp-primary-action");
    const waveEl = document.getElementById("rp-waveform");
    const previewBox = document.getElementById("rp-live-preview-box");
    const errorBox = document.getElementById("rp-error-box");
    const hintEl = document.getElementById("rp-live-hint");
    const textSendBtn = document.getElementById("btn-rp-text-send");
    if (!primaryBox || !stateBar) return;

    const activePart = rpState.screen === "part2" ? 2 : 1;
    const rateLabel = typeof formatSpeechRateLabel === "function" ? formatSpeechRateLabel(speechRate) : "1.0x";

    waveEl?.classList.add("hidden");
    previewBox?.classList.add("hidden");
    errorBox?.classList.add("hidden");
    if (textSendBtn) textSendBtn.disabled = (rpState.voiceState === "PROCESSING");

    if (rpState.voiceState === "IDLE" || rpState.voiceState === "READY") {
        stateBar.innerHTML = `
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-extrabold">
                🎙️ Sẵn sàng (${activePart === 1 ? `Student ${rpState.userRole}` : "Part 2"})
            </span>
        `;
        primaryBox.innerHTML = `
            <button id="rp-rec-btn" type="button" onclick="startRolePlayManualRecording()" class="w-full py-3 px-5 rounded-2xl lg:w-28 lg:h-28 lg:rounded-full bg-gradient-to-tr from-amber-500 via-orange-500 to-rose-500 text-slate-950 font-black text-sm shadow-2xl shadow-amber-500/35 hover:brightness-110 lg:hover:scale-105 active:scale-95 transition flex items-center justify-center gap-2 lg:flex-col lg:gap-1 cursor-pointer">
                <span class="text-xl lg:text-2xl">🎙️</span>
                <span class="text-xs sm:text-sm lg:text-xs font-black">Bấm để nói</span>
            </button>
        `;
        if (hintEl) {
            hintEl.innerHTML = `Bấm <strong>Bấm để nói</strong> → nói tự nhiên (không tự gửi khi im lặng) → bấm <strong class="text-emerald-300">⬆️ GỬI</strong>.`;
        }
        return;
    }

    if (rpState.voiceState === "RECORDING") {
        stateBar.innerHTML = `
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-500/45 text-rose-300 text-[11px] font-black">
                <span class="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
                <span>🔴 ĐANG THU ÂM</span>
            </span>
            <span id="rp-rec-timer" class="px-2.5 py-1 rounded-full bg-slate-900 border border-white/10 text-[11px] font-mono font-extrabold text-cyan-300">${_formatTimerMMSS(rpRecElapsedSec)}</span>
        `;
        primaryBox.innerHTML = `
            <div class="w-full flex flex-row lg:flex-col items-center gap-2">
                <button id="rp-send-btn" type="button" onclick="confirmSendRolePlayRecording(${activePart})" class="flex-1 lg:w-full py-3 lg:py-3.5 px-4 rounded-2xl lg:rounded-full bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 hover:brightness-110 active:scale-[0.99] text-white shadow-xl shadow-emerald-600/30 transition flex items-center justify-center gap-2 lg:flex-col lg:gap-0.5 cursor-pointer border border-emerald-300/30">
                    <span class="text-sm lg:text-base font-black tracking-wide flex items-center gap-1.5">
                        <span>⬆️</span>
                        <span>GỬI</span>
                    </span>
                    <span class="hidden lg:inline text-[10px] font-semibold text-emerald-50/90">Chủ động bấm khi nói xong</span>
                </button>
                <button id="rp-cancel-btn" type="button" onclick="cancelRolePlayManualRecording()" class="px-3.5 py-3 lg:py-2 lg:w-full rounded-2xl lg:rounded-xl bg-slate-900 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 text-xs font-extrabold text-slate-300 hover:text-rose-300 transition cursor-pointer shrink-0">
                    ✕ Hủy
                </button>
            </div>
        `;
        waveEl?.classList.remove("hidden");
        previewBox?.classList.remove("hidden");
        _refreshRpLivePreview();
        if (hintEl) {
            hintEl.innerHTML = `⏳ Khoảng lặng sẽ <strong>KHÔNG</strong> tự động gửi. Chỉ gửi khi bạn bấm <strong class="text-emerald-300">⬆️ GỬI</strong>.`;
        }
        return;
    }

    if (rpState.voiceState === "PROCESSING") {
        stateBar.innerHTML = `
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[11px] font-extrabold animate-pulse">
                <span class="animate-spin inline-block">⏳</span>
                <span>${activePart === 1 ? `Student ${rpState.aiRole} đang phản hồi...` : "Giáo viên AI đang xử lý..."}</span>
            </span>
        `;
        primaryBox.innerHTML = `
            <button type="button" disabled class="w-full py-3 px-4 rounded-2xl lg:rounded-full bg-slate-900 border border-indigo-500/35 text-indigo-200 font-extrabold text-xs sm:text-sm opacity-80 cursor-not-allowed flex items-center justify-center gap-2">
                <span class="animate-spin inline-block">${activePart === 1 ? "🤖" : "👨‍🏫"}</span>
                <span>AI đang xử lý...</span>
            </button>
        `;
        return;
    }

    if (rpState.voiceState === "AI_SPEAKING") {
        stateBar.innerHTML = `
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] font-extrabold">
                <span>🔊</span>
                <span>${activePart === 1 ? `Student ${rpState.aiRole}` : "Teacher"} đang nói • <span data-speech-rate-label="1">${escHtml(rateLabel)}</span></span>
            </span>
        `;
        primaryBox.innerHTML = `
            <div class="w-full flex flex-row lg:flex-col items-center gap-2">
                <button type="button" disabled class="flex-1 lg:w-24 lg:h-24 py-2.5 px-3 rounded-2xl lg:rounded-full bg-slate-900 border-2 border-cyan-500/40 text-cyan-300 font-extrabold text-xs cursor-not-allowed flex items-center justify-center gap-2 lg:flex-col lg:gap-1 opacity-85">
                    <span class="text-lg lg:text-2xl animate-pulse">🔊</span>
                    <span>AI đang nói...</span>
                </button>
                <button type="button" onclick="interruptRolePlayAiVoice()" class="px-3.5 py-2.5 lg:py-1.5 lg:w-full rounded-2xl lg:rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-[11px] font-bold text-slate-200 hover:text-white transition cursor-pointer shrink-0">
                    ⏹ Dừng AI
                </button>
            </div>
        `;
        waveEl?.classList.remove("hidden");
        if (hintEl) {
            hintEl.innerHTML = `Đang khóa micro khi AI nói để không chồng âm thanh. Phụ đề đồng bộ hiển thị bên trái.`;
        }
        return;
    }

    if (rpState.voiceState === "ERROR") {
        const info = rpState.voiceError || { title: "Đã xảy ra lỗi", detail: "Vui lòng thử lại hoặc dùng ô nhập văn bản dự phòng." };
        stateBar.innerHTML = `<span class="px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[11px] font-extrabold">❗ ${escHtml(info.title)}</span>`;
        primaryBox.innerHTML = `
            <button type="button" onclick="startRolePlayManualRecording()" class="w-full py-3 px-4 rounded-2xl lg:w-24 lg:h-24 lg:rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 text-slate-950 font-black text-xs shadow-xl hover:brightness-110 transition flex items-center justify-center gap-2 lg:flex-col lg:gap-1 cursor-pointer">
                <span class="text-lg lg:text-xl">🎙️</span>
                <span>Thử nói lại</span>
            </button>
        `;
        if (errorBox) {
            errorBox.classList.remove("hidden");
            const hasSaved = Boolean(rpState.pendingRetryTurn && rpState.pendingRetryTurn.text);
            errorBox.innerHTML = `
                <div class="space-y-2 text-xs">
                    <p class="font-extrabold text-rose-300">${escHtml(info.title)}</p>
                    <p class="text-slate-200">${escHtml(info.detail)}</p>
                    ${hasSaved ? `
                        <div class="p-2.5 rounded-xl bg-slate-950/80 border border-white/10 text-slate-200">
                            <span class="text-[10px] font-bold uppercase text-amber-300 block">Câu trả lời của bạn vẫn được giữ nguyên:</span>
                            "${escHtml(rpState.pendingRetryTurn.text)}"
                        </div>
                        <button type="button" onclick="retryPendingRolePlayTurn(${activePart})" class="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs">🔄 Thử gửi lại</button>
                    ` : `<button type="button" onclick="setRpVoiceState('READY')" class="px-3.5 py-1.5 rounded-xl bg-slate-800 text-white font-bold text-xs">Đóng & Sẵn sàng</button>`}
                </div>
            `;
        }
    }
}

/* ==================== SILENCE-PROOF MANUAL RECORDING ENGINE ==================== */
function _getRpCurrentTranscript() {
    const parts = [];
    for (const c of rpCommittedChunks) {
        const clean = String(c || "").trim();
        if (clean) parts.push(clean);
    }
    if (String(rpSegmentFinal || "").trim()) parts.push(String(rpSegmentFinal).trim());
    if (String(rpSegmentInterim || "").trim()) parts.push(String(rpSegmentInterim).trim());
    return parts.join(" ").replace(/\s+/g, " ").trim();
}

function _commitRpActiveSegmentBuffers() {
    const toCommit = String(rpSegmentFinal || "").trim() || String(rpSegmentInterim || "").trim();
    if (toCommit) {
        const prev = rpCommittedChunks.length ? rpCommittedChunks[rpCommittedChunks.length - 1] : "";
        if (prev.toLowerCase() !== toCommit.toLowerCase()) {
            rpCommittedChunks.push(toCommit);
        }
    }
    rpSegmentFinal = "";
    rpSegmentInterim = "";
}

function _refreshRpLivePreview() {
    const previewEl = document.getElementById("rp-live-preview-text");
    const wcEl = document.getElementById("rp-live-wordcount");
    if (!previewEl) return;
    const committed = [...rpCommittedChunks, rpSegmentFinal].map(s => String(s || "").trim()).filter(Boolean).join(" ").trim();
    const interim = String(rpSegmentInterim || "").trim();
    const combined = [committed, interim].filter(Boolean).join(" ").trim();
    if (!combined) {
        previewEl.innerHTML = `<span class="text-slate-500 italic">Đang lắng nghe giọng nói của bạn... Bạn có thể dừng suy nghĩ thoải mái trước khi bấm GỬI.</span>`;
    } else {
        previewEl.innerHTML = `${escHtml(committed)}${committed && interim ? " " : ""}${interim ? `<span class="text-cyan-300/85 italic">${escHtml(interim)}</span>` : ""}`;
    }
    if (wcEl) {
        wcEl.textContent = `${combined ? combined.split(/\s+/).filter(Boolean).length : 0} từ`;
    }
}

function _startRpRecognitionKeepalive(sessionId) {
    if (sessionId !== rpRecSessionId || rpState.voiceState !== "RECORDING" || rpRecStoppingAction !== null || rpRecCapReached) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;

    const rec = new SR();
    rpRecInstance = rec;
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rpSegmentFinal = "";
    rpSegmentInterim = "";

    rec.onresult = (ev) => {
        if (sessionId !== rpRecSessionId) return;
        const finals = [];
        const interims = [];
        for (let i = 0; i < ev.results.length; i++) {
            const res = ev.results[i];
            const alt = res && res[0];
            if (!alt) continue;
            const txt = String(alt.transcript || "").trim();
            if (!txt) continue;
            if (res.isFinal) {
                finals.push(txt);
                if (typeof alt.confidence === "number" && alt.confidence > 0) {
                    rpConfidenceSum += alt.confidence;
                    rpConfidenceCount++;
                }
            } else {
                interims.push(txt);
            }
        }
        rpSegmentFinal = finals.join(" ").trim();
        rpSegmentInterim = interims.join(" ").trim();
        _refreshRpLivePreview();
    };

    rec.onerror = (ev) => {
        if (sessionId !== rpRecSessionId) return;
        const code = ev?.error || "";
        if (code === "no-speech" || code === "aborted") return;
        if (code === "not-allowed" || code === "service-not-allowed") {
            const preserved = _getRpCurrentTranscript();
            rpRecStoppingAction = "cancel";
            _cleanupRpRecordingHandles(true);
            if (preserved) rpState.pendingRetryTurn = { text: preserved, confidence: 0.85, durationSec: Math.max(2, rpRecElapsedSec) };
            setRpVoiceState("ERROR", {
                title: "Chưa được cấp quyền Micro",
                detail: "Hãy cho phép Microphone trên thanh địa chỉ trình duyệt rồi bấm Thử nói lại (hoặc nhập văn bản ở ô dự phòng bên dưới)."
            });
        }
    };

    rec.onend = () => {
        if (sessionId !== rpRecSessionId) return;
        _commitRpActiveSegmentBuffers();
        _refreshRpLivePreview();
        rpRecInstance = null;

        if (rpRecStoppingAction === "send") {
            if (typeof rpSendFlushResolver === "function") {
                const fn = rpSendFlushResolver;
                rpSendFlushResolver = null;
                fn();
            }
            return;
        }
        if (rpRecStoppingAction === "cancel" || rpRecCapReached) return;
        if (rpState.voiceState === "RECORDING") {
            rpRecRestartTimer = setTimeout(() => _startRpRecognitionKeepalive(sessionId), 180);
        }
    };

    try {
        rec.start();
    } catch (e) {
        if (rpState.voiceState === "RECORDING" && rpRecStoppingAction === null) {
            rpRecRestartTimer = setTimeout(() => _startRpRecognitionKeepalive(sessionId), 350);
        }
    }
}

async function startRolePlayManualRecording() {
    // Anti-overlap guard: NEVER record while AI is speaking or processing
    if (rpState.voiceState === "RECORDING" || rpState.voiceState === "PROCESSING" || rpState.voiceState === "AI_SPEAKING") {
        return;
    }
    if (!isSpeechRecognitionSupported()) {
        setRpVoiceState("ERROR", {
            title: "Trình duyệt chưa hỗ trợ Speech Recognition",
            detail: "Hãy dùng Chrome / Edge / Safari mới nhất hoặc gõ câu trả lời tiếng Anh vào ô văn bản dự phòng bên dưới."
        });
        return;
    }

    if (typeof stopSpeech === "function") stopSpeech();
    _cleanupRpRecordingHandles(true);

    rpRecSessionId++;
    const sessionId = rpRecSessionId;
    rpRecStoppingAction = null;
    rpRecCapReached = false;
    rpCommittedChunks = [];
    rpSegmentFinal = "";
    rpSegmentInterim = "";
    rpConfidenceSum = 0;
    rpConfidenceCount = 0;
    rpRecAudioChunks = [];
    rpRecStartMs = Date.now();
    rpRecElapsedSec = 0;
    rpState.pendingRetryTurn = null;
    rpSendLock = false;

    setRpVoiceState("RECORDING");

    rpRecDurationTimer = setInterval(() => {
        if (sessionId !== rpRecSessionId || rpState.voiceState !== "RECORDING") {
            clearInterval(rpRecDurationTimer);
            rpRecDurationTimer = null;
            return;
        }
        rpRecElapsedSec = Math.floor((Date.now() - rpRecStartMs) / 1000);
        const tEl = document.getElementById("rp-rec-timer");
        if (tEl) tEl.textContent = _formatTimerMMSS(rpRecElapsedSec);
        if (rpRecElapsedSec === RP_WARN_REC_DURATION_SEC) {
            showToast("Bạn đã ghi âm 4 phút 30 giây cho lượt này.", "warning");
        }
        if (rpRecElapsedSec >= RP_MAX_REC_DURATION_SEC && !rpRecCapReached) {
            rpRecCapReached = true;
            _commitRpActiveSegmentBuffers();
            if (rpRecInstance) { try { rpRecInstance.stop(); } catch (e) {} }
            showToast("Đã đạt giới hạn 5 phút cho lượt này — hãy bấm GỬI để gửi câu trả lời!", "warning");
        }
    }, 500);

    _startRpRecognitionKeepalive(sessionId);
}

async function confirmSendRolePlayRecording(partNum) {
    if (rpState.voiceState !== "RECORDING" || rpSendLock || rpRecStoppingAction === "send") return;
    rpSendLock = true;
    rpRecStoppingAction = "send";

    if (rpRecRestartTimer) { clearTimeout(rpRecRestartTimer); rpRecRestartTimer = null; }
    if (rpRecDurationTimer) { clearInterval(rpRecDurationTimer); rpRecDurationTimer = null; }

    if (rpRecInstance) {
        await new Promise((resolve) => {
            let done = false;
            const finish = () => { if (done) return; done = true; rpSendFlushResolver = null; resolve(); };
            rpSendFlushResolver = finish;
            setTimeout(finish, 450);
            try { rpRecInstance.stop(); } catch (e) { finish(); }
        });
    }

    _commitRpActiveSegmentBuffers();
    const finalTranscript = _getRpCurrentTranscript();
    const durationSec = Math.max(1, Math.round((Date.now() - rpRecStartMs) / 1000));
    const avgConf = rpConfidenceCount > 0 ? (rpConfidenceSum / rpConfidenceCount) : 0.86;

    _cleanupRpRecordingHandles(true);
    rpRecStoppingAction = null;
    rpSendLock = false;

    if (!finalTranscript) {
        showToast("Chưa ghi nhận được giọng nói nào. Hãy bấm Bấm để nói và thử lại!", "warning");
        setRpVoiceState("READY");
        return;
    }

    await _sendRolePlayUserTurn(partNum, finalTranscript, avgConf, durationSec, false);
}

function cancelRolePlayManualRecording() {
    if (rpState.voiceState !== "RECORDING") return;
    rpRecStoppingAction = "cancel";
    rpRecSessionId++;
    _cleanupRpRecordingHandles(true);
    rpCommittedChunks = [];
    rpSegmentFinal = "";
    rpSegmentInterim = "";
    rpRecStoppingAction = null;
    rpSendLock = false;
    setRpVoiceState("READY");
    showToast("Đã hủy lượt ghi âm hiện tại.", "warning");
}

async function submitRolePlayTextTurn(partNum) {
    if (rpState.voiceState === "PROCESSING") return;
    if (rpState.voiceState === "RECORDING") cancelRolePlayManualRecording();
    if (rpState.voiceState === "AI_SPEAKING") interruptRolePlayAiVoice();

    const inp = document.getElementById("rp-text-fallback");
    const txt = String(inp?.value || "").trim();
    if (!txt) return;
    inp.value = "";
    const estSec = Math.max(3, Math.round(txt.split(/\s+/).length / 2.2));
    await _sendRolePlayUserTurn(partNum, txt, 0.92, estSec, false);
}

async function retryPendingRolePlayTurn(partNum) {
    if (!rpState.pendingRetryTurn?.text) {
        setRpVoiceState("READY");
        return;
    }
    const saved = { ...rpState.pendingRetryTurn };
    rpState.pendingRetryTurn = null;
    await _sendRolePlayUserTurn(partNum, saved.text, saved.confidence, saved.durationSec, true);
}

async function _sendRolePlayUserTurn(partNum, text, confidence, durationSec, isRetry) {
    const { topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (!topic) return;

    const userLabel = partNum === 1 ? `🎓 Student ${rpState.userRole} (Bạn)` : "🎓 Thí sinh (Bạn)";
    const turnsArr = partNum === 1 ? rpState.part1Turns : rpState.part2Turns;

    if (!isRetry || !turnsArr.length || turnsArr[turnsArr.length - 1].role !== "user" || turnsArr[turnsArr.length - 1].text !== text) {
        _appendRolePlayBubble(partNum, "user", userLabel, text, { confidence, durationSec });
    }

    setRpVoiceState("PROCESSING");

    const aiConnected = typeof AIClient !== "undefined" && AIClient.status.connected && appSettings?.aiConsentAccepted;
    if (aiConnected) {
        if (!navigator.onLine) {
            rpState.pendingRetryTurn = { text, confidence, durationSec };
            setRpVoiceState("ERROR", {
                title: "Không có kết nối Internet",
                detail: "Câu trả lời của bạn đã được giữ nguyên. Hãy kết nối lại mạng rồi bấm Thử gửi lại."
            });
            return;
        }

        if (partNum === 1) {
            const { aiCard } = _getUserAndAiCards(topic);
            const res = await AIClient.request("roleplay-part1", {
                unitNumber: topic.unitNumber,
                unitTitle: topic.unitTitle,
                cardTitle: topic.cardTitle,
                userRole: rpState.userRole,
                aiRole: rpState.aiRole,
                aiPoster: aiCard,
                aiPrompts: aiCard.questionPrompts,
                aiPromptsTargetTitle: aiCard.promptsTargetTitle,
                history: rpState.part1Turns.slice(-18).map(t => ({
                    role: t.role === "user" ? `Student ${rpState.userRole}` : `Student ${rpState.aiRole}`,
                    text: t.text
                })),
                isOpening: false,
                level: (topic.cefrLevel && ["A1", "A2", "B1", "B2", "C1", "C2"].includes(String(topic.cefrLevel).toUpperCase())) ? String(topic.cefrLevel).toUpperCase() : "B1"
            });
            if (res.ok && res.data && res.data.reply) {
                rpState.pendingRetryTurn = null;
                const reply = String(res.data.reply).trim();
                _appendRolePlayBubble(1, "ai", `🤖 Student ${rpState.aiRole}`, reply);
                _playRolePlayAiVoice(reply, `🤖 Student ${rpState.aiRole}`);
                return;
            }
            rpState.pendingRetryTurn = { text, confidence, durationSec };
            setRpVoiceState("ERROR", {
                title: "Lỗi phản hồi từ AI Backend",
                detail: res.error || "Không nhận được phản hồi từ máy chủ AI. Bấm Thử gửi lại để tiếp tục."
            });
            return;
        } else {
            const teacherTurns = rpState.part2Turns.filter(t => t.role === "teacher").length;
            const res = await AIClient.request("roleplay-part2", {
                unitNumber: topic.unitNumber,
                unitTitle: topic.unitTitle,
                cardTitle: topic.cardTitle,
                posterATitle: topic.studentA.posterTitle,
                posterBTitle: topic.studentB.posterTitle,
                officialPart2Questions: topic.part2Questions,
                userRole: rpState.userRole,
                part1Transcript: rpState.part1Turns.map(t => ({ role: t.role, speaker: t.speakerLabel, text: t.text })),
                part2History: rpState.part2Turns.slice(-18).map(t => ({
                    role: t.role === "user" ? "Student" : "Teacher Examiner",
                    text: t.text
                })),
                askedCount: teacherTurns,
                isOpening: false
            });
            if (res.ok && res.data && res.data.reply) {
                rpState.pendingRetryTurn = null;
                const reply = String(res.data.reply).trim();
                _appendRolePlayBubble(2, "teacher", "👨‍🏫 Teacher Examiner", reply);
                _playRolePlayAiVoice(reply, "👨‍🏫 Teacher Examiner");
                return;
            }
            rpState.pendingRetryTurn = { text, confidence, durationSec };
            setRpVoiceState("ERROR", {
                title: "Lỗi phản hồi từ Giáo viên AI",
                detail: res.error || "Không nhận được phản hồi từ máy chủ AI. Bấm Thử gửi lại để tiếp tục."
            });
            return;
        }
    }

    // Honest Offline Guided Fallback
    rpState.pendingRetryTurn = null;
    if (partNum === 1) {
        const reply = _buildOfflinePart1Reply(text, topic);
        _appendRolePlayBubble(1, "ai", `🤖 Student ${rpState.aiRole}`, reply);
        _playRolePlayAiVoice(reply, `🤖 Student ${rpState.aiRole}`);
    } else {
        const reply = _buildOfflinePart2Reply(topic);
        _appendRolePlayBubble(2, "teacher", "👨‍🏫 Teacher Examiner", reply);
        _playRolePlayAiVoice(reply, "👨‍🏫 Teacher Examiner");
    }
}

/* ==================== SCREEN 9: END PART 2 & FULL 10-SECTION EVALUATION ==================== */
async function endRolePlayPart2AndEvaluate() {
    if (rpState.voiceState === "RECORDING") {
        _commitRpActiveSegmentBuffers();
        const partial = _getRpCurrentTranscript();
        if (partial) {
            _appendRolePlayBubble(2, "user", "🎓 Thí sinh (Bạn)", partial, {
                confidence: rpConfidenceCount > 0 ? (rpConfidenceSum / rpConfidenceCount) : 0.86,
                durationSec: Math.max(2, rpRecElapsedSec)
            });
        }
    }

    stopRolePlayCaptureAndTimers();
    if (typeof stopSpeech === "function") stopSpeech();
    rpState.part2EndedAt = Date.now();

    const userP1 = rpState.part1Turns.filter(t => t.role === "user" && t.text.trim());
    const userP2 = rpState.part2Turns.filter(t => t.role === "user" && t.text.trim());
    if (userP1.length === 0 && userP2.length === 0) {
        showToast("Bạn chưa có lượt nói nào trong bài thi! Hãy nói ít nhất 1 câu trước khi chấm điểm.", "warning");
        return;
    }

    const { unit, topic } = getRolePlayTopicById(rpState.selectedTopicId);
    if (!unit || !topic) return;

    rpState.isEvaluating = true;
    rpState.qaBuilderActiveLevel = "A1";
    rpState.qaBuilderLoading = false;
    rpState.qaBuilderError = "";
    rpState.screen = "results";
    renderRolePlayScreen();

    const allUserTurns = [...userP1, ...userP2];
    const fullUserText = allUserTurns.map(t => t.text).join(" ").trim();
    const totalWords = fullUserText ? fullUserText.split(/\s+/).filter(Boolean).length : 0;
    const totalUserSpeakSec = allUserTurns.reduce((s, t) => s + (Number(t.durationSec) || 4), 0);
    const totalDurationSec = Math.max(
        totalUserSpeakSec,
        (rpState.part1StartedAt && rpState.part2EndedAt) ? Math.round((rpState.part2EndedAt - rpState.part1StartedAt) / 1000) : totalUserSpeakSec
    );
    const wpm = Math.round((totalWords / Math.max(1, totalUserSpeakSec)) * 60);
    const avgConfidence = Math.round((allUserTurns.reduce((s, t) => s + (Number(t.confidence) || 0.85), 0) / Math.max(1, allUserTurns.length)) * 100);
    const metrics = {
        part1UserTurns: userP1.length,
        part2UserTurns: userP2.length,
        totalUserTurns: allUserTurns.length,
        totalWords,
        wpm,
        avgSttConfidencePct: avgConfidence,
        totalDurationSec
    };

    const { userCard } = _getUserAndAiCards(topic);
    let evalResult = null;
    let evalSource = "local-browser";

    if (typeof AIClient !== "undefined" && AIClient.status.connected && appSettings?.aiConsentAccepted && navigator.onLine) {
        const res = await AIClient.request("roleplay-eval", {
            unitNumber: unit.unitNumber,
            unitTitle: unit.unitTitle,
            cardTitle: topic.cardTitle,
            userRole: rpState.userRole,
            aiRole: rpState.aiRole,
            userPoster: userCard,
            userPrompts: userCard.questionPrompts,
            officialPart2Questions: topic.part2Questions,
            part1Transcript: rpState.part1Turns.map(t => ({ role: t.role, speaker: t.speakerLabel, text: t.text })),
            part2Transcript: rpState.part2Turns.map(t => ({ role: t.role, speaker: t.speakerLabel, text: t.text })),
            metrics
        });
        if (res.ok && res.data && typeof res.data.overallScore === "number") {
            evalResult = res.data;
            evalSource = "ai-generated";
        }
    }

    if (!evalResult) {
        evalResult = _buildHonestLocalRolePlayEvaluation(topic, userP1, userP2, metrics);
    }

    const currentLevel = String(evalResult.estimatedCefr || "B1").trim().toUpperCase();
    const targetLevel = _getRolePlayTargetLevel();
    const recommendedLevel = _computeRecommendedCefrLevel(currentLevel, targetLevel);

    const attemptRecord = {
        id: "rp-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        unitNumber: unit.unitNumber,
        unitTitle: unit.unitTitle,
        topicId: topic.id,
        topicTitle: topic.title,
        cardTitle: topic.cardTitle,
        userRole: rpState.userRole,
        aiRole: rpState.aiRole,
        part1Score: evalResult.part1Score,
        part2Score: evalResult.part2Score,
        overallScore: evalResult.overallScore,
        cefrEstimate: currentLevel,
        currentLevel,
        targetLevel,
        recommendedLevel,
        summaryVi: evalResult.overallCommentVi,
        evalSource,
        metrics,
        userFullTranscript: fullUserText,
        part1Turns: rpState.part1Turns.slice(),
        part2Turns: rpState.part2Turns.slice(),
        evaluation: evalResult,
        smartQaBuilder: null,
        completedAt: new Date().toISOString()
    };

    rpState.currentEval = evalResult;
    rpState.currentAttemptRecord = attemptRecord;
    rpState.isEvaluating = false;

    // Persist to History + Cloud Sync + Speaking Notebook + Dashboard KPIs
    saveRolePlayAttemptToHistory(attemptRecord);
    if (typeof addStructuredNote === "function") {
        addStructuredNote({
            type: "speaking",
            title: `PEN301 Role Play — ${topic.cardTitle} (${evalResult.overallScore}/10)`,
            important: (evalResult.grammarAnalysis || []).length > 0,
            source: evalSource,
            fields: {
                topic: `${unit.unitTitle} (${topic.cardTitle}) — Student ${rpState.userRole}`,
                transcript: fullUserText,
                feedback: `Tổng: ${evalResult.overallScore}/10 (P1: ${evalResult.part1Score} | P2: ${evalResult.part2Score}) • Current: ${currentLevel} | Target: ${targetLevel} | Recommended: ${recommendedLevel}`,
                improvements: (evalResult.improvementPlan?.threePriorityMistakes || []).join("\n")
            },
            content: fullUserText
        }, true);
    }
    if (typeof logStudyMetrics === "function") {
        logStudyMetrics(
            {
                speakingSessions: 1,
                speakingMinutes: Math.max(1, Math.round((totalDurationSec / 60) * 10) / 10),
                scoreEntry: { skill: "speaking", scorePct: Math.round(evalResult.overallScore * 10), level: currentLevel || "B1", title: `PEN301 ${topic.cardTitle}` }
            },
            { type: "speaking", skill: "speaking", title: `Hoàn thành PEN301 Role Play: ${topic.cardTitle}`, scorePct: Math.round(evalResult.overallScore * 10) }
        );
    }

    renderRolePlayScreen();
    showToast(`Đã hoàn thành bài thi PEN301 (${evalResult.overallScore}/10) và lưu vào Lịch sử Role Play!`, "success");

    // Automatically run dedicated AI Smart Question & Answer Builder (A1–C2) from full transcript
    fetchRolePlaySmartQaBuilder(attemptRecord);
}

function _buildHonestLocalRolePlayEvaluation(topic, userP1, userP2, metrics) {
    const allUserTurns = [...userP1, ...userP2];
    const grammarAnalysis = [];

    if (typeof analyzeEnglishTextLocal === "function") {
        allUserTurns.forEach(t => {
            const sents = (t.text.match(/[^.!?]+[.!?]*/g) || [t.text]).map(s => s.trim()).filter(Boolean);
            sents.forEach(s => {
                const d = analyzeEnglishTextLocal(s);
                if (!d.isValid) {
                    d.issues.forEach(iss => {
                        if (iss.errorType === "Dấu câu" || iss.errorType === "Viết hoa") return;
                        grammarAnalysis.push({
                            userSentence: s,
                            correctedSentence: d.correctedText,
                            errorType: iss.errorType || "Ngữ pháp",
                            explanationVi: iss.explanationVi || "Cần chỉnh lại cấu trúc ngữ pháp chuẩn."
                        });
                    });
                }
            });
        });
    }

    const p1Words = userP1.map(t => t.text).join(" ").split(/\s+/).filter(Boolean).length;
    const p2Words = userP2.map(t => t.text).join(" ").split(/\s+/).filter(Boolean).length;
    const p1QuestionsAsked = userP1.filter(t => /\?|\b(where|when|what|how|who|can|do|does|is|are|could)\b/i.test(t.text)).length;

    const part1Score = Math.round(Math.min(9.2, Math.max(3.5, 4.8 + Math.min(2.2, userP1.length * 0.55) + Math.min(1.5, p1QuestionsAsked * 0.4) + Math.min(1.0, p1Words / 60) - grammarAnalysis.length * 0.25)) * 10) / 10;
    const part2Score = userP2.length === 0
        ? 3.0
        : Math.round(Math.min(9.2, Math.max(3.5, 4.6 + Math.min(2.2, userP2.length * 0.65) + Math.min(1.8, p2Words / 55) - grammarAnalysis.length * 0.2)) * 10) / 10;
    const overallScore = Math.round(((part1Score + part2Score) / 2) * 10) / 10;
    const cefr = overallScore >= 8.5 ? "B2" : overallScore >= 7.0 ? "B1+" : overallScore >= 5.8 ? "B1" : overallScore >= 4.5 ? "A2" : "A1";

    const uniqueWords = Array.from(new Set(allUserTurns.map(t => t.text).join(" ").toLowerCase().match(/[a-z]{4,}/g) || []));
    const modelAnswers = [];
    if (userP1[0]) {
        modelAnswers.push({
            part: "Part 1",
            contextPrompt: `Hội thoại nhập vai (${topic.cardTitle}) — Student ${rpState.userRole}`,
            userOriginalAnswer: userP1[0].text,
            improvedModelAnswer: `Hi! Could you give me some details about ${rpState.userRole === "A" ? topic.studentA.promptsTargetTitle : topic.studentB.promptsTargetTitle}? I'd love to know when it takes place and how much it costs.`,
            whyBetterVi: "Dùng câu mở đầu lịch sự và ghép mạch lạc các ý hỏi thay vì hỏi rời rạc."
        });
    }
    if (userP2[0]) {
        const lastTeacherQ = (rpState.part2Turns.find(t => t.role === "teacher")?.text) || topic.part2Questions[0] || "Part 2 Discussion";
        modelAnswers.push({
            part: "Part 2",
            contextPrompt: lastTeacherQ,
            userOriginalAnswer: userP2[0].text,
            improvedModelAnswer: `Personally, I think this topic is very meaningful in daily life. For example, ${userP2[0].text.replace(/[.!?]+$/, "")}. In addition, it helps me stay balanced and learn new things every week.`,
            whyBetterVi: "Giữ nguyên ý chính của bạn nhưng bổ sung cấu trúc nêu quan điểm ('Personally...'), ví dụ ('For example...') và ý mở rộng ('In addition...')."
        });
    }

    return {
        overallScore,
        part1Score,
        part2Score,
        estimatedCefr: cefr,
        overallCommentVi: `Bạn đã hoàn thành bài thi PEN301 ${topic.cardTitle} ở vai Student ${rpState.userRole} với ${metrics.part1UserTurns} lượt Part 1 và ${metrics.part2UserTurns} lượt Part 2 (${metrics.totalWords} từ, tốc độ ~${metrics.wpm} WPM). Kết nối AI Backend để nhận phân tích ngữ nghĩa sâu hơn.`,
        part1Evaluation: {
            score10: part1Score,
            askingQuestionsVi: p1QuestionsAsked > 0 ? `Bạn đã chủ động đặt ${p1QuestionsAsked} lượt hỏi theo gợi ý PEN301.` : "Cần chủ động đặt đầy đủ 5 câu hỏi gợi ý ở cột phải cho bạn học AI.",
            answeringQuestionsVi: userP1.length > 0 ? "Đã cung cấp thông tin phản hồi trong vai diễn; hãy đảm bảo trả lời đủ chi tiết (giờ mở cửa, địa điểm, giá tiền) từ Poster." : "Chưa có lượt trả lời ở Part 1.",
            maintainingConversationVi: userP1.length >= 3 ? "Duy trì được mạch hội thoại qua lại khá ổn định." : "Nên kéo dài tối thiểu 4–5 lượt trao đổi để bao phủ hết thông tin 2 poster.",
            partnerInteractionVi: "Có phản hồi tương tác với đối phương; thêm các câu phản ứng ngắn như 'That sounds great!', 'Oh, nice!' để tự nhiên hơn.",
            ideaDevelopmentVi: `Tổng cộng ${p1Words} từ trong Part 1 — có thể thêm 1 câu bình luận ngắn sau mỗi câu trả lời.`,
            vocabAndGrammarVi: `Phát hiện ${grammarAnalysis.length} lỗi ngữ pháp cơ bản qua bộ kiểm tra cục bộ.`,
            fluencyVi: `Tốc độ nói ước tính ~${metrics.wpm} từ/phút.`
        },
        part2Evaluation: {
            score10: part2Score,
            openEndedAnswersVi: userP2.length > 0 ? `Đã trả lời ${userP2.length} câu hỏi mở của Giáo viên.` : "Chưa có câu trả lời nào trong Part 2.",
            explainingOpinionsVi: "Nên nêu rõ lý do bằng cấu trúc 'Because...', 'The main reason is that...'.",
            givingExamplesVi: "Thêm 1 ví dụ cụ thể ('For instance, last weekend I...') sẽ giúp tăng điểm Part 2 rõ rệt.",
            answerDevelopmentVi: `Tổng độ dài Part 2: ${p2Words} từ. Mục tiêu tốt là 3–4 câu cho mỗi câu hỏi thảo luận.`,
            handlingFollowUpsVi: userP2.length >= 2 ? "Phản xạ ổn khi Giáo viên hỏi tiếp câu thứ 2 trở đi." : "Hãy luyện trả lời tối thiểu 2–3 câu hỏi của Giáo viên trong Part 2.",
            vocabAndGrammarVi: "Đảm bảo chia đúng thì hiện tại đơn / quá khứ đơn khi kể trải nghiệm cá nhân."
        },
        grammarAnalysis: grammarAnalysis.slice(0, 10),
        vocabularyAnalysis: {
            goodVocabUsed: uniqueWords.slice(0, 8),
            inaccurateVocab: [],
            limitedAreasVi: "Cần tăng cường từ nối (however, in addition, for instance) và cụm từ đặc trưng theo chủ đề " + topic.cardTitle + ".",
            naturalPhrasesToUse: ["Could you tell me more about...?", "That sounds really interesting!", "Personally, I prefer... because...", "For instance, ..."],
            collocationsToLearn: ["make a reservation", "take part in", "stay in shape", "highly recommend"]
        },
        fluencyAndPronunciation: {
            speakingPaceVi: `Tốc độ ước tính ~${metrics.wpm} từ/phút (nhịp giao tiếp tự nhiên lý tưởng là 100–145 từ/phút).`,
            coherenceAndFlowVi: "Mạch giao tiếp dễ hiểu; nên dùng thêm từ chuyển ý giữa các câu trong Part 2.",
            hesitationsVi: "Không phát hiện dữ liệu âm thanh ngập ngừng chi tiết — hãy tự luyện đọc trôi chảy từng cụm 4–6 từ.",
            pronunciationHonestyNoteVi: `Lưu ý minh bạch: Đánh giá này dựa trên văn bản Speech-to-Text (độ rõ nhận diện trung bình ${metrics.avgSttConfidencePct}%), không có dữ liệu sóng âm IPA nên hệ thống KHÔNG tự bịa lỗi phát âm âm vị.`,
            deliveryTipsVi: "Luyện ngữ điệu lên giọng ở câu hỏi Yes/No và xuống giọng tự nhiên ở câu hỏi Wh- (Where, When, How much...)."
        },
        strengthsVi: [
            `Hoàn thành đầy đủ quy trình thi PEN301 ở vai Student ${rpState.userRole}.`,
            `Tham gia tổng cộng ${metrics.totalUserTurns} lượt nói (${metrics.totalWords} từ).`,
            "Duy trì đúng vai trò trong suốt Part 1 và chuyển sang trả lời Giáo viên ở Part 2."
        ],
        weaknessesVi: [
            p1QuestionsAsked < 3 ? "Cần khai thác đủ cả 5 câu hỏi gợi ý trong cột phải ở Part 1." : "Có thể thêm câu phản ứng tự nhiên trước khi chuyển sang câu hỏi tiếp theo.",
            p2Words < 45 ? "Câu trả lời Part 2 còn ngắn — cần giải thích lý do và đưa ví dụ cụ thể." : "Nên đa dạng hóa từ nối và collocations trong Part 2.",
            "Cần rà soát lại các lỗi ngữ pháp được liệt kê trong bảng phân tích."
        ],
        improvementPlan: {
            fiveWordsOrPhrases: [
                { phrase: "Could you tell me...?", meaningVi: "Bạn có thể cho tôi biết...?", example: "Could you tell me when the workshop starts?" },
                { phrase: "That sounds great!", meaningVi: "Nghe tuyệt đấy!", example: "That sounds great! How much does it cost?" },
                { phrase: "From my perspective", meaningVi: "Theo quan điểm của tôi", example: "From my perspective, cooking at home is healthier." },
                { phrase: "For instance", meaningVi: "Ví dụ như", example: "For instance, I usually go jogging twice a week." },
                { phrase: "I would prefer ... rather than ...", meaningVi: "Tôi thích ... hơn là ...", example: "I would prefer visiting a café rather than cooking." }
            ],
            threeStructures: [
                { structure: "Could you tell me + Wh-word + S + V?", usageVi: "Hỏi thông tin lịch sự trong Part 1 Role Play", example: "Could you tell me where the café is located?" },
                { structure: "I prefer [V-ing] to [V-ing] because...", usageVi: "So sánh lựa chọn & nêu lý do trong Part 2", example: "I prefer watching movies at a cinema to watching outdoors because the sound is better." },
                { structure: "In my opinion, [idea]. For example, [detail].", usageVi: "Phát triển câu trả lời Part 2 đủ 3–4 câu", example: "In my opinion, volunteering builds teamwork. For example, I joined a beach cleanup last summer." }
            ],
            threePriorityMistakes: [
                "Chú ý trật tự từ trong câu hỏi gián tiếp và câu hỏi Wh- ở Part 1.",
                "Mở rộng câu trả lời Part 2 theo công thức: Ý chính → Lý do → Ví dụ.",
                "Kiểm tra sự hòa hợp chủ ngữ - động từ và thì động từ khi kể trải nghiệm."
            ]
        },
        modelAnswers
    };
}

function _renderResultsScreen() {
    if (rpState.isEvaluating) {
        return `
            <div class="space-y-5 max-w-4xl mx-auto">
                ${_renderRolePlayStepper()}
                <div class="glass-panel rounded-3xl p-10 border border-amber-500/35 text-center space-y-4">
                    <div class="text-5xl animate-bounce">🎓</div>
                    <h2 class="text-xl sm:text-2xl font-black text-white">Giám khảo AI đang chấm toàn bộ bài thi PEN301...</h2>
                    <p class="text-xs sm:text-sm text-slate-300 max-w-lg mx-auto">
                        Đang phân tích đầy đủ <strong>Part 1 (${rpState.part1Turns.length} lượt)</strong> và <strong>Part 2 (${rpState.part2Turns.length} lượt)</strong> để chấm điểm /10, phân tích bảng ngữ pháp, từ vựng, độ trôi chảy, kế hoạch cải thiện và câu trả lời mẫu.
                    </p>
                </div>
            </div>
        `;
    }

    const record = rpState.currentAttemptRecord;
    const ev = rpState.currentEval || record?.evaluation;
    if (!record || !ev) return _renderUnitsScreen();

    const p1 = ev.part1Evaluation || {};
    const p2 = ev.part2Evaluation || {};
    const grammar = Array.isArray(ev.grammarAnalysis) ? ev.grammarAnalysis : [];
    const vocab = ev.vocabularyAnalysis || {};
    const fp = ev.fluencyAndPronunciation || {};
    const plan = ev.improvementPlan || {};
    const models = Array.isArray(ev.modelAnswers) ? ev.modelAnswers : [];

    return `
        <div class="space-y-5">
            ${rpState.viewingHistoryAttemptId ? `
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" onclick="openRolePlayHistory()" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 transition">
                        ← Quay lại MY ROLE PLAY HISTORY
                    </button>
                    <button type="button" onclick='deleteRolePlayAttemptById(${JSON.stringify(record.id)})' class="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-bold text-rose-300 transition">
                        🗑️ Xóa bài thi này
                    </button>
                </div>
            ` : _renderRolePlayStepper()}

            <!-- 1. OVERALL SCORE -->
            <div class="glass-panel rounded-3xl p-6 sm:p-8 border border-amber-400/40 space-y-5">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-5">
                    <div class="space-y-1.5">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-black uppercase">🏆 SPEAKING EXAMINATION RESULTS</span>
                            ${typeof renderSourceBadge === "function" ? renderSourceBadge(record.evalSource || "ai-generated") : ""}
                        </div>
                        <h2 class="text-2xl sm:text-3xl font-black text-white">${escHtml(record.unitTitle)} — ${escHtml(record.cardTitle)}</h2>
                        <p class="text-xs text-slate-400">
                            Vai của bạn: <strong class="text-cyan-300">Student ${escHtml(record.userRole)}</strong> • AI Partner: <strong class="text-violet-300">Student ${escHtml(record.aiRole)}</strong> • Ngày thi: ${new Date(record.completedAt).toLocaleString("vi-VN")}
                        </p>
                    </div>
                    <div class="flex items-center gap-3 shrink-0">
                        <div class="px-5 py-3 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/15 border border-emerald-400/45 text-center">
                            <p class="text-[10px] font-extrabold uppercase text-emerald-300">OVERALL SCORE</p>
                            <p class="text-3xl sm:text-4xl font-black text-white">${Number(ev.overallScore || 0).toFixed(1)}<span class="text-base text-slate-400">/10</span></p>
                        </div>
                        <div class="px-4 py-3 rounded-2xl bg-indigo-500/20 border border-indigo-400/40 text-center">
                            <p class="text-[10px] font-extrabold uppercase text-indigo-300">CEFR ƯỚC TÍNH</p>
                            <p class="text-2xl sm:text-3xl font-black text-indigo-200">${escHtml(ev.estimatedCefr || "B1")}</p>
                        </div>
                    </div>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs">
                    <div class="p-3 rounded-2xl bg-slate-950/80 border border-cyan-500/25">
                        <p class="text-slate-400 font-bold">Part 1 – Role Play</p>
                        <p class="text-xl font-black text-cyan-300 mt-0.5">${Number(ev.part1Score || 0).toFixed(1)}/10</p>
                    </div>
                    <div class="p-3 rounded-2xl bg-slate-950/80 border border-amber-500/25">
                        <p class="text-slate-400 font-bold">Part 2 – Interview</p>
                        <p class="text-xl font-black text-amber-300 mt-0.5">${Number(ev.part2Score || 0).toFixed(1)}/10</p>
                    </div>
                    <div class="p-3 rounded-2xl bg-slate-950/80 border border-white/10">
                        <p class="text-slate-400 font-bold">Tổng số lượt nói</p>
                        <p class="text-xl font-black text-white mt-0.5">${record.metrics?.totalUserTurns || 0} lượt</p>
                    </div>
                    <div class="p-3 rounded-2xl bg-slate-950/80 border border-white/10">
                        <p class="text-slate-400 font-bold">Tốc độ nói (WPM)</p>
                        <p class="text-xl font-black text-violet-300 mt-0.5">~${record.metrics?.wpm || 0}</p>
                    </div>
                </div>

                <div class="p-4 rounded-2xl bg-slate-950/75 border border-white/10 text-xs sm:text-sm text-slate-200 leading-relaxed">
                    <strong class="text-amber-300">Nhận xét tổng quan:</strong> ${escHtml(ev.overallCommentVi || "")}
                </div>

                <!-- Level Distinction Strip: Current Level vs Target Level vs Recommended Level -->
                ${_renderRolePlayLevelDistinctionStrip(record)}
            </div>

            <!-- 2. PART 1 & 3. PART 2 EVALUATIONS -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                <!-- 2. PART 1 – ROLE PLAY EVALUATION -->
                <div class="glass-panel rounded-3xl p-5 sm:p-6 border border-cyan-500/30 space-y-3">
                    <div class="flex items-center justify-between border-b border-white/10 pb-2.5">
                        <h3 class="text-sm sm:text-base font-black text-cyan-300">2. PART 1 – ROLE PLAY EVALUATION</h3>
                        <span class="px-2.5 py-1 rounded-xl bg-cyan-500/15 text-cyan-200 font-black">${Number(ev.part1Score || 0).toFixed(1)}/10</span>
                    </div>
                    <ul class="space-y-2 text-slate-200 leading-relaxed">
                        <li><strong class="text-white">• Khả năng đặt câu hỏi:</strong> ${escHtml(p1.askingQuestionsVi || "")}</li>
                        <li><strong class="text-white">• Khả năng trả lời:</strong> ${escHtml(p1.answeringQuestionsVi || "")}</li>
                        <li><strong class="text-white">• Khả năng duy trì hội thoại:</strong> ${escHtml(p1.maintainingConversationVi || "")}</li>
                        <li><strong class="text-white">• Mức độ tương tác với đối phương:</strong> ${escHtml(p1.partnerInteractionVi || "")}</li>
                        <li><strong class="text-white">• Khả năng phát triển ý tưởng:</strong> ${escHtml(p1.ideaDevelopmentVi || "")}</li>
                        <li><strong class="text-white">• Từ vựng &amp; Ngữ pháp:</strong> ${escHtml(p1.vocabAndGrammarVi || "")}</li>
                        <li><strong class="text-white">• Độ trôi chảy:</strong> ${escHtml(p1.fluencyVi || "")}</li>
                    </ul>
                </div>

                <!-- 3. PART 2 – TEACHER INTERVIEW EVALUATION -->
                <div class="glass-panel rounded-3xl p-5 sm:p-6 border border-amber-500/30 space-y-3">
                    <div class="flex items-center justify-between border-b border-white/10 pb-2.5">
                        <h3 class="text-sm sm:text-base font-black text-amber-300">3. PART 2 – TEACHER INTERVIEW EVALUATION</h3>
                        <span class="px-2.5 py-1 rounded-xl bg-amber-500/15 text-amber-200 font-black">${Number(ev.part2Score || 0).toFixed(1)}/10</span>
                    </div>
                    <ul class="space-y-2 text-slate-200 leading-relaxed">
                        <li><strong class="text-white">• Trả lời câu hỏi mở:</strong> ${escHtml(p2.openEndedAnswersVi || "")}</li>
                        <li><strong class="text-white">• Giải thích ý kiến:</strong> ${escHtml(p2.explainingOpinionsVi || "")}</li>
                        <li><strong class="text-white">• Khả năng đưa ví dụ:</strong> ${escHtml(p2.givingExamplesVi || "")}</li>
                        <li><strong class="text-white">• Phát triển câu trả lời:</strong> ${escHtml(p2.answerDevelopmentVi || "")}</li>
                        <li><strong class="text-white">• Phản xạ câu hỏi bất ngờ / phụ:</strong> ${escHtml(p2.handlingFollowUpsVi || "")}</li>
                        <li><strong class="text-white">• Từ vựng &amp; Ngữ pháp:</strong> ${escHtml(p2.vocabAndGrammarVi || "")}</li>
                    </ul>
                </div>
            </div>

            <!-- 4. DETAILED GRAMMAR ANALYSIS TABLE -->
            <div class="glass-panel rounded-3xl p-5 sm:p-6 border border-rose-500/30 space-y-3 text-xs">
                <h3 class="text-sm sm:text-base font-black text-rose-300">4. DETAILED GRAMMAR ANALYSIS</h3>
                ${grammar.length > 0 ? `
                    <div class="overflow-x-auto">
                        <table class="w-full border-collapse text-left text-xs">
                            <thead>
                                <tr class="bg-slate-900 border-b border-white/15">
                                    <th class="p-3 font-extrabold text-rose-300">Câu người học nói</th>
                                    <th class="p-3 font-extrabold text-emerald-300">Câu sửa chuẩn</th>
                                    <th class="p-3 font-extrabold text-slate-300">Giải thích</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-white/10">
                                ${grammar.map(g => `
                                    <tr class="hover:bg-white/[0.02]">
                                        <td class="p-3 text-rose-200 align-top">"${escHtml(g.userSentence || "")}"</td>
                                        <td class="p-3 text-emerald-300 font-semibold align-top">
                                            <div class="flex items-start justify-between gap-2">
                                                <span>"${escHtml(g.correctedSentence || "")}"</span>
                                                <button type="button" onclick='speakText(${JSON.stringify(g.correctedSentence || "")})' class="shrink-0 text-cyan-300 hover:text-cyan-200" title="Nghe câu chuẩn">🔊</button>
                                            </div>
                                        </td>
                                        <td class="p-3 text-slate-300 align-top">
                                            ${g.errorType ? `<span class="inline-block px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 font-bold text-[10px] mb-1">${escHtml(g.errorType)}</span><br>` : ""}
                                            ${escHtml(g.explanationVi || "")}
                                        </td>
                                    </tr>
                                `).join("")}
                            </tbody>
                        </table>
                    </div>
                ` : `
                    <div class="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-semibold">
                        ✅ Không phát hiện lỗi ngữ pháp nghiêm trọng trong transcript bài thi của bạn!
                    </div>
                `}
            </div>

            <!-- 5. VOCABULARY ANALYSIS & 6. FLUENCY & PRONUNCIATION -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                <div class="glass-panel rounded-3xl p-5 sm:p-6 border border-violet-500/30 space-y-3">
                    <h3 class="text-sm sm:text-base font-black text-violet-300">5. VOCABULARY ANALYSIS</h3>
                    <div class="space-y-2.5">
                        <div>
                            <p class="font-bold text-emerald-300 mb-1">✓ Từ vựng đã sử dụng tốt:</p>
                            <div class="flex flex-wrap gap-1.5">
                                ${(vocab.goodVocabUsed || []).length ? vocab.goodVocabUsed.map(w => `<span class="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 font-semibold">${escHtml(w)}</span>`).join("") : `<span class="text-slate-400">Đang cập nhật</span>`}
                            </div>
                        </div>
                        ${(vocab.inaccurateVocab || []).length ? `
                            <div>
                                <p class="font-bold text-rose-300 mb-1">✕ Từ vựng sử dụng chưa chính xác:</p>
                                <ul class="space-y-1 text-slate-300">
                                    ${vocab.inaccurateVocab.map(x => `<li>• <code class="text-rose-300">${escHtml(x.used)}</code> → <strong class="text-emerald-300">${escHtml(x.better)}</strong> (${escHtml(x.reasonVi || "")})</li>`).join("")}
                                </ul>
                            </div>
                        ` : ""}
                        <p class="text-slate-300"><strong class="text-white">Hạn chế từ vựng:</strong> ${escHtml(vocab.limitedAreasVi || "")}</p>
                        <div>
                            <p class="font-bold text-cyan-300 mb-1">💬 Cụm từ tự nhiên nên dùng:</p>
                            <div class="flex flex-wrap gap-1.5">
                                ${(vocab.naturalPhrasesToUse || []).map(p => `<button type="button" onclick='speakText(${JSON.stringify(p)})' class="px-2.5 py-1 rounded-lg bg-slate-900 border border-cyan-500/25 text-cyan-200 hover:border-cyan-400">🔊 ${escHtml(p)}</button>`).join("")}
                            </div>
                        </div>
                        <div>
                            <p class="font-bold text-amber-300 mb-1">📚 Collocations nên học thêm:</p>
                            <div class="flex flex-wrap gap-1.5">
                                ${(vocab.collocationsToLearn || []).map(c => `<button type="button" onclick='speakText(${JSON.stringify(c)})' class="px-2.5 py-1 rounded-lg bg-slate-900 border border-amber-500/25 text-amber-200 hover:border-amber-400">🔊 ${escHtml(c)}</button>`).join("")}
                            </div>
                        </div>
                    </div>
                </div>

                <div class="glass-panel rounded-3xl p-5 sm:p-6 border border-cyan-500/30 space-y-3">
                    <h3 class="text-sm sm:text-base font-black text-cyan-300">6. FLUENCY &amp; PRONUNCIATION</h3>
                    <ul class="space-y-2 text-slate-200 leading-relaxed">
                        <li><strong class="text-white">• Tốc độ nói:</strong> ${escHtml(fp.speakingPaceVi || "")}</li>
                        <li><strong class="text-white">• Sự liền mạch:</strong> ${escHtml(fp.coherenceAndFlowVi || "")}</li>
                        <li><strong class="text-white">• Ngập ngừng / ngắt nghỉ:</strong> ${escHtml(fp.hesitationsVi || "")}</li>
                        <li><strong class="text-white">• Gợi ý phát âm &amp; ngữ điệu:</strong> ${escHtml(fp.deliveryTipsVi || "")}</li>
                    </ul>
                    <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-[11px] text-amber-200 leading-relaxed">
                        ⚖️ <strong>Minh bạch đánh giá:</strong> ${escHtml(fp.pronunciationHonestyNoteVi || "Đánh giá dựa trên văn bản Speech-to-Text, không bịa lỗi phát âm âm vị.")}
                    </div>
                </div>
            </div>

            <!-- 7. STRENGTHS & 8. WEAKNESSES -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div class="glass-panel rounded-3xl p-5 border border-emerald-500/30 space-y-2.5">
                    <h3 class="text-sm sm:text-base font-black text-emerald-300">7. STRENGTHS – ĐIỂM MẠNH</h3>
                    <ul class="list-disc pl-5 space-y-1.5 text-slate-200 leading-relaxed">
                        ${(ev.strengthsVi || []).map(s => `<li>${escHtml(s)}</li>`).join("")}
                    </ul>
                </div>
                <div class="glass-panel rounded-3xl p-5 border border-rose-500/30 space-y-2.5">
                    <h3 class="text-sm sm:text-base font-black text-rose-300">8. WEAKNESSES – ĐIỂM YẾU</h3>
                    <ul class="list-disc pl-5 space-y-1.5 text-slate-200 leading-relaxed">
                        ${(ev.weaknessesVi || []).map(w => `<li>${escHtml(w)}</li>`).join("")}
                    </ul>
                </div>
            </div>

            <!-- 9. IMPROVEMENT PLAN -->
            <div class="glass-panel rounded-3xl p-5 sm:p-6 border border-indigo-500/35 space-y-4 text-xs">
                <h3 class="text-sm sm:text-base font-black text-indigo-300">9. IMPROVEMENT PLAN – HƯỚNG CẢI THIỆN</h3>
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div class="p-4 rounded-2xl bg-slate-950/80 border border-white/10 space-y-2">
                        <p class="font-extrabold text-cyan-300 uppercase">5 Từ / Cụm từ nên học</p>
                        <ul class="space-y-2">
                            ${(plan.fiveWordsOrPhrases || []).map(item => `
                                <li class="p-2 rounded-xl bg-slate-900/80 border border-white/5 space-y-0.5">
                                    <div class="flex items-center justify-between gap-2">
                                        <strong class="text-white">${escHtml(item.phrase || "")}</strong>
                                        <button type="button" onclick='speakText(${JSON.stringify(item.phrase || "")})' class="text-cyan-300">🔊</button>
                                    </div>
                                    <p class="text-slate-400 text-[11px]">${escHtml(item.meaningVi || "")}</p>
                                    ${item.example ? `<p class="text-emerald-300/90 italic text-[11px]">"${escHtml(item.example)}"</p>` : ""}
                                </li>
                            `).join("")}
                        </ul>
                    </div>

                    <div class="p-4 rounded-2xl bg-slate-950/80 border border-white/10 space-y-2">
                        <p class="font-extrabold text-violet-300 uppercase">3 Cấu trúc câu nên luyện</p>
                        <ul class="space-y-2">
                            ${(plan.threeStructures || []).map(st => `
                                <li class="p-2.5 rounded-xl bg-slate-900/80 border border-white/5 space-y-1">
                                    <p class="font-bold text-violet-200">${escHtml(st.structure || "")}</p>
                                    <p class="text-slate-400 text-[11px]">${escHtml(st.usageVi || "")}</p>
                                    ${st.example ? `<p class="text-slate-200 italic text-[11px]">VD: "${escHtml(st.example)}"</p>` : ""}
                                </li>
                            `).join("")}
                        </ul>
                    </div>

                    <div class="p-4 rounded-2xl bg-slate-950/80 border border-white/10 space-y-2">
                        <p class="font-extrabold text-amber-300 uppercase">3 Lỗi ưu tiên sửa trước</p>
                        <ol class="list-decimal pl-5 space-y-2 text-slate-200 leading-relaxed">
                            ${(plan.threePriorityMistakes || []).map(m => `<li>${escHtml(m)}</li>`).join("")}
                        </ol>
                    </div>
                </div>
            </div>

            <!-- 10. MODEL ANSWERS (Tied to User's Real Responses) -->
            <div class="glass-panel rounded-3xl p-5 sm:p-6 border border-emerald-500/35 space-y-3 text-xs">
                <h3 class="text-sm sm:text-base font-black text-emerald-300">10. MODEL ANSWERS (NÂNG CẤP TỪ CÂU TRẢ LỜI THỰC TẾ CỦA BẠN)</h3>
                <div class="space-y-3">
                    ${models.length ? models.map(m => `
                        <div class="p-4 rounded-2xl bg-slate-950/85 border border-white/10 space-y-2">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <span class="px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 font-extrabold text-[10px]">${escHtml(m.part || "Part")} • ${escHtml(m.contextPrompt || "")}</span>
                                <button type="button" onclick='speakText(${JSON.stringify(m.improvedModelAnswer || "")})' class="px-3 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 font-bold">🔊 Nghe câu mẫu</button>
                            </div>
                            <p class="text-slate-400"><strong class="text-slate-300">Câu bạn đã nói:</strong> "${escHtml(m.userOriginalAnswer || "")}"</p>
                            <p class="text-emerald-300 text-sm font-semibold"><strong>Câu mẫu tự nhiên hơn:</strong> "${escHtml(m.improvedModelAnswer || "")}"</p>
                            ${m.whyBetterVi ? `<p class="text-cyan-200/90 text-[11px]">💡 ${escHtml(m.whyBetterVi)}</p>` : ""}
                        </div>
                    `).join("") : `<p class="text-slate-400">Chưa có mẫu nâng cấp riêng.</p>`}
                </div>
            </div>

            <!-- 11. NEW: SMART QUESTION & ANSWER BUILDER (6 CEFR LEVELS: A1 TO C2) -->
            <div id="rp-qa-builder-section">
                ${_renderSmartQaBuilderSection(record)}
            </div>

            <!-- Full Saved Transcript Review (Part 1 + Part 2) -->
            <details class="glass-panel rounded-3xl p-5 border border-white/15 text-xs">
                <summary class="cursor-pointer font-extrabold text-slate-200 select-none">📜 Xem toàn bộ Transcript đã lưu (Part 1: ${(record.part1Turns || []).length} lượt • Part 2: ${(record.part2Turns || []).length} lượt)</summary>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 pt-4 border-t border-white/10">
                    <div class="space-y-2">
                        <p class="font-black text-cyan-300 uppercase">Part 1 – Student Role Play</p>
                        ${(record.part1Turns || []).map(t => `<p class="p-2.5 rounded-xl bg-slate-950/80 border border-white/5"><strong class="${t.role === "user" ? "text-cyan-300" : "text-violet-300"}">${escHtml(t.speakerLabel)}:</strong> ${escHtml(t.text)}</p>`).join("") || `<p class="text-slate-500">Trống</p>`}
                    </div>
                    <div class="space-y-2">
                        <p class="font-black text-amber-300 uppercase">Part 2 – Teacher Interview</p>
                        ${(record.part2Turns || []).map(t => `<p class="p-2.5 rounded-xl bg-slate-950/80 border border-white/5"><strong class="${t.role === "user" ? "text-cyan-300" : "text-amber-300"}">${escHtml(t.speakerLabel)}:</strong> ${escHtml(t.text)}</p>`).join("") || `<p class="text-slate-500">Trống</p>`}
                    </div>
                </div>
            </details>

            <!-- Action Footer -->
            <div class="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button type="button" onclick='startRolePlayTopicExam(${JSON.stringify(record.topicId)})' class="px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-xs sm:text-sm shadow-lg cursor-pointer">
                    🎲 Thi lại chủ đề này (Phân vai ngẫu nhiên mới)
                </button>
                <button type="button" onclick="backToRolePlayUnits()" class="px-6 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-white font-bold text-xs sm:text-sm cursor-pointer">
                    📚 Chọn Unit khác
                </button>
                <button type="button" onclick="openRolePlayHistory()" class="px-6 py-3 rounded-2xl bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-400/40 text-indigo-200 font-bold text-xs sm:text-sm cursor-pointer">
                    🕒 Xem MY ROLE PLAY HISTORY
                </button>
            </div>
        </div>
    `;
}

/* ==================== SCREEN 10: MY ROLE PLAY HISTORY ==================== */
function openRolePlayHistory(unitFilter = "all") {
    stopRolePlayCaptureAndTimers();
    if (typeof stopSpeech === "function") stopSpeech();
    rpState.historyUnitFilter = String(unitFilter || "all");
    rpState.viewingHistoryAttemptId = null;
    rpState.screen = "history";
    renderRolePlayScreen();
}

function viewSavedRolePlayAttempt(attemptId) {
    const found = getRolePlayHistory().find(x => String(x.id) === String(attemptId));
    if (!found) return;
    rpState.viewingHistoryAttemptId = found.id;
    rpState.currentAttemptRecord = found;
    rpState.currentEval = found.evaluation;
    rpState.qaBuilderActiveLevel = "A1";
    rpState.qaBuilderLoading = false;
    rpState.qaBuilderError = "";
    rpState.screen = "results";
    renderRolePlayScreen();
}

function setRolePlayHistoryFilter(val) {
    rpState.historyUnitFilter = String(val || "all");
    renderRolePlayScreen();
}

function _renderHistoryScreen() {
    const allHistory = getRolePlayHistory();
    const filtered = rpState.historyUnitFilter === "all"
        ? allHistory
        : (rpState.historyUnitFilter === "ai"
            ? allHistory.filter(h => Number(h.unitNumber) === 0 || String(h.topicId || "").startsWith("rp-ai-"))
            : allHistory.filter(h => String(h.unitNumber) === String(rpState.historyUnitFilter)));
    const units = getRolePlayUnits();

    const avgScore = filtered.length
        ? (filtered.reduce((s, h) => s + (Number(h.overallScore) || 0), 0) / filtered.length).toFixed(1)
        : "—";
    const bestScore = filtered.length
        ? Math.max(...filtered.map(h => Number(h.overallScore) || 0)).toFixed(1)
        : "—";
    // Progress delta: compare latest vs oldest attempt in filtered list
    let progressDeltaHtml = `<span class="text-slate-400">Cần ≥ 2 lượt để so sánh</span>`;
    if (filtered.length >= 2) {
        const latest = Number(filtered[0].overallScore) || 0;
        const oldest = Number(filtered[filtered.length - 1].overallScore) || 0;
        const diff = Math.round((latest - oldest) * 10) / 10;
        progressDeltaHtml = diff >= 0
            ? `<span class="text-emerald-300 font-black">+${diff.toFixed(1)} điểm ↗</span>`
            : `<span class="text-amber-300 font-black">${diff.toFixed(1)} điểm ↘</span>`;
    }

    return `
        <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <button type="button" onclick="backToRolePlayUnits()" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 transition cursor-pointer">
                    ← Quay lại chọn Unit Role Play
                </button>
                <div class="flex items-center gap-2">
                    <select onchange="setRolePlayHistoryFilter(this.value)" class="bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-cyan-300">
                        <option value="all" ${rpState.historyUnitFilter === "all" ? "selected" : ""}>Tất cả Units &amp; Đề AI (${allHistory.length})</option>
                        <option value="ai" ${rpState.historyUnitFilter === "ai" ? "selected" : ""}>🤖 Đề Role Play do AI tạo</option>
                        ${units.map(u => `<option value="${u.unitNumber}" ${String(rpState.historyUnitFilter) === String(u.unitNumber) ? "selected" : ""}>Unit ${u.unitNumber}: ${escHtml(u.shortTitle)}</option>`).join("")}
                    </select>
                    ${allHistory.length > 0 ? `
                        <button type="button" onclick="clearAllRolePlayHistory()" class="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-bold text-rose-300 transition cursor-pointer">
                            🗑️ Xóa tất cả
                        </button>
                    ` : ""}
                </div>
            </div>

            <div class="glass-panel rounded-3xl p-5 sm:p-7 border border-indigo-500/35 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <span class="text-xs font-extrabold uppercase tracking-wider text-indigo-300">📚 LỊCH SỬ THI &amp; TIẾN TRÌNH HỌC</span>
                        <h2 class="text-2xl font-black text-white mt-0.5">MY ROLE PLAY HISTORY</h2>
                        <p class="text-xs text-slate-300 mt-1">Lưu trữ đầy đủ điểm Part 1, Part 2, điểm tổng thể, vai Student A/B, transcript và đánh giá chi tiết. Tự động đồng bộ đa thiết bị qua tài khoản QEnglish Cloud.</p>
                    </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center text-xs">
                    <div class="p-3.5 rounded-2xl bg-slate-950/80 border border-white/10">
                        <p class="text-slate-400 font-bold">Điểm trung bình</p>
                        <p class="text-2xl font-black text-cyan-300 mt-0.5">${avgScore}${avgScore !== "—" ? "/10" : ""}</p>
                    </div>
                    <div class="p-3.5 rounded-2xl bg-slate-950/80 border border-white/10">
                        <p class="text-slate-400 font-bold">Điểm cao nhất</p>
                        <p class="text-2xl font-black text-emerald-300 mt-0.5">${bestScore}${bestScore !== "—" ? "/10" : ""}</p>
                    </div>
                    <div class="p-3.5 rounded-2xl bg-slate-950/80 border border-white/10">
                        <p class="text-slate-400 font-bold">So sánh tiến bộ</p>
                        <p class="text-lg font-black mt-1">${progressDeltaHtml}</p>
                    </div>
                </div>

                <!-- Score Trend Bars (latest 8 attempts) -->
                ${filtered.length >= 2 ? `
                    <div class="p-4 rounded-2xl bg-slate-950/80 border border-white/10 space-y-2">
                        <p class="text-[11px] font-extrabold uppercase text-slate-400">📈 Biểu đồ tiến bộ điểm số (gần nhất bên phải):</p>
                        <div class="flex items-end gap-2 h-24 pt-2">
                            ${filtered.slice(0, 8).reverse().map(att => {
                                const pct = Math.max(12, Math.min(100, Math.round((Number(att.overallScore) || 0) * 10)));
                                return `
                                    <div class="flex-1 flex flex-col items-center justify-end gap-1 h-full">
                                        <span class="text-[10px] font-black text-emerald-300">${Number(att.overallScore || 0).toFixed(1)}</span>
                                        <div class="w-full max-w-[38px] rounded-t-lg bg-gradient-to-t from-indigo-600 to-cyan-400 transition-all" style="height:${pct}%"></div>
                                        <span class="text-[9px] text-slate-400 font-bold">${Number(att.unitNumber) > 0 ? `U${att.unitNumber}` : "AI"}</span>
                                    </div>
                                `;
                            }).join("")}
                        </div>
                    </div>
                ` : ""}
            </div>

            <!-- Attempts List -->
            ${filtered.length > 0 ? `
                <div class="space-y-3">
                    ${filtered.map(att => `
                        <div class="glass-panel rounded-2xl p-4 sm:p-5 border border-white/10 hover:border-indigo-400/40 transition flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div class="space-y-1.5">
                                <div class="flex flex-wrap items-center gap-2 text-[11px]">
                                    <span class="px-2.5 py-0.5 rounded-full ${Number(att.unitNumber) > 0 ? "bg-amber-500/20 text-amber-200" : "bg-emerald-500/20 text-emerald-200"} font-black">${Number(att.unitNumber) > 0 ? `UNIT ${att.unitNumber}` : "🤖 AI CARD"}</span>
                                    <span class="px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-200 font-extrabold">🎓 Student ${escHtml(att.userRole)}</span>
                                    <span class="px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 font-bold">CEFR ${escHtml(att.cefrEstimate || "B1")}</span>
                                    <span class="text-slate-400">${new Date(att.completedAt).toLocaleString("vi-VN")}</span>
                                </div>
                                <h3 class="text-base font-black text-white">${escHtml(att.cardTitle || att.topicTitle)}</h3>
                                <p class="text-xs text-slate-300 line-clamp-2">${escHtml(att.summaryVi || "")}</p>
                                <div class="flex flex-wrap items-center gap-3 text-xs pt-1">
                                    <span class="font-black text-emerald-300">Tổng: ${Number(att.overallScore || 0).toFixed(1)}/10</span>
                                    <span class="text-cyan-300 font-bold">Part 1: ${Number(att.part1Score || 0).toFixed(1)}/10</span>
                                    <span class="text-amber-300 font-bold">Part 2: ${Number(att.part2Score || 0).toFixed(1)}/10</span>
                                    <span class="text-slate-400">${(att.part1Turns || []).length + (att.part2Turns || []).length} lượt hội thoại</span>
                                </div>
                            </div>
                            <div class="flex items-center gap-2 shrink-0">
                                <button type="button" onclick='viewSavedRolePlayAttempt(${JSON.stringify(att.id)})' class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition cursor-pointer">
                                    Xem kết quả &amp; Transcript →
                                </button>
                                <button type="button" onclick='deleteRolePlayAttemptById(${JSON.stringify(att.id)})' class="px-3 py-2 rounded-xl bg-slate-900 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 text-rose-300 text-xs font-bold transition cursor-pointer" title="Xóa bài thi">
                                    🗑️
                                </button>
                            </div>
                        </div>
                    `).join("")}
                </div>
            ` : `
                <div class="glass-panel rounded-3xl p-10 text-center space-y-3 border border-white/10">
                    <div class="text-4xl">🎭</div>
                    <p class="text-base font-extrabold text-white">Chưa có bài thi Role Play nào trong mục này</p>
                    <p class="text-xs text-slate-400">Hãy chọn 1 trong 10 Units PEN301 để bắt đầu thi thử Part 1 + Part 2 và lưu lịch sử đồng bộ.</p>
                    <button type="button" onclick="backToRolePlayUnits()" class="px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-black text-xs cursor-pointer">
                        Chọn Unit luyện thi ngay →
                    </button>
                </div>
            `}
        </div>
    `;
}


/* ==================== ROLE PLAY V2: SMART QUESTION & ANSWER BUILDER (A1–C2) ==================== */
const RP_CEFR_META = [
    { level: "A1", name: "Beginner", descVi: "Ngắn gọn, dễ nhớ, phản xạ ngay", colorCls: "text-emerald-300 border-emerald-400/50 bg-emerald-500/15" },
    { level: "A2", name: "Elementary", descVi: "Câu đầy đủ hơn, thêm thông tin cụ thể", colorCls: "text-teal-300 border-teal-400/50 bg-teal-500/15" },
    { level: "B1", name: "Intermediate", descVi: "Hỏi mở rộng, nêu lý do & quan điểm", colorCls: "text-cyan-300 border-cyan-400/50 bg-cyan-500/15" },
    { level: "B2", name: "Upper Intermediate", descVi: "Câu có chiều sâu, collocations & cấu trúc phức", colorCls: "text-indigo-300 border-indigo-400/50 bg-indigo-500/15" },
    { level: "C1", name: "Advanced", descVi: "Phân tích, so sánh, đánh giá tinh tế", colorCls: "text-violet-300 border-violet-400/50 bg-violet-500/15" },
    { level: "C2", name: "Proficiency", descVi: "Linh hoạt, sắc thái tự nhiên & chiều sâu", colorCls: "text-amber-300 border-amber-400/50 bg-amber-500/15" }
];

// Safe in-memory lookup table so Copy / TTS / Favorite buttons never break on quotes/apostrophes
window.__rpQaItemRegistry = window.__rpQaItemRegistry || {};

function _getRolePlayTargetLevel() {
    const raw = String(typeof appSettings !== "undefined" && appSettings?.selectedLevel ? appSettings.selectedLevel : "B1").trim().toUpperCase();
    return ["A1", "A2", "B1", "B2", "C1", "C2"].includes(raw) ? raw : "B1";
}

function _computeRecommendedCefrLevel(currentLevel, targetLevel) {
    const order = ["A1", "A2", "B1", "B2", "C1", "C2"];
    const baseCur = String(currentLevel || "B1").toUpperCase().replace("+", "");
    const curIdx = Math.max(0, order.indexOf(baseCur));
    const tgtIdx = Math.max(0, order.indexOf(String(targetLevel || "B1").toUpperCase().replace("+", "")));
    // Recommend solidifying current level or moving up by at most +1 band (never jump 3 bands unrealistically)
    if (tgtIdx > curIdx) {
        return order[Math.min(curIdx + 1, tgtIdx)];
    }
    return order[curIdx];
}

function _renderRolePlayLevelDistinctionStrip(record) {
    const qa = record?.smartQaBuilder;
    const curLv = qa?.current_level || record?.currentLevel || record?.cefrEstimate || "B1";
    const tgtLv = qa?.target_level || record?.targetLevel || _getRolePlayTargetLevel();
    const recLv = qa?.recommended_level || record?.recommendedLevel || _computeRecommendedCefrLevel(curLv, tgtLv);
    const adviceVi = qa?.level_advice_vi || `Hệ thống đánh giá dựa trên năng lực thực tế của bài thi PEN301 (không ép buộc C1/C2). Hãy xây chắc nền tảng ở ${recLv} trước khi nâng lên cấp độ cao hơn.`;

    return `
        <div class="p-4 rounded-2xl bg-slate-950/85 border border-indigo-400/30 space-y-2.5 text-xs">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center">
                <div class="p-2.5 rounded-xl bg-slate-900/90 border border-cyan-500/25">
                    <p class="text-[10px] font-extrabold uppercase text-cyan-300">Current Level (Trình độ hiện tại)</p>
                    <p class="text-lg font-black text-white mt-0.5">${escHtml(curLv)}</p>
                </div>
                <div class="p-2.5 rounded-xl bg-slate-900/90 border border-violet-500/25">
                    <p class="text-[10px] font-extrabold uppercase text-violet-300">Target Level (Mục tiêu)</p>
                    <p class="text-lg font-black text-white mt-0.5">${escHtml(tgtLv)}</p>
                </div>
                <div class="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40">
                    <p class="text-[10px] font-extrabold uppercase text-emerald-300">Recommended Level (Nên luyện tiếp)</p>
                    <p class="text-lg font-black text-emerald-200 mt-0.5">${escHtml(recLv)}</p>
                </div>
            </div>
            <p class="text-[11px] text-slate-300 leading-relaxed">🧭 ${escHtml(adviceVi)}</p>
        </div>
    `;
}

/* ==================== FAVORITES STORAGE (CLOUD-SYNCED) & CLIPBOARD ==================== */
function getRolePlayFavoriteQA() {
    const sp = typeof getSpeakingState === "function" ? getSpeakingState() : {};
    const delSet = new Set((Array.isArray(sp.deletedFavoriteRolePlayQAIds) ? sp.deletedFavoriteRolePlayQAIds : []).map(String));
    const list = Array.isArray(sp.favoriteRolePlayQA) ? sp.favoriteRolePlayQA : [];
    return list.filter(item => item && item.favKey && !delSet.has(String(item.favKey)));
}

function isRolePlayQAFavorited(favKey) {
    return getRolePlayFavoriteQA().some(x => String(x.favKey) === String(favKey));
}

function toggleRolePlayFavoriteByRegKey(regKey) {
    const item = window.__rpQaItemRegistry[regKey];
    if (!item || !item.favKey) return;

    const sp = typeof getSpeakingState === "function" ? getSpeakingState() : { history: [] };
    if (!Array.isArray(sp.favoriteRolePlayQA)) sp.favoriteRolePlayQA = [];
    if (!Array.isArray(sp.deletedFavoriteRolePlayQAIds)) sp.deletedFavoriteRolePlayQAIds = [];

    const exists = sp.favoriteRolePlayQA.some(x => x && String(x.favKey) === String(item.favKey));
    if (exists) {
        sp.favoriteRolePlayQA = sp.favoriteRolePlayQA.filter(x => x && String(x.favKey) !== String(item.favKey));
        if (!sp.deletedFavoriteRolePlayQAIds.includes(String(item.favKey))) {
            sp.deletedFavoriteRolePlayQAIds.push(String(item.favKey));
        }
        showToast("Đã bỏ đánh dấu yêu thích câu này.", "warning");
    } else {
        sp.deletedFavoriteRolePlayQAIds = sp.deletedFavoriteRolePlayQAIds.filter(id => String(id) !== String(item.favKey));
        sp.favoriteRolePlayQA.unshift({
            ...item,
            savedAt: new Date().toISOString()
        });
        sp.favoriteRolePlayQA = sp.favoriteRolePlayQA.slice(0, 300);
        showToast("⭐ Đã lưu vào danh sách câu yêu thích để học lại (tự động đồng bộ Cloud)!", "success");
    }

    if (typeof saveSpeakingState === "function") saveSpeakingState(sp);
    _refreshSmartQaBuilderDOM();
}

function speakRolePlayQaByRegKey(regKey) {
    const item = window.__rpQaItemRegistry[regKey];
    if (!item || !item.englishText) return;
    if (typeof speakText === "function") speakText(item.englishText);
}

function copyRolePlayQaByRegKey(regKey) {
    const item = window.__rpQaItemRegistry[regKey];
    if (!item || !item.englishText) return;
    const text = item.englishText;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(text).then(() => {
            showToast("📋 Đã sao chép câu tiếng Anh!", "success");
        }).catch(() => _fallbackCopyText(text));
    } else {
        _fallbackCopyText(text);
    }
}

function _fallbackCopyText(text) {
    try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        showToast("📋 Đã sao chép câu tiếng Anh!", "success");
    } catch (e) {
        showToast("Không thể sao chép tự động trên trình duyệt này.", "warning");
    }
}

/* ==================== AI ORCHESTRATION FOR SMART Q&A BUILDER ==================== */
function _extractUserQuestionsAndAnswers(part1Turns, part2Turns) {
    const userP1 = (part1Turns || []).filter(t => t.role === "user" && t.text);
    const userP2 = (part2Turns || []).filter(t => t.role === "user" && t.text);
    const userQuestions = [];
    const userAnswers = [];

    for (const t of userP1) {
        const sentences = (t.text.match(/[^.!?]+[.!?]*/g) || [t.text]).map(s => s.trim()).filter(Boolean);
        for (const s of sentences) {
            if (/\?$/.test(s) || /^(where|when|what|how|who|which|why|do|does|did|can|could|is|are|will|would)\b/i.test(s)) {
                userQuestions.push(s);
            } else {
                userAnswers.push(s);
            }
        }
    }
    for (const t of userP2) {
        userAnswers.push(t.text.trim());
    }
    return {
        userQuestions: userQuestions.slice(0, 16),
        userAnswers: userAnswers.slice(0, 16)
    };
}

async function fetchRolePlaySmartQaBuilder(attemptRecord) {
    if (!attemptRecord) return;
    const { topic } = getRolePlayTopicById(attemptRecord.topicId);
    const aiConnected = typeof AIClient !== "undefined" && AIClient.status.connected && appSettings?.aiConsentAccepted;

    if (!aiConnected || !navigator.onLine) {
        rpState.qaBuilderLoading = false;
        rpState.qaBuilderError = !navigator.onLine
            ? "Thiết bị đang ngoại tuyến nên chưa thể gọi AI tạo Smart Question & Answer Builder. Hãy kết nối mạng rồi bấm Tạo lại."
            : "Chưa kết nối AI Backend (hoặc chưa bật quyền AI) — hệ thống không tạo dữ liệu giả thay thế kết quả AI thực tế. Hãy kết nối AI Backend rồi bấm Tạo lại.";
        _refreshSmartQaBuilderDOM();
        return;
    }

    rpState.qaBuilderLoading = true;
    rpState.qaBuilderError = "";
    _refreshSmartQaBuilderDOM();

    const userCard = topic ? (attemptRecord.userRole === "A" ? topic.studentA : topic.studentB) : {};
    const partnerCard = topic ? (attemptRecord.userRole === "A" ? topic.studentB : topic.studentA) : {};
    const extracted = _extractUserQuestionsAndAnswers(attemptRecord.part1Turns, attemptRecord.part2Turns);
    const ev = attemptRecord.evaluation || {};

    const basePayload = {
        unitNumber: attemptRecord.unitNumber,
        unitTitle: attemptRecord.unitTitle,
        cardTitle: attemptRecord.cardTitle,
        topicTitle: attemptRecord.topicTitle,
        userRole: attemptRecord.userRole,
        aiRole: attemptRecord.aiRole,
        userPoster: userCard,
        userPrompts: userCard.questionPrompts || [],
        partnerPosterTitle: partnerCard.posterTitle || "",
        officialPart2Questions: topic ? (topic.part2Questions || []) : [],
        part1Transcript: (attemptRecord.part1Turns || []).map(t => ({ role: t.role, speaker: t.speakerLabel, text: t.text })),
        part2Transcript: (attemptRecord.part2Turns || []).map(t => ({ role: t.role, speaker: t.speakerLabel, text: t.text })),
        userQuestions: extracted.userQuestions,
        userAnswers: extracted.userAnswers,
        grammarErrors: (ev.grammarAnalysis || []).slice(0, 6),
        currentLevel: attemptRecord.currentLevel || attemptRecord.cefrEstimate || "B1",
        targetLevel: attemptRecord.targetLevel || _getRolePlayTargetLevel()
    };

    const allLevels = ["A1", "A2", "B1", "B2", "C1", "C2"];
    const mergeSingleResultIntoRecord = (targetRec, lv, data) => {
        if (!data) return;
        const existing = targetRec.smartQaBuilder || {
            topic_context: `${targetRec.unitTitle} — ${targetRec.cardTitle}`,
            current_level: basePayload.currentLevel,
            target_level: basePayload.targetLevel,
            recommended_level: basePayload.currentLevel,
            level_advice_vi: "",
            identified_weaknesses: [],
            progression_summary_vi: {},
            question_builder: {},
            answer_builder: {},
            missing_levels: [],
            improvement_tips: []
        };
        if (data.topic_context && (!existing.topic_context || lv === "A1")) existing.topic_context = data.topic_context;
        if (data.current_level && lv === "A1") existing.current_level = data.current_level;
        if (data.target_level && lv === "A1") existing.target_level = data.target_level;
        if (data.recommended_level && lv === "A1") existing.recommended_level = data.recommended_level;
        if (data.level_advice_vi && (!existing.level_advice_vi || lv === "A1")) existing.level_advice_vi = data.level_advice_vi;
        if (Array.isArray(data.identified_weaknesses) && data.identified_weaknesses.length && (!existing.identified_weaknesses.length || lv === "A1")) {
            existing.identified_weaknesses = data.identified_weaknesses;
        }
        if (Array.isArray(data.improvement_tips) && data.improvement_tips.length && (!existing.improvement_tips.length || lv === "A1")) {
            existing.improvement_tips = data.improvement_tips;
        }
        existing.question_builder[lv] = Array.isArray(data.question_builder?.[lv]) ? data.question_builder[lv] : [];
        existing.answer_builder[lv] = Array.isArray(data.answer_builder?.[lv]) ? data.answer_builder[lv] : [];
        if (data.progression_summary_vi?.[lv]) {
            existing.progression_summary_vi[lv] = data.progression_summary_vi[lv];
        }
        existing.missing_levels = allLevels.filter(k =>
            !(Array.isArray(existing.question_builder[k]) && existing.question_builder[k].length > 0 &&
              Array.isArray(existing.answer_builder[k]) && existing.answer_builder[k].length > 0)
        );
        targetRec.smartQaBuilder = existing;
        if (existing.current_level) targetRec.currentLevel = existing.current_level;
        if (existing.target_level) targetRec.targetLevel = existing.target_level;
        if (existing.recommended_level) targetRec.recommendedLevel = existing.recommended_level;
    };

    const runBatch = async (levelsBatch) => {
        rpState.qaBuilderLoadingLevels = Array.from(new Set([...(rpState.qaBuilderLoadingLevels || []), ...levelsBatch]));
        _refreshSmartQaBuilderDOM();
        const responses = await Promise.all(
            levelsBatch.map(lv =>
                AIClient.request("roleplay-qa-builder", {
                    ...basePayload,
                    singleLevel: lv,
                    includeMeta: lv === "A1"
                }).then(res => ({ lv, res }))
            )
        );
        let anyOk = false;
        let lastErr = "";
        for (const { lv, res } of responses) {
            rpState.qaBuilderLoadingLevels = (rpState.qaBuilderLoadingLevels || []).filter(x => x !== lv);
            if (res && res.ok && res.data) {
                mergeSingleResultIntoRecord(attemptRecord, lv, res.data);
                anyOk = true;
            } else if (res && res.error) {
                lastErr = res.error;
            }
        }
        if (anyOk) {
            rpState.qaBuilderError = "";
            _updateSavedRolePlayAttemptRecord(attemptRecord);
        }
        return { anyOk, lastErr };
    };

    // Single-level retry mode (fast ~5s per level)
    const onlyLevel = arguments.length >= 2 && arguments[1] ? String(arguments[1]).toUpperCase() : "";
    if (allLevels.includes(onlyLevel)) {
        rpState.qaBuilderLoading = !attemptRecord.smartQaBuilder;
        const { anyOk, lastErr } = await runBatch([onlyLevel]);
        rpState.qaBuilderLoading = false;
        if (!anyOk && !attemptRecord.smartQaBuilder) {
            rpState.qaBuilderError = lastErr || `AI chưa tạo được cấp độ ${onlyLevel}. Vui lòng thử lại.`;
        }
        _refreshSmartQaBuilderDOM();
        return;
    }

    // Full 6-level generation: Batch 1 (A1, A2, B1 — 5Q+5A each) -> immediate render -> Batch 2 (B2, C1, C2 — 5Q+5A each)
    rpState.qaBuilderLoadingLevels = ["A1", "A2", "B1", "B2", "C1", "C2"];
    _refreshSmartQaBuilderDOM();

    const b1 = await runBatch(["A1", "A2", "B1"]);
    rpState.qaBuilderLoading = false;
    _refreshSmartQaBuilderDOM();

    const b2 = await runBatch(["B2", "C1", "C2"]);
    rpState.qaBuilderLoadingLevels = [];

    if (!b1.anyOk && !b2.anyOk && !attemptRecord.smartQaBuilder) {
        rpState.qaBuilderError = b1.lastErr || b2.lastErr || "AI chưa trả về dữ liệu hợp lệ cho Smart Question & Answer Builder. Vui lòng bấm Thử tạo lại.";
    }
    _refreshSmartQaBuilderDOM();
}

function retrySingleRolePlayQaLevel(levelCode) {
    if (!rpState.currentAttemptRecord || !levelCode) return;
    fetchRolePlaySmartQaBuilder(rpState.currentAttemptRecord, levelCode);
}

function _updateSavedRolePlayAttemptRecord(updatedRecord) {
    if (!updatedRecord || !updatedRecord.id) return;
    const sp = typeof getSpeakingState === "function" ? getSpeakingState() : null;
    if (!sp || !Array.isArray(sp.rolePlayHistory)) return;
    const idx = sp.rolePlayHistory.findIndex(x => x && String(x.id) === String(updatedRecord.id));
    if (idx >= 0) {
        sp.rolePlayHistory[idx] = updatedRecord;
        if (typeof saveSpeakingState === "function") saveSpeakingState(sp);
        _syncRolePlayAttemptToNormalizedTable(updatedRecord).catch(() => {});
    }
}

function retryCurrentRolePlayQaBuilder() {
    if (!rpState.currentAttemptRecord) return;
    fetchRolePlaySmartQaBuilder(rpState.currentAttemptRecord);
}

function selectRolePlayQaTab(tabKey) {
    rpState.qaBuilderActiveLevel = String(tabKey || "A1");
    _refreshSmartQaBuilderDOM();
}

function _refreshSmartQaBuilderDOM() {
    const sec = document.getElementById("rp-qa-builder-section");
    if (sec && rpState.currentAttemptRecord) {
        sec.innerHTML = _renderSmartQaBuilderSection(rpState.currentAttemptRecord);
    }
}

/* ==================== RENDER SECTION 11: SMART QUESTION & ANSWER BUILDER ==================== */
function _renderQaBuilderCard(item, kind, level, record) {
    const isQ = kind === "question";
    const englishText = isQ ? item.question : item.answer;
    const favKey = `${record.topicId || "rp"}::${level}::${kind}::${String(englishText || "").toLowerCase().slice(0, 80)}`;
    const regKey = `rpqa_${level}_${kind}_${item.id || Math.random().toString(36).slice(2, 7)}`;
    const favorited = isRolePlayQAFavorited(favKey);

    window.__rpQaItemRegistry[regKey] = {
        favKey,
        kind,
        level,
        unitNumber: record.unitNumber,
        cardTitle: record.cardTitle || record.topicTitle,
        category_vi: item.category_vi || "",
        related_question: item.related_question || "",
        englishText,
        vietnamese_translation: item.vietnamese_translation || "",
        key_structure: item.key_structure || "",
        grammar_explanation_vi: item.grammar_explanation_vi || "",
        level_difference_vi: item.level_difference_vi || "",
        vocabulary_notes: item.vocabulary_notes || []
    };

    return `
        <div class="p-4 rounded-2xl bg-slate-950/90 border ${isQ ? "border-cyan-500/25" : "border-emerald-500/25"} space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-1.5">
                    <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${isQ ? "bg-cyan-500/20 text-cyan-200 border border-cyan-400/35" : "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35"}">
                        ${isQ ? "❓ QUESTION" : "💬 ANSWER"} • ${escHtml(level)}
                    </span>
                    ${item.category_vi ? `<span class="px-2 py-0.5 rounded-full bg-slate-900 border border-white/10 text-[10px] font-bold text-slate-300">${escHtml(item.category_vi)}</span>` : ""}
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" onclick='speakRolePlayQaByRegKey(${JSON.stringify(regKey)})' class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-[11px] font-bold text-cyan-300 transition cursor-pointer" title="Nghe phát âm bằng TTS">
                        🔊 Nghe
                    </button>
                    <button type="button" onclick='copyRolePlayQaByRegKey(${JSON.stringify(regKey)})' class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-[11px] font-bold text-slate-200 transition cursor-pointer" title="Sao chép câu">
                        📋 Sao chép
                    </button>
                    <button type="button" onclick='toggleRolePlayFavoriteByRegKey(${JSON.stringify(regKey)})' class="px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${favorited ? "bg-amber-500/25 border-amber-400/60 text-amber-200" : "bg-slate-900 hover:bg-slate-800 border-white/10 text-slate-400 hover:text-amber-200"}" title="Đánh dấu yêu thích để học lại">
                        ${favorited ? "⭐ Đã lưu" : "☆ Yêu thích"}
                    </button>
                </div>
            </div>

            ${!isQ && item.related_question ? `
                <p class="text-[11px] text-slate-400 italic">Trả lời cho câu hỏi: <span class="text-slate-300">"${escHtml(item.related_question)}"</span></p>
            ` : ""}

            <!-- Main English Sentence -->
            <p class="text-sm sm:text-base font-extrabold ${isQ ? "text-cyan-100" : "text-emerald-100"} leading-relaxed">
                "${escHtml(englishText)}"
            </p>

            <!-- Vietnamese Translation -->
            ${item.vietnamese_translation ? `
                <p class="text-xs text-slate-300">
                    <span class="font-bold text-amber-300">🇻🇳 Nghĩa tiếng Việt:</span> ${escHtml(item.vietnamese_translation)}
                </p>
            ` : ""}

            <!-- Grammar Explanation + Structure + Level Difference -->
            <div class="p-3 rounded-xl bg-slate-900/85 border border-white/5 space-y-1.5 text-[11px] leading-relaxed">
                ${item.key_structure ? `
                    <p><span class="font-extrabold text-violet-300">📐 Cấu trúc đáng học:</span> <code class="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-200 font-bold">${escHtml(item.key_structure)}</code></p>
                ` : ""}
                ${item.grammar_explanation_vi ? `
                    <p class="text-slate-200"><span class="font-extrabold text-indigo-300">📘 Giải thích ngữ pháp:</span> ${escHtml(item.grammar_explanation_vi)}</p>
                ` : ""}
                ${item.level_difference_vi ? `
                    <p class="text-slate-300"><span class="font-extrabold text-amber-300">📈 Điểm khác biệt ở ${escHtml(level)}:</span> ${escHtml(item.level_difference_vi)}</p>
                ` : ""}
                ${Array.isArray(item.vocabulary_notes) && item.vocabulary_notes.length ? `
                    <div class="flex flex-wrap items-center gap-1.5 pt-1">
                        <span class="font-extrabold text-cyan-300">📚 Từ vựng:</span>
                        ${item.vocabulary_notes.map(v => `<span class="px-2 py-0.5 rounded-md bg-slate-950 border border-white/10 text-slate-200">${escHtml(v)}</span>`).join("")}
                    </div>
                ` : ""}
            </div>
        </div>
    `;
}

function _renderSmartQaBuilderSection(record) {
    const qa = record?.smartQaBuilder;
    const activeTab = rpState.qaBuilderActiveLevel || "A1";
    const favList = getRolePlayFavoriteQA();

    // Header common to all states
    const headerHtml = `
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                    <span class="px-3 py-1 rounded-full bg-gradient-to-r from-cyan-500/20 to-violet-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] font-black uppercase tracking-wider">
                        ✨ 11. SMART QUESTION &amp; ANSWER BUILDER (A1 – C2)
                    </span>
                    <span class="px-2.5 py-0.5 rounded-full bg-slate-900 border border-white/10 text-[10px] font-bold text-slate-300">
                        TOPIC: ${escHtml(record.cardTitle || record.topicTitle)}
                    </span>
                </div>
                <h3 class="text-base sm:text-lg font-black text-white">Gợi ý cách đặt câu hỏi &amp; trả lời theo 6 cấp độ CEFR (A1 → C2)</h3>
                <p class="text-[11px] sm:text-xs text-slate-300">Phân tích trực tiếp từ đề thi và transcript Part 1 + Part 2 của bạn: bắt đầu từ câu phản xạ cực gọn ở <strong>A1</strong> và nâng cấp từng bước lên <strong>A2, B1, B2, C1, C2</strong>.</p>
            </div>
            <button type="button" onclick="retryCurrentRolePlayQaBuilder()" ${rpState.qaBuilderLoading ? "disabled" : ""} class="px-3.5 py-2 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-400/40 text-indigo-200 text-xs font-extrabold transition shrink-0 cursor-pointer disabled:opacity-50">
                ${rpState.qaBuilderLoading ? "⏳ Đang tạo bằng AI..." : (qa ? "🔄 Tạo lại bằng AI" : "✨ Tạo Smart Q&A Builder")}
            </button>
        </div>
    `;

    // Loading State
    if (rpState.qaBuilderLoading) {
        return `
            <div class="glass-panel rounded-3xl p-5 sm:p-7 border border-cyan-500/35 space-y-4 text-xs">
                ${headerHtml}
                <div class="p-8 rounded-2xl bg-slate-950/80 border border-cyan-500/25 text-center space-y-3">
                    <div class="text-3xl animate-spin inline-block">✨</div>
                    <p class="text-sm font-extrabold text-cyan-200">AI đang phân tích toàn bộ transcript Part 1 &amp; Part 2 của bạn...</p>
                    <p class="text-xs text-slate-400 max-w-lg mx-auto">Đang xây dựng bộ <strong>Question Builder</strong> và <strong>Answer Builder</strong> riêng cho chủ đề <strong>${escHtml(record.cardTitle)}</strong> đủ 6 cấp độ A1, A2, B1, B2, C1, C2 kèm dịch tiếng Việt &amp; giải thích ngữ pháp.</p>
                </div>
            </div>
        `;
    }

    // Honest Error / Not-Yet-Generated State (NEVER fabricates fake AI data!)
    if (!qa) {
        return `
            <div class="glass-panel rounded-3xl p-5 sm:p-7 border border-amber-500/35 space-y-4 text-xs">
                ${headerHtml}
                <div class="p-5 rounded-2xl bg-amber-500/10 border border-amber-400/35 space-y-3">
                    <p class="text-sm font-extrabold text-amber-200">⚠️ Chưa có dữ liệu Smart Question &amp; Answer Builder từ AI</p>
                    <p class="text-xs text-slate-200 leading-relaxed">
                        ${escHtml(rpState.qaBuilderError || "Bài thi cũ này chưa có dữ liệu Smart Q&A Builder (A1–C2). Nhấn nút bên dưới để AI phân tích transcript Part 1 & Part 2 và tạo bộ câu hỏi + câu trả lời 6 cấp độ CEFR thực tế.")}
                    </p>
                    <button type="button" onclick="retryCurrentRolePlayQaBuilder()" class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 text-white font-black text-xs shadow-lg cursor-pointer">
                        ✨ Phân tích transcript &amp; Tạo A1–C2 ngay
                    </button>
                </div>
            </div>
        `;
    }

    // Build 6 CEFR Tabs + Favorites Tab
    const tabsHtml = `
        <div class="flex flex-wrap items-center gap-2" role="tablist" aria-label="6 cấp độ CEFR Smart Question & Answer Builder">
            ${RP_CEFR_META.map(m => {
                const isActive = activeTab === m.level;
                const qCount = (qa.question_builder?.[m.level] || []).length;
                const aCount = (qa.answer_builder?.[m.level] || []).length;
                const isLvLoading = Array.isArray(rpState.qaBuilderLoadingLevels) && rpState.qaBuilderLoadingLevels.includes(m.level);
                const hasIssue = !isLvLoading && (qCount === 0 || aCount === 0);
                return `
                    <button
                        type="button"
                        role="tab"
                        data-qa-tab="${m.level}"
                        aria-selected="${isActive ? "true" : "false"}"
                        onclick="selectRolePlayQaTab('${m.level}')"
                        class="px-3.5 py-2 rounded-xl text-xs font-black border transition cursor-pointer flex items-center gap-1.5 ${
                            isActive
                                ? `${m.colorCls} shadow-lg scale-[1.02]`
                                : "bg-slate-950/80 border-white/10 text-slate-300 hover:border-white/30 hover:text-white"
                        }"
                    >
                        <span>${m.level}</span>
                        <span class="hidden sm:inline font-semibold opacity-80">– ${m.name}</span>
                        ${isLvLoading ? `<span class="animate-spin inline-block text-cyan-300" title="Đang tạo 5 câu hỏi & 5 câu trả lời...">⏳</span>` : (hasIssue ? `<span class="text-amber-400" title="Cấp độ này bị thiếu dữ liệu từ AI">⚠️</span>` : "")}
                    </button>
                `;
            }).join("")}
            <button
                type="button"
                role="tab"
                data-qa-tab="FAV"
                aria-selected="${activeTab === "FAV" ? "true" : "false"}"
                onclick="selectRolePlayQaTab('FAV')"
                class="px-3.5 py-2 rounded-xl text-xs font-black border transition cursor-pointer flex items-center gap-1.5 ${
                    activeTab === "FAV"
                        ? "bg-amber-500/25 border-amber-400/60 text-amber-200 shadow-lg"
                        : "bg-slate-950/80 border-white/10 text-amber-300/80 hover:border-amber-400/40"
                }"
            >
                <span>⭐ Yêu thích (${favList.length})</span>
            </button>
        </div>
    `;

    // Active Tab Body
    let tabBodyHtml = "";
    if (activeTab === "FAV") {
        tabBodyHtml = favList.length > 0 ? `
            <div class="space-y-3">
                <p class="text-xs font-extrabold text-amber-300 uppercase">⭐ Danh sách câu hỏi &amp; câu trả lời yêu thích đã lưu (${favList.length} câu — đồng bộ đa thiết bị):</p>
                <div class="space-y-3">
                    ${favList.map((f, idx) => {
                        const pseudoItem = {
                            id: `fav-${idx}`,
                            category_vi: `${f.cardTitle || "PEN301"} • ${f.category_vi || ""}`,
                            question: f.englishText,
                            answer: f.englishText,
                            related_question: f.related_question || "",
                            vietnamese_translation: f.vietnamese_translation || "",
                            key_structure: f.key_structure || "",
                            grammar_explanation_vi: f.grammar_explanation_vi || "",
                            level_difference_vi: f.level_difference_vi || "",
                            vocabulary_notes: f.vocabulary_notes || []
                        };
                        return _renderQaBuilderCard(pseudoItem, f.kind === "answer" ? "answer" : "question", f.level || "A1", {
                            topicId: String(f.favKey || "").split("::")[0] || record.topicId,
                            unitNumber: f.unitNumber || record.unitNumber,
                            cardTitle: f.cardTitle || record.cardTitle
                        });
                    }).join("")}
                </div>
            </div>
        ` : `
            <div class="p-6 rounded-2xl bg-slate-950/80 border border-white/10 text-center space-y-2">
                <p class="text-sm font-extrabold text-slate-200">Chưa có câu nào được đánh dấu yêu thích</p>
                <p class="text-xs text-slate-400">Hãy mở các tab <strong>A1 – C2</strong> và bấm <strong>☆ Yêu thích</strong> ở bất kỳ câu hỏi hoặc câu trả lời nào bạn muốn học thuộc lại.</p>
            </div>
        `;
    } else {
        const meta = RP_CEFR_META.find(m => m.level === activeTab) || RP_CEFR_META[0];
        const questions = Array.isArray(qa.question_builder?.[activeTab]) ? qa.question_builder[activeTab] : [];
        const answers = Array.isArray(qa.answer_builder?.[activeTab]) ? qa.answer_builder[activeTab] : [];
        const progSummary = qa.progression_summary_vi?.[activeTab] || "";
        const isActiveLvLoading = Array.isArray(rpState.qaBuilderLoadingLevels) && rpState.qaBuilderLoadingLevels.includes(meta.level);

        tabBodyHtml = isActiveLvLoading && questions.length === 0 && answers.length === 0 ? `
            <div class="p-8 rounded-2xl bg-slate-950/80 border border-cyan-500/25 text-center space-y-2.5">
                <div class="text-3xl animate-spin inline-block">⏳</div>
                <p class="text-sm font-extrabold text-cyan-200">AI đang tạo 5 câu hỏi &amp; 5 câu trả lời cho cấp độ ${meta.level} – ${meta.name}...</p>
                <p class="text-xs text-slate-400">Vui lòng đợi vài giây, dữ liệu sẽ tự hiển thị ngay khi hoàn tất.</p>
            </div>
        ` : `
            <div class="space-y-4">
                <!-- Active CEFR Band Summary -->
                <div class="p-4 rounded-2xl border ${meta.colorCls} space-y-1">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <h4 class="text-sm sm:text-base font-black">${meta.level} – ${meta.name.toUpperCase()}</h4>
                        <span class="text-[11px] font-bold opacity-90">${escHtml(meta.descVi)}</span>
                    </div>
                    ${progSummary ? `<p class="text-xs text-slate-100/95 leading-relaxed">${escHtml(progSummary)}</p>` : ""}
                </div>

                <!-- Two-Direction Learning: A. QUESTION BUILDER & B. ANSWER BUILDER -->
                <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <!-- A. QUESTION BUILDER -->
                    <div class="space-y-3">
                        <div class="flex items-center justify-between border-b border-cyan-500/25 pb-2">
                            <h5 class="text-xs sm:text-sm font-black uppercase tracking-wide text-cyan-300">A. QUESTION BUILDER (${meta.level})</h5>
                            <span class="text-[11px] text-slate-400 font-bold">${questions.length} mẫu câu hỏi</span>
                        </div>
                        ${questions.length > 0
                            ? questions.map(q => _renderQaBuilderCard(q, "question", meta.level, record)).join("")
                            : `
                                <div class="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 space-y-2">
                                    <p class="font-extrabold">⚠️ AI chưa trả về câu hỏi mẫu cho cấp độ ${meta.level}.</p>
                                    <p class="text-slate-300">Hệ thống không chèn dữ liệu giả. Bấm nút bên dưới để yêu cầu AI tạo riêng 5 câu hỏi &amp; 5 câu trả lời cho cấp độ ${meta.level}.</p>
                                    <button type="button" onclick="retrySingleRolePlayQaLevel('${meta.level}')" class="px-3 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 text-rose-100 font-bold cursor-pointer">🔄 Tạo lại cấp độ ${meta.level} (5Q + 5A)</button>
                                </div>
                            `
                        }
                    </div>

                    <!-- B. ANSWER BUILDER -->
                    <div class="space-y-3">
                        <div class="flex items-center justify-between border-b border-emerald-500/25 pb-2">
                            <h5 class="text-xs sm:text-sm font-black uppercase tracking-wide text-emerald-300">B. ANSWER BUILDER (${meta.level})</h5>
                            <span class="text-[11px] text-slate-400 font-bold">${answers.length} mẫu câu trả lời</span>
                        </div>
                        ${answers.length > 0
                            ? answers.map(a => _renderQaBuilderCard(a, "answer", meta.level, record)).join("")
                            : `
                                <div class="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 space-y-2">
                                    <p class="font-extrabold">⚠️ AI chưa trả về câu trả lời mẫu cho cấp độ ${meta.level}.</p>
                                    <p class="text-slate-300">Hệ thống không chèn dữ liệu giả. Bấm nút bên dưới để yêu cầu AI tạo riêng 5 câu hỏi &amp; 5 câu trả lời cho cấp độ ${meta.level}.</p>
                                    <button type="button" onclick="retrySingleRolePlayQaLevel('${meta.level}')" class="px-3 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 text-rose-100 font-bold cursor-pointer">🔄 Tạo lại cấp độ ${meta.level} (5Q + 5A)</button>
                                </div>
                            `
                        }
                    </div>
                </div>
            </div>
        `;
    }

    return `
        <div class="glass-panel rounded-3xl p-5 sm:p-7 border border-cyan-500/35 space-y-5 text-xs">
            ${headerHtml}

            <!-- Topic Context + Identified Weaknesses from Transcript -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div class="p-3.5 rounded-2xl bg-slate-950/80 border border-white/10 space-y-1">
                    <p class="text-[11px] font-extrabold uppercase text-cyan-300">🎯 Ngữ cảnh bài thi vừa phân tích</p>
                    <p class="text-slate-200 leading-relaxed">${escHtml(qa.topic_context || record.cardTitle)}</p>
                </div>
                <div class="p-3.5 rounded-2xl bg-slate-950/80 border border-rose-500/20 space-y-1">
                    <p class="text-[11px] font-extrabold uppercase text-rose-300">🔍 Điểm cần cải thiện rút từ Transcript Part 1 &amp; 2</p>
                    ${Array.isArray(qa.identified_weaknesses) && qa.identified_weaknesses.length ? `
                        <ul class="list-disc pl-4 space-y-0.5 text-slate-200">
                            ${qa.identified_weaknesses.map(w => `<li>${escHtml(w)}</li>`).join("")}
                        </ul>
                    ` : `<p class="text-slate-400">Không phát hiện điểm yếu nghiêm trọng.</p>`}
                </div>
            </div>

            <!-- 6 CEFR Tabs + Favorites Tab -->
            ${tabsHtml}

            <!-- Active Level Content -->
            ${tabBodyHtml}

            <!-- Practical Improvement Tips -->
            ${Array.isArray(qa.improvement_tips) && qa.improvement_tips.length ? `
                <div class="p-4 rounded-2xl bg-indigo-950/30 border border-indigo-500/30 space-y-1.5">
                    <p class="text-[11px] font-extrabold uppercase text-indigo-300">💡 Mẹo áp dụng nhanh khi thi Speaking PEN301</p>
                    <ul class="list-disc pl-5 space-y-1 text-slate-200">
                        ${qa.improvement_tips.map(t => `<li>${escHtml(t)}</li>`).join("")}
                    </ul>
                </div>
            ` : ""}
        </div>
    `;
}


/* ==================== AI – GENERATE NEW ROLE PLAY EXAM CARD (MATCHING QENGLISH SKILLS) ==================== */
const RP_AI_GEN_SCENARIOS = [
    { id: "pen301_poster", label: "🎭 Chuẩn PEN301 (2 Poster Sự kiện / Dịch vụ)" },
    { id: "campus_study", label: "🎓 Đời sống sinh viên & Học tập (Campus & Study)" },
    { id: "travel_hospitality", label: "✈️ Du lịch, Khách sạn & Lễ hội (Travel & Culture)" },
    { id: "career_workplace", label: "💼 Công việc, Thực tập & Sự nghiệp (Career)" },
    { id: "tech_lifestyle", label: "💻 Công nghệ, Sức khỏe & Xã hội (Tech & Lifestyle)" }
];

let rpAiGenForm = {
    cefrLevel: "",
    cefrConfirmed: false,
    difficulty: "medium",
    scenarioType: "pen301_poster",
    topicMode: "free",
    topicInput: "",
    busy: false
};

function scrollToRolePlayAiGenerator() {
    const el = document.getElementById("rp-ai-gen-panel");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function selectRolePlayAiGenCefr(code) {
    rpAiGenForm.cefrLevel = String(code || "").toUpperCase();
    rpAiGenForm.cefrConfirmed = Boolean(rpAiGenForm.cefrLevel);
    _refreshRolePlayAiGenPanel();
}

function _refreshRolePlayAiGenPanel() {
    const box = document.getElementById("rp-ai-gen-panel");
    if (box) {
        box.innerHTML = _renderRolePlayAiGeneratorPanel();
    }
}

function _renderRolePlayAiGeneratorPanel() {
    const f = rpAiGenForm;
    const savedCards = getCustomRolePlayCards();
    const history = getRolePlayHistory();
    const cefrItems = typeof LEARNING_HUB_CEFR_LEVELS !== "undefined" && Array.isArray(LEARNING_HUB_CEFR_LEVELS)
        ? LEARNING_HUB_CEFR_LEVELS
        : [
            { code: "A1", label: "A1 – Beginner", desc: "Cơ bản, câu ngắn, phản xạ nhanh" },
            { code: "A2", label: "A2 – Elementary", desc: "Giao tiếp quen thuộc hằng ngày" },
            { code: "B1", label: "B1 – Intermediate", desc: "Chuẩn PEN301, hỏi đáp & nêu quan điểm" },
            { code: "B2", label: "B2 – Upper-Int", desc: "Tình huống đa chiều, từ vựng phong phú" },
            { code: "C1", label: "C1 – Advanced", desc: "Chuyên sâu, phân tích & đánh giá" },
            { code: "C2", label: "C2 – Proficiency", desc: "Tự nhiên, sắc thái & lập luận sâu" }
        ];

    return `
        <div class="glass-panel p-5 sm:p-6 rounded-3xl border border-emerald-500/35 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-emerald-950/20 space-y-5">
            <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <span class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">AI – Generate Role Play Exam • Chuẩn hóa CEFR A1–C2</span>
                    <h4 class="text-base sm:text-lg font-black text-white mt-0.5">✨ Tạo Đề Thi Role Play Mới Bằng AI</h4>
                    <p class="text-xs text-slate-400 mt-0.5">Ngoài 10 Units PEN301 có sẵn, bạn có thể để AI tạo đề Role Play hoàn chỉnh (2 Poster Student A/B, 10 gợi ý câu hỏi &amp; câu thảo luận Part 2), lưu vĩnh viễn vào thư viện &amp; đồng bộ Cloud.</p>
                </div>
                <span class="px-3 py-1 rounded-full text-[11px] font-extrabold border ${f.cefrConfirmed ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35" : "bg-amber-500/15 text-amber-300 border-amber-500/35"}">
                    ${f.cefrConfirmed ? `✅ Đã chọn: CEFR ${escHtml(f.cefrLevel)}` : "⚠️ Bắt buộc chọn CEFR A1–C2"}
                </span>
            </div>

            <!-- STEP 1: MANDATORY CEFR LEVEL SELECTION (Matching LearningHub Skills) -->
            <div class="space-y-2">
                <p class="text-xs font-extrabold text-cyan-300 uppercase tracking-wide">Bước 1: SELECT YOUR ENGLISH LEVEL (Bắt buộc chọn trước khi tạo) *</p>
                <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    ${cefrItems.map(lv => {
                        const active = f.cefrLevel === lv.code;
                        return `
                            <button
                                type="button"
                                data-rp-aigen-cefr="${lv.code}"
                                onclick="selectRolePlayAiGenCefr('${lv.code}')"
                                class="p-2.5 rounded-2xl border text-left transition cursor-pointer ${active ? "bg-emerald-600/25 border-emerald-400 ring-1 ring-emerald-400/60 text-white shadow-lg" : "bg-slate-950/80 border-white/10 hover:border-cyan-400/50 text-slate-300"}"
                            >
                                <div class="font-black text-xs ${active ? "text-emerald-300" : "text-white"}">${escHtml(lv.label)}</div>
                                <div class="text-[10px] text-slate-400 mt-0.5 line-clamp-1">${escHtml(lv.desc)}</div>
                            </button>
                        `;
                    }).join("")}
                </div>
            </div>

            <!-- STEP 2: ROLE PLAY OPTIONS -->
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                    <label class="text-[11px] font-bold text-slate-300 block mb-1">Độ khó đề thi:</label>
                    <select onchange="rpAiGenForm.difficulty=this.value;" class="w-full bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-cyan-300 font-bold">
                        <option value="easy" ${f.difficulty === "easy" ? "selected" : ""}>🟢 Dễ (Easy)</option>
                        <option value="medium" ${f.difficulty === "medium" ? "selected" : ""}>🟡 Trung bình (Medium)</option>
                        <option value="hard" ${f.difficulty === "hard" ? "selected" : ""}>🟠 Khó (Hard)</option>
                        <option value="challenging" ${f.difficulty === "challenging" ? "selected" : ""}>🔴 Thử thách (Challenging)</option>
                    </select>
                </div>
                <div>
                    <label class="text-[11px] font-bold text-slate-300 block mb-1">Loại tình huống Role Play:</label>
                    <select onchange="rpAiGenForm.scenarioType=this.value;" class="w-full bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-emerald-300 font-bold">
                        ${RP_AI_GEN_SCENARIOS.map(s => `<option value="${s.id}" ${f.scenarioType === s.id ? "selected" : ""}>${escHtml(s.label)}</option>`).join("")}
                    </select>
                </div>
                <div>
                    <label class="text-[11px] font-bold text-slate-300 block mb-1">Nguồn chủ đề:</label>
                    <select onchange="rpAiGenForm.topicMode=this.value; _refreshRolePlayAiGenPanel();" class="w-full bg-slate-950 border border-white/15 rounded-xl px-3 py-2 text-amber-300 font-bold">
                        <option value="free" ${f.topicMode === "free" ? "selected" : ""}>🎲 Chủ đề tự do (AI đề xuất)</option>
                        <option value="pen301" ${f.topicMode === "pen301" ? "selected" : ""}>📚 Mở rộng từ 10 Units PEN301</option>
                        <option value="custom" ${f.topicMode === "custom" ? "selected" : ""}>✍️ Chủ đề do bạn nhập</option>
                    </select>
                </div>
            </div>

            <!-- TOPIC INPUT + SUBMIT -->
            <div class="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center text-xs">
                <input
                    id="rp-aigen-topic-input"
                    type="text"
                    value="${escHtml(f.topicInput || "")}"
                    oninput="rpAiGenForm.topicInput=this.value;"
                    onkeydown="if(event.key==='Enter'){ event.preventDefault(); runGenerateRolePlayCard(); }"
                    placeholder="${f.topicMode === "custom" ? "Nhập chủ đề cụ thể bạn muốn AI tạo đề (VD: AI Hackathon, Book Fair, Study Abroad...)..." : "Tùy chọn: ghi thêm từ khóa chủ đề muốn AI nhấn mạnh..."}"
                    class="flex-1 bg-slate-950 border border-white/15 rounded-xl px-3.5 py-2.5 text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                />
                <button
                    id="rp-aigen-submit-btn"
                    type="button"
                    onclick="runGenerateRolePlayCard()"
                    ${f.busy ? "disabled" : ""}
                    class="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white font-extrabold shadow-lg disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                    ${f.busy ? "⏳ AI đang tạo đề Role Play..." : "✨ AI – Generate Role Play Exam"}
                </button>
            </div>

            <!-- SAVED AI-GENERATED ROLE PLAY CARDS LIBRARY -->
            ${savedCards.length ? `
                <div class="pt-3 border-t border-white/10 space-y-3">
                    <p class="text-xs font-extrabold text-emerald-300">🤖 Đề Role Play AI đã lưu (${savedCards.length} đề — đồng bộ đa thiết bị):</p>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        ${savedCards.map(card => {
                            const cardAttempts = history.filter(h => h.topicId === card.id);
                            const best = cardAttempts.length ? Math.max(...cardAttempts.map(a => Number(a.overallScore) || 0)).toFixed(1) : null;
                            return `
                                <div class="p-4 rounded-2xl bg-slate-950/90 border border-emerald-500/25 hover:border-emerald-400/60 transition flex flex-col justify-between gap-3 text-xs">
                                    <div class="space-y-2">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                ${typeof renderLevelBadge === "function" ? renderLevelBadge(card.cefrLevel || "B1") : `<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">${escHtml(card.cefrLevel || "B1")}</span>`}
                                                <span class="px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-300 text-[10px] font-bold">🤖 AI • ${escHtml(card.difficulty || "medium")}</span>
                                                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${cardAttempts.length ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-900 text-slate-400"}">
                                                    ${cardAttempts.length ? `✓ Đã thi (${cardAttempts.length}${best ? ` • ${best}/10` : ""})` : "Chưa thi"}
                                                </span>
                                            </div>
                                            <button type="button" onclick='deleteCustomRolePlayCard(${JSON.stringify(card.id)})' title="Xóa đề AI này" class="px-2 py-0.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 font-bold cursor-pointer">🗑️</button>
                                        </div>
                                        <div>
                                            <h5 class="font-black text-white text-sm leading-snug">${escHtml(card.icon || "✨")} ${escHtml(card.cardTitle)}</h5>
                                            <p class="text-[11px] text-slate-300 mt-1 line-clamp-2">${escHtml(card.shortDescVi || "")}</p>
                                        </div>
                                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                            <div class="px-2.5 py-1.5 rounded-xl bg-slate-900/90 border border-white/5 text-[11px] text-cyan-200 truncate">
                                                <span class="text-slate-500 font-bold">A:</span> ${escHtml(card.studentA?.posterTitle || "")}
                                            </div>
                                            <div class="px-2.5 py-1.5 rounded-xl bg-slate-900/90 border border-white/5 text-[11px] text-violet-200 truncate">
                                                <span class="text-slate-500 font-bold">B:</span> ${escHtml(card.studentB?.posterTitle || "")}
                                            </div>
                                        </div>
                                        <p class="text-[10px] text-slate-500">Tạo ngày ${new Date(card.createdAt || Date.now()).toLocaleDateString("vi-VN")} • Part 1 (2 Posters) + Part 2 (${(card.part2Questions || []).length} câu)</p>
                                    </div>
                                    <button type="button" onclick='startRolePlayTopicExam(${JSON.stringify(card.id)})' class="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:brightness-110 text-slate-950 font-black text-xs shadow-lg cursor-pointer transition">
                                        🎲 Phân vai ngẫu nhiên &amp; Vào thi ngay →
                                    </button>
                                </div>
                            `;
                        }).join("")}
                    </div>
                </div>
            ` : ""}
        </div>
    `;
}

async function runGenerateRolePlayCard() {
    const f = rpAiGenForm;
    if (!f.cefrConfirmed || !f.cefrLevel) {
        showToast("⚠️ Vui lòng chọn trình độ CEFR (A1 – C2) ở Bước 1 trước khi tạo đề Role Play!", "warning");
        return;
    }
    if (f.topicMode === "custom" && !String(f.topicInput || "").trim()) {
        showToast("⚠️ Vui lòng nhập chủ đề bạn muốn AI tạo đề!", "warning");
        document.getElementById("rp-aigen-topic-input")?.focus();
        return;
    }
    if (f.busy) return;

    const aiConnected = typeof AIClient !== "undefined" && AIClient.status.connected && appSettings?.aiConsentAccepted;
    if (!aiConnected || !navigator.onLine) {
        showToast("Không tạo được đề AI: Vui lòng kết nối Internet và bật AI Backend.", "error");
        return;
    }

    f.busy = true;
    _refreshRolePlayAiGenPanel();
    showToast(`✨ AI đang tạo đề Role Play chuẩn PEN301 trình độ ${f.cefrLevel} (${f.difficulty})...`);

    try {
        const res = await AIClient.request("roleplay-generate-card", {
            cefrLevel: f.cefrLevel,
            difficulty: f.difficulty,
            scenarioType: f.scenarioType,
            topicMode: f.topicMode,
            topic: String(f.topicInput || "").trim()
        });

        if (!res || !res.ok || !res.data || !res.data.id) {
            showToast("Không tạo được đề Role Play AI: " + (res?.error || "Vui lòng thử lại."), "error");
            return;
        }

        const newCard = res.data;
        saveCustomRolePlayCard(newCard);
        f.topicInput = "";
        showToast(`✅ Đã tạo & lưu đề "${newCard.cardTitle}" (${newCard.cefrLevel})! Đang mở phòng chuẩn bị...`, "success");
        // Open directly into Random Role Assignment + 2-Column Exam Sheet + 2-Min Preparation (just like LearningHub opens new AI exercises!)
        startRolePlayTopicExam(newCard.id);
    } catch (err) {
        showToast("Lỗi tạo đề Role Play AI: " + (err?.message || "Vui lòng thử lại."), "error");
    } finally {
        f.busy = false;
        if (rpState.screen === "units") _refreshRolePlayAiGenPanel();
    }
}
