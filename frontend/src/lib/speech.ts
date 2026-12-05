let audioCtx: AudioContext | null = null;

/** Short two-tone chime, generated locally (no asset download needed). */
export function playChime() {
  if (typeof window === 'undefined') return;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioCtx ??= new Ctor();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    const now = audioCtx.currentTime;
    [880, 1174].forEach((freq, i) => {
      const osc = audioCtx!.createOscillator();
      const gain = audioCtx!.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.16);
      osc.connect(gain).connect(audioCtx!.destination);
      osc.start(now + i * 0.18);
      osc.stop(now + i * 0.18 + 0.2);
    });
  } catch {
    /* audio is best effort */
  }
}

export function speak(text: string, opts: { times?: number; rate?: number } = {}) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const voices = synth.getVoices();
  const voice = voices.find((v) => v.lang === 'en-IN') ?? voices.find((v) => v.lang.startsWith('en'));
  for (let i = 0; i < (opts.times ?? 1); i += 1) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-IN';
    u.rate = opts.rate ?? 0.92;
    u.pitch = 1;
    if (voice) u.voice = voice;
    synth.speak(u);
  }
}

/** "A-042" → "A 0 4 2" for clearer announcements. */
export function spokenToken(token: string) {
  return token.replace(/-/g, ' ').split('').join(' ');
}
