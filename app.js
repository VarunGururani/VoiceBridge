// ===== VoiceBridge – Translate (English → Language) + Text to Speech =====
// Uses Web Speech API when native voice available, Google Translate TTS as fallback

const LANGUAGES = [
  { code: 'en-US', name: 'English',    flag: '🇺🇸', speakers: '~1.5B', bcp: 'en', gtts: 'en' },
  { code: 'zh-CN', name: 'Mandarin',   flag: '🇨🇳', speakers: '~1.1B', bcp: 'zh', gtts: 'zh-CN' },
  { code: 'hi-IN', name: 'Hindi',      flag: '🇮🇳', speakers: '~609M', bcp: 'hi', gtts: 'hi' },
  { code: 'es-ES', name: 'Spanish',    flag: '🇪🇸', speakers: '~559M', bcp: 'es', gtts: 'es' },
  { code: 'fr-FR', name: 'French',     flag: '🇫🇷', speakers: '~310M', bcp: 'fr', gtts: 'fr' },
  { code: 'ar-SA', name: 'Arabic',     flag: '🇸🇦', speakers: '~274M', bcp: 'ar', gtts: 'ar' },
  { code: 'bn-BD', name: 'Bengali',    flag: '🇧🇩', speakers: '~272M', bcp: 'bn', gtts: 'bn' },
  { code: 'pt-BR', name: 'Portuguese', flag: '🇧🇷', speakers: '~263M', bcp: 'pt', gtts: 'pt' },
  { code: 'ru-RU', name: 'Russian',    flag: '🇷🇺', speakers: '~255M', bcp: 'ru', gtts: 'ru' },
  { code: 'ur-PK', name: 'Urdu',       flag: '🇵🇰', speakers: '~231M', bcp: 'ur', gtts: 'ur' },
];

// English sample quick-phrases (always English; translated on speak)
const PHRASES = [
  'Hello, how are you?',
  'Good morning!',
  'Thank you very much.',
  'Where is the nearest hospital?',
  'I need help.',
  'What is your name?',
  'Please speak slowly.',
  'I do not understand.',
  'Can you help me?',
  'Have a nice day!',
];

// ===== STATE =====
let selectedLang      = LANGUAGES[0];
let availableVoices   = [];
let utterance         = null;
let isSpeaking        = false;
let isPaused          = false;
let stopRequested     = false;
let currentAudio      = null;
let audioQueue        = [];
let lastTranslatedText = '';
let useGoogleTTS      = false; // true when no native voice found

// ===== DOM =====
const $ = id => document.getElementById(id);
const langGrid           = $('languageGrid');
const textInput          = $('textInput');
const charCount          = $('charCount');
const wordCount          = $('wordCount');
const voiceSelect        = $('voiceSelect');
const rateSlider         = $('rateSlider');
const pitchSlider        = $('pitchSlider');
const volumeSlider       = $('volumeSlider');
const rateVal            = $('rateVal');
const pitchVal           = $('pitchVal');
const volumeVal          = $('volumeVal');
const speakBtn           = $('speakBtn');
const pauseBtn           = $('pauseBtn');
const resumeBtn          = $('resumeBtn');
const stopBtn            = $('stopBtn');
const statusBar          = $('statusBar');
const statusText         = $('statusText');
const visualizer         = $('visualizer');
const phrasesGrid        = $('phrasesGrid');
const clearBtn           = $('clearBtn');
const copyBtn            = $('copyBtn');
const pasteBtn           = $('pasteBtn');
const translationSection = $('translationSection');
const translationText    = $('translationText');
const translationLabel   = $('translationLabel');
const copyTranslationBtn = $('copyTranslationBtn');

// ===== INIT =====
function init() {
  buildLanguageGrid();
  buildPhrases();
  loadVoices();
  setupSliders();
  setupTextarea();
  setupButtons();
  if (speechSynthesis.onvoiceschanged !== undefined) {
    speechSynthesis.onvoiceschanged = loadVoices;
  }
}

// ===== LANGUAGE GRID =====
function buildLanguageGrid() {
  langGrid.innerHTML = '';
  LANGUAGES.forEach(lang => {
    const card = document.createElement('div');
    card.className = 'lang-card' + (lang.code === selectedLang.code ? ' active' : '');
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', lang.code === selectedLang.code ? 'true' : 'false');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', `${lang.name} – speakers: ${lang.speakers}`);
    card.dataset.code = lang.code;
    card.innerHTML = `
      <span class="lang-flag">${lang.flag}</span>
      <span class="lang-name">${lang.name}</span>
      <span class="lang-speakers">${lang.speakers}</span>
    `;
    card.addEventListener('click', () => selectLanguage(lang));
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') selectLanguage(lang); });
    langGrid.appendChild(card);
  });
}

