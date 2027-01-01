# Friend Frequency

A mind-reading party game. Every card has two opposite ends, like **Freezing** and **Scorching**.
A target is hidden somewhere on the dial between them. One player, the Psychic, sees the target and
gives one clue. Their friends turn the dial to where they think the clue points. The closer the
needle, the more points.

## Two ways to set it up
- **TV + phones.** Open `/tv` on a TV or laptop. It shows a QR code and a four-letter code. Phones
  scan the code, or open `/` and type it in. The big dial, the reveal and the sound are on the TV.
- **Phones only.** On a phone, open `/`, tap **Start a new game**, then **Phones only**. That phone
  shows the code and a QR code for everyone else. Every phone has the full dial, so no TV is needed.
  A TV can still show a phones-only game later: open `/tv` and choose **Show a phone's game**.

## Two ways to play
- **Two teams** (2 or more players, one or more per team). On a team of one's turn, the other team turns
  the dial for them and nobody calls left or right. Teams take turns. The other team calls whether the target is
  left or right of the needle for 1 point. The team that goes second starts with 1 point. Hit the
  middle while still behind and your team goes again. First to 10 wins (or 7, 15, or any number from 2 to 99); a tie goes to
  sudden death.
- **All together** (2 or more players). Everyone is one team and plays 7 cards (or 5, or 10). The
  middle of the target is worth 3 and adds a bonus card. A rating at the end says how in tune you are.

Points: the middle slice of the target is worth 4, the slices beside it 3, the outer ones 2.

## How a round goes
1. The Psychic's phone offers five cards (in an After Dark game, three spicy and two regular). They pick one.
2. The Psychic sees the target and types one clue (or taps "I said it out loud").
3. Their friends drag the needle on their phones. It is one shared dial: everyone sees it move.
   Anyone guessing taps **Lock it in**, which starts a 3-second countdown a teammate can stop.
4. With two teams, the other team taps Left or Right and locks that in the same way.
5. The cover opens. After a few seconds anyone can tap **Next round**.

The first person in is the host. The host (or the TV that started the room) picks the settings,
starts the game, can pass the Psychic role on if someone steps away, skip a stuck round and end the
game. The TV keys: space or Enter = the main button, M = sound.

## Admin controls
The phone menu (≡) has an **Admin controls** button, unlocked with a PIN. Set the PIN on the server
as the `ADMIN_PIN` environment variable (on Render: the service's Environment tab). It is never
stored in the code. With no `ADMIN_PIN` set, admin controls stay locked. An unlocked phone can do
everything the host can, plus: kick or block players, move them between teams, rename them, make
someone host, adjust scores, deal a round again, skip a round, and open the cover early.

## Run it
```
npm install
npm start        # http://localhost:3000/tv
npm test         # plays whole games against the server
```
On Render: Node web service, build `npm install`, start `node server.js` (see `render.yaml`).

## Files
- `server.js` — rooms, cards, the hidden target, scoring. Only the Psychic's phone is sent the target before the reveal.
- `deck.js` — every card, one per line: `Left end | Right end`. Add lines to add cards.
- `rules.js` — the dial, the points, team colours and setting choices, shared by server and pages.
- `common.js` — shared by both pages: the connection, the dial drawing, sounds, pop-ups.
- `index.html` — the phone page. `tv.html` — the TV page. `style.css` — the look.
- `test/play.js` — the tests.

A game survives a server restart: the TV that started the room and every phone hold a sealed copy
of the room and hand it back when the server returns.

The cards were written for this game. Friend Frequency is a fan-made game for playing with friends
and is not affiliated with any published board game.

## Ending a game from the launcher

The Game Night launcher has a "Manage running games" panel. With the admin PIN (the same `ADMIN_PIN`
environment variable) it lists the rooms open on this server and can end them. `ended-rooms.js` is the
server's half (`POST /admin/rooms`, `POST /admin/end`, and the `/ended` page) and `ended.js` is the half
in the pages. Both files are the same in every game: change them everywhere or nowhere.
`node test/ended.js` checks it.
