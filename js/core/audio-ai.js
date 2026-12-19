/* ==========================================================================
   QEnglish - Audio Engine, Speech Recognition, Local NLP & Honest Backend AI
   SECURITY RULE: Zero API keys in frontend! All AI calls go through Backend.
   ========================================================================== */

let speechRate = 1.0;
let autoPlay = true;

const escHtml = (s) => String(s === undefined || s === null ? "" : s)
    .replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function showToast(msg, type = "success") {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    const colorCls = type === "error"
        ? "bg-rose-600/95 border-rose-400/30"
        : type === "warning"
            ? "bg-amber-600/95 border-amber-400/30"
            : "bg-gradient-to-r from-violet-600 to-indigo-600 border-white/15";
    const icon = type === "error" ? "❗" : type === "warning" ? "⚠️" : "✅";
    toast.className = `toast-anim px-4 py-3 rounded-2xl text-xs font-extrabold text-white shadow-2xl backdrop-blur-md flex items-center gap-2.5 border max-w-sm ${colorCls}`;
    toast.innerHTML = `<span>${icon}</span><span>${escHtml(msg)}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transition = "opacity 0.25s ease";
        setTimeout(() => toast.remove(), 260);
    }, 3000);
}

function renderSourceBadge(source) {
    const map = {
        "built-in": { label: "📦 Mặc định", cls: "bg-slate-800 text-slate-300 border-white/10" },
        "local-browser": { label: "🖥️ Lưu trên trình duyệt", cls: "bg-cyan-500/10 text-cyan-300 border-cyan-500/25" },
        "user-imported": { label: "👤 Người học tự thêm", cls: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25" },
        "ai-generated": { label: "🤖 Tạo bởi AI", cls: "bg-violet-500/15 text-violet-300 border-violet-500/30" },
        "external-link": { label: "🌐 Nguồn bên ngoài", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
        "cloud-synced": { label: "☁️ Đã đồng bộ Cloud", cls: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30" }
    };
    const info = map[source] || map["local-browser"];
    return `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${info.cls}">${info.label}</span>`;
}

function renderLevelBadge(level) {
    const lv = String(level || "B1").trim();
    const low = lv.toLowerCase();
    let cls = "level-b1";
    if (low.startsWith("ielts")) cls = "bg-amber-500/15 text-amber-300 border border-amber-500/35";
    else if (low === "a1") cls = "level-a1";
    else if (low === "a2") cls = "level-a2";
    else if (low === "b1") cls = "level-b1";
    else if (low === "b2") cls = "level-b2";
    else if (low === "c1") cls = "level-c1";
    else if (low === "c2") cls = "level-c2";
    return `<span class="level-badge ${cls}">${escHtml(lv)}</span>`;
}

/* ==================== SPEECH SYNTHESIS (TTS) WITH LIVE SPEED CONTROL ==================== */
const SPEECH_RATE_OPTIONS = [
    { value: 0.5, label: "0.5x (Rất chậm)" },
    { value: 0.75, label: "0.75x (Chậm)" },
    { value: 1, label: "1.0x (Chuẩn)" },
    { value: 1.25, label: "1.25x (Hơi nhanh)" },
    { value: 1.5, label: "1.5x (Nhanh)" },
    { value: 1.75, label: "1.75x (Rất nhanh)" },
    { value: 2, label: "2.0x (Cực nhanh)" }
];

function normalizeSpeechRate(val) {
    const n = parseFloat(val);
    if (!Number.isFinite(n)) return 1;
    let best = 1;
    let minDiff = Infinity;
    for (const opt of SPEECH_RATE_OPTIONS) {
        const diff = Math.abs(opt.value - n);
        if (diff < minDiff) {
            minDiff = diff;
            best = opt.value;
        }
    }
    return best;
}

function formatSpeechRateLabel(val) {
    const norm = normalizeSpeechRate(val);
    const found = SPEECH_RATE_OPTIONS.find(o => o.value === norm);
    return found ? found.label : `${norm}x`;
}

let _activeSpeechToken = 0;
let _activeSpeechState = null; // { token, fullText, sliceOffset, charIndex, customRate, onEndCallback, watchdogId }

function _clearSpeechWatchdog() {
    if (_activeSpeechState && _activeSpeechState.watchdogId) {
        clearInterval(_activeSpeechState.watchdogId);
        _activeSpeechState.watchdogId = null;
    }
}

function _selectPreferredEnglishVoice() {
    if (!("speechSynthesis" in window) || !window.speechSynthesis.getVoices) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    return voices.find(v => /en[-_]US/i.test(v.lang) && /Natural|Online|Google|Microsoft/i.test(v.name))
        || voices.find(v => /en[-_](US|GB)/i.test(v.lang) && /Natural|Online|Google|Microsoft/i.test(v.name))
        || voices.find(v => /^en[-_](US|GB)/i.test(v.lang))
        || voices.find(v => /^en/i.test(v.lang))
        || null;
}

