// Run: node --test test/
const { test } = require('node:test')
const assert = require('node:assert/strict')
const M = require('../music.js')

test('note names, black keys and octaves', () => {
  assert.equal(M.name(60), 'C'); assert.equal(M.name(61), 'C♯'); assert.equal(M.name(71), 'B')
  assert.equal(M.octave(60), 4); assert.equal(M.octave(59), 3)
  assert.deepEqual([60, 61, 62, 63, 64].map(M.isBlack), [false, true, false, true, false])
  assert.deepEqual(M.whites(60, 72), [60, 62, 64, 65, 67, 69, 71, 72])
})

test('staff steps count lines and spaces from middle C', () => {
  assert.equal(M.staffStep(60), 0)   // middle C
  assert.equal(M.staffStep(64), 2)   // E4: bottom line of the treble staff
  assert.equal(M.staffStep(77), 10)  // F5: top line
  assert.equal(M.staffStep(43), -10) // G2: bottom line of the bass staff
  assert.equal(M.staffStep(61), 0)   // C sharp sits where C does
})

test('ledger lines: middle C needs one in both clefs, notes on the staff need none', () => {
  assert.deepEqual(M.ledgers('treble', 60), [0])
  assert.deepEqual(M.ledgers('bass', 60), [0])
  assert.deepEqual(M.ledgers('treble', 67), [])
  assert.deepEqual(M.ledgers('treble', 81), [12])      // A5, one above
  assert.deepEqual(M.ledgers('treble', 84), [12, 14])  // C6, two above
  assert.deepEqual(M.ledgers('bass', 40), [-12])       // E2, one below
})

test('scales for the song maker rows', () => {
  assert.deepEqual(M.rows('easy').map(M.name), ['C', 'D', 'E', 'G', 'A', 'C', 'D', 'E'])
  assert.equal(M.rows('major').length, 10)
  assert.equal(M.rows('all').length, 17)
  // A song's own notes always get a row, whatever the setting.
  assert.ok(M.rows('easy', [[0, 65, 1]]).indexOf(65) >= 0)
})

test('the level tracker moves up after three right and down after three misses in a row', () => {
  let s = { level: 3, streak: 0, misses: 0 }
  s = M.track(s, true, 12); s = M.track(s, true, 12)
  assert.equal(s.level, 3)
  s = M.track(s, true, 12)
  assert.deepEqual(s, { level: 4, streak: 0, misses: 0, moved: 'up' })
  s = M.track(s, false, 12); s = M.track(s, false, 12)
  assert.equal(s.level, 4)
  s = M.track(s, false, 12)
  assert.deepEqual(s, { level: 3, streak: 0, misses: 0, moved: 'down' })
  assert.equal(M.track({ level: 12, streak: 2, misses: 0 }, true, 12).level, 12)
  assert.equal(M.track({ level: 1, streak: 0, misses: 2 }, false, 12).level, 1)
})

test('echo melodies fit their level', () => {
  let seed = 7
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let level = 1; level <= M.ECHO.length; level++) {
    const def = M.ECHO[level - 1]
    for (let i = 0; i < 40; i++) {
      const tune = M.echoTune(level, rng)
      assert.equal(tune.length, def.len)
      assert.ok(tune.every(n => def.notes.indexOf(n) >= 0), 'level ' + level + ' stays in its notes')
      for (let k = 2; k < tune.length; k++) assert.ok(!(tune[k] === tune[k - 1] && tune[k] === tune[k - 2]), 'no note three times running')
    }
  }
})

test('reading levels: every note has a key on that level, and picks avoid repeats', () => {
  let seed = 3
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  M.READ.forEach((def, i) => {
    assert.ok(def.notes.every(n => !M.isBlack(n) && n >= def.lo && n <= def.hi), 'level ' + (i + 1))
    let last = null
    for (let k = 0; k < 30; k++) { const n = M.readNote(i + 1, last, {}, rng); assert.notEqual(n, last); last = n }
  })
  // A note she missed comes up more often.
  let hits = 0
  for (let k = 0; k < 400; k++) if (M.readNote(3, null, { 67: 3 }, rng) === 67) hits++
  assert.ok(hits > 400 / 8 * 1.8, 'missed notes are favored (' + hits + ')')
})

