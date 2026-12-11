'use strict';
/*
 * Friend Frequency — the deck.
 * Every card here was written for this game. One card per line:  Left end | Right end
 * FAMILY cards are safe for all ages. AFTER_DARK cards are for grown-ups (innuendo, nothing graphic) and are only dealt when the
 * host picks the After Dark cards. To add cards, add lines. Keep each line unique, and keep
 * each end short enough to read from across the room (38 characters at most). Add new cards at the
 * end of a list, so the cards already there keep their numbers (a saved game remembers cards by number).
 */

const FAMILY = `
Freezing | Scorching
Whisper quiet | Ear-splitting
Light as a feather | Heavy as a piano
Tiny | Enormous
Slow as a snail | Fast as lightning
Silky smooth | Scratchy
Squishy | Rock hard
Dull | Sparkly
Stinks | Smells amazing
Bland | Bursting with flavor
Sour | Sweet
Mild | Sets your mouth on fire
Bone dry | Soaking wet
Pitch dark | Blindingly bright
Dirt cheap | Costs a fortune
Brand new | Ancient
One of a kind | Everywhere you look
Fragile | Indestructible
Simple | Complicated
Flat | Tall
Round | Pointy
Empty | Stuffed full
Deserves more love | Gets too much hype
Boring | Thrilling
Gross | Delicious
Ugly | Gorgeous
Useless | Can't live without it
Waste of money | Worth every penny
Terrible gift | Perfect gift
Worst chore | Best chore
Terrible pet | Perfect pet
Bad road-trip snack | Great road-trip snack
Bad pizza topping | Great pizza topping
Breakfast food | Dinner food
Just a snack | A full meal
Kid stuff | Grown-up stuff
Old-fashioned | Futuristic
Secretly love it | Proudly love it
Relaxing | Stressful
Learn it in a minute | Takes a lifetime to master
Easy to spell | Impossible to spell
Forgettable | Unforgettable
No effort | All the effort
Indoor thing | Outdoor thing
Morning thing | Late-night thing
Summer thing | Winter thing
Weekday thing | Weekend thing
City thing | Country thing
Puts you to sleep | Wakes you right up
Useless superpower | Amazing superpower
Villain | Hero
Sidekick | Main character
Terrible movie | Masterpiece
Terrifying | Cuddly
Harmless | Dangerous
Playing it safe | Living on the edge
Totally normal | Deeply weird
Common name | Unusual name
Casual | Fancy
Messy | Spotless
Lazy | Hardworking
Shy | Life of the party
Serious | Silly
Not the smartest animal | Genius animal
Bad at hide-and-seek | Great at hide-and-seek
Would lose to a goose | Could take on a bear
Fine to be late for | Never be late for
Eat it with your hands | Needs a knife and fork
Fine to skip | Do not miss it
Wear it twice | Wash it right away
Happy to share | Get your own
Needs no instructions | Read the manual twice
Fits in a pocket | Needs a truck
Over in a minute | Lasts forever
Happens every day | Once in a lifetime
Better cold | Better hot
Better alone | Better with friends
Better as a book | Better as a movie
Better as a kid | Better as a grown-up
Dorky | Cool
Humble | Show-off
Calm | Chaotic
Wholesome | Up to no good
Quiet neighbor | Loud neighbor
Bad first-date spot | Great first-date spot
Bad party theme | Great party theme
Bad name for a dog | Great name for a dog
Bad name for a band | Great name for a band
Bad wedding song | Great wedding song
Bad karaoke song | Great karaoke song
Bad Halloween costume | Great Halloween costume
Awful vacation spot | Dream vacation spot
Bad ice cream flavor | Great ice cream flavor
Bad sandwich filling | Great sandwich filling
Bad hiding place | Great hiding place
Bad job for a toddler | Good job for a toddler
Nightmare roommate | Dream roommate
Worst day of the week | Best day of the week
Worst school subject | Best school subject
Least useful tool | Most useful tool
Worst holiday | Best holiday
Worst weather | Best weather
Not a sport | Definitely a sport
Not a sandwich | Definitely a sandwich
Not art | Definitely art
Not a real job | Definitely a real job
Not music | Definitely music
Not a toy | Definitely a toy
Passing fad | Here to stay
Hard to draw | Easy to draw
Hard to find | Hard to avoid
Hard to say | Fun to say
Hard to gift-wrap | Easy to gift-wrap
Hard to explain | Explains itself
Makes you hungry | Ruins your appetite
Makes you laugh | Makes you cry
Makes a mess | Cleans up after itself
Quiet hobby | Noisy hobby
Cheap hobby | Expensive hobby
Nobody has heard of it | World famous
Kids love it | Grandparents love it
For beginners | For experts
All luck | All skill
Takes five minutes | Takes all day
Could do it blindfolded | Don't try this at home
Belongs in the trash | Belongs in a museum
Belongs in the fridge | Belongs in the pantry
Belongs in a backpack | Belongs in a garage
Gets worse with age | Gets better with age
Wear it to the beach | Wear it to a wedding
Fine in a library | Gets you kicked out of a library
Fine at the dinner table | Take that outside
Welcome at a picnic | Ruins a picnic
Found in outer space | Found under the couch
A cat would love it | A cat would hate it
A dog would refuse it | A dog would eat it
Something grandma says | Something a teenager says
Small problem | Huge problem
Small town | Big city
Little white lie | Giant whopper
Tiny favor | Enormous favor
Minor annoyance | Total disaster
Underdressed | Overdressed
Underpaid job | Overpaid job
Easy to forgive | Hard to forgive
Keeps a secret | Tells everyone
Survives the zombie movie | First one to go
Awkward at parties | Great at parties
Bad on toast | Good on toast
Bad in a smoothie | Good in a smoothie
Bad on a burger | Good on a burger
Bad with ketchup | Good with ketchup
Nice to step on barefoot | Awful to step on barefoot
Bad to find in your pocket | Good to find in your pocket
Bad to hear from a pilot | Good to hear from a pilot
Bad to hear from a dentist | Good to hear from a dentist
Bad omen | Good sign
Good idea at 2 p.m. | Good idea at 2 a.m.
Feels like the past | Feels like the future
Quiet color | Loud color
Sad song | Happy song
Slow dance | Mosh pit
Background music | Turn it all the way up
Light reading | Heavy reading
Low stakes | High stakes
Low tech | High tech
No big deal | Very big deal
Short wait | Endless wait
Peaceful animal | Fierce animal
Not scary at all | Nightmare fuel
Bending a rule | Straight to the principal
Polite | Rude
Subtle | Obvious
Knockoff | The real deal
Natural | Artificial
Health food | Junk food
Necessary | Totally extra
Pointless invention | Brilliant invention
Temporary | Permanent
Bendy | Stiff
Optional | Mandatory
Local secret | Known worldwide
Has zero fans | Has superfans
Nobody's favorite | Everybody's favorite
Picked last | Picked first
Fits one person | Fits a crowd
One bite | All you can eat
One-hit wonder | Living legend
Cat-person thing | Dog-person thing
Introvert's dream | Extrovert's dream
Night owl | Early bird
Saver | Big spender
Plans everything | Wings it
Rule follower | Rule breaker
Homebody | Globetrotter
Talker | Listener
Owns three things | Keeps everything
Glass half empty | Glass half full
Hides from the spotlight | Loves the spotlight
Sore loser | Good sport
Sweet tooth | Salty tooth
Thinks first | Speaks first
Bad smell for a candle | Great smell for a candle
Bad thing to put on a T-shirt | Great thing to put on a T-shirt
Bad place for a nap | Great place for a nap
Bad mascot | Great mascot
Bad pizza party guest | Great pizza party guest
Bad bedtime story | Great bedtime story
Bad thing to collect | Great thing to collect
Bad lunchbox surprise | Great lunchbox surprise
Rainy-day activity | Sunny-day activity
Bad seat in the car | Best seat in the car
Embarrassing ringtone | Great ringtone
Worst vegetable | Best vegetable
Worst board game | Best board game
Worst thing to wait in line for | Worth the wait
Would not eat it on a dare | Would eat it every day
Needs more salt | Way too salty
Barely a sandwich topping | Whole personality
Dad joke | Actually funny
Cheesy | Classy
Movie you nap through | Edge of your seat
Song nobody knows | Song everybody knows
Easy to lose | Impossible to lose
Easy to break | Hard to break
Quick to cook | Takes all afternoon
Looks easy, is hard | Looks hard, is easy
Friendly | Grumpy
Predictable | Full of surprises
Soothing sound | Annoying sound
Great in small doses | The more the better
Tourist trap | Hidden gem
`;