/* ==================== MULTI-VOICE SPEAKER ENGINE (2, 3, 4+ DISTINCT CHARACTER VOICES) ==================== */
const MultiVoiceTTS = {
    _overrides: {},
    _listenersBound: false,
    _changeListeners: [],

    SPEAKER_PALETTES: [
        { badge: "bg-cyan-500/15 text-cyan-300 border-cyan-500/35", dot: "#22d3ee", ring: "border-cyan-400/50" },
        { badge: "bg-violet-500/15 text-violet-300 border-violet-500/35", dot: "#a78bfa", ring: "border-violet-400/50" },
        { badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35", dot: "#34d399", ring: "border-emerald-400/50" },
        { badge: "bg-amber-500/15 text-amber-300 border-amber-500/35", dot: "#fbbf24", ring: "border-amber-400/50" },
        { badge: "bg-rose-500/15 text-rose-300 border-rose-500/35", dot: "#fb7185", ring: "border-rose-400/50" },
        { badge: "bg-sky-500/15 text-sky-300 border-sky-500/35", dot: "#38bdf8", ring: "border-sky-400/50" }
    ],

    NON_SPEAKER_PREFIXES: new Set([
        "first", "second", "third", "fourth", "fifth", "finally", "note", "notes", "tip", "tips",
        "example", "examples", "warning", "summary", "conclusion", "important", "remember",
        "rule", "step", "part", "section", "question", "answer", "hint", "however", "therefore",
        "meanwhile", "additionally", "moreover", "furthermore", "today", "yesterday", "tomorrow"
    ]),

    init() {
        if (this._listenersBound || typeof window === "undefined" || !("speechSynthesis" in window)) return;
        this._listenersBound = true;
        try { window.speechSynthesis.getVoices(); } catch (e) {}
        const notify = () => {
            this._changeListeners.forEach(fn => {
                try { fn(); } catch (e) {}
            });
        };
        if (typeof window.speechSynthesis.addEventListener === "function") {
            window.speechSynthesis.addEventListener("voiceschanged", notify);
        } else {
            window.speechSynthesis.onvoiceschanged = notify;
        }
    },

    onVoicesChanged(fn) {
        if (typeof fn !== "function") return;
        this.init();
        if (!this._changeListeners.includes(fn)) {
            this._changeListeners.push(fn);
        }
    },

    classifyVoiceGender(voice) {
        const name = String(voice?.name || "").toLowerCase();
        if (!name) return "unknown";
        if (/\bfemale\b|\bwoman\b|\bgirl\b/.test(name)) return "female";
        if (/\bmale\b|\bman\b|\bboy\b/.test(name)) return "male";
        if (/^google us english$/i.test(name.trim())) return "female";
        if (/\b(zira|aria|jenny|ana|michelle|emma|ava|sonia|libby|maisie|natasha|clara|emily|neerja|molly|yan|leah|sara|samantha|victoria|karen|moira|tessa|fiona|kate|serena|susan|hazel|catherine|heera|linda|veena|allison|elizabeth|nicky|martha|stephanie|shelley|sandy|flo|kathy)\b/i.test(name)) {
            return "female";
        }
        if (/\b(david|mark|guy|christopher|eric|roger|steffan|andrew|brian|ryan|thomas|william|liam|connor|prabhat|mitchell|sam|luke|wayne|george|daniel|alex|oliver|arthur|aaron|james|richard|sean|ravi|fred|martin|gordon|lee|rishi|reed|eddy|grandpa|rocko|ralph|bruce)\b/i.test(name)) {
            return "male";
        }
        return "unknown";
    },

    classifyAccent(lang) {
        const m = String(lang || "").toUpperCase().match(/^EN[-_]([A-Z]{2})/);
        return m ? m[1] : "US";
    },

    scoreVoice(voice) {
        const name = String(voice?.name || "");
        const lang = String(voice?.lang || "");
        let score = 0;
        if (/Natural|Online/i.test(name)) score += 45;
        else if (/Google/i.test(name)) score += 36;
        else if (/Microsoft/i.test(name)) score += 24;
        else if (/\b(Samantha|Daniel|Karen|Moira|Tessa|Alex|Oliver|Serena|Kate|Arthur|Martha|Aaron|Nicky)\b/i.test(name)) score += 26;

        if (/^en[-_]US$/i.test(lang)) score += 12;
        else if (/^en[-_]GB$/i.test(lang)) score += 11;
        else if (/^en[-_](AU|CA|IE|NZ)$/i.test(lang)) score += 8;
        else if (/^en/i.test(lang)) score += 4;

        if (/\b(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|eSpeak|Grandma|Grandpa|Flo|Eddy|Reed|Rocko|Sandy|Shelley)\b/i.test(name)) {
            score -= 45;
        }
        return score;
    },

    shortVoiceLabel(voice) {
        if (!voice || !voice.name) return "Giọng mặc định";
        let n = String(voice.name)
            .replace(/^Microsoft\s+/i, "")
            .replace(/\s+Online\s*\(Natural\)/i, "")
            .replace(/\s*\(Natural\)/i, "")
            .replace(/\s*-\s*English.*$/i, "")
            .replace(/^Google\s+/i, "Google ")
            .trim();
        if (n.length > 26) n = n.slice(0, 25) + "…";
        return n;
    },

    getEnglishVoices() {
        this.init();
        if (typeof window === "undefined" || !("speechSynthesis" in window) || !window.speechSynthesis.getVoices) {
            return [];
        }
        const raw = window.speechSynthesis.getVoices() || [];
        const seen = new Set();
        const items = [];
        raw.forEach(v => {
            if (!v || !/^en/i.test(v.lang || "")) return;
            const key = v.voiceURI || v.name;
            if (seen.has(key)) return;
            seen.add(key);
            items.push({
                voice: v,
                uri: key,
                name: v.name || "",
                lang: v.lang || "en-US",
                gender: this.classifyVoiceGender(v),
                accent: this.classifyAccent(v.lang),
                score: this.scoreVoice(v)
            });
        });
        items.sort((a, b) => b.score - a.score);
        return items;
    },

    inferSpeakerGender(speakerName, explicitGender = "") {
        const exp = String(explicitGender || "").trim().toLowerCase();
        if (exp === "male" || exp === "m" || exp === "nam") return "male";
        if (exp === "female" || exp === "f" || exp === "nu" || exp === "nữ") return "female";
        const s = String(speakerName || "").trim();
        if (!s) return "";
        if (/\b(ms|mrs|miss|madam|lady|woman|girl|female|mother|mom|sister|aunt|waitress|actress|hostess)\b\.?/i.test(s)) return "female";
        if (/\b(mr|sir|man|boy|male|father|dad|brother|uncle|waiter|actor)\b\.?/i.test(s)) return "male";
        if (/\b(maya|anna|anne|emma|sarah|sara|lisa|emily|sophia|sophie|olivia|chloe|claire|hannah|grace|rachel|jessica|kate|katie|laura|maria|mary|elena|ella|eva|amy|lily|lucy|mia|zoe|nina|nora|jenny|julia|helen|alice|diana|clara|megan|tina|linda|susan|karen|jane|rose|vera|lan|mai|linh|ngoc|thu|thao|trang|huong|phuong|vy|nhi|chi|ha|huyen|hoa|ngan|quynh|trinh|yen)\b/i.test(s)) {
            return "female";
        }
        if (/\b(ben|alex|tom|tony|tim|john|jon|joe|jim|david|dan|danny|mark|mike|michael|james|jack|jake|luke|liam|noah|ethan|ryan|adam|daniel|chris|kevin|peter|paul|sam|max|leo|eric|jason|brian|andrew|robert|rob|bob|william|henry|george|nick|matt|steve|scott|greg|carl|alan|owen|ian|neil|sean|kyle|cole|ken|ray|roy|jay|minh|tuan|quan|nam|hung|duc|huy|khoa|long|phong|khanh|trung|dat|son|thanh|viet|hoang|cuong|dung)\b/i.test(s)) {
            return "male";
        }
        return "";
    },

    extractSpeakerPrefix(lineText) {
        const raw = String(lineText || "").trim();
        if (!raw) return { speaker: "", text: "" };
        // Match "Ben: Hello...", "Dr. Maya: ...", "Speaker A: ...", "Student 1: ...", "Tour Guide: ..."
        const m = raw.match(/^([A-Z][A-Za-z0-9.\-']*(?:\s+[A-Z0-9][A-Za-z0-9.\-']*){0,2})\s*:\s+(.+)$/);
        if (!m) return { speaker: "", text: raw };
        const cand = m[1].trim();
        const body = m[2].trim();
        if (!body || cand.length > 26) return { speaker: "", text: raw };
        const firstWord = cand.split(/\s+/)[0].replace(/\.$/, "").toLowerCase();
        if (this.NON_SPEAKER_PREFIXES.has(firstWord)) return { speaker: "", text: raw };
        return { speaker: cand, text: body };
    },

    stripExactSpeakerPrefix(text, speakerName) {
        const raw = String(text || "").trim();
        const spk = String(speakerName || "").trim();
        if (!raw || !spk) return raw;
        const esc = spk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const stripped = raw.replace(new RegExp(`^${esc}\\s*:\\s*`, "i"), "").trim();
        return stripped || raw;
    },

    parseLine(rawSentence, metaLine = null) {
        const metaSpeaker = String(metaLine?.speaker || "").trim();
        const metaGender = String(metaLine?.gender || "").trim().toLowerCase();
        const metaVi = String(metaLine?.translationVi || "").trim();
        const sourceText = String(metaLine?.text || rawSentence || "").trim();

        let speaker = metaSpeaker;
        let spokenText = sourceText;
        if (speaker) {
            spokenText = this.stripExactSpeakerPrefix(spokenText, speaker);
            // Also strip if another prefix still sits at the start (e.g., "Ben: ...")
            const nested = this.extractSpeakerPrefix(spokenText);
            if (nested.speaker && nested.speaker.toLowerCase() === speaker.toLowerCase()) {
                spokenText = nested.text;
            }
        } else {
            const parsed = this.extractSpeakerPrefix(spokenText);
            if (parsed.speaker) {
                speaker = parsed.speaker;
                spokenText = parsed.text;
            }
        }
        return {
            speaker,
            gender: metaGender || this.inferSpeakerGender(speaker),
            text: spokenText,
            raw: String(rawSentence || sourceText).trim(),
            translationVi: metaVi
        };
    },

    splitTranscriptIntoLines(body) {
        const raw = String(body || "").trim();
        if (!raw) return [];
        const rawLines = raw.split(/\r?\n+/).map(s => s.trim()).filter(Boolean);
        // If user pasted multi-line dialogue with "Speaker: ..." prefixes, preserve line turns!
        const hasSpeakerLines = rawLines.length > 1 && rawLines.some(ln => Boolean(this.extractSpeakerPrefix(ln).speaker));
        if (hasSpeakerLines) {
            return rawLines;
        }
        return (raw.match(/[^.!?]+[.!?]+/g) || [raw]).map(s => s.trim()).filter(Boolean);
    },

    buildVoiceCast(entries, lessonKey = "default") {
        const voices = this.getEnglishVoices();
        const uniqueSpeakers = [];
        const speakerIndexByKey = new Map();

        (entries || []).forEach(ent => {
            const spk = String(ent?.speaker || "").trim();
            if (!spk) return;
            const key = spk.toLowerCase();
            if (!speakerIndexByKey.has(key)) {
                speakerIndexByKey.set(key, uniqueSpeakers.length);
                uniqueSpeakers.push({
                    key,
                    name: spk,
                    gender: this.inferSpeakerGender(spk, ent?.gender || "")
                });
            } else {
                const existing = uniqueSpeakers[speakerIndexByKey.get(key)];
                if (!existing.gender && ent?.gender) {
                    existing.gender = this.inferSpeakerGender(spk, ent.gender);
                }
            }
        });

        // Assign alternating target genders to neutral speakers so 2+ characters maximize vocal contrast
        let maleCount = uniqueSpeakers.filter(s => s.gender === "male").length;
        let femaleCount = uniqueSpeakers.filter(s => s.gender === "female").length;
        uniqueSpeakers.forEach(s => {
            if (!s.gender) {
                if (femaleCount <= maleCount) {
                    s.gender = "female";
                    femaleCount++;
                } else {
                    s.gender = "male";
                    maleCount++;
                }
            }
        });

        const usedUris = new Set();
        const usedAccentsByGender = { male: new Set(), female: new Set(), unknown: new Set() };
        const profilesByKey = {};
        const castList = [];

        const fallbackPitchesFemale = [1.14, 1.24, 1.06, 1.30];
        const fallbackPitchesMale = [0.84, 0.74, 0.92, 0.68];
        let fbFemaleIdx = 0;
        let fbMaleIdx = 0;

        uniqueSpeakers.forEach((sp, idx) => {
            const palette = this.SPEAKER_PALETTES[idx % this.SPEAKER_PALETTES.length];
            const overrideKey = `${lessonKey}::${sp.key}`;
            const overrideUri = this._overrides[overrideKey];
            let chosen = null;

            if (overrideUri) {
                chosen = voices.find(v => v.uri === overrideUri) || null;
            }

            if (!chosen && voices.length > 0) {
                const wantGender = sp.gender;
                const usedGenderAccents = usedAccentsByGender[wantGender] || new Set();
                // 1. Prefer unused voice matching target gender AND new accent (great for 2 males / 2 females!)
                chosen = voices.find(v => !usedUris.has(v.uri) && v.gender === wantGender && !usedGenderAccents.has(v.accent))
                    // 2. Any unused voice matching target gender
                    || voices.find(v => !usedUris.has(v.uri) && v.gender === wantGender)
                    // 3. Any unused voice with unknown gender
                    || voices.find(v => !usedUris.has(v.uri) && v.gender === "unknown")
                    // 4. Any unused English voice at all (guarantees N distinct voice models when OS has >= N)
                    || voices.find(v => !usedUris.has(v.uri))
                    // 5. Fallback wrap-around when OS has fewer voices than speakers
                    || voices[idx % voices.length];
            }

            let pitch = 1.0;
            let rateFactor = 1.0;
            const sharedVoice = Boolean(chosen && usedUris.has(chosen.uri));

            if (chosen) {
                usedUris.add(chosen.uri);
                if (usedAccentsByGender[chosen.gender]) usedAccentsByGender[chosen.gender].add(chosen.accent);
            }

            if (uniqueSpeakers.length >= 2) {
                if (!chosen || sharedVoice) {
                    // Device has fewer English voices than speakers -> unmistakable natural pitch separation
                    if (sp.gender === "male") {
                        pitch = fallbackPitchesMale[fbMaleIdx++ % fallbackPitchesMale.length];
                        rateFactor = 0.97;
                    } else {
                        pitch = fallbackPitchesFemale[fbFemaleIdx++ % fallbackPitchesFemale.length];
                        rateFactor = 1.02;
                    }
                } else if (chosen.gender !== sp.gender && chosen.gender !== "unknown") {
                    // Voice gender didn't match speaker gender -> subtle pitch nudge toward target character
                    pitch = sp.gender === "male" ? 0.88 : 1.12;
                } else if (idx > 0) {
                    // Check if an earlier speaker has the same voice gender & accent -> tiny subtle differentiation
                    const sameGenderAccentBefore = castList.some(c =>
                        c.voiceObj && chosen && c.voiceObj.gender === chosen.gender && c.voiceObj.accent === chosen.accent
                    );
                    if (sameGenderAccentBefore) {
                        pitch = idx % 2 === 0 ? 1.05 : 0.94;
                    }
                }
            }

            const profile = {
                index: idx,
                key: sp.key,
                name: sp.name,
                gender: sp.gender,
                voice: chosen ? chosen.voice : null,
                voiceObj: chosen || null,
                voiceLabel: chosen ? this.shortVoiceLabel(chosen.voice) : (sp.gender === "male" ? "Giọng trầm" : "Giọng thanh"),
                accent: chosen ? chosen.accent : "US",
                pitch,
                rateFactor,
                sharedVoice,
                palette
            };
            profilesByKey[sp.key] = profile;
            castList.push(profile);
        });

        // Default single-narrator fallback profile for monologues (no speakers tagged)
        const defaultVoiceObj = voices[0] || null;
        const defaultProfile = {
            index: 0,
            key: "",
            name: "",
            gender: defaultVoiceObj ? defaultVoiceObj.gender : "unknown",
            voice: defaultVoiceObj ? defaultVoiceObj.voice : null,
            voiceObj: defaultVoiceObj,
            voiceLabel: defaultVoiceObj ? this.shortVoiceLabel(defaultVoiceObj.voice) : "Giọng mặc định",
            accent: defaultVoiceObj ? defaultVoiceObj.accent : "US",
            pitch: 1.0,
            rateFactor: 1.0,
            sharedVoice: false,
            palette: this.SPEAKER_PALETTES[0]
        };

        return {
            lessonKey,
            isMultiSpeaker: castList.length >= 2,
            speakers: castList,
            profilesByKey,
            defaultProfile,
            availableVoiceCount: voices.length,
            getProfile(speakerName) {
                const k = String(speakerName || "").trim().toLowerCase();
                return (k && profilesByKey[k]) ? profilesByKey[k] : defaultProfile;
            }
        };
    },

    cycleSpeakerVoice(lessonKey, speakerName, currentUri = "") {
        const voices = this.getEnglishVoices();
        if (voices.length <= 1) return null;
        const k = String(speakerName || "").trim().toLowerCase();
        if (!k) return null;
        const curIdx = voices.findIndex(v => v.uri === currentUri);
        const next = voices[(curIdx + 1 + voices.length) % voices.length];
        this._overrides[`${lessonKey}::${k}`] = next.uri;
        return next;
    },

    applyProfileToUtterance(utterance, profile, baseRate = 1.0) {
        if (!utterance) return;
        const p = profile || null;
        const voice = p && p.voice ? p.voice : _selectPreferredEnglishVoice();
        const rFactor = (p && Number.isFinite(p.rateFactor)) ? p.rateFactor : 1.0;
        utterance.lang = (voice && voice.lang) ? voice.lang : "en-US";
        utterance.rate = Math.max(0.45, Math.min(2.0, (Number(baseRate) || 1.0) * rFactor));
        utterance.pitch = (p && Number.isFinite(p.pitch)) ? p.pitch : 1.0;
        if (voice) {
            try {
                utterance.voice = voice;
            } catch (e) {}
        }
    }
};

