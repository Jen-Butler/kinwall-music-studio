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

  // ---------- Code a Song ----------
  // A program is { name, tempo, inst, main: [blocks], parts: { A: [blocks], B: [blocks] } }.
  // Blocks: { t: 'note', n: midi, len } · { t: 'rest', len } · { t: 'repeat', times, body: [blocks] }
  // · { t: 'part', name } (play a part) · { t: 'shift', by } (everything after it is that many
  // white keys higher or lower: the program's one variable).
  var PART_NAMES = ['A', 'B']
  var CODE_NOTES = whites(60, 72) // the notes the block palette offers
  var CODE_LIMITS = { blocks: 60, depth: 3, steps: 256, times: 8, shift: 7 }
  var LADDER = whites(36, 96)
  /** A white key moved up or down the white keys; other keys move two keys per step. Stays on the piano. */
  function shifted(midi, by) {
    if (!by) return midi
    var i = LADDER.indexOf(midi)
    if (i < 0) return Math.max(36, Math.min(96, midi + by * 2))
    return LADDER[Math.max(0, Math.min(LADDER.length - 1, i + by))]
  }
  /** Runs a program. notes is the tune ([step, midi, length], like a song's); marks says which blocks
   * are playing from each step on ([step, [the repeats and parts around it…, the block]]); cut is
   * true when the song was too long and stops early. */
  function compile(prog) {
    var notes = [], marks = [], step = 0, shift = 0, cut = false
    function run(list, chain, depth) {
      for (var i = 0; i < list.length && !cut; i++) {
        var b = list[i], here = chain.concat([b])
        if (b.t === 'note' || b.t === 'rest') {
          if (step + b.len > CODE_LIMITS.steps) { cut = true; return }
          marks.push([step, here])
          if (b.t === 'note') notes.push([step, shifted(b.n, shift), b.len])
          step += b.len
        } else if (b.t === 'repeat') {
          for (var k = 0; k < b.times && !cut; k++) run(b.body, here, depth + 1)
        } else if (b.t === 'part') {
          if (depth < 8 && prog.parts && prog.parts[b.name]) run(prog.parts[b.name], here, depth + 1)
        } else if (b.t === 'shift') {
          shift = Math.max(-14, Math.min(14, shift + b.by))
        }
      }
    }
    run(prog.main || [], [], 0)
    return { notes: notes, marks: marks, steps: step, cut: cut }
  }
  /** How many blocks a program uses, in the song and in its parts. */
  function blockCount(prog) {
    var count = function (list) { var n = 0; for (var i = 0; i < list.length; i++) n += 1 + (list[i].t === 'repeat' ? count(list[i].body) : 0); return n }
    var n = count(prog.main || [])
    for (var i = 0; i < PART_NAMES.length; i++) n += count((prog.parts && prog.parts[PART_NAMES[i]]) || [])
    return n
  }
  function sameTune(a, b) {
    if (a.length !== b.length) return false
    for (var i = 0; i < a.length; i++) if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1] || a[i][2] !== b[i][2]) return false
    return true
  }
  /** A note the way the written code names it: C, or C5 away from the middle octave. */
  function codeNote(midi) { return name(midi) + (octave(midi) === 4 ? '' : octave(midi)) }
  /** The program as real JavaScript, a line at a time: { text, indent, block } (block is the block
   * that line came from, for lighting it up while the song plays). */
  function toCode(prog) {
    var lines = [], LOOP = ['i', 'j', 'k', 'n']
    var usesShift = false
    var look = function (list) { for (var i = 0; i < list.length; i++) { if (list[i].t === 'shift') usesShift = true; if (list[i].t === 'repeat') look(list[i].body) } }
    look(prog.main || [])
    for (var p = 0; p < PART_NAMES.length; p++) look((prog.parts && prog.parts[PART_NAMES[p]]) || [])
    function write(list, indent, loops) {
      for (var i = 0; i < list.length; i++) {
        var b = list[i]
        if (b.t === 'note') lines.push({ text: 'play("' + codeNote(b.n) + '"' + (b.len > 1 ? ', ' + b.len : '') + ')', indent: indent, block: b })
        else if (b.t === 'rest') lines.push({ text: 'rest(' + b.len + ')', indent: indent, block: b })
        else if (b.t === 'part') lines.push({ text: 'part' + b.name + '()', indent: indent, block: b })
        else if (b.t === 'shift') lines.push({ text: 'shift ' + (b.by < 0 ? '-= ' + -b.by : '+= ' + b.by), indent: indent, block: b })
        else if (b.t === 'repeat') {
          var v = LOOP[Math.min(loops, LOOP.length - 1)]
          lines.push({ text: 'for (let ' + v + ' = 0; ' + v + ' < ' + b.times + '; ' + v + '++) {', indent: indent, block: b })
          write(b.body, indent + 1, loops + 1)
          lines.push({ text: '}', indent: indent, block: b })
        }
      }
    }
    if (usesShift) lines.push({ text: 'let shift = 0', indent: 0, block: null })
    for (p = 0; p < PART_NAMES.length; p++) {
      var body = (prog.parts && prog.parts[PART_NAMES[p]]) || []
      if (!body.length) continue
      lines.push({ text: 'function part' + PART_NAMES[p] + '() {', indent: 0, block: null })
      write(body, 1, 0)
      lines.push({ text: '}', indent: 0, block: null })
    }
    write(prog.main || [], 0, 0)
    return lines
  }
  /** Saved data back into a program we can trust, or null. */
  function cleanProgram(o) {
    if (!o || typeof o !== 'object') return null
    var left = CODE_LIMITS.blocks
    var len = function (v) { return v === 2 || v === 4 ? v : 1 }
    function list(src, depth, inPart) {
      var out = []
      for (var i = 0; Array.isArray(src) && i < src.length && left > 0; i++) {
        var b = src[i]
        if (!b || typeof b !== 'object') continue
        if (b.t === 'note' && whole(b.n) && b.n >= 36 && b.n <= 96) { left--; out.push({ t: 'note', n: b.n, len: len(b.len) }) }
        else if (b.t === 'rest') { left--; out.push({ t: 'rest', len: len(b.len) }) }
        else if (b.t === 'shift' && whole(b.by) && b.by !== 0 && Math.abs(b.by) <= CODE_LIMITS.shift) { left--; out.push({ t: 'shift', by: b.by }) }
        else if (b.t === 'part' && !inPart && PART_NAMES.indexOf(b.name) >= 0) { left--; out.push({ t: 'part', name: b.name }) }
        else if (b.t === 'repeat' && depth < CODE_LIMITS.depth) { left--; out.push({ t: 'repeat', times: whole(b.times) ? Math.max(2, Math.min(CODE_LIMITS.times, b.times)) : 2, body: list(b.body, depth + 1, inPart) }) }
      }
      return out
    }
    var prog = {
      name: (typeof o.name === 'string' ? o.name.trim().slice(0, 30) : '') || 'My code song',
      tempo: TEMPOS.indexOf(o.tempo) >= 0 ? o.tempo : 110,
      inst: INSTRUMENTS.indexOf(o.inst) >= 0 ? o.inst : 'piano',
      main: list(o.main, 0, false), parts: {}
    }
    for (var p = 0; p < PART_NAMES.length; p++) prog.parts[PART_NAMES[p]] = list(o.parts && o.parts[PART_NAMES[p]], 0, true)
    return prog
  }

  // The challenges: each teaches one idea. `answer` is one way to do it (the goal tune is what it
  // plays); `max` is the most blocks allowed, which is what makes the idea worth using; `blocks` is
  // what the palette offers.
  var N = function (n, len) { return { t: 'note', n: n, len: len || 1 } }
  var R = function (times, body) { return { t: 'repeat', times: times, body: body } }
  var P = function (name) { return { t: 'part', name: name } }
  var S = function (by) { return { t: 'shift', by: by } }
  var REST = function (len) { return { t: 'rest', len: len || 1 } }
  var C4 = 60, D4 = 62, E4 = 64, F4 = 65, G4 = 67, A4 = 69, C5 = 72
  var CHALLENGES = [
    { id: 'steps', idea: 'Steps in order', title: 'Three steps up', say: 'A program is a list of steps. Add C, then D, then E.', blocks: ['note'], max: 3,
      answer: { main: [N(C4), N(D4), N(E4)] } },
    { id: 'order', idea: 'Steps in order', title: 'Order matters', say: 'Listen to the goal, then put the notes in the same order.', blocks: ['note'], max: 5,
      answer: { main: [N(E4), N(D4), N(C4), N(D4), N(E4)] } },
    { id: 'long', idea: 'Steps in order', title: 'Long and short', say: 'Tap a note block to make it longer. Rests are quiet steps.', blocks: ['note', 'rest'], max: 5,
      answer: { main: [N(C4), N(C4), N(G4, 2), REST(2), N(E4, 4)] } },
    { id: 'loop', idea: 'Repeat', title: 'Eight in a row', say: 'Eight notes, but only 2 blocks! Put one note inside a Repeat.', blocks: ['note', 'repeat'], max: 2,
      answer: { main: [R(8, [N(C4)])] } },
    { id: 'loop2', idea: 'Repeat', title: 'Back and forth', say: 'A Repeat can hold more than one block.', blocks: ['note', 'repeat'], max: 3,
      answer: { main: [R(4, [N(C4), N(G4)])] } },
    { id: 'loop3', idea: 'Repeat', title: 'Repeat, then finish', say: 'Some steps go inside the Repeat, and one comes after it.', blocks: ['note', 'rest', 'repeat'], max: 5,
      answer: { main: [R(3, [N(E4), N(D4), N(C4)]), N(C4, 4)] } },
    { id: 'nest', idea: 'Repeat', title: 'A repeat inside a repeat', say: 'Fifteen notes with 4 blocks: put a Repeat inside another Repeat.', blocks: ['note', 'repeat'], max: 4,
      answer: { main: [R(3, [R(4, [N(C4)]), N(G4, 2)])] } },
    { id: 'part', idea: 'Parts', title: 'Name it, use it', say: 'Build a little tune in Part A. Then the song can play Part A whenever it likes.', blocks: ['note', 'part'], max: 9,
      answer: { main: [P('A'), N(F4, 2), P('A'), N(G4, 2), P('A')], parts: { A: [N(C4), N(E4), N(G4), N(E4)] } } },
    { id: 'parts', idea: 'Parts', title: 'Two parts', say: 'This old tune is Part A twice, then Part B twice.', blocks: ['note', 'repeat', 'part'], max: 11,
      answer: { main: [R(2, [P('A')]), R(2, [P('B')])], parts: { A: [N(C4), N(D4), N(E4), N(C4)], B: [N(E4), N(F4), N(G4, 2)] } } },
    { id: 'climb', idea: 'Higher and lower', title: 'Climb the stairs', say: 'Higher changes every note after it. Repeat it and the same block climbs!', blocks: ['note', 'repeat', 'shift'], max: 3,
      answer: { main: [R(8, [N(C4), S(1)])] } },
    { id: 'climb2', idea: 'Higher and lower', title: 'Two by two', say: 'Two notes that climb together.', blocks: ['note', 'repeat', 'shift'], max: 4,
      answer: { main: [R(4, [N(C4), N(E4), S(1)])] } },
    { id: 'slide', idea: 'Higher and lower', title: 'Down the slide', say: 'Lower works the same way, going down.', blocks: ['note', 'rest', 'repeat', 'shift'], max: 5,
      answer: { main: [R(5, [N(C5), N(C5), S(-1)]), N(C4, 4)] } },
    { id: 'all', idea: 'Everything', title: 'The big finish', say: 'A part, a repeat and Higher, all in one song.', blocks: ['note', 'rest', 'repeat', 'part', 'shift'], max: 9,
      answer: { main: [R(3, [P('A'), S(1)]), N(C5, 4)], parts: { A: [N(C4), N(E4), N(G4), N(E4)] } } }
  ]
  /** The tune a challenge asks for. */
  function goalOf(ch) { return compile(ch.answer).notes }
  /** How a try at a challenge went: 'solved', 'long' (the right tune with too many blocks), or 'wrong'. */
  function judge(ch, prog) {
    if (!sameTune(compile(prog).notes, goalOf(ch))) return 'wrong'
    return blockCount(prog) <= ch.max ? 'solved' : 'long'
  }

  var api = {
    INSTRUMENTS: INSTRUMENTS, TEMPOS: TEMPOS, ECHO: ECHO, READ: READ, STAFF: STAFF,
    name: name, octave: octave, isBlack: isBlack, whites: whites, staffStep: staffStep, ledgers: ledgers,
    track: track, echoTune: echoTune, readNote: readNote, clefFor: clefFor,
    rows: rows, cleanSong: cleanSong, songEnd: songEnd, toggleNote: toggleNote,
    PART_NAMES: PART_NAMES, CODE_NOTES: CODE_NOTES, CODE_LIMITS: CODE_LIMITS, CHALLENGES: CHALLENGES,
    shifted: shifted, compile: compile, blockCount: blockCount, sameTune: sameTune, codeNote: codeNote,
    toCode: toCode, cleanProgram: cleanProgram, goalOf: goalOf, judge: judge
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.Music = api
})(typeof window !== 'undefined' ? window : this)