function selectLanguage(lang) {
  selectedLang = lang;
  document.querySelectorAll('.lang-card').forEach(c => {
    const active = c.dataset.code === lang.code;
    c.classList.toggle('active', active);
    c.setAttribute('aria-checked', active ? 'true' : 'false');
  });
  populateVoices();
  hideTranslation();
  lastTranslatedText = '';
  const hasVoice = hasNativeVoice(lang);
  const ttsNote  = hasVoice ? 'native voice' : 'Google TTS audio';
  if (lang.code === 'en-US') {
    setStatus(`🇺🇸 English selected – text will be spoken directly. (${ttsNote})`, 'ready');
  } else {
    setStatus(`${lang.flag} ${lang.name} selected – type English & click Speak to translate. (${ttsNote})`, 'ready');
  }
}

// ===== VOICES =====
function loadVoices() {
  availableVoices = speechSynthesis.getVoices();
  populateVoices();
}

function hasNativeVoice(lang) {
  return availableVoices.some(
    v => v.lang.startsWith(lang.bcp) || v.lang.startsWith(lang.code.split('-')[0])
  );
}

function populateVoices() {
  const voices   = availableVoices.filter(v => v.lang.startsWith(selectedLang.bcp));
  const fallback = availableVoices.filter(v => v.lang.startsWith(selectedLang.code.split('-')[0]));
  const allVoices = voices.length ? voices : fallback;

  voiceSelect.innerHTML = '';
  if (allVoices.length === 0) {
    const opt = document.createElement('option');
    opt.textContent = '🌐 Google TTS (auto fallback)';
    voiceSelect.appendChild(opt);
    useGoogleTTS = true;
    return;
  }
  useGoogleTTS = false;
  const matchLabel = voices.length ? '' : ' (fallback)';
  allVoices.forEach(v => {
    const opt = document.createElement('option');
    opt.textContent = `${v.name}${matchLabel}`;
    opt.dataset.idx = availableVoices.indexOf(v);
    voiceSelect.appendChild(opt);
  });
}

function getSelectedVoice() {
  const opt = voiceSelect.selectedOptions[0];
  if (!opt || opt.dataset.idx === undefined) return null;
  const idx = parseInt(opt.dataset.idx);
  return isNaN(idx) ? null : availableVoices[idx];
}

// ===== PHRASES =====
function buildPhrases() {
  phrasesGrid.innerHTML = '';
  PHRASES.forEach(phrase => {
    const chip = document.createElement('button');
    chip.className = 'phrase-chip';
    chip.textContent = phrase;
    chip.setAttribute('aria-label', `Use phrase: ${phrase}`);
    chip.addEventListener('click', () => {
      textInput.value = phrase;
      updateCounts();
      hideTranslation();
      lastTranslatedText = '';
      textInput.focus();
    });
    phrasesGrid.appendChild(chip);
  });
}

// ===== SLIDERS =====
function setupSliders() {
  rateSlider.addEventListener('input', () => { rateVal.textContent = parseFloat(rateSlider.value).toFixed(1) + 'x'; });
  pitchSlider.addEventListener('input', () => { pitchVal.textContent = parseFloat(pitchSlider.value).toFixed(1); });
  volumeSlider.addEventListener('input', () => { volumeVal.textContent = Math.round(parseFloat(volumeSlider.value) * 100) + '%'; });
}

// ===== TEXTAREA =====
function setupTextarea() {
  textInput.addEventListener('input', () => { updateCounts(); hideTranslation(); lastTranslatedText = ''; });

  clearBtn.addEventListener('click', () => {
    textInput.value = ''; updateCounts(); hideTranslation(); lastTranslatedText = '';
    showToast('Text cleared');
  });
  copyBtn.addEventListener('click', async () => {
    if (!textInput.value.trim()) { showToast('Nothing to copy'); return; }
    try { await navigator.clipboard.writeText(textInput.value); showToast('Copied! 📋'); }
    catch { showToast('Copy failed'); }
  });
  pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      textInput.value = text; updateCounts(); hideTranslation();
      showToast('Pasted! ⊕');
    } catch { showToast('Paste failed – check clipboard permissions'); }
  });
  copyTranslationBtn.addEventListener('click', async () => {
    if (!lastTranslatedText) return;
    try { await navigator.clipboard.writeText(lastTranslatedText); showToast('Translation copied! 📋'); }
    catch { showToast('Copy failed'); }
  });
}

