// Music Studio: the screens. The music rules are in music.js and the sound in audio.js; everything
// Kinwall-specific goes through kinwall.js. Plain JavaScript on purpose: this also runs on older tablets.
;(function () {
  var M = window.Music, Sound = window.Sound
  var el = function (id) { return document.getElementById(id) }
  var SCREENS = ['home', 'piano', 'songs', 'maker', 'echo', 'read', 'code', 'coder']
  var INST_NAMES = { piano: 'Piano', musicbox: 'Music box', flute: 'Flute', robot: 'Robot' }
  var MAX_SONGS = 24
  var MAX_CODE = 12

  var ctx = null
  var connected = false // Kinwall answered and this person's saved things are loaded
  var progress = { echo: { level: 1, streak: 0, misses: 0 }, read: { level: 1, streak: 0, misses: 0, weak: {} }, piano: { inst: 'piano', labels: true }, code: { done: {}, showCode: false } }
  var songs = {} // id -> song
  var programs = {} // id -> a Code a Song program
  var screen = 'home'

  // ---------- Small helpers ----------
  var timers = []
  function later(fn, ms) { var id = setTimeout(fn, ms); timers.push(id); return id }
  function clearTimers() { for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]); timers = [] }
  function save(key, value) {
    if (!connected) return
    try { Kinwall.save(key, value).catch(function () { /* offline: saved next time it changes */ }) } catch (e) { /* keep playing */ }
  }
  function saveProgress() { save('progress', progress) }
  var noteWord = function (midi) { return M.name(midi) }

  /** A row of choices where one is picked. Returns a function that repaints it. */
  function seg(box, options, get, set) {
    box.textContent = ''
    var paint = function () { for (var i = 0; i < box.children.length; i++) box.children[i].setAttribute('aria-pressed', String(get() === options[i][0])) }
    options.forEach(function (o) {
      var b = document.createElement('button')
      b.type = 'button'; b.textContent = o[1]
      b.onclick = function () { set(o[0]); paint() }
      box.appendChild(b)
    })
    paint()
    return paint
  }
  /** ◀ Level 3 ▶ : the player can always pick her own level. */
  function levelPicker(box, get, max, set) {
    box.textContent = ''
    var down = document.createElement('button'), label = document.createElement('b'), up = document.createElement('button')
    down.textContent = '◀'; down.setAttribute('aria-label', 'Easier level')
    up.textContent = '▶'; up.setAttribute('aria-label', 'Harder level')
    var paint = function () {
      label.textContent = 'Level ' + get()
      down.disabled = get() <= 1; up.disabled = get() >= max
    }
    down.onclick = function () { if (get() > 1) { set(get() - 1); paint() } }
    up.onclick = function () { if (get() < max) { set(get() + 1); paint() } }
    box.appendChild(down); box.appendChild(label); box.appendChild(up)
    paint()
    return paint
  }
  /** A button that asks once more before doing something that can't be undone. */
  function twoTaps(btn, ask, fn) {
    var normal = btn.textContent, timer = null
    btn.onclick = function () {
      if (timer) { clearTimeout(timer); timer = null; btn.textContent = normal; fn(); return }
      btn.textContent = ask
      timer = setTimeout(function () { timer = null; btn.textContent = normal }, 3500)
    }
  }

  // ---------- The staff, drawn as a picture ----------
  var GAP = 12, TOP = 45, BOTTOM = TOP + GAP * 4 // the five lines: 45, 57, 69, 81, 93
  var TREBLE = 'M18 92 C14 96 24 98 25 90 L21 22 C20 8 30 6 30 18 C30 32 8 40 8 58 C8 70 18 76 25 74 C34 72 36 58 27 54 C19 51 14 58 17 64'
  var BASS = 'M6 40 C6 30 16 26 22 30 C30 36 28 52 8 66'
  function staffSVG(clef, midi) {
    var st = M.STAFF[clef], x = 132, i
    var y = function (step) { return BOTTOM - (step - st.bottom) * GAP / 2 }
    var out = '<svg viewBox="0 0 200 130" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + (clef === 'treble' ? 'Treble' : 'Bass') + ' staff">'
    out += '<g stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round">'
    for (i = 0; i < 5; i++) out += '<line x1="6" x2="194" y1="' + (TOP + i * GAP) + '" y2="' + (TOP + i * GAP) + '"/>'
    if (clef === 'treble') out += '<path stroke-width="3.2" transform="translate(14 ' + (TOP + 3 * GAP - 62 * 0.86) + ') scale(0.86)" d="' + TREBLE + '"/>'
    else out += '<path stroke-width="3.4" transform="translate(16 ' + (TOP + GAP - 38) + ')" d="' + BASS + '"/>'
    out += '</g>'
    if (clef === 'bass') out += '<g fill="currentColor"><circle cx="22" cy="' + (TOP + GAP + 2) + '" r="4"/><circle cx="52" cy="' + (TOP + GAP / 2) + '" r="2.6"/><circle cx="52" cy="' + (TOP + GAP * 1.5) + '" r="2.6"/></g>'
    if (midi !== null && midi !== undefined) {
      var step = M.staffStep(midi), ny = y(step), lines = M.ledgers(clef, midi)
      for (i = 0; i < lines.length; i++) out += '<line stroke="currentColor" stroke-width="1.8" x1="' + (x - 15) + '" x2="' + (x + 15) + '" y1="' + y(lines[i]) + '" y2="' + y(lines[i]) + '"/>'
      var up = step < (st.bottom + st.top) / 2
      out += '<g class="head"><ellipse cx="' + x + '" cy="' + ny + '" rx="8" ry="5.6" transform="rotate(-20 ' + x + ' ' + ny + ')"/>'
      out += '<line stroke-width="2" x1="' + (up ? x + 7.2 : x - 7.2) + '" x2="' + (up ? x + 7.2 : x - 7.2) + '" y1="' + ny + '" y2="' + (up ? ny - 38 : ny + 38) + '"/></g>'
      if (M.isBlack(midi)) out += '<text x="' + (x - 26) + '" y="' + (ny + 7) + '" font-size="20" font-weight="700" fill="currentColor">♯</text>'
    }
    return out + '</svg>'
  }

  // ---------- The keyboard ----------
  // opts: lo, hi (the first and last key), labels, glide (sliding a finger plays each key),
  // onDown(midi), onUp(midi). Each finger plays its own note.
  function Keys(box, opts) {
    var self = {}, byMidi = {}, fingers = {}, lo = opts.lo, hi = opts.hi
    function build() {
      box.textContent = ''
      byMidi = {}
      var whites = M.whites(lo, hi), w = 100 / whites.length, i
      for (i = 0; i < whites.length; i++) add(whites[i], 'white', i * w, w)
      for (var m = lo; m <= hi; m++) {
        if (!M.isBlack(m) || m - 1 < lo || m + 1 > hi) continue
        add(m, 'black', (whites.indexOf(m - 1) + 1) * w - w * 0.3, w * 0.6)
      }
      box.className = 'keys' + (opts.labels ? '' : ' no-labels')
    }
    function add(midi, kind, left, width) {
      var k = document.createElement('button')
      k.type = 'button'
      k.className = 'key ' + kind
      k.style.left = left + '%'; k.style.width = width + '%'
      k.setAttribute('data-midi', midi)
      k.setAttribute('aria-label', M.name(midi) + ' ' + M.octave(midi))
      k.innerHTML = '<span class="tag"></span>'
      k.firstChild.textContent = M.name(midi)
      box.appendChild(k)
      byMidi[midi] = k
    }
    function keyAt(target) {
      while (target && target !== box) { if (target.getAttribute && target.getAttribute('data-midi')) return Number(target.getAttribute('data-midi')); target = target.parentNode }
      return null
    }
    function press(finger, midi) {
      if (fingers[finger] === midi) return
      release(finger)
      fingers[finger] = midi
      if (byMidi[midi]) byMidi[midi].classList.add('down')
      if (opts.onDown) opts.onDown(midi, finger)
    }
    function release(finger) {
      var midi = fingers[finger]
      if (midi === undefined) return
      delete fingers[finger]
      if (byMidi[midi]) byMidi[midi].classList.remove('down')
      if (opts.onUp) opts.onUp(midi, finger)
    }
    if (window.PointerEvent) {
      box.addEventListener('pointerdown', function (e) {
        var midi = keyAt(e.target)
        if (midi === null) return
        e.preventDefault()
        try { box.setPointerCapture(e.pointerId) } catch (err) { /* fine without */ }
        press('p' + e.pointerId, midi)
      })
      box.addEventListener('pointermove', function (e) {
        if (!opts.glide || fingers['p' + e.pointerId] === undefined) return
        var midi = keyAt(document.elementFromPoint(e.clientX, e.clientY))
        if (midi !== null) press('p' + e.pointerId, midi)
      })
      var lift = function (e) { release('p' + e.pointerId) }
      box.addEventListener('pointerup', lift)
      box.addEventListener('pointercancel', lift)
    } else {
      box.addEventListener('click', function (e) { // older tablets: a tap plays a short note
        var midi = keyAt(e.target)
        if (midi === null) return
        press('tap', midi); setTimeout(function () { release('tap') }, 280)
      })
    }
    // Enter or Space on a focused key plays it too.
    box.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { var m = keyAt(e.target); if (m !== null) { e.preventDefault(); press('kb', m) } } })
    box.addEventListener('keyup', function (e) { if (e.key === 'Enter' || e.key === ' ') release('kb') })

    self.range = function (newLo, newHi) { self.letGo(); lo = newLo; hi = newHi; build() }
    self.labels = function (on) { opts.labels = on; box.classList.toggle('no-labels', !on) }
    self.mark = function (midi, cls) { if (byMidi[midi]) byMidi[midi].classList.add(cls) }
    self.unmark = function (cls) { for (var m in byMidi) byMidi[m].classList.remove(cls) }
    self.flash = function (midi, cls, ms) { self.mark(midi, cls); later(function () { if (byMidi[midi]) byMidi[midi].classList.remove(cls) }, ms) }
    self.letGo = function () { for (var f in fingers) release(f) }
    self.press = press; self.release = release
    self.lo = function () { return lo }
    build()
    return self
  }

  // ---------- Playing a song back ----------
  var clock = function () { return (window.performance && performance.now ? performance.now() : Date.now()) / 1000 }
  var player = {
    timer: null, done: null,
    /** Plays the song; onStep(step) follows along and onEnd() fires when it stops. False if it's empty. */
    play: function (song, onStep, onEnd) {
      player.stop()
      var end = M.songEnd(song)
      if (!end) return false
      var beat = 30 / song.tempo, started = clock() + 0.12, audioStart = Sound.now() + 0.12, next = 0
      player.done = onEnd
      player.timer = setInterval(function () {
        var t = clock() - started
        while (next < song.notes.length && song.notes[next][0] * beat < t + 0.3) {
          var n = song.notes[next++]
          Sound.note(n[1], n[2] * beat * 0.92, song.inst, audioStart + n[0] * beat)
        }
        var step = Math.floor(t / beat)
        if (step >= end) player.stop()
        else if (onStep && step >= 0) onStep(step)
      }, 40)
      return true
    },
    stop: function () {
      if (player.timer) { clearInterval(player.timer); player.timer = null }
      var done = player.done
      player.done = null
      if (done) done()
    }
  }

  // ---------- Getting around ----------
  function show(name) {
    clearTimers(); player.stop(); Sound.allUp()
    if (screen === 'maker') flushSong()
    if (screen === 'coder') flushCode()
    screen = name
    for (var i = 0; i < SCREENS.length; i++) el(SCREENS[i]).hidden = SCREENS[i] !== name
    if (name === 'home') paintHome()
    if (name === 'piano') openPiano()
    if (name === 'songs') paintSongs()
    if (name === 'echo') openEcho()
    if (name === 'read') openRead()
    if (name === 'code') paintCodeHub()
  }
  function paintHome() {
    var name = ctx && ctx.member ? ctx.member.name : ''
    el('hello').textContent = name ? 'Hi, ' + name + '! Play, make your own songs, and learn the notes.' : 'Play, make your own songs, and learn the notes.'
    var n = Object.keys(songs).length
    el('subSongs').textContent = n === 0 ? 'Make your own songs' : n === 1 ? 'You have 1 song' : 'You have ' + n + ' songs'
    el('subEcho').textContent = 'Listen, then play it back · Level ' + progress.echo.level
    el('subRead').textContent = 'Learn the notes on the staff · Level ' + progress.read.level
    var solved = doneCount()
    el('subCode').textContent = solved === 0 ? 'Snap blocks together to program music' : solved + ' of ' + M.CHALLENGES.length + ' challenges done'
    el('noSound').hidden = Sound.works()
  }
  var cards = document.querySelectorAll('[data-go]')
  for (var c = 0; c < cards.length; c++) (function (b) { b.onclick = function () { show(b.getAttribute('data-go')) } })(cards[c])
  var backs = document.querySelectorAll('[data-home]')
  for (var b = 0; b < backs.length; b++) backs[b].onclick = function () { show('home') }

  // ---------- Piano ----------
  var pianoKeys = null, pianoLo = 60
  var wide = function () { return window.innerWidth >= 700 }
  function pianoRange() { return [pianoLo, pianoLo + (wide() ? 24 : 12)] }
  function openPiano() {
    var r = pianoRange()
    if (!pianoKeys) {
      pianoKeys = Keys(el('pianoKeys'), {
        lo: r[0], hi: r[1], labels: progress.piano.labels, glide: true,
        onDown: function (midi, finger) {
          Sound.down(finger, midi, progress.piano.inst)
          el('pianoStaff').innerHTML = staffSVG(midi >= 60 ? 'treble' : 'bass', midi)
          el('pianoName').textContent = noteWord(midi)
        },
        onUp: function (midi, finger) { Sound.up(finger) }
      })
      seg(el('pianoInst'), M.INSTRUMENTS.map(function (i) { return [i, INST_NAMES[i]] }), function () { return progress.piano.inst }, function (v) { progress.piano.inst = v; saveProgress() })
      el('pianoLabels').onclick = function () {
        progress.piano.labels = !progress.piano.labels
        el('pianoLabels').setAttribute('aria-pressed', String(progress.piano.labels))
        pianoKeys.labels(progress.piano.labels)
        saveProgress()
      }
      el('octDown').onclick = function () { shiftPiano(-12) }
      el('octUp').onclick = function () { shiftPiano(12) }
    } else pianoKeys.range(r[0], r[1])
    el('pianoLabels').setAttribute('aria-pressed', String(progress.piano.labels))
    pianoKeys.labels(progress.piano.labels)
    el('pianoStaff').innerHTML = staffSVG('treble', null)
    el('pianoName').textContent = 'Play a key'
    paintOctaves()
  }
  function shiftPiano(by) {
    pianoLo = Math.max(36, Math.min(wide() ? 60 : 72, pianoLo + by))
    var r = pianoRange()
    pianoKeys.range(r[0], r[1])
    paintOctaves()
  }
  function paintOctaves() { el('octDown').disabled = pianoLo <= 36; el('octUp').disabled = pianoLo >= (wide() ? 60 : 72) }
  // A computer keyboard plays too: A S D F G H J K are the white keys, W E T Y U the black ones.
  var TYPED = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12 }
  document.addEventListener('keydown', function (e) {
    if (screen !== 'piano' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    var off = TYPED[(e.key || '').toLowerCase()]
    if (off !== undefined) pianoKeys.press('k' + off, pianoKeys.lo() + off)
  })
  document.addEventListener('keyup', function (e) {
    var off = TYPED[(e.key || '').toLowerCase()]
    if (screen === 'piano' && off !== undefined) pianoKeys.release('k' + off)
  })

  // ---------- My songs ----------
  function paintSongs() {
    var ids = Object.keys(songs).sort().reverse(), list = el('songList')
    list.textContent = ''
    ids.forEach(function (id) {
      var song = songs[id], li = document.createElement('li')
      var open = document.createElement('button'), play = document.createElement('button')
      open.className = 'song-open'
      open.innerHTML = '<b></b><span></span>'
      open.children[0].textContent = song.name
      open.children[1].textContent = song.notes.length === 1 ? '1 note' : song.notes.length + ' notes'
      open.onclick = function () { openSong(id) }
      play.className = 'song-play'
      play.textContent = '▶'
      play.setAttribute('aria-label', 'Play ' + song.name)
      play.onclick = function () {
        if (play.textContent === '■') { player.stop(); return }
        if (player.play(song, null, function () { play.textContent = '▶' })) play.textContent = '■'
      }
      li.appendChild(play); li.appendChild(open)
      list.appendChild(li)
    })
    var full = ids.length >= MAX_SONGS
    el('newSong').disabled = full
    el('songsNote').textContent = ids.length === 0 ? 'No songs yet. Tap New song to make your first one!' : full ? 'Your songbook is full. Delete a song to make room for a new one.' : ''
  }
  el('newSong').onclick = function () {
    if (Object.keys(songs).length >= MAX_SONGS) return
    var id = 's' + Date.now().toString(36), n = Object.keys(songs).length + 1, names = {}
    for (var k in songs) names[songs[k].name] = true
    while (names['Song ' + n]) n++
    songs[id] = M.cleanSong({ name: 'Song ' + n, notes: [] })
    save('song-' + id, songs[id])
    openSong(id)
  }

  // ---------- Song Maker ----------
  var cur = null // { id, song, undo, len, rows, dirty, timer }
  var LW = 46, CW = 46
  function openSong(id) {
    show('maker')
    cur = { id: id, song: songs[id], undo: [], len: 1, rows: [], dirty: false, timer: null }
    el('songName').value = cur.song.name
    seg(el('mkTempo'), [[80, 'Slow'], [110, 'Medium'], [140, 'Fast']], function () { return cur.song.tempo }, function (v) { cur.song.tempo = v; changed() })
    seg(el('mkInst'), M.INSTRUMENTS.map(function (i) { return [i, INST_NAMES[i]] }), function () { return cur.song.inst }, function (v) { cur.song.inst = v; Sound.note(67, 0.4, v); changed() })
    seg(el('mkLen'), [[1, 'Short'], [2, 'Long'], [4, 'Longer']], function () { return cur.len }, function (v) { cur.len = v })
    seg(el('mkScale'), [['easy', 'Easy'], ['major', 'More'], ['all', 'All']], function () { return cur.song.scale }, function (v) { cur.song.scale = v; changed(); paintGrid() })
    el('makerSay').textContent = 'Tap the grid to add a note. Tap a note to take it away.'
    el('makerPlay').textContent = '▶ Play'
    paintGrid()
    el('gridWrap').scrollLeft = 0
  }
  function changed() {
    cur.dirty = true
    clearTimeout(cur.timer)
    cur.timer = setTimeout(flushSong, 1200)
  }
  function flushSong() {
    if (!cur || !cur.dirty) return
    clearTimeout(cur.timer)
    cur.dirty = false
    cur.song.name = cur.song.name.trim().slice(0, 30) || 'My song'
    save('song-' + cur.id, cur.song)
  }
  function paintGrid() {
    var grid = el('grid'), wrap = el('gridWrap'), song = cur.song
    cur.rows = M.rows(song.scale, song.notes).reverse() // high notes on top
    var rh = Math.max(30, Math.min(58, Math.floor((wrap.clientHeight - 4) / cur.rows.length)))
    cur.rh = rh
    grid.style.setProperty('--rh', rh + 'px')
    grid.style.width = (LW + song.steps * CW) + 'px'
    grid.style.height = (cur.rows.length * rh) + 'px'
    grid.textContent = ''
    cur.rows.forEach(function (midi, i) {
      var row = document.createElement('div'), lab = document.createElement('span')
      row.className = 'row' + (M.isBlack(midi) ? ' sharp' : '')
      row.style.top = (i * rh) + 'px'
      lab.className = 'lab c-' + M.name(midi).charAt(0)
      lab.textContent = M.name(midi)
      row.appendChild(lab)
      grid.appendChild(row)
    })
    var head = document.createElement('div')
    head.className = 'playhead'; head.id = 'playhead'; head.hidden = true
    grid.appendChild(head)
    paintNotes()
    el('mkMore').hidden = song.steps >= 64
    el('mkUndo').disabled = cur.undo.length === 0
  }
  function paintNotes() {
    var grid = el('grid'), old = grid.querySelectorAll('.note'), i
    for (i = 0; i < old.length; i++) grid.removeChild(old[i])
    cur.song.notes.forEach(function (n) {
      var d = document.createElement('div')
      d.className = 'note c-' + M.name(n[1]).charAt(0)
      d.style.left = (LW + n[0] * CW + 2) + 'px'
      d.style.top = (cur.rows.indexOf(n[1]) * cur.rh + 3) + 'px'
      d.style.width = (n[2] * CW - 4) + 'px'
      d.textContent = M.name(n[1])
      grid.appendChild(d)
    })
    el('mkUndo').disabled = cur.undo.length === 0
  }
  el('grid').addEventListener('click', function (e) {
    if (!cur) return
    var box = el('grid').getBoundingClientRect()
    var row = Math.floor((e.clientY - box.top) / cur.rh), x = e.clientX - box.left - LW
    var midi = cur.rows[row]
    if (midi === undefined) return
    if (x < 0) { Sound.note(midi, 0.4, cur.song.inst); return } // a tap on a note's name plays it
    var step = Math.floor(x / CW)
    if (step >= cur.song.steps) return
    var before = cur.song.notes
    cur.song.notes = M.toggleNote(before, step, midi, cur.len, cur.song.steps)
    cur.undo.push(before); if (cur.undo.length > 60) cur.undo.shift()
    if (cur.song.notes.length > before.length) Sound.note(midi, 0.35, cur.song.inst)
    changed()
    paintNotes()
  })
  el('songName').addEventListener('input', function () { if (cur) { cur.song.name = el('songName').value; changed() } })
  el('makerBack').onclick = function () { show('songs') }
  el('mkUndo').onclick = function () { if (cur && cur.undo.length) { cur.song.notes = cur.undo.pop(); changed(); paintGrid() } }
  el('mkMore').onclick = function () { if (cur && cur.song.steps < 64) { cur.song.steps += 16; changed(); paintGrid(); el('gridWrap').scrollLeft = 99999 } }
  el('makerPlay').onclick = function () {
    if (!cur) return
    if (player.timer) { player.stop(); return }
    var head = el('playhead'), wrap = el('gridWrap')
    var ok = player.play(cur.song, function (step) {
      head.hidden = false
      head.style.left = (LW + step * CW) + 'px'
      var x = LW + step * CW
      if (x < wrap.scrollLeft + LW || x > wrap.scrollLeft + wrap.clientWidth - CW * 2) wrap.scrollLeft = Math.max(0, x - LW - CW)
    }, function () { el('makerPlay').textContent = '▶ Play'; var h = el('playhead'); if (h) h.hidden = true })
    if (ok) el('makerPlay').textContent = '■ Stop'
    else el('makerSay').textContent = 'Add some notes first, then tap Play.'
  }
  twoTaps(el('mkClear'), 'Tap again to clear', function () {
    if (!cur || !cur.song.notes.length) return
    cur.undo.push(cur.song.notes); cur.song.notes = []
    changed(); paintGrid()
    el('makerSay').textContent = 'All clear. Undo brings the notes back.'
  })
  twoTaps(el('mkDelete'), 'Tap again to delete', function () {
    if (!cur) return
    var id = cur.id
    clearTimeout(cur.timer); cur = null
    delete songs[id]
    save('song-' + id, null)
    show('songs')
  })

  // ---------- Code a Song: the challenges and her own code songs ----------
  function doneCount() { var n = 0; for (var i = 0; i < M.CHALLENGES.length; i++) if (progress.code.done[M.CHALLENGES[i].id]) n++; return n }
  var tries = {} // challenge id -> the program she was building, kept while the activity is open
  function paintCodeHub() {
    var list = el('challengeList'), next = -1, i
    list.textContent = ''
    for (i = 0; i < M.CHALLENGES.length; i++) if (next < 0 && !progress.code.done[M.CHALLENGES[i].id]) next = i
    M.CHALLENGES.forEach(function (ch, n) {
      var li = document.createElement('li'), b = document.createElement('button'), done = !!progress.code.done[ch.id]
      b.className = 'challenge' + (done ? ' done' : '') + (n === next ? ' next' : '')
      b.innerHTML = '<span class="num"></span><b></b><span class="idea"></span>'
      b.children[0].textContent = done ? '✓' : String(n + 1)
      b.children[1].textContent = ch.title
      b.children[2].textContent = ch.idea + (done ? ' · Done' : n === next ? ' · Up next' : '')
      b.onclick = function () { openChallenge(n) }
      li.appendChild(b); list.appendChild(li)
    })
    var ids = Object.keys(programs).sort().reverse(), mine = el('codeList')
    mine.textContent = ''
    ids.forEach(function (id) {
      var prog = programs[id], li = document.createElement('li')
      var open = document.createElement('button'), play = document.createElement('button'), n = M.blockCount(prog)
      open.className = 'song-open'
      open.innerHTML = '<b></b><span></span>'
      open.children[0].textContent = prog.name
      open.children[1].textContent = n === 1 ? '1 block' : n + ' blocks'
      open.onclick = function () { openProgram(id) }
      play.className = 'song-play'
      play.textContent = '▶'
      play.setAttribute('aria-label', 'Play ' + prog.name)
      play.onclick = function () {
        if (play.textContent === '■') { player.stop(); return }
        if (player.play({ tempo: prog.tempo, inst: prog.inst, notes: M.compile(prog).notes }, null, function () { play.textContent = '▶' })) play.textContent = '■'
      }
      li.appendChild(play); li.appendChild(open)
      mine.appendChild(li)
    })
    var full = ids.length >= MAX_CODE
    el('newCode').disabled = full
    el('codeNote').textContent = ids.length === 0 ? 'None yet. Tap New code song to program your own music!' : full ? 'That is as many as fit. Delete one to make room for a new one.' : ''
  }
  el('newCode').onclick = function () {
    if (Object.keys(programs).length >= MAX_CODE) return
    var id = 'c' + Date.now().toString(36), n = Object.keys(programs).length + 1, names = {}
    for (var k in programs) names[programs[k].name] = true
    while (names['Code song ' + n]) n++
    programs[id] = M.cleanProgram({ name: 'Code song ' + n })
    save('code-' + id, programs[id])
    openProgram(id)
  }

  // ---------- Code a Song: building a program ----------
  // code: { prog, ch (a challenge, or null for her own), n, id, tab ('main' | 'A' | 'B'),
  //         list + index (where the next block goes), sel (the block being changed), undo, dirty, timer }
  var code = null
  var ALL_BLOCKS = ['note', 'rest', 'repeat', 'part', 'shift']
  var LEN_WORDS = { 1: 'short', 2: 'long', 4: 'longer' }
  function openChallenge(n) {
    var ch = M.CHALLENGES[n]
    show('coder')
    code = { prog: tries[ch.id] || M.cleanProgram({ name: ch.title }), ch: ch, n: n, id: null, tab: 'main', undo: [], sel: null }
    tries[ch.id] = code.prog
    startCoder()
    el('coderSay').textContent = ch.say
  }
  function openProgram(id) {
    show('coder')
    code = { prog: programs[id], ch: null, n: -1, id: id, tab: 'main', undo: [], sel: null, dirty: false, timer: null }
    startCoder()
    el('coderSay').textContent = M.blockCount(code.prog) ? 'Tap a block to change it. Tap ＋ to choose where the next one goes.' : 'Tap a note below to add your first block.'
  }
  function startCoder() {
    var own = !code.ch
    el('coderTitle').hidden = own; el('codeName').hidden = !own
    el('coderTitle').textContent = own ? '' : (code.n + 1) + '. ' + code.ch.title
    el('codeName').value = code.prog.name
    el('hearGoal').hidden = own; el('hearGoal').textContent = '🔊 Hear the goal'
    el('coderNext').hidden = true
    el('coderSpeed').hidden = !own; el('coderSound').hidden = !own; el('coderDelete').hidden = !own
    el('coderPlay').textContent = '▶ Play'
    if (own) {
      seg(el('cdTempo'), [[80, 'Slow'], [110, 'Medium'], [140, 'Fast']], function () { return code.prog.tempo }, function (v) { code.prog.tempo = v; codeChanged(true) })
      seg(el('cdInst'), M.INSTRUMENTS.map(function (i) { return [i, INST_NAMES[i]] }), function () { return code.prog.inst }, function (v) { code.prog.inst = v; Sound.note(67, 0.4, v); codeChanged(true) })
    }
    el('coderCode').setAttribute('aria-pressed', String(progress.code.showCode))
    el('codeView').hidden = !progress.code.showCode
    setTab('main')
  }
  function offers(kind) { return !code.ch || code.ch.blocks.indexOf(kind) >= 0 }
  function listOf(tab) { return tab === 'main' ? code.prog.main : code.prog.parts[tab] }
  function setTab(tab) {
    code.tab = tab
    code.list = listOf(tab); code.index = code.list.length; code.sel = null
    var tabs = [['main', 'Song']]
    if (offers('part')) for (var i = 0; i < M.PART_NAMES.length; i++) tabs.push([M.PART_NAMES[i], 'Part ' + M.PART_NAMES[i]])
    el('coderTabs').hidden = tabs.length < 2
    seg(el('coderTabs'), tabs, function () { return code.tab }, function (v) { player.stop(); setTab(v) })
    paintCoder()
  }
  /** Where a block lives: { list, index, depth } (depth counts the repeats around it). */
  function locate(block, list, depth) {
    list = list || listOf(code.tab); depth = depth || 0
    for (var i = 0; i < list.length; i++) {
      if (list[i] === block) return { list: list, index: i, depth: depth }
      if (list[i].t === 'repeat') { var found = locate(block, list[i].body, depth + 1); if (found) return found }
    }
    return null
  }
  function depthOf(target, list, depth) {
    list = list || listOf(code.tab); depth = depth || 0
    if (list === target) return depth
    for (var i = 0; i < list.length; i++) if (list[i].t === 'repeat') { var d = depthOf(target, list[i].body, depth + 1); if (d >= 0) return d }
    return -1
  }
  /** Remembers the program as it is, so Undo can bring it back. */
  function remember() {
    code.undo.push(JSON.stringify(code.prog)); if (code.undo.length > 40) code.undo.shift()
  }
  function codeChanged(quiet) {
    el('coderNext').hidden = true
    if (!code.ch) {
      code.dirty = true
      clearTimeout(code.timer)
      code.timer = setTimeout(flushCode, 1200)
    }
    if (!quiet) { player.stop(); paintCoder() }
  }
  function flushCode() {
    if (!code || code.ch || !code.dirty) return
    clearTimeout(code.timer)
    code.dirty = false
    code.prog.name = code.prog.name.trim().slice(0, 30) || 'My code song'
    save('code-' + code.id, code.prog)
  }
  function addBlock(block) {
    if (M.blockCount(code.prog) >= M.CODE_LIMITS.blocks) { el('coderSay').textContent = 'That is as many blocks as fit. Try a Repeat to do more with fewer!'; return }
    remember()
    code.list.splice(code.index, 0, block)
    code.sel = block
    if (block.t === 'repeat') { code.list = block.body; code.index = 0 } // the next block goes inside it
    else code.index++
    if (block.t === 'note') Sound.note(block.n, 0.3, code.prog.inst)
    codeChanged()
  }
  function select(block) {
    var at = locate(block)
    if (!at) return
    code.sel = block; code.list = at.list; code.index = at.index + 1
    if (block.t === 'note') Sound.note(block.n, 0.3, code.prog.inst)
    paintCoder()
  }
  function blockWord(b) {
    if (b.t === 'note') return M.name(b.n) + (M.octave(b.n) === 4 ? '' : ' high') + ', ' + LEN_WORDS[b.len]
    if (b.t === 'rest') return 'Rest, ' + LEN_WORDS[b.len]
    if (b.t === 'repeat') return 'Repeat ' + b.times + ' times'
    if (b.t === 'part') return 'Play Part ' + b.name
    return (b.by > 0 ? 'Higher by ' + b.by : 'Lower by ' + -b.by)
  }
  var blockEls = [] // [block, element] for lighting blocks up while the song plays
  var lineEls = []  // [block, element] for the written code
  function paintCoder() {
    var box = el('program')
    box.textContent = ''
    blockEls = []
    box.appendChild(paintList(listOf(code.tab), true))
    paintBlockEdit(); paintPalette(); paintCode()
    var n = M.blockCount(code.prog), count = el('blockCount')
    count.textContent = code.ch ? n + ' of ' + code.ch.max + (code.ch.max === 1 ? ' block' : ' blocks') : n === 1 ? '1 block' : n + ' blocks'
    count.className = 'count' + (code.ch && n > code.ch.max ? ' over' : '')
    el('coderUndo').disabled = code.undo.length === 0
  }
  function slot(list, index, label) {
    var here = code.list === list && code.index === index
    var b = document.createElement('button')
    b.type = 'button'
    b.className = 'slot' + (here ? ' here' : '')
    b.textContent = '＋'
    b.setAttribute('aria-label', label + (here ? ' (the next block goes here)' : ''))
    b.onclick = function (e) { e.stopPropagation(); code.list = list; code.index = index; code.sel = null; paintCoder() }
    return b
  }
  function paintList(list, root) {
    var row = document.createElement('div')
    row.className = 'blocks' + (root ? ' root' : '')
    for (var i = 0; i < list.length; i++) {
      if (code.list === list && code.index === i && i < list.length) row.appendChild(cursorMark())
      row.appendChild(paintBlock(list[i]))
    }
    row.appendChild(slot(list, list.length, root ? 'Add at the end' : 'Add inside this repeat'))
    return row
  }
  function cursorMark() { var c = document.createElement('span'); c.className = 'cursor'; c.setAttribute('aria-hidden', 'true'); return c }
  function paintBlock(b) {
    var picked = code.sel === b, node
    if (b.t === 'repeat') {
      node = document.createElement('div')
      node.className = 'blk repeat' + (picked ? ' picked' : '')
      var head = document.createElement('button')
      head.type = 'button'; head.className = 'repeat-head'
      head.textContent = '🔁 Repeat ' + b.times + '×'
      head.setAttribute('aria-label', blockWord(b)); head.setAttribute('aria-pressed', String(picked))
      head.onclick = function () { select(b) }
      node.appendChild(head)
      node.appendChild(paintList(b.body, false))
    } else {
      node = document.createElement('button')
      node.type = 'button'
      node.className = 'blk ' + b.t + (b.t === 'note' ? ' c-' + M.name(b.n).charAt(0) : '') + ((b.t === 'note' || b.t === 'rest') ? ' len' + b.len : '') + (picked ? ' picked' : '')
      node.textContent = b.t === 'note' ? M.name(b.n) + (M.octave(b.n) === 4 ? '' : '′') : b.t === 'rest' ? 'Rest' : b.t === 'part' ? '▶ Part ' + b.name : (b.by > 0 ? '⬆ Higher ' + b.by : '⬇ Lower ' + -b.by)
      node.setAttribute('aria-label', blockWord(b)); node.setAttribute('aria-pressed', String(picked))
      node.onclick = function () { select(b) }
    }
    blockEls.push([b, node])
    return node
  }
  function tool(text, label, fn, off) {
    var b = document.createElement('button')
    b.type = 'button'; b.className = 'plain'; b.textContent = text
    if (label) b.setAttribute('aria-label', label)
    b.disabled = !!off
    b.onclick = fn
    return b
  }
  function change(fn) { remember(); fn(); codeChanged() }
  function paintBlockEdit() {
    var box = el('blockEdit'), b = code.sel
    box.textContent = ''
    if (!b) { var hint = document.createElement('span'); hint.className = 'dim'; hint.textContent = M.blockCount(code.prog) ? 'Tap a block to change it.' : ''; box.appendChild(hint); return }
    var at = locate(b), name = document.createElement('b')
    name.textContent = blockWord(b)
    box.appendChild(name)
    if (b.t === 'note' || b.t === 'rest') {
      var lens = document.createElement('span'); lens.className = 'seg'; lens.setAttribute('role', 'group'); lens.setAttribute('aria-label', 'How long')
      seg(lens, [[1, 'Short'], [2, 'Long'], [4, 'Longer']], function () { return b.len }, function (v) { if (v !== b.len) change(function () { b.len = v }) })
      box.appendChild(lens)
    }
    if (b.t === 'repeat') {
      box.appendChild(tool('−', 'Fewer times', function () { change(function () { b.times-- }) }, b.times <= 2))
      box.appendChild(tool('＋', 'More times', function () { change(function () { b.times++ }) }, b.times >= M.CODE_LIMITS.times))
    }
    if (b.t === 'shift') {
      var step = function (d) { var v = b.by + d; if (v === 0) v += d; return v }
      box.appendChild(tool('⬇', 'Lower', function () { change(function () { b.by = step(-1) }) }, step(-1) < -M.CODE_LIMITS.shift))
      box.appendChild(tool('⬆', 'Higher', function () { change(function () { b.by = step(1) }) }, step(1) > M.CODE_LIMITS.shift))
    }
    box.appendChild(tool('◀ Earlier', 'Move earlier', function () { change(function () { at.list.splice(at.index, 1); at.list.splice(at.index - 1, 0, b); code.index = at.index }) }, at.index === 0))
    box.appendChild(tool('Later ▶', 'Move later', function () { change(function () { at.list.splice(at.index, 1); at.list.splice(at.index + 1, 0, b); code.index = at.index + 2 }) }, at.index >= at.list.length - 1))
    var rm = tool('✕ Remove', 'Remove this block', function () { change(function () { at.list.splice(at.index, 1); code.sel = null; code.list = at.list; code.index = at.index }) })
    rm.className = 'plain danger'
    box.appendChild(rm)
  }
  function paintPalette() {
    var box = el('palette'), depth = depthOf(code.list)
    box.textContent = ''
    var add = function (text, cls, label, make, off) {
      var b = document.createElement('button')
      b.type = 'button'; b.className = 'blk ' + cls; b.textContent = text
      b.setAttribute('aria-label', 'Add ' + label)
      b.disabled = !!off
      b.onclick = function () { addBlock(make()) }
      box.appendChild(b)
    }
    if (offers('note')) M.CODE_NOTES.forEach(function (n) {
      add(M.name(n) + (M.octave(n) === 4 ? '' : '′'), 'note c-' + M.name(n).charAt(0), M.name(n) + (M.octave(n) === 4 ? '' : ' high'), function () { return { t: 'note', n: n, len: 1 } })
    })
    if (offers('rest')) add('Rest', 'rest', 'a rest', function () { return { t: 'rest', len: 1 } })
    if (offers('repeat')) add('🔁 Repeat', 'repeat-add', 'a repeat', function () { return { t: 'repeat', times: 2, body: [] } }, depth >= M.CODE_LIMITS.depth)
    if (offers('part') && code.tab === 'main') M.PART_NAMES.forEach(function (p) { add('▶ Part ' + p, 'part', 'play Part ' + p, function () { return { t: 'part', name: p } }) })
    if (offers('shift')) {
      add('⬆ Higher', 'shift', 'higher', function () { return { t: 'shift', by: 1 } })
      add('⬇ Lower', 'shift', 'lower', function () { return { t: 'shift', by: -1 } })
    }
  }
  function paintCode() {
    var box = el('codeView')
    lineEls = []
    if (box.hidden) return
    box.textContent = ''
    var lines = M.toCode(code.prog)
    if (!lines.length) { var none = document.createElement('p'); none.className = 'dim'; none.textContent = 'Your blocks show up here as written code.'; box.appendChild(none) }
    lines.forEach(function (l) {
      var d = document.createElement('div')
      d.className = 'line' + (l.block && l.block === code.sel ? ' picked' : '')
      d.style.paddingLeft = (8 + l.indent * 22) + 'px'
      d.textContent = l.text
      box.appendChild(d)
      if (l.block) lineEls.push([l.block, d])
    })
  }
  function light(chain) {
    var i
    for (i = 0; i < blockEls.length; i++) blockEls[i][1].classList.toggle('playing', chain.indexOf(blockEls[i][0]) >= 0)
    for (i = 0; i < lineEls.length; i++) lineEls[i][1].classList.toggle('playing', chain.indexOf(lineEls[i][0]) >= 0)
  }
  el('coderPlay').onclick = function () {
    if (!code) return
    if (player.timer) { player.stop(); return }
    var out = M.compile(code.prog), next = 0, say = el('coderSay'), tune = { tempo: code.prog.tempo, inst: code.prog.inst, notes: out.notes }
    var lastStep = -1, end = M.songEnd(tune), mine = code
    var ok = player.play(tune, function (step) {
      var chain = null
      lastStep = step
      while (next < out.marks.length && out.marks[next][0] <= step) chain = out.marks[next++][1]
      if (chain) light(chain)
    }, function () {
      el('coderPlay').textContent = '▶ Play'
      light([])
      if (code === mine && lastStep >= end - 1) afterPlay(out) // only a song heard to the end is checked
    })
    if (ok) { el('coderPlay').textContent = '■ Stop'; el('coderNext').hidden = true }
    else say.textContent = code.ch ? code.ch.say : 'Add some note blocks first, then tap Play.'
  }
  function afterPlay(out) {
    var say = el('coderSay')
    if (!code) return
    if (!code.ch) { if (out.cut) say.textContent = 'That song is so long it stops early. Fewer repeats will fit.'; return }
    var result = M.judge(code.ch, code.prog)
    if (result === 'wrong') { say.textContent = 'Not the goal tune yet. Hear the goal again and compare.'; return }
    if (result === 'long') { say.textContent = 'That is the tune! Now make it with ' + code.ch.max + ' blocks or fewer.'; return }
    var first = !progress.code.done[code.ch.id]
    progress.code.done[code.ch.id] = true
    if (first) saveProgress()
    Sound.yes()
    var last = code.n >= M.CHALLENGES.length - 1
    say.textContent = last ? 'You solved the last challenge! Now code a song of your own.' : 'You did it! ' + (code.ch.max > 1 && M.blockCount(code.prog) < code.ch.max ? 'And with fewer blocks than allowed!' : 'That is exactly the goal tune.')
    el('coderNext').hidden = last
  }
  el('coderNext').onclick = function () { if (code && code.ch && code.n < M.CHALLENGES.length - 1) openChallenge(code.n + 1) }
  el('hearGoal').onclick = function () {
    if (!code || !code.ch) return
    var btn = el('hearGoal')
    if (btn.textContent === '■ Stop') { player.stop(); return }
    if (player.play({ tempo: 110, inst: 'piano', notes: M.goalOf(code.ch) }, null, function () { btn.textContent = '🔊 Hear the goal' })) btn.textContent = '■ Stop'
  }
  el('coderUndo').onclick = function () {
    if (!code || !code.undo.length) return
    var back = M.cleanProgram(JSON.parse(code.undo.pop()))
    code.prog.main = back.main; code.prog.parts = back.parts
    code.list = listOf(code.tab); code.index = code.list.length; code.sel = null
    codeChanged()
  }
  el('coderCode').onclick = function () {
    progress.code.showCode = !progress.code.showCode
    el('coderCode').setAttribute('aria-pressed', String(progress.code.showCode))
    el('codeView').hidden = !progress.code.showCode
    saveProgress()
    paintCode()
  }
  el('codeName').addEventListener('input', function () { if (code && !code.ch) { code.prog.name = el('codeName').value; codeChanged(true) } })
  el('coderBack').onclick = function () { show('code') }
  twoTaps(el('coderDelete'), 'Tap again to delete', function () {
    if (!code || code.ch) return
    var id = code.id
    clearTimeout(code.timer); code = null
    delete programs[id]
    save('code-' + id, null)
    show('code')
  })

  // ---------- Echo ----------
  var echoKeys = null, echo = null // { tune, pos, phase, missed, helped }
  function openEcho() {
    if (!echoKeys) {
      echoKeys = Keys(el('echoKeys'), {
        lo: 60, hi: 72, labels: true, glide: false,
        onDown: function (midi, finger) { Sound.down(finger, midi, 'piano'); echoAnswer(midi) },
        onUp: function (midi, finger) { Sound.up(finger) }
      })
      el('echoAgain').onclick = function () { if (echo) echoListen(false) }
      el('echoShow').onclick = function () { if (echo) { echo.helped = true; echoListen(true) } }
    }
    levelPicker(el('echoLevel'), function () { return progress.echo.level }, M.ECHO.length, function (v) { progress.echo = { level: v, streak: 0, misses: 0 }; saveProgress(); echoNew() })
    echoNew()
  }
  function echoNew() {
    clearTimers()
    echo = { tune: M.echoTune(progress.echo.level, Math.random), pos: 0, phase: 'listen', missed: false, helped: false }
    echoKeys.unmark('lit'); echoKeys.unmark('good'); echoKeys.unmark('show')
    later(function () { echoListen(false) }, 500)
  }
  function echoDots() {
    var s = ''
    for (var i = 0; i < echo.tune.length; i++) s += i < echo.pos ? '●' : '○'
    el('echoDots').textContent = s
  }
  function echoListen(withLights) {
    clearTimers()
    echoKeys.unmark('lit'); echoKeys.unmark('show')
    var def = M.ECHO[progress.echo.level - 1], gap = progress.echo.level >= 8 ? 480 : 600
    var lights = withLights || def.lights
    echo.phase = 'listen'; echo.pos = 0
    el('echoSay').textContent = lights ? 'Watch and listen…' : 'Listen…'
    echoDots()
    echo.tune.forEach(function (midi, i) {
      later(function () {
        Sound.note(midi, gap * 0.85 / 1000, 'piano')
        if (lights) echoKeys.flash(midi, 'lit', gap * 0.8)
      }, i * gap)
    })
    later(function () {
      echo.phase = 'play'
      el('echoSay').textContent = 'Your turn! Play it back.'
      if (!lights) echoKeys.mark(echo.tune[0], 'show') // by ear: just where it starts
    }, echo.tune.length * gap + 100)
  }
  function echoAnswer(midi) {
    if (!echo || echo.phase !== 'play') return
    echoKeys.unmark('show')
    if (midi === echo.tune[echo.pos]) {
      echo.pos++
      echoDots()
      if (echo.pos < echo.tune.length) return
      echo.phase = 'done'
      var moved = ''
      if (!echo.missed && !echo.helped) { progress.echo = M.track(progress.echo, true, M.ECHO.length); moved = progress.echo.moved; delete progress.echo.moved; saveProgress() }
      el('echoSay').textContent = moved === 'up' ? 'You got it! On to level ' + progress.echo.level + '.' : 'You got it!'
      later(function () { Sound.yes() }, 250)
      later(function () { levelPicker(el('echoLevel'), function () { return progress.echo.level }, M.ECHO.length, function (v) { progress.echo = { level: v, streak: 0, misses: 0 }; saveProgress(); echoNew() }); echoNew() }, 1500)
      return
    }
    // Not that one: show the right key, then play the tune again.
    echo.phase = 'listen'
    echoKeys.flash(echo.tune[echo.pos], 'show', 1100)
    var movedDown = ''
    if (!echo.missed) { echo.missed = true; progress.echo = M.track(progress.echo, false, M.ECHO.length); movedDown = progress.echo.moved; delete progress.echo.moved; saveProgress() }
    if (movedDown === 'down') {
      el('echoSay').textContent = 'Let’s warm up with an easier one.'
      later(function () { levelPicker(el('echoLevel'), function () { return progress.echo.level }, M.ECHO.length, function (v) { progress.echo = { level: v, streak: 0, misses: 0 }; saveProgress(); echoNew() }); echoNew() }, 1500)
      return
    }
    el('echoSay').textContent = 'Almost! Listen again.'
    later(function () { echoListen(false) }, 1300)
  }

  // ---------- Read Notes ----------
  var readKeys = null, read = null // { note, clef, first, helped, waiting }
  var HELP = {
    treble: 'Lines, bottom to top: E G B D F. Spaces spell F A C E. Middle C sits on its own little line below.',
    bass: 'Lines, bottom to top: G B D F A. Spaces: A C E G. Middle C sits on its own little line above.'
  }
  function readPicker() {
    levelPicker(el('readLevel'), function () { return progress.read.level }, M.READ.length, function (v) {
      progress.read.level = v; progress.read.streak = 0; progress.read.misses = 0
      saveProgress(); readSetUp(); readNext()
    })
  }
  function openRead() {
    if (!readKeys) {
      readKeys = Keys(el('readKeys'), {
        lo: 60, hi: 72, labels: true, glide: false,
        onDown: function (midi, finger) { Sound.down(finger, midi, 'piano'); readAnswer(midi) },
        onUp: function (midi, finger) { Sound.up(finger) }
      })
      el('readHint').onclick = function () {
        if (!read) return
        read.helped = true
        readKeys.labels(true)
        el('readHelp').textContent = HELP[read.clef]
        el('readHelp').hidden = false
      }
    }
    readPicker(); readSetUp(); readNext()
  }
  function readSetUp() {
    var def = M.READ[progress.read.level - 1]
    readKeys.range(def.lo, def.hi)
  }
  function readNext() {
    clearTimers()
    var level = progress.read.level, def = M.READ[level - 1]
    var note = M.readNote(level, read ? read.note : null, progress.read.weak, Math.random)
    read = { note: note, clef: M.clefFor(level, note, Math.random), first: true, helped: false, waiting: true }
    readKeys.unmark('good'); readKeys.unmark('show')
    readKeys.labels(def.labels)
    el('readHelp').hidden = true
    el('readStaff').innerHTML = staffSVG(read.clef, note)
    el('readSay').textContent = 'Which key is this note?'
  }
  function readAnswer(midi) {
    if (!read || !read.waiting) return
    var weak = progress.read.weak
    if (midi === read.note) {
      read.waiting = false
      readKeys.unmark('show'); readKeys.mark(midi, 'good')
      var moved = ''
      if (read.first && !read.helped) {
        progress.read = M.track(progress.read, true, M.READ.length) // track() keeps level, streak and misses
        moved = progress.read.moved; delete progress.read.moved
        if (weak[midi]) { weak[midi]--; if (!weak[midi]) delete weak[midi] }
      }
      progress.read.weak = weak
      saveProgress()
      el('readSay').textContent = moved === 'up' ? 'Yes, that’s ' + noteWord(midi) + '! On to level ' + progress.read.level + '.' : 'Yes, that’s ' + noteWord(midi) + '!'
      later(function () { Sound.yes() }, 300)
      later(function () { if (moved) { readPicker(); readSetUp() } readNext() }, moved ? 1700 : 1100)
      return
    }
    // Not that one: say which key she pressed, show the right one, and wait for it.
    el('readSay').textContent = 'That key is ' + noteWord(midi) + '. Try the marked one.'
    readKeys.mark(read.note, 'show')
    if (read.first) {
      read.first = false
      weak[read.note] = Math.min(3, (weak[read.note] || 0) + 1)
      progress.read = M.track(progress.read, false, M.READ.length)
      var down = progress.read.moved === 'down'
      delete progress.read.moved
      progress.read.weak = weak
      saveProgress()
      if (down) { readPicker(); later(function () { readSetUp(); readNext(); el('readSay').textContent = 'Let’s practice some easier ones. Which key is this note?' }, 1600); read.waiting = false }
    }
  }

  // ---------- Start ----------
  // Sound needs a tap first; any touch anywhere wakes it.
  var wake = function () { Sound.unlock() }
  document.addEventListener('pointerdown', wake, true)
  document.addEventListener('touchend', wake, true)
  document.addEventListener('click', wake, true)
  document.addEventListener('keydown', wake, true)
  window.addEventListener('resize', function () {
    if (screen === 'piano' && pianoKeys) { pianoLo = Math.min(pianoLo, wide() ? 60 : 72); var r = pianoRange(); pianoKeys.range(r[0], r[1]); paintOctaves() }
    if (screen === 'maker' && cur) paintGrid()
  })

  function cleanProgress(p) {
    var out = { echo: { level: 1, streak: 0, misses: 0 }, read: { level: 1, streak: 0, misses: 0, weak: {} }, piano: { inst: 'piano', labels: true }, code: { done: {}, showCode: false } }
    if (!p || typeof p !== 'object') return out
    var lvl = function (v, max) { return typeof v === 'number' && v >= 1 && v <= max ? Math.floor(v) : 1 }
    if (p.echo) out.echo.level = lvl(p.echo.level, M.ECHO.length)
    if (p.read) {
      out.read.level = lvl(p.read.level, M.READ.length)
      if (p.read.weak && typeof p.read.weak === 'object') for (var k in p.read.weak) if (typeof p.read.weak[k] === 'number' && p.read.weak[k] > 0) out.read.weak[k] = Math.min(3, Math.floor(p.read.weak[k]))
    }
    if (p.piano) { if (M.INSTRUMENTS.indexOf(p.piano.inst) >= 0) out.piano.inst = p.piano.inst; out.piano.labels = p.piano.labels !== false }
    if (p.code && typeof p.code === 'object') {
      for (var c = 0; c < M.CHALLENGES.length; c++) if (p.code.done && p.code.done[M.CHALLENGES[c].id]) out.code.done[M.CHALLENGES[c].id] = true
      out.code.showCode = p.code.showCode === true
    }
    return out
  }

  // Show Home right away; when Kinwall answers, bring back this person's songs and levels.
  show('home')
  Kinwall.ready().then(function (c) {
    ctx = c
    var size = { s: 0.9, m: 1, l: 1.15, xl: 1.3 }[c.textScale] || 1
    document.documentElement.style.fontSize = Math.round(16 * size) + 'px'
    if (c.reducedMotion) document.documentElement.className += ' still'
    return Kinwall.load()
  }).then(function (saved) {
    saved = saved || {}
    var made = songs, coded = programs // anything made before the saved things arrived is kept
    songs = {}; programs = {}
    for (var key in saved) {
      if (key.indexOf('code-') === 0) { var prog = M.cleanProgram(saved[key]); if (prog) programs[key.slice(5)] = prog }
      if (key.indexOf('song-') !== 0) continue
      var song = M.cleanSong(saved[key])
      if (song) songs[key.slice(5)] = song
    }
    connected = true
    for (var id in made) { songs[id] = made[id]; save('song-' + id, made[id]) }
    for (var cid in coded) { programs[cid] = coded[cid]; save('code-' + cid, coded[cid]) }
    if (saved.progress) progress = cleanProgress(saved.progress)
    if (screen === 'home') paintHome()
    if (screen === 'songs') paintSongs()
    if (screen === 'code') paintCodeHub()
  }).catch(function () { /* no Kinwall: play without saving */ })
})()
