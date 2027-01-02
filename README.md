# Dirtline

Mountain bike real mountains in your browser: lift-served bike parks at ski resorts and trail networks worldwide,
rebuilt in 3D from open map data. **Play:** https://lostak.github.io/dirtline/

Spin the globe, pick a featured bike park, any ski area pin or any spot you zoom in on, and ride. The ground is real
terrain with aerial imagery draped on it, the trails, ski runs and lifts are where OpenStreetMap has them, and the forest
is planted where the imagery shows trees. Free-ride up to 6.5 km from where you drop in, take the chairlift up, or pick a
named trail for a timed run against your own ghost.

## Fun maps

Four made-up islands beside the real mountains: Airtime Island (jump lines), Cinder Cone (a volcano), Sidewinder Canyon (a
natural halfpipe) and Corkscrew Peak (berms). They are worked out in the page (`src/funmaps.js`), so they need no map server.
The portal build starts new players on Airtime Island.

Cinder Cone is volcanic (`src/ash.js`, `src/lava.js`): wherever its picture from above shows no green, the ground is black ash and red cinder with clinkers on it, and next to nothing grows there. A lake of lava lies in the crater, *Devil's Bowl* runs down the inside to it, steam stands round it, and after dark its glow lights the crater's walls. Ride in and you are back on its shore.

## Riding

| | Keyboard | Touch |
|---|---|---|
| Pedal / brake | W / S (or ↑ ↓) | left pad up / down, BRAKE |
| Steer | A / D | left pad left / right |
| Hop | hold Space to load, release to pop | hold HOP, release |
| High five, wave | G puts a hand up; more signs in the Riders panel | chat button, 🙌 or 👋 |
| Manual | hold J and pull S; W and S balance, let go of J to set it down | hold PUMP and pull the pad down; up and down balance |
| In the air | W/S nose down/up, A/D spin, J whip | pad + TRICK |
| Tricks in the air | tap J: barspin; A or D and tap J: tailwhip; W and hold J: superman; S and hold J: no-hander (all in Rider, Tricks) | the same with the pad and TRICK |
| Lift | E at the bottom station, E again to skip to the top; drag to look around | tap the prompt, then Skip to top; drag to look around |
| Trails, map, riders, camera | T, M, P, C (Esc: back to the globe) | buttons top right |
| Replay and photo | V (in a replay: Space, ← →, C, F, R to film it) | replay button top right |

**A game controller does everything**: the D-pad up takes the lift or whatever else is offered, down is once more, left puts a hand up, and held to the right it starts the run
again. Menu (Options, +) opens the trails, and LB and RB go on to the map, the riders, your progress and the settings. In any menu the D-pad or the left stick goes from button to
button, A presses the one that is lit and B goes back; on the trail map and the globe the right stick moves the map, the triggers zoom and X takes the spot in the middle. Riding, the
right stick looks round you, and behind you when it is pulled back (dragging the view does the same with a mouse or a finger). Every tip and title then names the buttons of
the controller you hold, Xbox, PlayStation or Nintendo (`src/padmenu.js`, checked in `tests/padmenu.accuracy.test.js` and `tests/browser/couch.smoke.mjs`).

With *Rumble* on *Trail* you feel the ground through it: roots thump, loose ground buzzes, boards hum, a locked wheel
chatters in the brake trigger (where the controller has a motor there), and in the air it goes quiet. A phone ticks at the hard roots. *Landings* keeps to landings
and crashes (`src/pad.js`, checked in `tests/pad.test.js` and `tests/browser/pad.smoke.mjs`).

**Your controls your way** (Settings, Controls): *Your keys* gives anything you do another key. Press the button, then the key; what that key did changes places with it, so nothing is
left without one, and a key the browser or Windows keeps for itself is refused with the reason. Every tip, title and list then names your key, and calls it what your keyboard
has printed on it: a French one reads Z Q S D where an English one reads W A S D. *Steering* is calm, normal or quick: how fast the bars come round, never how far. On a phone the
*Steering pad* goes under the thumb you like, and the buttons under the other (`src/ownkeys.js`, `src/keypanel.js`, checked in `tests/ownkeys.accuracy.test.js` and
`tests/browser/keys.smoke.mjs`).

Landing angle matters: match the slope you land on. Trail assist (on by default) helps hold the line on trails;
auto-level in the air can be turned off for full control. Trees are solid.

