# Music Studio

A Kinwall activity for young musicians, ages 6 and up. Everything is saved for each person.

- **Song Maker:** tap a grid to write a song, pick its speed and sound, play it back and keep up to 24 songs.
- **Code a Song:** snap blocks together to program music. Thirteen challenges teach steps in order, repeats, repeats inside repeats, named parts and a "higher/lower" variable; each has a block limit that makes the idea worth using. A free studio keeps up to 12 code songs, and **See the code** shows the same program as JavaScript, lit up line by line as it plays.
- **Piano:** a playable keyboard (several fingers at once) that shows each note on the staff.
- **Echo:** hear a tune and play it back. Twelve levels, from three lit keys to seven notes by ear.
- **Read Notes:** a note on the staff, answered on the keys. Ten levels, treble clef first, then bass.

The two games move up a level after three right in a row and ease off after three misses, and the
player can pick any level herself.

- `music.js`: notes, the staff, levels and songs (tested by `node --test test/logic.test.js`).
- `audio.js`: the sound, made with Web Audio. `app.js`: the screens. `kinwall.js`: Kinwall's SDK, unchanged.
- Preview: `python3 -m http.server 8000`, then open http://localhost:8000/dev/.
- Package: `scripts/package.sh` builds `kinwall-plugin.zip`.

## Installing and updating

In Kinwall (self-hosted), go to **Activities → Get more activities → From anywhere** and add this
repository's link. Kinwall installs the `kinwall-plugin.zip` attached to the newest release, and
**Update** fetches the next one. Saved songs and progress are kept across updates.

## Releasing a new version

1. Change `version` in `kinwall-plugin.json` (the `id` never changes).
2. Commit, then tag and push: `git tag v1.2.0 && git push origin main v1.2.0`.

The Release workflow runs the tests, builds the package and publishes the release.

Built from [kinwall-plugin-hello-world](https://github.com/JohnDuprey/kinwall-plugin-hello-world).
