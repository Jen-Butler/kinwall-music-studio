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