test('songs: saved data is cleaned, and their length is known', () => {
  const song = M.cleanSong({ name: '  My tune  ', tempo: 999, inst: 'nope', scale: 'major', steps: 20, notes: [[0, 60, 1], [3, 64, 2], ['x', 1, 1], [70, 60, 1], [2, 200, 1], [4, 62, 9]] })
  assert.equal(song.name, 'My tune'); assert.equal(song.tempo, 110); assert.equal(song.inst, 'piano'); assert.equal(song.steps, 32)
  assert.deepEqual(song.notes, [[0, 60, 1], [3, 64, 2], [4, 62, 4]])
  assert.equal(M.songEnd(song), 8)
  assert.equal(M.cleanSong(null), null)
  assert.equal(M.cleanSong({ notes: 'no' }).notes.length, 0)
})

test('adding and removing notes on the grid', () => {
  let notes = []
  notes = M.toggleNote(notes, 2, 60, 2, 32)
  assert.deepEqual(notes, [[2, 60, 2]])
  notes = M.toggleNote(notes, 3, 60, 1, 32) // inside the long note: takes it away
  assert.deepEqual(notes, [])
  notes = M.toggleNote(M.toggleNote(notes, 4, 60, 1, 32), 2, 60, 4, 32) // a long note stops where the next begins
  assert.deepEqual(notes, [[2, 60, 2], [4, 60, 1]])
  assert.deepEqual(M.toggleNote([], 31, 60, 4, 32), [[31, 60, 1]]) // and at the end of the song
  assert.deepEqual(M.toggleNote([[0, 60, 1]], 0, 64, 1, 32), [[0, 60, 1], [0, 64, 1]]) // chords are fine
})

// ---------- Code a Song ----------
const note = (n, len = 1) => ({ t: 'note', n, len })
const repeat = (times, body) => ({ t: 'repeat', times, body })

test('a program plays its blocks in order, and a repeat plays its blocks again', () => {
  const out = M.compile({ main: [note(60), repeat(2, [note(64), { t: 'rest', len: 2 }]), note(67, 4)] })
  assert.deepEqual(out.notes, [[0, 60, 1], [1, 64, 1], [4, 64, 1], [7, 67, 4]])
  assert.equal(out.steps, 11)
  assert.equal(out.cut, false)
})

test('a part plays wherever the song asks for it, and a missing part plays nothing', () => {
  const prog = { main: [{ t: 'part', name: 'A' }, note(67), { t: 'part', name: 'A' }, { t: 'part', name: 'B' }], parts: { A: [note(60), note(62)] } }
  assert.deepEqual(M.compile(prog).notes.map(n => n[1]), [60, 62, 67, 60, 62])
})

test('higher and lower move every note after them along the white keys', () => {
  const up = M.compile({ main: [repeat(8, [note(60), { t: 'shift', by: 1 }])] })
  assert.deepEqual(up.notes.map(n => n[1]), [60, 62, 64, 65, 67, 69, 71, 72])
  const down = M.compile({ main: [{ t: 'shift', by: -2 }, note(64), note(60)] })
  assert.deepEqual(down.notes.map(n => n[1]), [60, 57])
  assert.equal(M.shifted(96, 5), 96, 'never off the end of the piano')
})

test('the marks say which blocks are sounding, with the repeats and parts around them', () => {
  const inner = note(60), loop = repeat(2, [inner]), call = { t: 'part', name: 'A' }
  const out = M.compile({ main: [call], parts: { A: [loop] } })
  assert.deepEqual(out.marks.map(m => m[0]), [0, 1])
  assert.deepEqual(out.marks[1][1], [call, loop, inner])
})

test('a song that would never end is cut short', () => {
  const out = M.compile({ main: [repeat(8, [repeat(8, [repeat(8, [note(60, 4)])])])] })
  assert.equal(out.cut, true)
  assert.ok(out.steps <= M.CODE_LIMITS.steps)
})