**Air bag**: for what you dare not try on dirt. *Practise on an air bag* (Rider, Tricks) or *Put up an air bag* (Riders, or the
chat button on a phone) sets a kicker and a long inflated landing on the nearest open slope, with a run-up as long as that hill
needs. A trick that would have been landed counts; any other puts you into the air, and the game says what was missing ("Backflip
45° short"). Everyone who rides with you sees it and can land on it too. It stands for twenty minutes (`src/airbag.js`,
`src/airbag-look.js`, checked in `tests/airbag.accuracy.test.js` and `tests/browser/bag.smoke.mjs`).

**The way on**: the first button of the card after a run (O) leads to the next trail: one you have not ridden, near by, and as hard as suits the run you
just had (a grade up after a clean silver, a grade down after crashes without a medal). With all of them ridden it names the medals you lack, and on a made-up map the
next one, then a real mountain (`src/onward.js`, checked in `tests/onward.accuracy.test.js` and `tests/browser/goals.smoke.mjs`). The tutorial goes along with a first
run: nothing in it asks you to leave the trail or to stop (`src/tutorial.js`, `tests/tutorial.accuracy.test.js`).

**The coach**: after a timed run the result card names up to three places where your time went, what each cost and why: braked too early, came in too
fast, rode the longer line, or stopped. It holds your run against the rider you raced, else your own best, else a run that takes gold. *Practise* puts you just
before that place, rolling as fast as they were, with their ghost beside you and their line on the ground; only that stretch is timed, and the button (Z) gives
you another try (`src/coach.js`, checked in `tests/coach.accuracy.test.js` and `tests/browser/coach.smoke.mjs`).

**Braking bumps**: where a trail runs down a straight into a tight corner, everybody brakes, and their wheels have worn ripples into the line. They
grow towards the corner, rattle the fork, and a tyre on them holds less. Brake before them, or ride the smooth edge of the trail. Which corners have them
goes by the trail, the same for everybody; none on easy trails (`src/brakebumps.js`, checked in `tests/brakebumps.accuracy.test.js`).

**Electric bike**: one of the four bikes (Rider, or the Garage), for mountains without a lift. Its motor gives up to 340% on top of your own
pedalling, 600 W and 85 Nm at most (the published figures of a common mid-drive motor), up to 20 mph in North America and 25 km/h elsewhere. An
800 Wh battery lasts some 3,000 m of climbing and is full again at every lift station. The display beside your speed shows both. In the air you
feel its weight, and while a run is timed or a game with friends is on the motor is off, so times compare. Push another bike up a steep climb and
the prompt offers this one, and your own again at the top (`src/emotor.js`, checked in `tests/emotor.accuracy.test.js`).

**Your setup**: under your bike (Rider, or the Garage) you choose its tyres and its springs for the day. Fast tyres roll easily on dry, hard ground and
let go sooner in the loose and the wet; mud tyres, with tall spikes, hold in mud and snow and drag on a dry trail; soft springs carry speed over
roots and stones, firm ones pump, pop and take big landings. The bars beside them show what each gives and takes, and they come straight from the numbers the
bike is ridden by. On a soaked or snowed-in day the prompt offers mud tyres, and on a dry one it takes them off again. A new setup ends a timed
run, like a new bike does (`src/setup.js`, checked in `tests/setup.accuracy.test.js` and `tests/browser/garage.smoke.mjs`).

**The rider's body** follows the ride, without a button. To pedal along or up a climb the trail bike's saddle comes up on its dropper post and the
rider sits down; for anything downhill, fast or rough it drops out of the way and they stand, further back the steeper it gets and the harder
they brake. Slide round a flat bend and the inside foot comes off its pedal and skims ahead of it. Friends, ghosts, replays and riders you meet do the same (`src/posture.js`, checked in `tests/posture.accuracy.test.js`). Every bike
stands on its two tyres, over a crest as in a dip (`World.sit`, checked in `tests/footdown.accuracy.test.js`).

**See-saws**: a plank on a pivot across some woodland trails, most of them on the North Shore and round Whistler. Roll up it slowly: past the
middle it tips under your weight and lets you down the other side; at speed you are off its end before it has turned. It lies with its end down for
whoever comes, from either side. Friends' games and replays work out for themselves how it lies from who is on it, and nothing is sent
(`src/seesaw.js`, checked in `tests/seesaw.accuracy.test.js` and `tests/browser/seesaw.smoke.mjs`).

**Log rides**: a felled tree beside the trail, its top hewn flat, with a ramp of split boards at either end. The trail goes on beside it, so it is yours to
take or leave: steer onto the ramp, let go of the bars, and the bike keeps to the middle; steer hard and you are off it, half a metre down
(`src/logs.js`, checked in `tests/logs.accuracy.test.js` and `tests/browser/log.smoke.mjs`).