MultiVoiceTTS.init();

function _startUtteranceSegment(fullText, sliceOffset, customRate, onEndCallback, voiceProfile = null, onBoundaryCallback = null) {
    const token = ++_activeSpeechToken;
    const remaining = String(fullText || "").slice(sliceOffset).trim();
    if (!remaining) {
        _activeSpeechState = null;
        if (typeof onEndCallback === "function") onEndCallback();
        return false;
    }

    const utterance = new SpeechSynthesisUtterance(remaining);
    const effectiveRate = customRate !== null && customRate !== undefined
        ? Math.min(3.0, Math.max(0.1, Number(customRate) || 1.0))
        : normalizeSpeechRate(speechRate);

    if (voiceProfile && typeof MultiVoiceTTS !== "undefined") {
        MultiVoiceTTS.applyProfileToUtterance(utterance, voiceProfile, effectiveRate);
    } else {
        utterance.lang = "en-US";
        utterance.pitch = 1.0; // Preserve natural voice pitch across all playback rates
        utterance.rate = effectiveRate;
        const preferred = _selectPreferredEnglishVoice();
        if (preferred) {
            try {
                utterance.voice = preferred;
                if (preferred.lang) utterance.lang = preferred.lang;
            } catch (e) {
                // Safely fall back to browser default en-US voice if voice object is rejected
            }
        }
    }

    const state = {
        token,
        fullText: String(fullText || "").trim(),
        sliceOffset,
        charIndex: sliceOffset,
        customRate: customRate !== null && customRate !== undefined ? Number(customRate) : null,
        voiceProfile: voiceProfile || null,
        onEndCallback: typeof onEndCallback === "function" ? onEndCallback : null,
        onBoundaryCallback: typeof onBoundaryCallback === "function" ? onBoundaryCallback : null,
        started: false,
        startedAt: Date.now(),
        watchdogId: null
    };
    _activeSpeechState = state;

    const finishOnce = () => {
        if (!_activeSpeechState || _activeSpeechState.token !== token) return;
        const cb = _activeSpeechState.onEndCallback;
        _clearSpeechWatchdog();
        _activeSpeechState = null;
        if (typeof cb === "function") cb();
    };

    utterance.onstart = () => {
        if (_activeSpeechState && _activeSpeechState.token === token) {
            _activeSpeechState.started = true;
        }
    };
    utterance.onboundary = (ev) => {
        if (_activeSpeechState && _activeSpeechState.token === token && typeof ev.charIndex === "number") {
            const absIdx = sliceOffset + ev.charIndex;
            _activeSpeechState.charIndex = absIdx;
            if (typeof _activeSpeechState.onBoundaryCallback === "function") {
                try {
                    _activeSpeechState.onBoundaryCallback(absIdx, ev.charLength || 0, _activeSpeechState.fullText);
                } catch (e) {}
            }
        }
    };
    utterance.onend = () => finishOnce();
    utterance.onerror = (ev) => {
        // Ignore intentional cancel/interrupted when we live-restart at a new rate
        if (ev && (ev.error === "canceled" || ev.error === "interrupted")) {
            if (!_activeSpeechState || _activeSpeechState.token !== token) return;
        }
        finishOnce();
    };

    // Safety watchdog so Chrome/Edge never hangs AI_SPEAKING if onend is dropped
    const estDurationMs = Math.max(4000, Math.ceil((remaining.length / Math.max(4, effectiveRate * 11)) * 1000) + 5000);
    state.watchdogId = setInterval(() => {
        if (!_activeSpeechState || _activeSpeechState.token !== token) {
            clearInterval(state.watchdogId);
            return;
        }
        const elapsed = Date.now() - state.startedAt;
        if (state.started && !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
            finishOnce();
            return;
        }
        if (elapsed > estDurationMs + 15000) {
            finishOnce();
        }
    }, 350);

    try {
        window.speechSynthesis.speak(utterance);
        // Keep-alive check if browser paused speechSynthesis queue
        if (window.speechSynthesis.paused) {
            try { window.speechSynthesis.resume(); } catch (e) {}
        }
    } catch (err) {
        finishOnce();
        return false;
    }
    return true;
}