const AFTER_DARK = `
Turn-off | Turn-on
Terrible pickup line | Great pickup line
Red flag | Green flag
Never text this to your ex | Fine to text your ex
First-date dealbreaker | First-date jackpot
Useless hangover cure | Miracle hangover cure
Sober idea | Drunk idea
Bad drinking game | Great drinking game
Classy drink | Trashy drink
Tame bachelor party | Legendary bachelor party
Would tell my mom | Taking it to the grave
Fine to say at work | HR would like a word
Fine on a first date | Third date at the earliest
Safe for the group chat | Delete that immediately
Barely a sin | Straight to hell
Forgivable in a roommate | Grounds for eviction
Swipe left | Swipe right
Not sexy | Sexy
Unsexy job | Sexy job
Unsexy accent | Sexy accent
Unsexy food | Sexy food
Least romantic place | Most romantic place
Worst place to hook up | Best place to hook up
Bad thing to say in bed | Good thing to say in bed
Terrible tattoo idea | Great tattoo idea
Regret it in the morning | Worth it
Walk of shame | Stride of pride
Cheap date | High maintenance
Friend zone | Soulmate
Gives me the ick | Makes me swoon
Tasteful | Tacky
Innocent | Filthy mind
Mild swearing | Wash your mouth out
Fine in public | Get a room
Fine to drunk-text | Put the phone down
Fine at a funeral | Absolutely not at a funeral
Fine in front of grandma | Not in front of grandma
Harmless flirting | That's cheating
Harmless crush | Restraining order
Small fib on a dating profile | Full catfish
Fine to lie about | Never lie about this
Worst wingman | Best wingman
Bad excuse to leave a date | Great excuse to leave a date
Cruel breakup line | Kind breakup line
Boring bar | Wild bar
Lightweight | Drinks like a tank
Shot you regret | Shot you'd do again
Bad bar bet | Great bar bet
Gentle teasing | Friendship-ending roast
Petty | Completely justified
Petty crime | Federal offense
Would do it for free | Not for a million dollars
Keep it mysterious | Way too much information
Bad thing to yell at a wedding | Good thing to yell at a wedding
Bad stripper name | Great stripper name
Bad safe word | Great safe word
Dad bod | Greek god
Toxic trait | Charming quirk
Bad Vegas story | Great Vegas story
Tell everyone | It stays in Vegas
Minor party foul | Never invited back
Worst hangover food | Best hangover food
Cheap thrill | Expensive mistake
Looks innocent | Looks guilty
Worst seatmate on a flight | Best seatmate on a flight
Unattractive hobby | Attractive hobby
Unattractive car | Attractive car
Bad thing to say to a cop | Good thing to say to a cop
Bad thing to whisper | Good thing to whisper
Worst time to laugh | Best time to laugh
Wouldn't last a day in prison | Would run the prison
Beer occasion | Champagne occasion
Trashy TV | Prestige TV
Embarrassing celebrity crush | Respectable celebrity crush
Bad song to strip to | Great song to strip to
Bad thing to do at the office party | Great thing to do at the office party
Bad name for a cocktail | Great name for a cocktail
Worst thing to be caught doing | Best thing to be caught doing
Boring confession | Jaw-dropping confession
Bad decision | Great story
Vanilla | Kinky
Prude | Freak
Pearl clutcher | Anything goes
Rated G | Rated X
Wholesome | Unhinged
Mildly freaky | Deeply freaky
Hardly a fetish | Definitely a fetish
Normal thing to be into | Concerning thing to be into
Unsexy name | Sexy name
Unsexy body part | Sexy body part
Unsexy smell | Sexy smell
Unsexy outfit | Sexy outfit
Unsexy sport | Sexy sport
Unsexy fruit | Sexy fruit
Unsexy vegetable | Sexy vegetable
Unsexy cartoon character | Sexy cartoon character
Unsexy word | Sexy word
Unsexy dance move | Sexy dance move
Unsexy laugh | Sexy laugh
Unsexy voice | Sexy voice
Unsexy Halloween costume | Sexy Halloween costume
Innocent emoji | Dirty emoji
Overrated body part | Underrated body part
Overrated move in bed | Underrated move in bed
Overrated aphrodisiac | Underrated aphrodisiac
Cringe romance trope | Hot romance trope
Hot in theory | Hot in practice
Mood killer | Mood setter
Lights off | Lights on
Missionary | Kama Sutra
Quickie | All-nighter
Netflix and actually chill | Netflix and chill
Pillow talk | Locker room talk
Little spoon | Big spoon
Bad cuddler | Great cuddler
Bad kisser | Great kisser
Bad dirty talk | Great dirty talk
Too serious in bed | Too silly in bed
Forgivable in bed | Unforgivable in bed
Dealbreaker in bed | Bonus points in bed
Awkward sex noise | Hot sex noise
Bad thing to shout in bed | Good thing to shout in bed
Bad thing to say after sex | Good thing to say after sex
Bad bedroom playlist song | Great bedroom playlist song
Bad sex position name | Great sex position name
Bad name for a sex toy | Great name for a sex toy
Bad roleplay scenario | Hot roleplay scenario
Bad thing to wear to bed | Sexy thing to wear to bed
Sleeps with socks on | Sleeps naked
Bad lingerie color | Great lingerie color
Sweatpants energy | Lingerie energy
Bad way to be woken up | Best way to be woken up
Bad thing to find in their nightstand | Good thing to find in their nightstand
Bad thing to put whipped cream on | Great thing to put whipped cream on
Bad thing to lick | Good thing to lick
Boring sex dream | Wild sex dream
Sex dream you'd admit | Sex dream you'd never admit
Awkward sex scene | Hot sex scene
Fine to watch with your parents | Awkward with your parents
Bad porn parody title | Great porn parody title
Would flop on OnlyFans | Would make millions on OnlyFans
Bad OnlyFans niche | Lucrative OnlyFans niche
Bad strip club name | Great strip club name
Bad thing to say at a strip club | Good thing to say at a strip club
Bad sex ed lesson | Useful sex ed lesson
Low body count | High body count
Least likely to have a secret kink | Most likely to have a secret kink
Least likely to have a sex tape | Most likely to have a sex tape
Last pick for a threesome | First pick for a threesome
Bad thing to bring to an orgy | Good thing to bring to an orgy
Bad thing to do in a hot tub | Great thing to do in a hot tub
Bad hot tub guest | Great hot tub guest
Bad strip poker player | Great strip poker player
Bad truth or dare question | Great truth or dare question
Bad Never Have I Ever | Great Never Have I Ever
Bad thing to confess drunk | Good thing to confess drunk
Bad drunk decision | Great drunk decision
Bad drunk karaoke song | Great drunk karaoke song
Too drunk | Not drunk enough
Bad drink to order on a date | Great drink to order on a date
Bad bachelorette activity | Great bachelorette activity
Bad thing to sext | Good thing to sext
Bad emoji to sext with | Great emoji to sext with
Bad nude angle | Flattering nude angle
Harmless typo | Catastrophic typo
Fine to send to the wrong person | Disaster to send to the wrong person
Bad text to get at 2 a.m. | Great text to get at 2 a.m.
Bad booty call | Great booty call
Innocent search history | Clear your history
Fine on a coworker's screen | Close the laptop now
Fine to post | Close friends story only
Easy to buy at the pharmacy | Mortifying to buy at the pharmacy
Worst noise through hotel walls | Best noise through hotel walls
Worst person to walk in on you | Least awkward person to walk in on you
Bad hickey location | Discreet hickey location
Bad excuse for a hickey | Good excuse for a hickey
Bad thing to tattoo on your butt | Good thing to tattoo on your butt
Bad walk of shame outfit | Iconic walk of shame outfit
Bad dating app photo | Great dating app photo
Bad dating app bio | Great dating app bio
Worst opener on a dating app | Best opener on a dating app
Bad first-date activity | Great first-date activity
Bad thing to say on a first date | Good thing to say on a first date
Bad place for a first kiss | Perfect place for a first kiss
Worst place to pick someone up | Best place to pick someone up
Bad flirting technique | Great flirting technique
Can't take a hint | Reads the room
Bad flirt | Smooth operator
Bad person to have a crush on | Great person to have a crush on
Cringe nickname for a partner | Cute nickname for a partner
Soft launch | Hard launch
Situationship | Relationship
One-night stand | Marry them
Ghosted | Second date
Too clingy | Too distant
Bad reason to sleep with someone | Good reason to sleep with someone
Bad excuse for not calling back | Good excuse for not calling back
Bad reason to break up | Good reason to break up
Messy breakup | Clean breakup
Tolerable ex | Nightmare ex
Ex you'd go back to | Ex you'd move countries to avoid
Bad affair alibi | Great affair alibi
Bad sugar daddy perk | Great sugar daddy perk
Chaos gremlin | Marriage material
Hot mess | Has it together
Bad reason to get married | Good reason to get married
Bad wedding vow | Great wedding vow
Bad honeymoon spot | Perfect honeymoon spot
Cheap motel energy | Five-star suite energy
Lame party trick | Sexy party trick
`;

const MAX_END = 38;
function parse(block, rating, startId) {
  const out = [];
  for (const line of block.split('\n')) {
    if (!line.trim()) continue;
    const parts = line.split('|').map(s => s.trim());
    if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error('Bad card line: ' + line);
    if (parts[0].length > MAX_END || parts[1].length > MAX_END) throw new Error('Card end too long: ' + line);
    out.push({ id: startId + out.length, left: parts[0], right: parts[1], rating });
  }
  return out;
}

const family = parse(FAMILY, 'family', 1);
const afterDark = parse(AFTER_DARK, 'dark', 1001);
const ALL = family.concat(afterDark);
const BY_ID = new Map(ALL.map(c => [c.id, c]));
{
  const seen = new Set();
  for (const c of ALL) {
    for (const k of [(c.left + '|' + c.right).toLowerCase(), (c.right + '|' + c.left).toLowerCase()]) {
      if (seen.has(k)) throw new Error('Duplicate card: ' + c.left + ' | ' + c.right);
    }
    seen.add((c.left + '|' + c.right).toLowerCase());
  }
}

module.exports = { ALL, BY_ID, family, afterDark, MAX_END };