function updateCounts() {
  const text = textInput.value;
  charCount.textContent = `${text.length} / 5000 characters`;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  wordCount.textContent = `${words} word${words !== 1 ? 's' : ''}`;
}

// ===== TRANSLATION (MyMemory API) =====
async function translateText(text, targetLangCode) {
  if (targetLangCode === 'en') return text;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|${targetLangCode}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (data.responseStatus !== 200) throw new Error(data.responseDetails || 'Translation failed');
  return data.responseData.translatedText;
}

function showTranslation(text, lang) {
  lastTranslatedText = text;
  translationLabel.textContent = `${lang.flag} ${lang.name} Translation`;
  translationText.textContent = text;
  translationSection.style.display = 'block';
  translationText.dir = ['ar', 'ur'].includes(lang.gtts) ? 'rtl' : 'ltr';
}

function hideTranslation() {
  translationSection.style.display = 'none';
  translationText.textContent = '';
  translationLabel.textContent = '🌐 Translation';
}

// ===== TEXT CHUNKING FOR GOOGLE TTS (max ~150 chars per request) =====
function chunkText(text, maxLen = 150) {
  if (text.length <= maxLen) return [text];
  const words = text.split(' ');
  const chunks = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxLen) {
      if (current) chunks.push(current.trim());
      current = word;
    } else {
      current = current ? current + ' ' + word : word;
    }
  }
  if (current) chunks.push(current.trim());
  return chunks.length ? chunks : [text.substring(0, maxLen)];
}

// ===== GOOGLE TRANSLATE TTS FALLBACK =====
function makeGoogleTTSUrl(text, gttsLang) {
  return `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=${gttsLang}&client=tw-ob`;
}

function playAudioChunk(url) {
  return new Promise((resolve, reject) => {
    if (stopRequested) { resolve(); return; }
    const audio = new Audio(url);
    audio.volume = parseFloat(volumeSlider.value);
    currentAudio = audio;
    audio.onended = () => { currentAudio = null; resolve(); };
    audio.onerror = () => { currentAudio = null; reject(new Error('Audio playback failed')); };
    audio.play().catch(e => { currentAudio = null; reject(e); });
  });
}

async function speakWithGoogleTTS(text, lang) {
  const chunks = chunkText(text, 150);
  setStatus(`🔊 Speaking in ${lang.name}…`, 'speaking');
  startVisualizer();
  isSpeaking = true; isPaused = false;
  updateButtonStates();

  try {
    for (const chunk of chunks) {
      if (stopRequested) break;
      const url = makeGoogleTTSUrl(chunk, lang.gtts);
      await playAudioChunk(url);
      // Small gap between chunks
      if (!stopRequested) await new Promise(r => setTimeout(r, 120));
    }
    if (!stopRequested) {
      setStatus(`✅ Done! Spoken in ${lang.name}.`, 'ready');
    }
  } catch (err) {
    if (!stopRequested) {
      setStatus(`❌ Audio error: ${err.message}`, 'error');
      showToast('Playback failed. Make sure you\'re online and try again.');
    }
  } finally {
    isSpeaking = false; isPaused = false;
    updateButtonStates();
    stopVisualizer();
  }
}

// ===== WEB SPEECH API (when native voice available) =====
function speakWithWebSpeech(text, lang) {
  utterance = new SpeechSynthesisUtterance(text);
  utterance.lang   = lang.code;
  utterance.rate   = parseFloat(rateSlider.value);
  utterance.pitch  = parseFloat(pitchSlider.value);
  utterance.volume = parseFloat(volumeSlider.value);

  const voice = getSelectedVoice();
  if (voice) utterance.voice = voice;

  utterance.onstart = () => {
    isSpeaking = true; isPaused = false;
    updateButtonStates();
    setStatus(`🔊 Speaking in ${lang.name}…`, 'speaking');
    startVisualizer();
  };
  utterance.onpause = () => {
    isPaused = true;
    setStatus('⏸ Paused', 'paused');
    stopVisualizer(); updateButtonStates();
  };
  utterance.onresume = () => {
    isPaused = false;
    setStatus(`🔊 Resumed…`, 'speaking');
    startVisualizer(); updateButtonStates();
  };
  utterance.onend = () => {
    isSpeaking = false; isPaused = false;
    updateButtonStates();
    setStatus(`✅ Done! Spoken in ${lang.name}.`, 'ready');
    stopVisualizer();
  };
  utterance.onerror = e => {
    isSpeaking = false; isPaused = false;
    if (e.error !== 'canceled') {
      setStatus(`❌ Error: ${e.error}`, 'error');
    }
    stopVisualizer(); updateButtonStates();
  };

  speechSynthesis.speak(utterance);
}