function speakText(text, customRate = null, onEndCallback = null, voiceProfile = null, onBoundaryCallback = null) {
    const cleanText = String(text || "").trim();
    if (!cleanText) {
        if (typeof onEndCallback === "function") onEndCallback();
        return false;
    }
    if (!("speechSynthesis" in window)) {
        showToast("Trình duyệt không hỗ trợ đọc giọng nói (SpeechSynthesis).", "error");
        if (typeof onEndCallback === "function") onEndCallback();
        return false;
    }
    _clearSpeechWatchdog();
    _activeSpeechToken++;
    _activeSpeechState = null;
    try { window.speechSynthesis.cancel(); } catch (e) {}
    return _startUtteranceSegment(cleanText, 0, customRate, onEndCallback, voiceProfile, onBoundaryCallback);
}

function stopSpeech() {
    _clearSpeechWatchdog();
    _activeSpeechToken++;
    _activeSpeechState = null;
    if ("speechSynthesis" in window) {
        try { window.speechSynthesis.cancel(); } catch (e) {}
    }
}

function syncSpeedSelectorsUI() {
    const norm = normalizeSpeechRate(speechRate);
    const valStr = String(norm);
    const labelStr = formatSpeechRateLabel(norm);

    const sel = document.getElementById("speed-select");
    if (sel && sel.value !== valStr) sel.value = valStr;

    document.querySelectorAll("[data-speech-rate-select]").forEach(el => {
        if (el.value !== valStr) el.value = valStr;
    });
    document.querySelectorAll("[data-speech-rate-label]").forEach(el => {
        el.textContent = labelStr;
    });

    // Also sync any active HTMLAudioElement in Speaking workspace if playing
    const topicAud = document.getElementById("topic-playback-audio");
    if (topicAud) {
        try { topicAud.playbackRate = norm; } catch (e) {}
    }
}

function updateSpeechRate(val, opts = {}) {
    speechRate = normalizeSpeechRate(val);
    if (typeof saveSettings === "function") saveSettings({ speechRate });
    syncSpeedSelectorsUI();

    // Live-apply to currently playing AI voice without breaking conversation flow
    if (
        "speechSynthesis" in window &&
        _activeSpeechState &&
        _activeSpeechState.customRate === null &&
        (window.speechSynthesis.speaking || window.speechSynthesis.pending)
    ) {
        const snap = { ..._activeSpeechState };
        let resumeIdx = Math.max(0, Math.min(snap.fullText.length, snap.charIndex || 0));
        // Snap cleanly to start of current word so we never cut a word in half
        while (resumeIdx > 0 && resumeIdx < snap.fullText.length && !/\s/.test(snap.fullText[resumeIdx - 1])) {
            resumeIdx--;
        }
        _clearSpeechWatchdog();
        _activeSpeechToken++;
        _activeSpeechState = null;
        try { window.speechSynthesis.cancel(); } catch (e) {}
        setTimeout(() => {
            _startUtteranceSegment(snap.fullText, resumeIdx, null, snap.onEndCallback, snap.voiceProfile || null, snap.onBoundaryCallback || null);
        }, 40);
    }

    if (!opts.silent) {
        showToast(`🔊 Tốc độ giọng nói AI: ${formatSpeechRateLabel(speechRate)}`);
    }
}

