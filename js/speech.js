// Reads card text aloud: the TextToSpeech plugin in the APK (Android's WebView has no speech of its own), the browser's voice elsewhere.
(function (root) {
  const LANG = 'es-CL';

  const plugin = () => {
    const cap = root.Capacitor;
    return cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.TextToSpeech;
  };
  const isAvailable = () => !!plugin() || 'speechSynthesis' in root;

  // shortcut: a formula is read as «fórmula» instead of spoken math; upgrade if cards with LaTeX need to be heard in full.
  const spoken = text => String(text).replace(/\$\$[\s\S]+?\$\$|\$[^$]+\$/g, ' fórmula ').replace(/[*_#>`]/g, ' ').replace(/\s+/g, ' ').trim();

  /** Stops what is being read and reads the text. */
  async function say(text) {
    const words = spoken(text);
    if (!words) return;
    const tts = plugin();
    if (tts) {
      await tts.stop();
      await tts.speak({ text: words, lang: LANG, rate: 1.0 });
      return;
    }
    root.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(words);
    utterance.lang = LANG;
    root.speechSynthesis.speak(utterance);
  }

  async function stop() {
    const tts = plugin();
    if (tts) await tts.stop();
    else if ('speechSynthesis' in root) root.speechSynthesis.cancel();
  }

  /** A «🔊» button that reads getText(); null where the device cannot speak. */
  function button(getText, label = 'Escuchar') {
    if (!isAvailable()) return null;
    return Ui.h('button', { class: 'btn small ghost speak', type: 'button', 'aria-label': label, title: label, onclick: e => {
      e.stopPropagation();
      say(getText()).catch(err => Ui.toast(`No pude leer en voz alta: ${err.message}`, 'error'));
    } }, '🔊 ', label);
  }

  root.Speech = { say, stop, button, spoken };
})(window);
