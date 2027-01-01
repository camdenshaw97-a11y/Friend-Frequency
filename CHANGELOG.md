# Changelog

## 1.8.0 (January 1, 2027)

- The launcher's "Manage running games" panel can now watch this game: with the admin PIN it opens the TV's
  view of a room, without sound and without any controls. A watcher doesn't count as a TV or a player.

## 1.7.0 (January 1, 2027)

- Game Night's launcher can now end a game that was left running. With the admin PIN, its "Manage running
  games" panel lists the rooms open here and ends any of them. Every TV and phone in an ended room shows
  "This game was ended" and forgets it, so the room can't come back by itself. Saved games are kept.
- The same panel shows who is connected right now, by name.

## 1.6.0 (December 26, 2026)

**A walkthrough for first-time hosts**
- The TV now walks people through the start, one step at a time: whoever is in charge scans in first, then everyone else joins,
  and it says who has to tap start. It leaves by itself when the game starts.
- On the phone in charge, a card says what to do next, with a start button when the game is ready.
- "Skip the walkthrough" (TV) and "Hide" (phone) are remembered. A small button brings it back.
- Opening the TV page on a phone now offers to set that phone up as the TV, full screen, from Game Night.
- It is the same file, guide.js, in every game. It only reads the lobby and presses its buttons.

## 1.5.0 (December 17, 2026)

- **Player profiles.** A phone with a Game Night profile now shows a "Play as" switch on the join screen: Guest (the default) or the player's own profile. Phones without a profile get a small "Track your stats" link to the hub.
- When a game ends, the results of everyone who played as their profile are saved to their stats on the Game Night hub (win or loss, score, and a few numbers from this game). Guests and bots are never saved, and nothing is sent when nobody played as a profile.
- Saving needs `RESULTS_KEY` on Render (the `game-night-profiles` env group). Without it the game plays exactly as before.
- Shared code: `profiles.js` (the server side) and the "Game Night profiles" block at the end of `common.js`. Master copies live in the Game-Night repo under `profiles/`.

## 1.4.0 (December 17, 2026)

**Back to Game Night**
- Every phone and TV page now has a way back to the Game Night page (friendgamenight.onrender.com) to switch games. It is the same in every game on Game Night.
- Phone: a small house button in the top bar, next to the **?** and **menu** buttons while you're in a game, and in the top-left corner on the join screen.
- TV: a "Game Night" tab at the top. It fades away after a few seconds so it stays off the screen, and comes back when you move the mouse.
- If the page is in a room it asks first ("Switch games?"), since leaving takes this phone out of the game, or takes the big screen away. On the join screen it goes straight back.
- On narrow phones the logo in the top bar is a little smaller so the code and all three buttons fit.

## 1.3.1 (December 11, 2026)

**Join a game list**
- The Game Night page's "Join a game" list no longer offers a room that everyone has left. The `/rooms` list now counts only the phones connected right now, and leaves off a room with no phone and no TV open. Before, a finished or abandoned game stayed on the list, with its old player count, for up to 45 minutes.

## 1.3.0 (December 11, 2026)
- "Play to" can now be any number of points from 2 to 99, not just 7, 10 or 15. Tapping it (on the host's phone or the TV) opens a small panel with the three quick choices and a box to type your own number.
- `npm test`: 155 checks, including made-up numbers being refused and a custom target reaching every screen.

## 1.2.0 (December 11, 2026)

**Join from the Game Night page**
- Every room code now starts with this game's own letter, **R** (for example RKMT). The other
  three letters are still random. That first letter is how the Game Night page
  (friendgamenight.onrender.com) knows which game a code belongs to, so a friend can tap
  "Join a game" there, type the code, and land in this room without being sent this game's link.
- New `/rooms` address: lists the rooms open right now (code, how many people are in, and whether
  the game has started; no names) for that "Join a game" button. Only the Game Night page may read
  it from another site. Rooms quiet for 45 minutes are left off the list.
- Nothing else changed: same rules, same screens.

## 1.1.0 (December 11, 2026)
- The Psychic now picks from five cards each round instead of two. The cards they pass on go back to the bottom of the pile. On phones the five cards sit in a tighter list so they all fit on screen, even on a small phone.
- In an After Dark game, three of the five are spicy and two are regular, for as long as the spicy ones last.
- 130 new After Dark cards, all written for this game (210 After Dark cards now, 442 in all). They lean spicier than the first batch: innuendo and dating, nothing graphic.
- Fixed: skipping or passing a round after the card was picked could put the unpicked card back in the pile twice.
- `npm test`: 154 checks.

## 1.0.1 (December 5, 2026)
- A team can now be a single player (it needed two before), so two people can play one against one.
- When a team of one has the Psychic, the other team turns the dial for them, the points still go to the Psychic's team, and nobody calls left or right that round. This is worked out from who is on the team at that moment.
- The phones and the TV say who is turning the dial for whom, and How to play explains it.
- `npm test`: 152 checks, including a one-against-one game.

## 1.0.0 (December 5, 2026)
First version.
- Two ways to set up: TV + phones, or phones only (every phone has the full dial). A TV can show a phones-only game by its code.
- Two ways to play: two teams (first to 7, 10 or 15, with left-or-right calls, the catch-up rule and sudden death) or all together (5, 7 or 10 cards, bonus cards, a rating at the end).
- One shared dial that every guesser can drag, with a 3-second lock-in countdown a teammate can stop.
- 312 original cards: 232 family-friendly and 80 After Dark (PG-13). The Psychic picks between two cards each round.
- Typed clues shown on every screen, or "I said it out loud".
- Host tools: pass the Psychic role, skip a round, end the game. PIN-protected admin controls on phones.
- Awards and a round-by-round scoresheet with a small picture of every dial.
- Rejoin by reopening the page or typing the same name. A game survives a server restart.