function toggleAutoPlay() {
    autoPlay = !autoPlay;
    if (typeof saveSettings === "function") saveSettings({ autoPlay });
    const txt = document.getElementById("autoplay-text");
    const btn = document.getElementById("btn-autoplay-toggle");
    if (txt) txt.textContent = autoPlay ? "Tự Đọc: Bật" : "Tự Đọc: Tắt";
    if (btn) {
        btn.classList.toggle("text-emerald-400", autoPlay);
        btn.classList.toggle("text-slate-400", !autoPlay);
    }
}

/* ==================== SPEECH RECOGNITION & MEDIA RECORDER ==================== */
function isSpeechRecognitionSupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function isMediaRecorderSupported() {
    return Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
}

function normalizeWords(str) {
    return String(str || "")
        .toLowerCase()
        .replace(/[’']/g, "'")
        .replace(/[^a-z0-9'\s]+/g, " ")
        .trim()
        .replace(/\s+/g, " ");
}

function compareTranscriptToTarget(spokenRaw, targetRaw) {
    const spokenNorm = normalizeWords(spokenRaw);
    const targetNorm = normalizeWords(targetRaw);
    const sWords = spokenNorm ? spokenNorm.split(" ") : [];
    const tWords = targetNorm ? targetNorm.split(" ") : [];
    if (!tWords.length) return { similarity: 0, matched: [], missing: [], wordDiffHtml: "" };

    // LCS DP for sequence similarity
    const dp = Array.from({ length: sWords.length + 1 }, () => new Array(tWords.length + 1).fill(0));
    for (let i = 1; i <= sWords.length; i++) {
        for (let j = 1; j <= tWords.length; j++) {
            dp[i][j] = sWords[i - 1] === tWords[j - 1]
                ? dp[i - 1][j - 1] + 1
                : Math.max(dp[i - 1][j], dp[i][j - 1]);
        }
    }
    const lcsLen = dp[sWords.length][tWords.length];
    const similarity = Math.round((lcsLen / Math.max(tWords.length, sWords.length, 1)) * 100);

    // Backtrack matched target indices
    const matchedTargetIdx = new Set();
    let i = sWords.length, j = tWords.length;
    while (i > 0 && j > 0) {
        if (sWords[i - 1] === tWords[j - 1]) {
            matchedTargetIdx.add(j - 1);
            i--; j--;
        } else if (dp[i - 1][j] >= dp[i][j - 1]) {
            i--;
        } else {
            j--;
        }
    }

    const rawTargetTokens = String(targetRaw || "").trim().split(/\s+/);
    const missing = [];
    const wordDiffHtml = rawTargetTokens.map((tok, idx) => {
        if (matchedTargetIdx.has(idx)) {
            return `<span class="text-emerald-300 font-semibold">${escHtml(tok)}</span>`;
        }
        missing.push(tok.replace(/[.,!?;:"]/g, ""));
        return `<span class="text-rose-300 underline decoration-wavy decoration-rose-400 font-semibold" title="Từ chưa nhận diện rõ">${escHtml(tok)}</span>`;
    }).join(" ");

    return {
        similarity,
        spokenText: spokenRaw,
        missing: missing.filter(Boolean),
        wordDiffHtml,
        honestDisclaimer: "Lưu ý minh bạch: Kết quả dựa trên Web Speech Recognition (nhận diện từ qua giọng nói), phản ánh độ rõ chữ khi phát âm, KHÔNG thay thế máy chấm âm vị IPA, trọng âm từ hay ngữ điệu chuyên sâu."
    };
}

function recognizeSpeechOnce(timeoutMs = 9000) {
    return new Promise((resolve, reject) => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
            return reject("Trình duyệt hiện tại không hỗ trợ Web Speech Recognition. Vui lòng dùng Google Chrome hoặc Microsoft Edge.");
        }
        const rec = new SR();
        rec.lang = "en-US";
        rec.interimResults = false;
        rec.maxAlternatives = 5;
        let settled = false;
        const timer = setTimeout(() => {
            if (!settled) {
                settled = true;
                try { rec.stop(); } catch (e) {}
                reject("Hết thời gian chờ micro. Hãy bấm thu và đọc to, rõ chữ hơn.");
            }
        }, timeoutMs);

        rec.onresult = (ev) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            const res = ev.results[0];
            const alternatives = [...res].map(a => ({ transcript: a.transcript, confidence: a.confidence || 0 }));
            resolve(alternatives);
        };
        rec.onerror = (ev) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
                reject("Trình duyệt chưa được cấp quyền sử dụng Micro cho trang này.");
            } else if (ev.error === "no-speech") {
                reject("Không phát hiện giọng nói. Hãy kiểm tra micro và thử lại.");
            } else {
                reject("Không nhận diện rõ giọng nói (" + ev.error + "). Hãy thử lại.");
            }
        };
        rec.onend = () => {
            if (!settled) {
                settled = true;
                clearTimeout(timer);
                reject("Chưa nghe thấy nội dung, vui lòng bấm đọc lại.");
            }
        };
        try {
            rec.start();
        } catch (err) {
            settled = true;
            clearTimeout(timer);
            reject("Không thể khởi động nhận diện giọng nói.");
        }
    });
}

/* ==================== DEEP LOCAL ENGLISH DIAGNOSTIC ENGINE ==================== */
const COMMON_TYPOS_DICT = {
    teh: "the", recieve: "receive", beleive: "believe", definately: "definitely",
    seperate: "separate", occured: "occurred", untill: "until", wich: "which",
    alot: "a lot", tommorow: "tomorrow", freind: "friend", goverment: "government",
    enviroment: "environment", adress: "address", begining: "beginning", thier: "their",
    becuase: "because", neccessary: "necessary", studnet: "student", lerning: "learning",
    helo: "hello", hllo: "hello", thnk: "thank", yuor: "your", diffrent: "different",
    usefull: "useful", successfull: "successful", beautifull: "beautiful", carefull: "careful",
    knowlege: "knowledge", accomodation: "accommodation", oppinion: "opinion",
    importan: "important", univeristy: "university", langauge: "language", vocabuary: "vocabulary",
    grammer: "grammar", pronounciation: "pronunciation", writting: "writing", comming: "coming",
    studing: "studying", dont: "don't", cant: "can't", doesnt: "doesn't", didnt: "didn't",
    isnt: "isn't", wont: "won't", im: "I'm", ive: "I've", id: "I'd"
};

const UNCOUNTABLE_PLURAL_ERRORS = {
    informations: "information",
    advices: "advice",
    homeworks: "homework",
    feedbacks: "feedback",
    equipments: "equipment",
    knowledges: "knowledge",
    researches: "research",
    furnitures: "furniture",
    vocabularies: "vocabulary"
};

const COMMON_BASE_VERBS = [
    "go", "have", "do", "like", "love", "enjoy", "want", "need", "play", "work",
    "study", "live", "make", "take", "know", "think", "eat", "say", "come", "see",
    "get", "feel", "look", "speak", "write", "read", "help", "use", "try", "learn",
    "agree", "depend", "belong", "happen", "occur", "consist", "contain", "mean"
];

const STANDALONE_ADJECTIVES = [
    "happy", "sad", "nervous", "afraid", "excited", "bored", "tired", "important",
    "useful", "helpful", "difficult", "easy", "good", "bad", "busy", "ready", "interested", "famous"
];

function analyzeEnglishTextLocal(rawText, options = {}) {
    const text = String(rawText || "").trim();
    const requiredWord = options.requiredWord ? String(options.requiredWord).trim() : null;
    const issues = [];
    const naturalTips = [];

    if (!text) {
        return { isValid: false, issues: [{ start: 0, end: 0, original: "", errorType: "Trống", suggestion: "", explanationVi: "Vui lòng nhập nội dung tiếng Anh." }], correctedText: "", naturalTips: [] };
    }

    // 1. Required target vocabulary check
    if (requiredWord) {
        const escaped = requiredWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        // Match root or common inflected forms (s, es, ed, ing, ies)
        const stem = requiredWord.length > 4 ? requiredWord.slice(0, -1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : escaped;
        const hasExactOrInflected = new RegExp(`\\b(${escaped}(s|es|ed|ing)?|${stem}(ies|ied|ing|ed))\\b`, "i").test(text);
        if (!hasExactOrInflected) {
            issues.push({
                start: 0,
                end: 0,
                original: text,
                errorType: "Thiếu từ mục tiêu",
                suggestion: `Hãy đưa từ "${requiredWord}" vào câu của bạn.`,
                explanationVi: `Câu chưa chứa từ vựng đang học là "${requiredWord}".`
            });
        }
    }

    // 2. First letter capitalization & ending punctuation
    if (/^[a-z]/.test(text)) {
        issues.push({
            start: 0,
            end: 1,
            original: text[0],
            errorType: "Viết hoa",
            suggestion: text[0].toUpperCase(),
            explanationVi: "Chữ cái đầu tiên của câu phải được viết hoa."
        });
    }
    if (!/[.!?]["')]*$/.test(text)) {
        issues.push({
            start: text.length,
            end: text.length,
            original: "(cuối câu)",
            errorType: "Dấu câu",
            suggestion: text + ".",
            explanationVi: "Cuối câu hoàn chỉnh cần có dấu chấm (.), dấu chấm hỏi (?) hoặc dấu chấm than (!)."
        });
    }

    // 3. Capitalization after comma error — e.g. "Hello teacher, My name's Quan."
    const commaCapRegex = /,\s+([A-Z][a-z']+)\b/g;
    let m;
    const properWhitelist = new Set(["I", "I'm", "I've", "I'd", "I'll", "FPT", "English", "Vietnamese", "Vietnam", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "IELTS"]);
    while ((m = commaCapRegex.exec(text)) !== null) {
        const capWord = m[1];
        if (!properWhitelist.has(capWord)) {
            const wordStart = m.index + m[0].lastIndexOf(capWord);
            issues.push({
                start: wordStart,
                end: wordStart + capWord.length,
                original: capWord,
                errorType: "Viết hoa & Dấu câu",
                suggestion: capWord.toLowerCase(),
                explanationVi: `Sau dấu phẩy (,), từ "${capWord}" không phải danh từ riêng nên không viết hoa chữ cái đầu (viết "${capWord.toLowerCase()}"), hoặc bạn nên tách thành hai câu riêng bằng dấu chấm (.).`
            });
        }
    }

    // Specific naturalness check for "Hello teacher..."
    if (/\b(hello|hi)\s+teacher\b/i.test(text)) {
        naturalTips.push(
            `💡 Diễn đạt tự nhiên hơn: Người bản xứ thường không gọi trực tiếp "Hello teacher" (trừ trẻ nhỏ). Ở bậc đại học, bạn nên viết có dấu phẩy gọi tên: "Hello, Professor! My name is..." hoặc "Hello, Ms./Mr. [Tên], my name is...".`
        );
    }

    // 4. Pattern rules (Grammar & Structure)
    const patternRules = [
        {
            re: /\b(I|we|you|they|he|she)\s+very\s+(like|likes|love|loves|enjoy|enjoys|want|wants|need|needs|appreciate)\b/gi,
            errorType: "Sai cấu trúc trạng từ",
            fixFn: (match, subj, verb) => `${subj} really ${verb}`,
            whyFn: (match, subj, verb) => `"Very" không bổ nghĩa trực tiếp trước động từ "${verb}". Hãy đổi thành "${subj} really ${verb}..." hoặc "${subj} ${verb} ... very much".`
        },
        {
            re: /\b(I\s+am|You\s+are|We\s+are|They\s+are|He\s+is|She\s+is|It\s+is)\s+(study|go|work|play|learn|agree|depend|belong|know|understand|want|need|like|live|make|use)\b/gi,
            errorType: "Thừa động từ to be",
            fixFn: (match, subjBe, verb) => {
                const subj = subjBe.split(/\s+/)[0];
                const addS = /^(he|she|it)$/i.test(subj);
                const inflected = addS ? (verb.toLowerCase() === "go" ? "goes" : verb.toLowerCase() === "study" ? "studies" : verb + "s") : verb;
                return `${subj} ${inflected}`;
            },
            whyFn: (match, subjBe, verb) => `Không ghép trực tiếp động từ to be ("${subjBe.split(/\s+/)[1]}") với động từ nguyên mẫu "${verb}". Bỏ to be nếu diễn tả sự thật/thói quen.`
        },
        {
            re: /\b(I|He|She|We|They|You)\s+(nervous|happy|excited|afraid|bored|tired|busy|ready|interested)\b/gi,
            errorType: "Thiếu động từ to be",
            fixFn: (match, subj, adj) => {
                const sLow = subj.toLowerCase();
                const be = sLow === "i" ? "am" : (sLow === "he" || sLow === "she" ? "is" : "are");
                return `${subj} ${be} ${adj}`;
            },
            whyFn: (match, subj, adj) => `"${adj}" là tính từ (Adjective), không phải động từ, nên cần có động từ to be (am/is/are) đứng giữa chủ ngữ "${subj}" và "${adj}".`
        },
        {
            re: /\b(although|even though|though)\s+([^.!?]+?),\s*but\s+/gi,
            errorType: "Thừa liên từ (Double Conjunction)",
            fixFn: (match, conj, clause) => `${conj} ${clause}, `,
            whyFn: () => `Trong tiếng Anh, đã dùng "Although / Even though" thì TUYỆT ĐỐI không dùng thêm "but" ở mệnh đề sau.`
        },
        {
            re: /\bbecause\s+([^.!?]+?),\s*so\s+/gi,
            errorType: "Thừa liên từ (Double Conjunction)",
            fixFn: (match, clause) => `Because ${clause}, `,
            whyFn: () => `Đã dùng "Because" ở mệnh đề nguyên nhân thì không dùng thêm "so" ở mệnh đề kết quả.`
        },
        {
            re: /\b(can|could|should|must|will|would|may|might)\s+to\s+([a-z]+)\b/gi,
            errorType: "Sai động từ khuyết thiếu",
            fixFn: (match, modal, verb) => `${modal} ${verb}`,
            whyFn: (match, modal, verb) => `Sau động từ khuyết thiếu "${modal}" là động từ nguyên mẫu không "to" ("${modal} ${verb}").`
        },
        {
            re: /\b(can|could|should|must|will|would|may|might)\s+([a-z]+s)\b/gi,
            guardFn: (m) => !/\b(always|sometimes|perhaps|class|bus|focus|process|status|campus|analysis)\b/i.test(m[2]),
            errorType: "Chia sai sau Modal Verb",
            fixFn: (match, modal, verbS) => `${modal} ${verbS.replace(/ies$/i, "y").replace(/(es|s)$/i, "")}`,
            whyFn: (match, modal, verbS) => `Sau động từ khuyết thiếu "${modal}", động từ giữ nguyên mẫu không thêm -s/-es.`
        },
        {
            re: /\ban\s+(university|useful|European|uniform|unique|unit|user)\b/gi,
            errorType: "Sai mạo từ a/an",
            fixFn: (match, noun) => `a ${noun}`,
            whyFn: (match, noun) => `"${noun}" bắt đầu bằng phụ âm phát âm /j/, nên phải dùng "a ${noun}" thay vì "an".`
        },
        {
            re: /\ba\s+(hour|honest|honor|honour)\b/gi,
            errorType: "Sai mạo từ a/an",
            fixFn: (match, noun) => `an ${noun}`,
            whyFn: (match, noun) => `"${noun}" có âm "h" câm, bắt đầu bằng nguyên âm nên phải dùng "an ${noun}".`
        },
        {
            re: /\b(was|were)\s+(happened|occurred)\b/gi,
            errorType: "Sai bị động với nội động từ",
            fixFn: (match, be, v) => v,
            whyFn: (match, be, v) => `"${v}" là nội động từ (tự xảy ra), không bao giờ dùng ở thể bị động "${be} ${v}".`
        }
    ];

    patternRules.forEach(rule => {
        let pm;
        while ((pm = rule.re.exec(text)) !== null) {
            if (rule.guardFn && !rule.guardFn(pm)) continue;
            issues.push({
                start: pm.index,
                end: pm.index + pm[0].length,
                original: pm[0],
                errorType: rule.errorType,
                suggestion: rule.fixFn(...pm),
                explanationVi: rule.whyFn(...pm)
            });
        }
    });

    // 5. Token-level checks: Typos, Uncountable nouns, pronoun 'i', S-V agreement
    const tokens = [];
    const wordRe = /[A-Za-z’']+/g;
    while ((m = wordRe.exec(text)) !== null) {
        tokens.push({ word: m[0], index: m.index });
    }

    tokens.forEach((tok, idx) => {
        const cleanLow = tok.word.toLowerCase().replace("’", "'");
        const nextTok = tokens[idx + 1];
        const prevTok = tokens[idx - 1];

        if (tok.word === "i") {
            issues.push({
                start: tok.index,
                end: tok.index + 1,
                original: "i",
                errorType: "Viết hoa đại từ",
                suggestion: "I",
                explanationVi: "Đại từ nhân xưng ngôi thứ nhất 'I' (tôi) luôn phải viết hoa ở mọi vị trí trong câu."
            });
        }

        if (Object.prototype.hasOwnProperty.call(COMMON_TYPOS_DICT, cleanLow)) {
            const fixed = COMMON_TYPOS_DICT[cleanLow];
            issues.push({
                start: tok.index,
                end: tok.index + tok.word.length,
                original: tok.word,
                errorType: "Sai chính tả",
                suggestion: tok.index === 0 ? fixed.charAt(0).toUpperCase() + fixed.slice(1) : fixed,
                explanationVi: `Từ "${tok.word}" viết sai chính tả hoặc thiếu dấu nháy đơn → sửa thành "${fixed}".`
            });
        }

        if (Object.prototype.hasOwnProperty.call(UNCOUNTABLE_PLURAL_ERRORS, cleanLow)) {
            const singular = UNCOUNTABLE_PLURAL_ERRORS[cleanLow];
            issues.push({
                start: tok.index,
                end: tok.index + tok.word.length,
                original: tok.word,
                errorType: "Danh từ không đếm được",
                suggestion: singular,
                explanationVi: `"${singular}" là danh từ không đếm được trong tiếng Anh, không được thêm đuôi số nhiều (-s/-es).`
            });
        }

        // Duplicate consecutive word (e.g. "the the")
        if (nextTok && cleanLow === nextTok.word.toLowerCase() && cleanLow !== "had" && cleanLow !== "that" && (nextTok.index - (tok.index + tok.word.length) <= 2)) {
            issues.push({
                start: nextTok.index,
                end: nextTok.index + nextTok.word.length,
                original: `${tok.word} ${nextTok.word}`,
                errorType: "Lặp từ thừa",
                suggestion: tok.word,
                explanationVi: `Từ "${tok.word}" bị lặp lại hai lần liên tiếp.`
            });
        }

        // Subject-Verb Agreement for he/she/it/everyone/everybody + base verb (unless preceded by did/does/doesn't/didn't/will/can/to)
        if (nextTok && /^(he|she|it|everyone|everybody|someone|nobody)$/i.test(cleanLow)) {
            const prevLow = prevTok ? prevTok.word.toLowerCase().replace("’", "'") : "";
            const isQuestionAuxBefore = /^(does|did|will|can|could|should|would|may|might)$/i.test(prevLow);
            const vLow = nextTok.word.toLowerCase();
            if (!isQuestionAuxBefore && COMMON_BASE_VERBS.includes(vLow) && (nextTok.index - (tok.index + tok.word.length) <= 2)) {
                const thirdPerson = vLow === "have" ? "has"
                    : vLow === "do" ? "does"
                    : vLow === "go" ? "goes"
                    : vLow === "study" ? "studies"
                    : vLow === "try" ? "tries"
                    : vLow + "s";
                issues.push({
                    start: nextTok.index,
                    end: nextTok.index + nextTok.word.length,
                    original: `${tok.word} ${nextTok.word}`,
                    errorType: "Hòa hợp Chủ ngữ - Động từ",
                    suggestion: `${tok.word} ${thirdPerson}`,
                    explanationVi: `Chủ ngữ ngôi thứ ba số ít "${tok.word}" ở thì Hiện tại đơn đi với động từ chia ngôi thứ ba: "${nextTok.word}" → "${thirdPerson}".`
                });
            }
        }
    });

    // Build inline highlighted HTML & auto-corrected preview
    const spanIssues = issues.filter(it => it.end > it.start).sort((a, b) => a.start - b.start);
    let highlightedHtml = "";
    let corrected = text;
    let cursor = 0;
    const nonOverlapping = [];
    spanIssues.forEach(iss => {
        if (iss.start < cursor) return;
        nonOverlapping.push(iss);
        highlightedHtml += escHtml(text.slice(cursor, iss.start)) + `<u class="err text-rose-300 font-semibold" title="${escHtml(iss.explanationVi)}">${escHtml(text.slice(iss.start, iss.end))}</u>`;
        cursor = iss.end;
    });
    highlightedHtml += escHtml(text.slice(cursor));

    // Apply non-overlapping replacements from right to left for suggested sentence
    [...nonOverlapping].reverse().forEach(iss => {
        if (iss.suggestion) {
            corrected = corrected.slice(0, iss.start) + iss.suggestion + corrected.slice(iss.end);
        }
    });
    if (/^[a-z]/.test(corrected)) corrected = corrected.charAt(0).toUpperCase() + corrected.slice(1);
    if (!/[.!?]["')]*$/.test(corrected)) corrected += ".";

    if (issues.length === 0 && naturalTips.length === 0 && tokens.length < 6) {
        naturalTips.push("💡 Gợi ý mở rộng câu: Bạn có thể thêm cụm chỉ thời gian, lý do (because...) hoặc ví dụ thực tế tại trường để câu văn phong phú và đạt chuẩn B1–B2 hơn.");
    }

    return {
        isValid: issues.length === 0,
        issues,
        highlightedHtml,
        correctedText: corrected,
        wordCount: tokens.length,
        naturalTips
    };
}

/* ==================== HONEST BACKEND AI CLIENT (PHẦN 3.5.D, 9.3, 10) ==================== */
const DEFAULT_CLOUD_AI_BASE = "https://q-english.vercel.app/api/ai";

const AIClient = {
    status: {
        checked: false,
        connected: false,
        provider: null,
        message: "Chưa kiểm tra kết nối Backend AI."
    },
    _resolvedBase: null,

    getEndpointBase() {
        const rawCfg = (typeof appSettings !== "undefined" && appSettings && appSettings.backendApiUrl)
            ? appSettings.backendApiUrl.trim()
            : "";
        if (rawCfg && rawCfg !== "/api/ai") {
            return rawCfg.replace(/\/+$/, "");
        }
        if (this._resolvedBase) return this._resolvedBase;
        const host = window.location.hostname || "";
        // Static hosts (GitHub Pages or local file://) cannot serve POST /api/ai/* -> route to QEnglish Vercel AI Backend
        if (window.location.protocol === "file:" || /github\.io$/i.test(host)) {
            return DEFAULT_CLOUD_AI_BASE;
        }
        return "/api/ai";
    },

    async checkStatus() {
        let base = this.getEndpointBase();

        const probe = async (targetBase) => {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 6000);
            try {
                const res = await fetch(`${targetBase}/status`, { method: "GET", cache: "no-store", signal: ctrl.signal });
                clearTimeout(timer);
                return res;
            } catch (err) {
                clearTimeout(timer);
                throw err;
            }
        };

        try {
            let res = await probe(base);
            // If a static local dev server (e.g., Live Server / http.server) returns 404/405/501, fall back to Vercel AI Backend
            if (!res.ok && base === "/api/ai" && (res.status === 404 || res.status === 405 || res.status === 501)) {
                res = await probe(DEFAULT_CLOUD_AI_BASE);
                if (res.ok) {
                    base = DEFAULT_CLOUD_AI_BASE;
                    this._resolvedBase = DEFAULT_CLOUD_AI_BASE;
                }
            }
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            this.status = {
                checked: true,
                connected: Boolean(data && data.configured),
                provider: data.provider || null,
                message: data.configured
                    ? `Đã kết nối AI Backend (${data.provider || "Server"}${data.model ? " — " + data.model : ""}).`
                    : (data.message || "Backend đang chạy nhưng chưa cấu hình GEMINI_API_KEY hoặc OPENAI_API_KEY trong Environment Variables.")
            };
        } catch (err) {
            this.status = {
                checked: true,
                connected: false,
                provider: null,
                message: "Chưa kết nối tới Backend AI (/api/ai). Các tính năng đang hoạt động ở chế độ Phân tích cục bộ minh bạch."
            };
        }
        this.syncStatusBadges();
        return this.status;
    },

    syncStatusBadges() {
        const dot = document.getElementById("ai-status-icon");
        const txt = document.getElementById("ai-status-text");
        const settingsBanner = document.getElementById("settings-ai-status-box");
        const headerBadge = document.getElementById("header-ai-badge");

        if (dot) {
            dot.className = `w-3 h-3 rounded-full ${this.status.connected ? "bg-emerald-400 shadow-lg shadow-emerald-400/50" : "bg-amber-500"}`;
        }
        if (txt) {
            txt.textContent = this.status.connected
                ? `AI Backend Đã Kết Nối (${this.status.provider})`
                : "AI Backend Chưa Kết Nối — Chế độ Phân tích cục bộ (Local Mode)";
        }
        if (headerBadge) {
            headerBadge.className = `hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border ${this.status.connected ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30" : "bg-slate-900 text-slate-400 border-white/10"}`;
            headerBadge.innerHTML = `<span class="w-2 h-2 rounded-full ${this.status.connected ? "bg-emerald-400" : "bg-amber-400"}"></span>${this.status.connected ? "AI Live" : "Local Mode"}`;
        }
        if (settingsBanner) {
            settingsBanner.innerHTML = `
                <div class="flex items-start gap-3">
                    <span class="text-lg">${this.status.connected ? "🟢" : "🟡"}</span>
                    <div>
                        <p class="text-sm font-bold ${this.status.connected ? "text-emerald-300" : "text-amber-300"}">${escHtml(this.status.message)}</p>
                        <p class="text-xs text-slate-400 mt-1">Bảo mật chuẩn Thiết kế: API Key <strong>TUYỆT ĐỐI KHÔNG</strong> lưu ở frontend hay trình duyệt. API Key chỉ được nạp qua biến môi trường trên máy chủ Backend (<code>.env</code> hoặc Vercel Environment Variables).</p>
                    </div>
                </div>
            `;
        }
    },

    async request(task, payload) {
        if (task !== "extract-url" && (!appSettings || !appSettings.aiConsentAccepted)) {
            return {
                ok: false,
                notConnected: false,
                consentRequired: true,
                error: "Vui lòng bật mục \"Tôi đồng ý gửi văn bản tới Backend AI\" trong Settings trước khi chấm bằng AI."
            };
        }
        let base = this.getEndpointBase();
        const headers = { "Content-Type": "application/json" };
        if (typeof CloudClient !== "undefined" && CloudClient.getAccessToken()) {
            headers["Authorization"] = `Bearer ${CloudClient.getAccessToken()}`;
        }
        const timeoutMs = task.startsWith("pdf-")
            ? 65000
            : ((task === "writing-eval" || task === "translation-eval" || task === "speaking-eval" || task === "roleplay-eval" || task === "roleplay-qa-builder" || task === "roleplay-generate-card") ? 58000 : 38000);
        const startedAt = Date.now();
        const attemptFetch = async (attemptBudgetMs) => {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), Math.max(8000, attemptBudgetMs));
            try {
                let res = await fetch(`${base}/${task}`, {
                    method: "POST",
                    headers,
                    body: JSON.stringify(payload),
                    signal: ctrl.signal
                });
                // If static server (GitHub Pages / Live Server / file host) rejects POST with 404/405/501, retry against Vercel AI Backend
                if (!res.ok && base === "/api/ai" && (res.status === 404 || res.status === 405 || res.status === 501)) {
                    this._resolvedBase = DEFAULT_CLOUD_AI_BASE;
                    base = DEFAULT_CLOUD_AI_BASE;
                    res = await fetch(`${base}/${task}`, {
                        method: "POST",
                        headers,
                        body: JSON.stringify(payload),
                        signal: ctrl.signal
                    });
                }
                const data = await res.json().catch(() => ({}));
                return { res, data };
            } finally {
                clearTimeout(timer);
            }
        };
        try {
            let { res, data } = await attemptFetch(timeoutMs);
            // Auto-retry once on fast transient 502/503/504 spikes from upstream AI provider
            const elapsed = Date.now() - startedAt;
            if ((!res.ok || !data.ok) && (res.status === 502 || res.status === 503 || res.status === 504) && (timeoutMs - elapsed) > 15000) {
                await new Promise(r => setTimeout(r, 900));
                const remaining = timeoutMs - (Date.now() - startedAt);
                if (remaining > 10000) {
                    ({ res, data } = await attemptFetch(remaining));
                }
            }
            if (!res.ok || !data.ok) {
                return {
                    ok: false,
                    notConnected: res.status === 404 || res.status === 503,
                    error: data.error || `Lỗi từ AI Backend (HTTP ${res.status}).`
                };
            }
            return { ok: true, data: data.result, provider: data.provider };
        } catch (err) {
            return {
                ok: false,
                notConnected: true,
                error: err.name === "AbortError"
                    ? `Yêu cầu AI quá thời gian giới hạn (${Math.round(timeoutMs / 1000)}s). Vui lòng thử lại.`
                    : "Không thể kết nối tới AI Backend Server."
            };
        }
    }
};
