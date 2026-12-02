// The sound: every note is made here with the browser's Web Audio (plugins can't load sound
// files from the internet, and don't need to). Browsers only allow sound after a tap, so
// Sound.unlock() is called on the first touch.
;(function (root) {
  var ctx = null, out = null
  var held = {} // notes being held down: id -> voice
  var live = [] // every voice still sounding, oldest first
  var MAX_VOICES = 12 // more at once than this overloads a small computer, and then all sound stops
  var sleepy = 0, seen = null

  // The browser can put the sound to sleep (a call, another app, an overloaded device) or its
  // clock can stop. A tap normally wakes it; if it won't wake, we throw it away and start a fresh one.
  function broken() {
    if (ctx.state === 'closed' || sleepy >= 6) return true
    if (ctx.state !== 'running') { seen = null; return false }
    var wall = Date.now()
    if (seen && wall - seen.wall > 1500) {
      if (ctx.currentTime - seen.audio < 0.05) return true // "running", but time isn't moving
      seen = null
    }
    if (!seen) seen = { wall: wall, audio: ctx.currentTime }
    return false
  }
  function scrap() {
    try { if (ctx.state !== 'closed') { var gone = ctx.close(); if (gone && gone.catch) gone.catch(function () { /* already gone */ }) } } catch (e) { /* already gone */ }
    ctx = null; out = null; held = {}; live = []; strings = null; hammer = null; sleepy = 0; seen = null
  }

  function ensure() {
    if (ctx && broken()) scrap()
    if (!ctx) {
      var AC = root.AudioContext || root.webkitAudioContext
      if (!AC) return null
      try {
        ctx = new AC()
        var squash = ctx.createDynamicsCompressor() // keeps chords from getting harsh
        out = ctx.createGain()
        out.gain.value = 0.42
        out.connect(squash)
        squash.connect(ctx.destination)
        room(squash)
        waves()
      } catch (e) { ctx = null; return null }
    }
    if (ctx.state === 'running') sleepy = 0
    else if (ctx.resume) { // asleep (iPads call it "interrupted"): every tap tries to wake it
      sleepy++
      try { var woke = ctx.resume(); if (woke && woke.catch) woke.catch(function () { /* stays quiet */ }) } catch (e) { /* stays quiet */ }
    }
    return ctx
  }

  /** Makes room for one more voice: forgets the ones that have ended, and hushes the oldest if it's crowded. */
  function makeRoom(t) {
    var now = ctx.currentTime, still = []
    for (var i = 0; i < live.length; i++) if (live[i].endsAt > now) still.push(live[i])
    live = still
    while (live.length >= MAX_VOICES) live.shift().cut(Math.max(now, t))
  }
  var freq = function (midi) { return 440 * Math.pow(2, (midi - 69) / 12) }

  /** A touch of room echo, so notes ring like they're in a room and not inside a speaker. */
  function room(to) {
    try {
      var len = Math.floor(ctx.sampleRate * 0.9), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0), last = 0
      for (var i = 0; i < len; i++) { // soft noise that dies away: the sound of a small room
        last = last * 0.6 + (Math.random() * 2 - 1) * 0.4
        d[i] = last * Math.pow(1 - i / len, 2.6)
      }
      var echo = ctx.createConvolver(), wet = ctx.createGain()
      echo.buffer = buf
      wet.gain.value = 0.2
      out.connect(echo); echo.connect(wet); wet.connect(to)
    } catch (e) { /* no echo on this browser: the notes still play */ }
  }

  // The piano's tone: one wave that already holds a string's overtones (each a little quieter
  // than the last). High notes get fewer, or they'd sound sharp-edged.
  var strings = null, hammer = null
  function waves() {
    var make = function (parts) {
      var real = new Float32Array(parts.length + 1), imag = new Float32Array(parts.length + 1)
      for (var i = 0; i < parts.length; i++) imag[i + 1] = parts[i]
      return ctx.createPeriodicWave(real, imag)
    }
    try {
      strings = {
        low: make([1, 0.62, 0.38, 0.27, 0.17, 0.12, 0.08, 0.055, 0.04, 0.03]),
        mid: make([1, 0.5, 0.26, 0.15, 0.085, 0.05, 0.03]),
        high: make([1, 0.34, 0.12, 0.045])
      }
      // The soft knock of the hammer on the string: a blink of noise.
      var len = Math.floor(ctx.sampleRate * 0.04)
      hammer = ctx.createBuffer(1, len, ctx.sampleRate)
      var d = hammer.getChannelData(0)
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
    } catch (e) { strings = null }
  }

  /** A piano note: two strings a hair apart, bright when struck and mellowing as it rings. */
  function pianoVoice(midi, t, loud) {
    var f = freq(midi)
    var amp = ctx.createGain(), damper = ctx.createGain(), tone = ctx.createBiquadFilter(), oscs = []
    var peak = (loud || 1) * 0.5 * Math.min(1, 0.6 + 330 / (f + 330))
    var ring = Math.max(1.3, Math.min(5, 5 - (midi - 36) * 0.06)) // low notes ring longer
    amp.gain.setValueAtTime(0.0001, t)
    amp.gain.exponentialRampToValueAtTime(peak, t + 0.005)
    amp.gain.exponentialRampToValueAtTime(peak * 0.42, t + 0.22) // the quick first fade after the strike
    amp.gain.exponentialRampToValueAtTime(0.0006, t + ring)
    tone.type = 'lowpass'
    tone.Q.value = 0.6
    tone.frequency.setValueAtTime(Math.min(f * 9, 9000), t)
    tone.frequency.exponentialRampToValueAtTime(Math.max(f * 2.4, 700), t + 0.9)
    tone.connect(amp); amp.connect(damper); damper.connect(out)
    var wave = midi < 55 ? strings.low : midi < 77 ? strings.mid : strings.high
    for (var i = 0; i < 2; i++) {
      var o = ctx.createOscillator()
      o.setPeriodicWave(wave)
      o.frequency.setValueAtTime(f, t)
      o.detune.setValueAtTime(i ? 3.2 : -2.4, t) // two strings, not quite in tune: that's the warmth
      o.connect(tone); o.start(t); oscs.push(o)
      try { o.stop(t + ring + 0.1) } catch (e) { /* stops when let go */ } // a string held down still falls silent
    }
    oscs[0].onended = function () { try { damper.disconnect() } catch (e) { /* already free */ } }
    var knock = ctx.createBufferSource(), band = ctx.createBiquadFilter(), kg = ctx.createGain()
    knock.buffer = hammer
    band.type = 'bandpass'; band.frequency.value = Math.min(f * 3.5, 4200); band.Q.value = 0.8
    kg.gain.value = peak * 0.5
    knock.connect(band); band.connect(kg); kg.connect(amp); knock.start(t)
    var stopped = false
    var self = {
      endsAt: t + ring + 0.1,
      stop: function (when) {
        if (stopped) return
        stopped = true
        var at = Math.max(when || ctx.currentTime, t + 0.03)
        // Letting go lowers the damper; the string's own fade carries on underneath.
        try { damper.gain.setValueAtTime(1, at); damper.gain.setTargetAtTime(0.0001, at, 0.07) } catch (e) { /* older browsers */ }
        for (var k = 0; k < oscs.length; k++) { try { oscs[k].stop(at + 0.5) } catch (e) { /* already stopped */ } }
        self.endsAt = Math.min(self.endsAt, at + 0.5)
      },
      /** Hushes the note almost at once, to make room for a new one. */
      cut: function (at) {
        stopped = true
        try { damper.gain.setTargetAtTime(0.0001, at, 0.012) } catch (e) { /* older browsers */ }
        for (var k = 0; k < oscs.length; k++) { try { oscs[k].stop(at + 0.08) } catch (e) { /* already stopped */ } }
        self.endsAt = Math.min(self.endsAt, at + 0.08)
      }
    }
    return self
  }

  // Each instrument: the waves that make its tone ([type, pitch multiple, loudness]), how fast it
  // starts, how it fades while held (0 = keeps sounding), and how fast it stops when let go.
  var VOICES = {
    piano: { waves: [['triangle', 1, 0.6], ['sine', 2, 0.2], ['sine', 3, 0.06]], attack: 0.006, fade: 1.9, release: 0.18 },
    musicbox: { waves: [['sine', 1, 0.55], ['sine', 4, 0.16], ['sine', 6.3, 0.05]], attack: 0.003, fade: 1.1, release: 0.3 },
    flute: { waves: [['sine', 1, 0.5], ['triangle', 2, 0.07]], attack: 0.07, fade: 0, release: 0.16, wobble: true },
    robot: { waves: [['square', 1, 0.16], ['square', 0.5, 0.08]], attack: 0.01, fade: 0, release: 0.08 }
  }

  /** Starts a note at time t. Returns { stop(when) }. */
  function voice(midi, inst, t, loud) {
    if ((inst === 'piano' || !VOICES[inst]) && strings) return pianoVoice(midi, t, loud)
    var v = VOICES[inst] || VOICES.piano, f = freq(midi)
    var amp = ctx.createGain(), damper = ctx.createGain(), oscs = []
    var peak = (loud || 1) * Math.min(1, 0.55 + 400 / (f + 400)) // high notes a little softer
    amp.gain.setValueAtTime(0.0001, t)
    amp.gain.exponentialRampToValueAtTime(peak, t + v.attack)
    if (v.fade) amp.gain.exponentialRampToValueAtTime(0.0008, t + v.attack + v.fade * Math.min(1.6, 300 / f + 0.5))
    amp.connect(damper); damper.connect(out)
    for (var i = 0; i < v.waves.length; i++) {
      var o = ctx.createOscillator(), g = ctx.createGain()
      o.type = v.waves[i][0]
      o.frequency.setValueAtTime(f * v.waves[i][1], t)
      g.gain.value = v.waves[i][2]
      if (v.wobble && i === 0) { // a flute's gentle vibrato
        var lfo = ctx.createOscillator(), depth = ctx.createGain()
        lfo.frequency.value = 5; depth.gain.value = f * 0.006
        lfo.connect(depth); depth.connect(o.frequency); lfo.start(t + 0.15); oscs.push(lfo)
      }
      o.connect(g); g.connect(amp); o.start(t); oscs.push(o)
    }
    // A note that fades by itself ends by itself; one that holds its sound lasts until it's let go.
    var natural = v.fade ? t + v.attack + v.fade * 1.6 + 0.2 : Infinity
    if (v.fade) for (var n = 0; n < oscs.length; n++) { try { oscs[n].stop(natural) } catch (e) { /* stops when let go */ } }
    oscs[oscs.length - 1].onended = function () { try { damper.disconnect() } catch (e) { /* already free */ } }
    var stopped = false
    var self = {
      endsAt: natural,
      stop: function (when) {
        if (stopped) return
        stopped = true
        var at = Math.max(when || ctx.currentTime, t + v.attack)
        try {
          damper.gain.setValueAtTime(1, at)
          damper.gain.setTargetAtTime(0.0001, at, v.release / 4)
        } catch (e) { /* older browsers */ }
        for (var k = 0; k < oscs.length; k++) { try { oscs[k].stop(at + v.release + 0.1) } catch (e) { /* already stopped */ } }
        self.endsAt = Math.min(self.endsAt, at + v.release + 0.1)
      },
      /** Hushes the note almost at once, to make room for a new one. */
      cut: function (at) {
        stopped = true
        try { damper.gain.setTargetAtTime(0.0001, at, 0.012) } catch (e) { /* older browsers */ }
        for (var k = 0; k < oscs.length; k++) { try { oscs[k].stop(at + 0.08) } catch (e) { /* already stopped */ } }
        self.endsAt = Math.min(self.endsAt, at + 0.08)
      }
    }
    return self
  }

  /** A new voice, counted, with room made for it first. */
  function sing(midi, inst, t, loud) {
    makeRoom(t)
    var v = voice(midi, inst, t, loud)
    live.push(v)
    return v
  }

  var Sound = {
    /** Call from a tap, so the browser lets sound start. */
    unlock: function () { return !!ensure() },
    /** Whether this device can make sound at all. */
    works: function () { return !!(root.AudioContext || root.webkitAudioContext) },
    now: function () { return ensure() ? ctx.currentTime : 0 },
    /** How many voices are sounding (for the tests). */
    voices: function () { if (!ctx) return 0; var n = 0; for (var i = 0; i < live.length; i++) if (live[i].endsAt > ctx.currentTime) n++; return n },
    /** A key going down: the note sounds until up() with the same id. */
    down: function (id, midi, inst) {
      if (!ensure()) return
      if (held[id]) held[id].stop()
      held[id] = sing(midi, inst, ctx.currentTime)
    },
    up: function (id) { if (held[id]) { held[id].stop(); delete held[id] } },
    allUp: function () { for (var id in held) Sound.up(id) },
    /** A note of a set length (in seconds), starting `when` (a Sound.now() time; now if left out). */
    note: function (midi, seconds, inst, when, loud) {
      if (!ensure()) return
      var t = Math.max(when || 0, ctx.currentTime)
      sing(midi, inst, t, loud).stop(t + seconds)
    },
    /** The little sounds for right and try-again. */
    yes: function () { Sound.note(84, 0.12, 'musicbox', 0, 0.6); Sound.note(88, 0.25, 'musicbox', Sound.now() + 0.11, 0.6) },
    oops: function () { Sound.note(52, 0.22, 'flute', 0, 0.5) }
  }
  root.Sound = Sound
})(window)