// ===== MAIN SPEAK ENTRY POINT =====
async function speak() {
  if (!('speechSynthesis' in window)) {
    setStatus('❌ Speech Synthesis not supported – try Chrome or Edge', 'error');
    return;
  }
  const englishText = textInput.value.trim();
  if (!englishText) {
    showToast('Please type some English text first!');
    textInput.focus();
    return;
  }

  // Stop any current playback
  stopCurrentPlayback();
  stopRequested = false;
  speakBtn.disabled = true;

  let textToSpeak = englishText;

  // --- Translate if not English ---
  if (selectedLang.gtts !== 'en') {
    setStatus(`🔄 Translating to ${selectedLang.name}…`, 'translating');
    try {
      textToSpeak = await translateText(englishText, selectedLang.gtts);
      showTranslation(textToSpeak, selectedLang);
    } catch (err) {
      setStatus(`❌ Translation failed: ${err.message}`, 'error');
      showToast('Translation failed. Check your internet connection.');
      speakBtn.disabled = false;
      return;
    }
  } else {
    hideTranslation();
  }

  // --- Decide TTS engine ---
  const nativeVoiceAvailable = hasNativeVoice(selectedLang);

  if (nativeVoiceAvailable) {
    // Use browser's built-in Web Speech API
    speakBtn.disabled = false; // Web Speech API manages state via events
    speakWithWebSpeech(textToSpeak, selectedLang);
  } else {
    // Use Google Translate TTS audio (for Arabic, Bengali, Urdu, Mandarin, Russian, etc.)
    await speakWithGoogleTTS(textToSpeak, selectedLang);
    speakBtn.disabled = false;
  }
}

// ===== PLAYBACK CONTROLS =====
function setupButtons() {
  speakBtn.addEventListener('click', speak);
  pauseBtn.addEventListener('click', () => {
    if (useGoogleTTS || !hasNativeVoice(selectedLang)) {
      // Pause Google TTS audio
      if (currentAudio && !isPaused) {
        currentAudio.pause();
        isPaused = true;
        setStatus('⏸ Paused', 'paused');
        stopVisualizer(); updateButtonStates();
      }
    } else {
      if (isSpeaking && !isPaused) speechSynthesis.pause();
    }
  });
  resumeBtn.addEventListener('click', () => {
    if (useGoogleTTS || !hasNativeVoice(selectedLang)) {
      if (currentAudio && isPaused) {
        currentAudio.play();
        isPaused = false;
        setStatus(`🔊 Resumed…`, 'speaking');
        startVisualizer(); updateButtonStates();
      }
    } else {
      if (isPaused) speechSynthesis.resume();
    }
  });
  stopBtn.addEventListener('click', stopSpeech);
}

function stopCurrentPlayback() {
  speechSynthesis.cancel();
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  isSpeaking = false; isPaused = false;
}

function stopSpeech() {
  stopRequested = true;
  stopCurrentPlayback();
  updateButtonStates();
  setStatus('⏹ Stopped.', 'ready');
  stopVisualizer();
  speakBtn.disabled = false;
}

function updateButtonStates() {
  speakBtn.disabled  = isSpeaking && !isPaused;
  pauseBtn.disabled  = !isSpeaking || isPaused;
  resumeBtn.disabled = !isPaused;
  stopBtn.disabled   = !isSpeaking && !isPaused;
}

// ===== STATUS =====
function setStatus(msg, state = 'ready') {
  statusText.textContent = msg;
  statusBar.className = 'status-bar ' + state;
}

// ===== VISUALIZER =====
function startVisualizer() { visualizer.classList.add('active'); }
function stopVisualizer()  { visualizer.classList.remove('active'); }

// ===== TOAST =====
let toastTimeout;
function showToast(msg) {
  let toast = document.querySelector('.toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  clearTimeout(toastTimeout);
  toast.classList.add('show');
  toastTimeout = setTimeout(() => toast.classList.remove('show'), 2800);
}

// ===== START =====
window.addEventListener('DOMContentLoaded', init);