test('the written code is real JavaScript for the same program', () => {
  const prog = { main: [repeat(2, [{ t: 'part', name: 'A' }, repeat(3, [note(72, 2)]), { t: 'shift', by: -1 }]), { t: 'rest', len: 4 }], parts: { A: [note(60)], B: [] } }
  assert.deepEqual(M.toCode(prog).map(l => '  '.repeat(l.indent) + l.text), [
    'let shift = 0',
    'function partA() {',
    '  play("C")',
    '}',
    'for (let i = 0; i < 2; i++) {',
    '  partA()',
    '  for (let j = 0; j < 3; j++) {',
    '    play("C5", 2)',
    '  }',
    '  shift -= 1',
    '}',
    'rest(4)',
  ])
  // It really runs, and plays what compile() says.
  const played = []
  const code = M.toCode(prog).map(l => l.text).join('\n')
  let at = 0, sh = 0
  const names = { C: 60, C5: 72 }
  new Function('play', 'rest', code.replace(/let shift = 0/, '').replace(/shift ([-+])= (\d+)/g, 'shiftBy($1$2)').replace(/^/, 'const shiftBy = v => { sh(v) }\n').replace(/\bsh\(v\)/, 'play.shift(v)'))(
    Object.assign((n, len = 1) => { played.push([at, M.shifted(names[n], sh), len]); at += len }, { shift: v => { sh += v } }), len => { at += len })
  assert.deepEqual(played, M.compile(prog).notes)
})

test('saved programs are cleaned: bad blocks dropped, limits kept, parts cannot play parts', () => {
  const p = M.cleanProgram({ name: '  Mine ', tempo: 999, main: [note(60, 3), { t: 'boom' }, repeat(99, [note(200), note(62)]), { t: 'part', name: 'Z' }, { t: 'shift', by: 0 }],
    parts: { A: [{ t: 'part', name: 'B' }, note(64)] } })
  assert.equal(p.name, 'Mine'); assert.equal(p.tempo, 110)
  assert.deepEqual(p.main, [note(60, 1), repeat(8, [note(62)])])
  assert.deepEqual(p.parts, { A: [note(64)], B: [] })
  assert.equal(M.cleanProgram(null), null)
  const deep = M.cleanProgram({ main: [repeat(2, [repeat(2, [repeat(2, [repeat(2, [note(60)])])])])] })
  assert.equal(JSON.stringify(deep).split('repeat').length - 1, M.CODE_LIMITS.depth)
})

test('every challenge can be solved with the blocks it offers, and needs its idea', () => {
  const ids = new Set()
  for (const ch of M.CHALLENGES) {
    assert.ok(!ids.has(ch.id), ch.id); ids.add(ch.id)
    const answer = M.cleanProgram(ch.answer)
    assert.deepEqual(M.compile(answer).notes, M.goalOf(ch), ch.id + ': the answer survives cleaning')
    assert.equal(M.judge(ch, answer), 'solved', ch.id)
    assert.ok(M.goalOf(ch).length >= 3, ch.id)
    const used = new Set(); const walk = l => l.forEach(b => { used.add(b.t); if (b.body) walk(b.body) })
    walk(answer.main); walk(answer.parts.A); walk(answer.parts.B)
    for (const t of used) assert.ok(ch.blocks.includes(t), ch.id + ' offers ' + t)
    // Writing every note out by hand is too many blocks once repeats, parts or shifts are the lesson.
    const flat = { main: M.goalOf(ch).map(n => note(n[1], n[2])), parts: {} }
    if (ch.idea !== 'Steps in order') assert.ok(M.blockCount(flat) > ch.max, ch.id + ' cannot be done note by note')
    assert.equal(M.judge(ch, { main: [note(61)], parts: {} }), 'wrong')
  }
  const loop = M.CHALLENGES.find(c => c.id === 'loop')
  assert.equal(M.judge(loop, { main: Array.from({ length: 8 }, () => note(60)), parts: {} }), 'long')
})