**Thunderstorms**: pick *Storm* as the light, or ride in Live light when it storms at the real mountain. Lightning strikes somewhere in the nine kilometres
round you every quarter of a minute or so, lights up the land and the clouds, and its thunder comes as late as sound takes from there; near by it cracks, far
off it rolls. A crew sees the same lightning. It never flickers, and with *reduce motion* on it is a faint glow (`src/storm.js`, `src/storm-look.js`,
checked in `tests/storm.accuracy.test.js`).

**What the land gives back**: below a rock wall your tyres, chain and landings come back off it, as late as sound takes there and back; a canyon rings, and
woods do a little, softly. On an open ridge there is nothing but the wind (`src/space.js`, checked in `tests/space.accuracy.test.js`).

**Up in the sky**: paragliders circle in the thermals and glide from ridge to ridge where people really fly, most over the Alps, on sunny days. When the sun comes out
behind the rain a rainbow stands opposite it, and now and then one far off at the golden hour. By night there are shooting stars, and on the nights of the year's
showers (Perseids, Geminids ...) many more, out of the part of the sky they really come from. A crew sees the same sky (`src/skylife.js`, `src/skylife-look.js`,
checked in `tests/skylife.accuracy.test.js` and `tests/browser/sky.smoke.mjs`).

**Pump track**: a loop of rollers and banked turns in smooth asphalt, 101 m round, on the nearest flat ground (*Set up a pump
track* in Rider, Tricks, or in Riders). Pedal up to speed, then only pump: hold PUMP on the orange, let go over the top. A lap counts
without a turn of the pedals; gold is 13.2 s, and it is the same track on every mountain. Friends see it, ride it and chase you round
it: who joins starts half a lap from the other, and whoever closes the gap has caught them. Trees make room for it and come back after twenty minutes
(`src/pumptrack.js`, `src/pumptrack-look.js`, checked in `tests/pumptrack.accuracy.test.js` and `tests/browser/pump.smoke.mjs`).

## Progress and gear

Lifetime stats (distance, vertical, airtime, top speed, trails, places, tricks), 105 achievements across runs,
trails, vertical, air, tricks, lifts, places, skill and riding together, and rider levels from XP. Achievements and
levels unlock gear in the **Garage** (B): frames (incl. raw alloy, gold, chrome), jerseys, helmets and rims.
Saved in this browser; shaped to sync to an account once sign-in lands.

## Replays and photos

The game records your riding (30 frames a second, the last 10 minutes, in memory only). Press **V** or the replay
button for an instant replay of the last 30 seconds, or **Watch replay** on a result card for the whole run, exactly
as long as its time. Scrub, pause, ¼× / ½× / 2× slow motion and fast forward, and pick a camera: Auto (a director
cutting between chase, trailside, side and drone shots, the same shot for the same moment every time), Chase, Side,
Trail(side), Drone, or Free (drag to orbit the rider, scroll or pinch to zoom). Your tricks are marked above the timeline, the best one starred: tap one to see it again, slowly and from the side. **Photo** (F) renders the moment at
twice the screen's pixels with an optional caption (trail, place, speed, run clock); save it as a PNG or share it
from your phone. The ride waits while you watch: the bike, the run clock and the ghost carry on from where they were.
**Film** (R) makes a video of it: your best trick, ten seconds from where you are, or the whole run (45 s of it at most), tall for
Shorts, Reels and TikTok, wide or square, with your tricks in slow motion, the trail, the trick and your speed written on it, and
the sound of the ride. Save it as an MP4 or share it. It is drawn a picture at a time at 1080 × 1920 (720 × 1280 on Low), however long
each takes, so a slow phone makes the same smooth film as a fast desktop. A replay you watch has the sound of the ride as well.
Whoever rode within 150 m of you is in it where you saw them (`src/company.js`, at most the six nearest): their names are
above the bar, a tap follows that rider, their tricks are on the list with yours, and a photo's caption says who is in it.

**Anybody's run**: the play button beside a name on a trail's leaderboard, or *Watch the record* on the trail map, plays that rider's run with all these cameras,
photos and film. Straight after your own run of the trail the two go down side by side, each to be followed, and the bar says how many seconds lie between them
just there (`src/watchrun.js`, checked in `tests/watchrun.accuracy.test.js` and `tests/browser/watch.smoke.mjs`).

Pure logic in `src/replay.js` (`tests/replay.test.js`); the real game is driven in `tests/browser/replay.smoke.mjs`.
The film: `src/film.js` plans it (what, how time runs, which camera when, the words), `src/ears.js` works out from the recording what the
ride sounded like, `src/filming.js` squeezes it with the browser's own encoders (H.264, or VP9 where there is none; AAC or Opus) and
`src/mp4.js` writes the file (`tests/film.accuracy.test.js`, `tests/browser/film.smoke.mjs`). `src/clock.js` is the clock that water,
clouds, cars and trains go by, so that they keep their own pace in a film.

