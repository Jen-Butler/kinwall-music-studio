// The music itself: note names, the staff, scales, levels and songs. Nothing here touches the
// screen or the speaker, so the same code runs in the activity and in the tests (test/logic.test.js).
// Notes are MIDI numbers: 60 is middle C, and each key up the piano adds 1.
;(function (root) {
  var NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
  var DIATONIC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6] // which letter (C=0 … B=6) each of the 12 keys belongs to
  var INSTRUMENTS = ['piano', 'musicbox', 'flute', 'robot']
  var TEMPOS = [80, 110, 140]
  var MAX_LEN = 4

  function name(midi) { return NAMES[((midi % 12) + 12) % 12] }
  function octave(midi) { return Math.floor(midi / 12) - 1 }
  function isBlack(midi) { return name(midi).length > 1 }
  /** The white keys from lo to hi. */
  function whites(lo, hi) { var out = []; for (var m = lo; m <= hi; m++) if (!isBlack(m)) out.push(m); return out }
  function range(lo, hi) { var out = []; for (var m = lo; m <= hi; m++) out.push(m); return out }

  // ---------- The staff ----------
  // A "step" is one line-or-space on the staff, counted from middle C (0). E4, the treble staff's
  // bottom line, is 2; a sharp sits on its letter's step.
  function staffStep(midi) { return (octave(midi) - 4) * 7 + DIATONIC[((midi % 12) + 12) % 12] }
  var STAFF = { treble: { bottom: 2, top: 10 }, bass: { bottom: -10, top: -2 } }
  /** The steps of the short extra lines a note outside the staff needs, nearest the staff first. */
  function ledgers(clef, midi) {
    var s = staffStep(midi), st = STAFF[clef], out = [], k
    for (k = st.bottom - 2; k >= s; k -= 2) out.push(k)
    for (k = st.top + 2; k <= s; k += 2) out.push(k)
    return out
  }

  // ---------- Levels that follow the player ----------
  /** Three right in a row moves up a level; three misses in a row moves down. */
  function track(state, correct, max) {
    var s = { level: state.level, streak: correct ? state.streak + 1 : 0, misses: correct ? 0 : state.misses + 1 }
    if (s.streak >= 3) { s.streak = 0; if (s.level < max) { s.level++; s.moved = 'up' } }
    if (s.misses >= 3) { s.misses = 0; if (s.level > 1) { s.level--; s.moved = 'down' } }
    return s
  }

  // Echo: hear a tune, play it back. Early levels light the keys; later ones are by ear.
  var W = whites(60, 72)
  var ECHO = [
    { notes: [60, 62, 64], len: 2, lights: true, leap: 2 },
    { notes: [60, 62, 64], len: 3, lights: true, leap: 2 },
    { notes: W.slice(0, 5), len: 3, lights: true, leap: 2 },
    { notes: W.slice(0, 5), len: 4, lights: true, leap: 2 },
    { notes: W.slice(0, 5), len: 3, lights: false, leap: 2 },
    { notes: W.slice(0, 5), len: 4, lights: false, leap: 2 },
    { notes: W, len: 4, lights: false, leap: 3 },
    { notes: W, len: 5, lights: false, leap: 3 },
    { notes: W, len: 6, lights: false, leap: 3 },
    { notes: W.concat([66, 70]).sort(function (a, b) { return a - b }), len: 5, lights: false, leap: 4 },
    { notes: range(60, 72), len: 5, lights: false, leap: 4 },
    { notes: range(60, 72), len: 7, lights: false, leap: 4 }
  ]
  function pick(list, rng) { return list[Math.floor(rng() * list.length)] }
  /** A tune for that level: mostly small steps, never the same note three times running. */
  function echoTune(level, rng) {
    var def = ECHO[level - 1], tune = [], i = Math.floor(rng() * def.notes.length)
    for (var k = 0; k < def.len; k++) {
      if (k > 0) {
        var options = []
        for (var j = Math.max(0, i - def.leap); j <= Math.min(def.notes.length - 1, i + def.leap); j++) {
          if (k >= 2 && def.notes[j] === tune[k - 1] && def.notes[j] === tune[k - 2]) continue
          options.push(j)
        }
        i = pick(options, rng)
      }
      tune.push(def.notes[i])
    }
    return tune
  }

  // Reading: a note on the staff, answered on the keys. lo and hi are the keys shown.
  var READ = [
    { clef: 'treble', notes: [60, 62, 64], lo: 60, hi: 67, labels: true },
    { clef: 'treble', notes: whites(60, 67), lo: 60, hi: 72, labels: true },
    { clef: 'treble', notes: whites(60, 72), lo: 60, hi: 72, labels: true },
    { clef: 'treble', notes: whites(60, 72), lo: 60, hi: 72, labels: false },
    { clef: 'treble', notes: whites(60, 79), lo: 60, hi: 79, labels: false },
    { clef: 'treble', notes: whites(60, 81), lo: 60, hi: 81, labels: false },
    { clef: 'bass', notes: whites(53, 60), lo: 48, hi: 60, labels: true },
    { clef: 'bass', notes: whites(48, 60), lo: 48, hi: 60, labels: false },
    { clef: 'bass', notes: whites(43, 60), lo: 43, hi: 60, labels: false },
    { clef: 'both', notes: whites(53, 72), lo: 53, hi: 72, labels: false }
  ]
  /** The next note to read: not the one just shown, and a note she has missed comes up more often. */
  function readNote(level, last, weak, rng) {
    var bag = [], notes = READ[level - 1].notes
    for (var i = 0; i < notes.length; i++) {
      if (notes[i] === last) continue
      var copies = 1 + Math.min(3, (weak && weak[notes[i]]) || 0)
      for (var c = 0; c < copies; c++) bag.push(notes[i])
    }
    return pick(bag, rng)
  }
  /** Which staff a note is shown on. Middle C belongs to both. */
  function clefFor(level, midi, rng) {
    var clef = READ[level - 1].clef
    if (clef !== 'both') return clef
    return midi > 60 ? 'treble' : midi < 60 ? 'bass' : rng() < 0.5 ? 'treble' : 'bass'
  }

  // ---------- Songs ----------
  // A song is { name, tempo, inst, scale, steps, notes }, with notes as [step, midi, length].
  var ROWS = { easy: [60, 62, 64, 67, 69, 72, 74, 76], major: whites(60, 76), all: range(60, 76) }
  /** The rows of the song grid, low to high: the chosen set of notes, plus any the song already uses. */
  function rows(scale, notes) {
    var out = (ROWS[scale] || ROWS.easy).slice()
    for (var i = 0; notes && i < notes.length; i++) if (out.indexOf(notes[i][1]) < 0) out.push(notes[i][1])
    return out.sort(function (a, b) { return a - b })
  }
  var byStep = function (a, b) { return a[0] - b[0] || a[1] - b[1] }
  var whole = function (n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n }
  /** Saved data back into a song we can trust, or null. */
  function cleanSong(o) {
    if (!o || typeof o !== 'object') return null
    var steps = Math.min(64, Math.max(16, Math.ceil((whole(o.steps) ? o.steps : 32) / 16) * 16))
    var notes = []
    for (var i = 0; Array.isArray(o.notes) && i < o.notes.length && notes.length < 400; i++) {
      var n = o.notes[i]
      if (!Array.isArray(n) || !whole(n[0]) || !whole(n[1]) || !whole(n[2])) continue
      if (n[0] < 0 || n[0] >= steps || n[1] < 36 || n[1] > 96 || n[2] < 1) continue
      notes.push([n[0], n[1], Math.min(MAX_LEN, n[2], steps - n[0])])
    }
    return {
      name: (typeof o.name === 'string' ? o.name.trim().slice(0, 30) : '') || 'My song',
      tempo: TEMPOS.indexOf(o.tempo) >= 0 ? o.tempo : 110,
      inst: INSTRUMENTS.indexOf(o.inst) >= 0 ? o.inst : 'piano',
      scale: ROWS[o.scale] ? o.scale : 'easy',
      steps: steps,
      notes: notes.sort(byStep)
    }
  }
  /** The step just after the song's last sound. */
  function songEnd(song) {
    var end = 0
    for (var i = 0; i < song.notes.length; i++) end = Math.max(end, song.notes[i][0] + song.notes[i][2])
    return end
  }
  /** A tap on the grid: takes away the note that's there, or adds one (shortened to fit before the next). */
  function toggleNote(notes, step, midi, len, steps) {
    var out = [], hit = false, room = steps - step, i
    for (i = 0; i < notes.length; i++) {
      var n = notes[i]
      if (n[1] === midi && n[0] <= step && step < n[0] + n[2]) { hit = true; continue }
      if (n[1] === midi && n[0] > step) room = Math.min(room, n[0] - step)
      out.push(n)
    }
    if (!hit) out.push([step, midi, Math.max(1, Math.min(len, MAX_LEN, room))])
    return out.sort(byStep)
  }

  var api = {
    INSTRUMENTS: INSTRUMENTS, TEMPOS: TEMPOS, ECHO: ECHO, READ: READ, STAFF: STAFF,
    name: name, octave: octave, isBlack: isBlack, whites: whites, staffStep: staffStep, ledgers: ledgers,
    track: track, echoTune: echoTune, readNote: readNote, clefFor: clefFor,
    rows: rows, cleanSong: cleanSong, songEnd: songEnd, toggleNote: toggleNote
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.Music = api
})(typeof window !== 'undefined' ? window : this)