## Daily challenge

One featured bike park and one named trail a day for everyone (a new one at 00:00 UTC), with its own leaderboard
and the day's light: midday sun, golden hour, overcast or dusk, picked from the date so every rider gets the same.
Every finish is logged in this browser (and synced with your account): your best time, tries and medal for the day,
and your pace (your time against the trail's gold time, so different trails compare). The result card shows the try,
the streak, your pace against your last dailies and a week of medal squares; **Share result** copies a short text
with the squares and a link that opens the same daily. The **Daily** panel (Calendar on the map card, the streak
tile in the Garage, or Calendar on a daily's result card) has today's daily, your streak and pace, bars for the last
14 days and a calendar of every daily with what you did on each day. Past dailies ride as practice under their own
light: the time is kept, but never counts for the streak or the leaderboard.
Pure logic in `src/daily.js` and `src/dailyview.js` (`tests/daily.challenge.test.js`); the real game is driven in
`tests/browser/daily.smoke.mjs` on a desktop and a Pixel 10.

**The weekly cup**: one mountain a week for everybody (Monday 00:00 UTC to the next), three trails down it, and the lowest sum of your best times wins. Ride the
stages in any order and as often as you like; the result card leads on to the next one, and the Daily panel has the table. Mountain, stages and light are worked
out from the date, no mountain comes again within ten weeks, and each stage has a board of its own, so nothing new was needed on the server (`src/cup.js`,
checked in `tests/cup.accuracy.test.js` and `tests/browser/cup.smoke.mjs`).

**The race season**: to ride alone, from the Daily panel. Three classes (Regional, National, World) of five to seven rounds, each on the race track or a flow
line of another mountain. One qualifying run picks the 16 for the final out of 25; the slowest qualifier starts first, so after your run you sit in the hot seat
and watch the rest come down. Points go to the same 24 rivals all season, who each have their strengths, and a podium at the end opens the next class. All of it
is worked out on your device and saved with your progress (`src/season.js`, checked in `tests/season.accuracy.test.js` and `tests/browser/season.smoke.mjs`).

**Larches** are the one conifer that turns: fresh green among the dark spruces in summer, gold in October (no two quite the same gold), bare in winter. They stand where
they really grow, more of them the higher you ride: the inner Alps and most of all round Livigno, planted woods in Nagano, Wales and Scotland, the Kootenays and the
Rockies' last trees. Far hillsides turn with them (`src/larch.js`, checked in `tests/larch.accuracy.test.js`).

## Race your real self

**Your rides** (beside the globe) opens the file of a ride you did for real: GPX, TCX or FIT, from Strava, a watch or a bike computer, chosen or dropped on
the page. The game goes to that mountain and lists the trails you rode, with your real time on each (the time you stood is taken off), and your own ride is
there to race. A way down that is on no map can be built as a trail. The file never leaves the device: its ways down are kept in the browser, twelve
rides at most. What is read and how the times are found: `src/realride.js`, on the screen `src/realui.js`, checked in `tests/realride.accuracy.test.js`
and `tests/browser/real.smoke.mjs`.

## Draw your own trail

**Draw a trail** (on the trail map, and over the Trails list) turns a line drawn down any mountain with a finger or the mouse
into a trail: smoothed, with its length, drop, grade and climbs shown as you draw, over a map with shaded slopes, height lines
and small arrows that point downhill. Choose Flow, Jumps or Natural, name it, and ride it. Or choose **Custom** and build it piece by
piece: pick a jump, a gap, rollers, a drop, a wall ride, a bridge, a log or a see-saw in one of three sizes and tap the line where you want it; drag it
along, tap it away, or let *Surprise me* fill the whole trail. What doesn't fit says why, and the berms make room (`src/pieces.js`, checked in
`tests/pieces.accuracy.test.js` and `tests/browser/own.smoke.mjs`). **Change it** on its card opens a trail again, to ride, alter and ride. It has its own times, ghosts and
leaderboard. **Share it** makes a link that holds the whole trail (some 300 letters, no server), and a group run called on it
builds it for everybody who joins. Always built from its code, so everyone has the same one (`src/drawn.js`; the map's relief
is `src/relief.js`, the buttons `src/maker.js`). Checked in `tests/drawn.accuracy.test.js` and `tests/browser/draw.smoke.mjs`.

In a private crew you can **build one together**: while a friend draws, their line grows on your trail map in their colour, **Join in** puts the
same trail under your own pen, and when one of you builds it you both stand at its top. What two do in the same moment is put together, and
Undo takes back only what was yours (`src/plans.js`, `src/planning.js`; checked in `tests/plans.accuracy.test.js` and `tests/browser/plans.smoke.mjs`).

## Riding together

Everyone riding near the same mountain shares a public room (a ~10 km map cell), so you see other riders live,
with name tags, on the minimap and on the trail map. A friend out of view gets an arrow round your bike with their name and distance. A friend on a lift sits on one of its chairs: get on just after them, or tap Ride to, and you share it. Start a private crew for an invite link and a 6-letter code;
crews stay together wherever each rider starts. Two riders or more can play **Foxtail**: one wears the fox's tail, whoever rides up close gets it, a crash loses it, and the most seconds with someone on your heels wins (`src/foxtail.js`, the tail itself is `src/foxbrush.js`). In **hide and seek** one rider shuts their eyes for forty seconds while the others ride off; no name tag, arrow or map dot tells where they are, only a cowbell every fifteen seconds, and who is found helps to look (`src/hideseek.js`). Or a **dual slalom**: two courses of gates are set side by side on the nearest open slope, everybody rides both, a gate left out costs a second and the lowest total wins; alone you race one of the game's riders (`src/slalom.js`, checked in `tests/slalom.accuracy.test.js` and `tests/browser/slalom.smoke.mjs`). Or a **slopestyle contest**: a course of four to seven big jumps is built down the nearest open slope that is steep enough (nearly every mountain has one), everybody rides it twice with a trick off every jump, and judges give up to 100: 70 for how hard, how high and how clean each jump was, 15 for different tricks, 15 for a run that flows. A trick they have seen already counts less than half, a fall costs seven, and the better run counts; on your own it is for a medal and your best (`src/slopestyle.js`, checked in `tests/slopestyle.accuracy.test.js`, where the real bike rides whole courses, and `tests/browser/show.smoke.mjs`). Or a **race to a spot**: somewhere on the mountain is the finish, there is no course, and the first one there by any line wins; put a mark on the map to choose the spot, tap Next spot to go on from there, or ride alone against a time that starts when you roll off (`src/dash.js`, checked in `tests/dash.accuracy.test.js` and `tests/browser/dash.smoke.mjs`). Anyone can call a **group run** on a trail: the gate drops for
everyone at the same moment and the result card shows the finish order. Ride close behind one another and you are a **train**: a small sign counts the metres and points (more the longer the train), and a jump you all take is worth extra. Any rider you meet on the trail will do. Right behind another rider you are in their **slipstream**: up to 27% less air to push (the measured figure), a bar under your speed shows how much, and it works on rivals in a race too, but not in the daily (`src/slipstream.js`). Side by side you brush shoulders and are eased apart, never off your line (`src/elbow.js`). Reactions (🔥 🤙 👏) pop over your rider.
Uses Supabase Realtime (presence + broadcast) on Dirtline's own free project; positions go out 6 times a second,
only while someone else is in the room.

**Game night** strings five of these games together for two to eight friends: a race to a spot first, slopestyle last, and three others between them, called one after
the other without a tap. Every place is worth points (5, 3, 2, and 1 for riding), the table comes up between two games, and the last one names the winner. Where the mountain
has no slope for a game another takes its place, and when the host leaves the next in the table goes on with it (`src/gamenight.js`, checked in
`tests/gamenight.accuracy.test.js` and `tests/browser/night.smoke.mjs`).

**Fair start** (beside Group run) is for friends who are not equally fast. Each game says how long its rider will take down this trail: their own best there, or else
how they ride elsewhere against a trail's reference time. Who takes longest drops first, the others as much later as they are quicker, 90 seconds at most. Ridden as
usual you all meet at the finish, and the first one over the line wins; the live gaps, the split times and the table count the same way (`src/fair.js`, checked in
`tests/fair.accuracy.test.js` and `tests/browser/fair.smoke.mjs`).

**Relay** (in the Riders panel, at the top of any trail of 200 m or more): one trail in legs, and one baton with a ribbon that goes from pack to pack. You ride
to the flags, where the next of your team waits, and it changes hands when the two of you are right beside each other. The clock never stops, so the one who waits rolls
off before the baton is there: the game says how far off it is and when to go. Two or three friends ride as one team for the trail's medals, four to eight as two teams against
each other; who has handed over is set down at their next flags (`src/relay.js`, `src/relayride.js`, checked in `tests/relay.accuracy.test.js` and
`tests/browser/relay.smoke.mjs`).

## Data (same open sources GeoPeaks credits for ski mountains)

- Trails, MTB routes, ski runs, lifts: © OpenStreetMap contributors (ODbL), via the Overpass API, cached in the browser. When the public Overpass servers are busy, paths, tracks and lifts come from [OpenFreeMap](https://openfreemap.org) vector tiles (OpenMapTiles schema) instead, and a late Overpass answer upgrades them between runs
- A bike trail without a name on the map goes by the bike route it is part of, or by the lift it starts or ends at ("Mont Chéry trail 1"); the daily and the cup keep to trails with a name of their own (`src/runs.js mergeRoutes`, `tests/routes.accuracy.test.js`)
- Which paths are bike trails: what the map rates or marks for bikes, bike park lines it has as cycle paths, and since Jan 2 2027 also paths with a name that bikes may ride or a bike route runs over, and the few parks it only has names of (`src/trails.js isLine, isRidden, KNOWN`). A house that stands on a bike trail ends beside it or is left out (`src/buildings.js freeTrails`)
- Ski area index: [OpenSkiMap](https://openskimap.org) (OSM-derived), rebuilt monthly by `.github/workflows/index.yml`
- Terrain: Terrarium tiles from AWS Open Data (Mapzen/Tilezen: SRTM, USGS 3DEP, Copernicus and national lidar)
- Imagery: Esri World Imagery (free for non-commercial use), or Sentinel-2 cloudless by EOX (settings)
- Jumps and rollers on bike trails are generated from the trail line (seeded, so a trail always has the same features).
- Drops: where a hard trail runs straight down steep enough ground, some of its rollers are rock ledges instead (planks in the woods). `src/drops.js` chooses them, shapes them and says when one was flown; the land has the last word once its heights are in. Roll one slowly or ride off it: worth points, a medal, and a triangle on the trail map.
- Wall rides: about one berm in seven on gravity trails is a wall of planks, 2 to 2.6 m high, with the soil banked up behind it. Roll round under it, or carry speed: it takes you up onto the planks and round, the faster the higher, and a push toward it takes you nearly to the top. `src/wallride.js` chooses them from the berms, says when you are on one and when a ride counts.
- Hips: in bends of 20 to 37 degrees on gravity trails, too sharp for a tabletop and too gentle for a berm, stands a jump whose landing points down the next stretch. You carve off the lip, turn the bike in the air with the steering, and the tyres take you round on the landing. `src/hips.js` chooses the bends, bends the tabletop and says how far you came round.
  Not for navigation.

**Where the woods are** comes from the photo and the map together. Crowns in a low sun look olive and the shade between them black, which by colour alone is no tree, so in woods that
OpenStreetMap knows only a clear gap (a meadow, rock, a road, a ski run) is a gap: Squamish, photographed in April, has 59% tree cover along its trails and not 27%. In the open pine country
of the American West only the shade counts, as the olive there is brush (`markCrowns` in `src/decode.js`, checked in `tests/woods.accuracy.test.js`).

## Code

Static site, no build step (ES modules). GitHub Pages serves the repo root.

- `src/geo.js` mercator + local frame · `src/loader.js` tile queue, Overpass, search · `src/mvt.js` + `src/osmtiles.js` vector-tile trail fallback · `src/tiles.worker.js` + `src/decode.js` off-thread tile decoding · `src/area.js` + `src/area.worker.js` a park's trails, jumps and lookups worked out off-thread (from `data/trails`, written by `scripts/bake-spots.mjs`) and tree detection
- `src/terrain.js` streamed height field · `src/world.js` terrain meshes, imagery, trees, trail ribbons, jumps, lifts, backdrop
- `src/trails.js` OSM parsing, difficulty, nearest-trail index, jump planning · `src/runs.js` routes, timed runs, ghosts, records
- `src/bike.js` bike physics (pure, tested) · `src/model.js` bike + rider · `src/scene.js` renderer and sky
- `src/ghostlook.js` whose ghost it is: how its rider looks, in one short code beside the line, and the name over it (pure, tested)
- `src/company.js` the riders near you, recorded for your replays (pure, tested)
- `src/shown.js` what is open, as classes on the body for the style rules (pure, tested)
- `src/replay.js` recording, playback, replay cameras, photo names and captions (pure, tested)
- `src/coach.js` where a run lost its time and why, and one such place again and again (pure, tested)
- `src/daily.js` daily trail, light, log, calendar and share text · `src/dailyview.js` the Daily panel and result strip (pure, tested)
- `src/progress.js` stats, achievements, levels, gear (pure, tested) · `src/profile.js` Rider panel and unlock toasts
- `src/bends.js` trails as curves through the map's points, and hairpins as round as a bike can turn
- `src/brakebumps.js` ripples before tight corners: where, how deep, one wave for the picture and the fork (pure, tested)
- `src/train.js` riding as a train: who is in it, its points, jumps taken together (pure, tested)
- `src/slipstream.js` the air behind another rider: how much of your drag it saves (pure, tested)
- `src/ladders.js` ladder bridges, footbridges and boardwalks: where they go, how they wind, riding one end to end (pure, tested)
- `src/overpass.js` bridges over other trails: ramps along the trail, room to ride through under them, which of the two you are on, the camera under the boards (pure, tested)
- `src/farflag.js` how far you flew off each jump, and the flags where you and your friends came down furthest (rules pure, tested)
- `src/skins.js` the shape of what houses wear: logs, laps, tiles, ribs and planks in the sun (numbers tested against rays)
- `src/doorway.js` where a house's door is and the path from it to the road (pure, tested)
- `src/plantings.js` the beds of bushes along the walls of houses (pure, tested)
- `src/enduro.js` an enduro's stages, times and table (pure, tested); `src/stages.js` runs one in the game
- `src/field.js` riders to race: who, their times and plans, places and gaps (pure, tested), and drawing them
- `src/friends.js` friends of other days: their best times and lines, kept on this device, to race when they are not there (pure, tested)
- `src/courts.js` tennis courts, football pitches, basketball and beach volleyball courts and playgrounds, where the map has them (only loaded when it has)
- `src/wayside.js` signposts with real names and walking times, bus stops, viewpoints with a panorama, picnic tables, troughs, trail boards and huts, where the map has them (only loaded when it has)
- `src/railway.js` the railways of the map: bed, rails, sleepers, bridges, tunnel mouths, masts and wires, level crossings with lights, and the trains drawn on them (only loaded where there are any) · `src/trains.js` which train is where, by the clock alone, what it is made of in that country and the shape of every car (pure, tested)
- `src/relay.js` a relay: teams, legs, handovers, the clock (pure, tested) · `src/relayride.js` its flags and the baton (only loaded when one is called)
- `src/slalom.js` dual slalom: where a course fits on the slope, its gates, who went round them, times and totals (pure, tested) · `src/dash.js` a race to a spot: where to, the time, who was there first (pure, tested) · `src/dashride.js` its finish · `src/slopestyle.js` slopestyle: where a course goes, its jumps, the judges, the contest (pure, tested) · `src/courseside.js` its flags, boards, judges' stand and who watches · `src/slalomrun.js` what stands on the hill for it and the game's rider in the other course (only loaded when one is called)
- `src/crewday.js` what everyone did while riding together, and who won what (pure, tested) · `src/daycard.js` the crew day card: a model of the mountain with everyone's lines on it (only loaded when asked for)
- `src/crew.js` rooms, crews, rider state, group runs (pure, tested) · `src/together.js` other riders in the game · `src/net/` realtime transport + shared Supabase client
- `src/globe.js` MapLibre globe picker · `src/spots.js` featured parks · `src/funmaps.js` made-up maps · `src/main.js` UI, input, camera, loop
- **A new featured mountain**: add it to `src/spots.js` with an `added` date (the daily rotation takes it up from then), run the Spots workflow on your branch for its trails, `node scripts/spot-steps.mjs` (is its height map good enough to ride?), `node scripts/bake-hay.mjs`, and the Imagery workflow for the portal build

```
npm test          # node:test, no browser or network needed
npm run serve     # http://localhost:8080
```

Mobile performance: tiles decode in a worker, meshes build within a 5 ms per-frame budget, one texture upload per
frame, every network call has a timeout, and the ride starts as soon as the ground under you is ready.


### Races

Any bike trail of 200 m or more can be raced: **Race** in the Trails panel (or on a result card) puts five riders on the grid in front of you, and the timer shows your place and the gaps as you go. `src/field.js` works out each rider's whole run before the gate drops, from the same pace model as the medal times and a seed: two of them a little quicker than your best on that trail and three slower, or spread round the medals where you have no time yet, and none faster than the trail can be ridden. Everything they do on the way (room to the side, tucking in behind, flying the jumps) is for the eye only and never changes their time. In a **group run** the call carries the seed, so everybody races the same riders, metre for metre, without a message sent about them (off in Settings: Racers in your group runs). A replay of a race shows them too. Only the nearest are drawn in full (two on Low); the others use the light shape of the people by the trail.

**City downhill.** Genoa: two lines of about 1.9 km from the town's old walls down to the harbour, over its own stairs, lanes and streets. The lanes are laid in brick and cobbles with long steps (src/lane.js), garden walls stand where the houses leave room, the streets on the course are shut to cars, ramps and drops of planks stand on the steps, people sit on the walls by them and along the last stretch, and the ground is put right so that the way runs down from top to bottom (src/city.js, scripts/grade-city.mjs).

**Viewpoints.** Each mountain has up to a dozen places with the best views, found in the real shape of the land (src/lookout.js) and among the map's own. A bench and a board with the summits' names stand there, and no tree grows in the way. Stop at one to find it; **Look round** (Z) takes the camera slowly over the view. The trail map shows them as eyes, filled once found, and your account remembers them.

**Speed traps**: beside the fastest straight of every named bike trail stands a radar sign that reads whoever comes. It keeps your best and, when friends ride with you, the best
of you all; whoever beats it is told and so are they. Where it stands goes by the trail alone, so it is the same for everybody (`src/radar.js`, checked in
`tests/radar.accuracy.test.js` and `tests/browser/radar.smoke.mjs`).

**Music** (Settings, off until you switch it on): every trail has a tune of its own, worked out from its name: key, mode, chords, beat and a small melody that comes back. Standing still you hear the pads alone,
bass and drums join as you roll, and everything plays at speed; in the air the drums let go and come back as you land. It is made in the page from oscillators and noise, starts from the top with
the clock, and steps back while a friend talks (`src/tune.js`, `src/band.js`, checked in `tests/tune.accuracy.test.js` and `tests/browser/tune.smoke.mjs`).

**Take turns** (beside *Enduro* in the Trails panel) is for two to six people with one device between them. Type the names, pick one to three rounds, and pass it round: everybody rides the
same trail in a jersey of their own, the leader's line rides along as the one to beat, and from the second round on the slowest goes first and the leader last. One fresh start a turn;
the best time wins. None of it goes into your own bests, medals or the leaderboards (`src/turns.js`, `src/turnsui.js`, checked in `tests/turns.accuracy.test.js` and
`tests/browser/turns.smoke.mjs`).

**Real riders** are in both: the game asks the trail's leaderboard for the fastest run and those nearest to your own time, and up to four of them in a race, ten in a mass start, ride again just as they did, on their own line (`lineOn`, `Replan` in `src/field.js`), in their own colours and over the line in their own time. Made-up riders fill the rest. In a group run whoever calls it names them in the call (`cleanField` in `src/crew.js`), never one who rides along; every game fetches their lines while the gate counts down, and one whose line comes too late is down in the same time on a made-up line, so the result is the same on every screen. Offline, or with *Riders and times* off, all are made up.

**Mass start** beside it is the Megavalanche way to race: 29 riders stand three abreast on the trail before you (`FIELD.MASS`, trails of 500 m or more), the quickest at the front, and you set off behind them all. They find their way past one another by the side with the least in it (`Racer.gap`), the trail's name board and the start tape are away for it, and the card says how many you passed. For friends it is under Settings, *Racers in your group runs*: everybody in the group run has the same pack. Checked in `tests/field.accuracy.test.js` and `tests/browser/mass.smoke.mjs`.

**Enduro** in the same place makes the trail you pick the first of three timed stages, all against the same riders; the lowest total time wins. In the Riders panel **Enduro, 3 stages** asks everybody in the room along.

### Split times

On a trail of 260 m or more the clock is read on the way down, at up to three places marked by orange flags. As you pass, your gap shows under the clock: in a race your place and the gap to the first (or the next, if you lead), else against the rider you chase, your own best, or the pace for gold. The result card shows what each part of the trail took and where the time was won or lost. The places go by the trail's length, so friends have the same ones. Pure logic in `src/splits.js` (`tests/splits.accuracy.test.js`).

### Trail medals

Every trail has bronze, silver and gold target times, shown under the timer (they grey out as the clock passes them) and on the result card. The targets come from the trail's own shape (`refTime` in `src/runs.js`): a rider with the bike's power and drag, slowed where the corners are tight, capped at 50 km/h. A bot riding Whistler on the real physics lands on silver when it rides clean, so gold takes tucking, clean lines and no crashes. Your best medal per trail is saved with your progress, shows in the trails list, and counts toward four Medals achievements that unlock new gear.

### Trail goals

Beside the medals every bike trail has three goals of its own, and each counts once it is done, in whichever run: **Clean** (top to bottom without a crash), **Jumps** (fly all of its jumps, or three quarters of them where there are many; a trail with hardly any asks for a speed instead) and **Style** (points for tricks, more where there is more to jump). They stand under the clock while you ride, on the result card, and as three small marks in the Trails panel; they bring XP and three achievements, and sync with your account. `src/trailgoals.js` finds what a trail asks, `src/goals.js` counts a run against it; checked in `tests/goals.accuracy.test.js` and `tests/browser/goals.smoke.mjs`.
