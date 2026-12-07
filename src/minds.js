// Minds: the inner life of the people you chat with (social.js chatWith). Every person gets a MIND: an obsession, things they
// love and hate, a sense of humour, a temper, a speech quirk, a dream, a worry, an odd theory, a life story and a secret.
// Most of it is universal (space, food, love, music, history, sport from around the world…), not Vancouver trivia.
// The player steers the chat with MOVES (joke, disagree, flirt, lie, challenge, mimic, debate…); each personality reacts
// differently and remembers it (ps.rel = how much they like you, ps.mem = what happened). People you met are kept in
// localStorage 'vfr-people-v1' and sometimes walk by again and remember you (friends wave, rivals sneer).
// Rare SPECIALS: a time traveller, a retired spy, an actor stuck in rehearsal, an alien tourist… A(...) = grown-up lines.
import { G, pick, R } from './core.js';
import { line, adultOK, TYPES, zoneAt } from './voices.js';

const A = t => ({ t, a: true });
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// ---------- topics: what people love, hate and know about ----------
export const TOPICS = {
  space:     { n: 'space', love: ['Space is the only thing big enough to make my problems look small.', 'There are more stars in the universe than grains of sand on every beach. I think about that in the shower.'], hate: ['Space is just a big dark room nobody cleaned.', 'Why go to Mars? We haven\'t finished Earth yet.'], fact: ['A day on Venus is longer than its year.', 'Neutron stars are so dense a teaspoon weighs as much as a mountain.', 'Footprints on the Moon will last millions of years. No wind.'], q: 'Would you take a one-way ticket to Mars?' },
  octopus:   { n: 'octopuses', love: ['Octopuses have nine brains and they still choose to live alone. Icons.', 'An octopus can taste with its arms. Imagine licking a menu.'], hate: ['Eight arms and not one of them is holding a job.'], fact: ['Octopuses have three hearts and blue blood.', 'They\'ve been seen escaping tanks at night to snack in other tanks.'], q: 'If you had eight arms, what would arm number seven do?' },
  bread:     { n: 'baking bread', love: ['My sourdough starter is eleven years old. It has a name. It\'s Gerald.', 'Bread is just patience you can eat.'], hate: ['People who post bread photos are a cult. Delicious cult, but cult.'], fact: ['Bread is older than writing. Humans baked before they spelled.'], q: 'Crust: do you eat it or are you a monster?' },
  chess:     { n: 'chess', love: ['Chess is a war where nobody bleeds and everybody cries.', 'I play the same opening every game. Opponents fear my predictability.'], hate: ['Chess is just math that wants to be a fight.'], fact: ['There are more possible chess games than atoms in the observable universe.'], q: 'Are you a pawn or a knight? Be honest.' },
  jazz:      { n: 'jazz', love: ['Jazz is the sound of people making mistakes on purpose, beautifully.', 'I listen to jazz to feel smarter than I am.'], hate: ['Jazz sounds like four people playing four different songs.'], fact: ['The saxophone was invented by a Belgian called Adolphe Sax. Of course it was.'], q: 'What song would play when you walk into a room?' },
  cats:      { n: 'cats', love: ['My cat ignores me professionally. I respect that.', 'Cats knock things off tables to test gravity. Little scientists.'], hate: ['Cats are just tiny landlords.'], fact: ['A group of cats is called a clowder.', 'Cats sleep about 15 hours a day. Goals.'], q: 'If your pet could talk, what would it complain about first?' },
  dogs:      { n: 'dogs', love: ['Dogs are proof the universe wants us to be happy.', 'My dog thinks the mail carrier is an assassin. Every day. Same guy.'], hate: ['Dogs are great, but why do they smell rain and then roll in it?'], fact: ['Dogs can smell your feelings. Literally. Stress has a scent.'], q: 'What breed of dog would you be?' },
  sleep:     { n: 'sleep', love: ['I am a professional napper. I nap competitively.', 'Sleep is free time travel to tomorrow.'], hate: ['Sleep is a third of your life spent lying down doing nothing. Suspicious.'], fact: ['Giraffes sleep about two hours a day. Probably stressed.', 'You can\'t sneeze while you\'re asleep.'], q: 'What\'s the weirdest dream you remember?' },
  rome:      { n: 'ancient Rome', love: ['I think about the Roman Empire at least twice a day. Is that normal?', 'The Romans had fast food counters. Pompeii had over a hundred.'], hate: ['Rome was great until they put lead in everything.'], fact: ['Roman concrete gets stronger in sea water. We forgot how to make it.'], q: 'Gladiator or senator? Which one are you?' },
  dinos:     { n: 'dinosaurs', love: ['Birds are dinosaurs. That pigeon is a tiny T. rex with commitment issues.', 'If I could time travel I\'d just go pet a triceratops.'], hate: ['Dinosaurs had 165 million years and didn\'t invent a single thing.'], fact: ['T. rex lived closer in time to us than to the stegosaurus.'], q: 'Which dinosaur would you ride to work?' },
  coffee:    { n: 'coffee', love: ['Coffee is a hug for your brain.', 'I grind my beans by hand. It\'s my meditation. My neighbours hate it.'], hate: ['Coffee is just bean water that we decided is personality.'], fact: ['Legend says goats discovered coffee in Ethiopia. They got VERY excited.'], q: 'Tea or coffee? This decides if we can be friends.' },
  football:  { n: 'football — the real one, with feet', love: ['A late goal in a derby is the closest thing to religion I have.', 'I cried at a World Cup penalty shootout. Not my country. Not even close.'], hate: ['Grown men rolling on the grass holding their shins? No thanks.'], fact: ['The World Cup is watched by about half the planet.', 'The first football rules were written in a London pub.'], q: 'If your life had a commentator, what would they shout right now?' },
  cricket:   { n: 'cricket', love: ['A test match lasts five days and can end in a draw. That\'s not a bug, that\'s peace.'], hate: ['I tried to watch cricket once. I aged.'], fact: ['There\'s a cricket rule about what happens if the ball gets stuck in a fielder\'s helmet.'], q: 'Could you sit through a five-day game of anything?' },
  f1:        { n: 'Formula 1', love: ['Twenty cars, one hundred million dollars each, going in a circle. Poetry.', 'Pit stops take two seconds. I can\'t open a pickle jar in two seconds.'], hate: ['It\'s just very loud expensive circles.'], fact: ['F1 drivers lose litres of sweat in one race.'], q: 'If you were a race car, what colour and what sponsor?' },
  philosophy:{ n: 'philosophy', love: ['If a tree falls and nobody hears it, does it still owe rent?', 'Free will is real. I chose to believe that. Or did I?'], hate: ['Philosophy is just asking "why" until people leave the party.'], fact: ['Diogenes lived in a large jar and was rude to Alexander the Great. Legend.'], q: 'Do you think we\'re living in a simulation?' },
  plants:    { n: 'houseplants', love: ['I have forty-two houseplants. Each one has a backstory.', 'I talk to my fern every morning. It\'s the best listener in my life.'], hate: ['Houseplants are pets that die quietly to make you feel guilty.'], fact: ['Some plants warn their neighbours when bugs attack. Plant gossip.'], q: 'What plant would you be?' },
  mushrooms: { n: 'mushrooms', love: ['Mushrooms are closer to animals than to plants. Think about that at dinner.', 'Under every forest there\'s a fungus internet. The trees are texting.'], hate: ['A mushroom is a sponge that went to finishing school.'], fact: ['The biggest living thing on Earth is a fungus in Oregon. Kilometres wide.'], q: 'Would you eat a mushroom you found in a forest? Trick question.' },
  birds:     { n: 'birdwatching', love: ['Birding is hunting where everybody lives.', 'I once waited nine hours to see a warbler. Best day of my life.'], hate: ['Birds are surveillance drones. Look into it.'], fact: ['Crows remember faces and hold grudges for years.', 'Hummingbirds can fly backwards.'], q: 'If you were a bird, would you be a crow or a pigeon?' },
  games:     { n: 'video games', love: ['I have 900 hours in a farming game. I\'ve never farmed in real life.', 'Speedrunners are the athletes of the future.'], hate: ['Why play a game about running a farm? Just get a farm!'], fact: ['The oldest video game is older than the Moon landing.'], q: 'If life had a pause button, when would you press it?' },
  ocean:     { n: 'the ocean', love: ['We\'ve mapped Mars better than our own sea floor.', 'Whales sing songs that change every year. Ocean pop charts.'], hate: ['The ocean is 70 percent of the planet and 100 percent full of things that bite.'], fact: ['Most of the oxygen you breathe comes from ocean plankton.'], q: 'Would you live in an underwater house?' },
  time:      { n: 'time travel', love: ['If I had a time machine I\'d go back and tell myself to buy fewer scarves.'], hate: ['Time travel is impossible. Otherwise we\'d have tourists from the future. …Unless.'], fact: ['GPS satellites have to correct for time running faster up there. Einstein was right.'], q: 'Past or future, if you could only go once?' },
  spice:     { n: 'spicy food', love: ['I collect hot sauces. My fridge door is a museum of pain.', 'Spice is the only legal way to feel alive on a Tuesday.'], hate: ['Pepper is spicy enough. I\'m a mild person. In every sense.'], fact: ['Birds can\'t feel chili heat. That\'s how peppers spread their seeds.'], q: 'How spicy can you go? Honestly.' },
  running:   { n: 'running', love: ['I ran a marathon once. I mention it every eleven minutes.', 'Runner\'s high is real. So is runner\'s knees.'], hate: ['I only run if something is chasing me. Mostly geese.'], fact: ['The first marathon runner, according to legend, ran it, delivered the news, and died. Great PR.'], q: 'What would you run away from right now if you could?' },
  knitting:  { n: 'knitting', love: ['Knitting is coding with yarn. Change my mind.', 'I knitted a sweater for my cat. He has never forgiven me.'], hate: ['Knitting is just making knots on purpose.'], fact: ['Knitting patterns were used to hide secret messages in wartime.'], q: 'Do you have a hobby nobody knows about?' },
  languages: { n: 'languages', love: ['I\'m learning Portuguese to talk to my plants. They seem Brazilian.', 'Every language has a word for something English forgot to name.'], hate: ['I can barely speak one language. Why add more problems?'], fact: ['There are about 7,000 languages on Earth, and some have only a few speakers left.'], q: 'Which language would you learn overnight if you could?' },
  bees:      { n: 'bees', love: ['Bees dance to give directions. They do choreography to say "flowers, left".', 'I keep two hives. The bees are in charge, I just pay the bills.'], hate: ['Bees are fine. Wasps are criminals.'], fact: ['Honey never spoils. Edible honey was found in ancient Egyptian tombs.'], q: 'Would you rather be a bee or the queen bee?' },
  cheese:    { n: 'cheese', love: ['Cheese is milk\'s leap toward immortality.', 'I went to France for one week. I ate cheese at every meal. I regret nothing.'], hate: ['Cheese is just old milk with a good publicist.'], fact: ['Some cheeses are aged in caves for years and smell like feet on purpose.'], q: 'If you were a cheese, what kind?' },
  karaoke:   { n: 'karaoke', love: ['My karaoke song is a nine-minute power ballad. Nobody asks for it. Everybody gets it.'], hate: ['Karaoke is people being loud in a key that doesn\'t exist.'], fact: ['Karaoke means "empty orchestra" in Japanese.'], q: 'What\'s your karaoke song?' },
  volcano:   { n: 'volcanoes', love: ['The Earth has a molten core and we just walk around on top like it\'s normal.'], hate: ['Volcanoes are mountains with anger problems.'], fact: ['Some volcanoes erupt blue fire because of burning sulphur.'], q: 'Would you camp next to a sleeping volcano?' },
  art:       { n: 'painting', love: ['I paint every Sunday. Mostly bowls of fruit. Very dramatic fruit.', 'Museums are just quiet rooms full of feelings.'], hate: ['Modern art is a banana taped to a wall and I could\'ve done that.'], fact: ['Van Gogh sold maybe one painting in his life.'], q: 'If your life was a painting, what would be in it?' },
  basketball:{ n: 'basketball', love: ['A three-pointer at the buzzer is the best sound on Earth. Swish.'], hate: ['Basketball is just tall people being tall professionally.'], fact: ['Basketball was invented with a peach basket. Someone had to climb up to get the ball every time.'], q: 'Can you dunk? You can tell me the truth.' },
  tea:       { n: 'tea', love: ['Tea is a warm blanket you drink.', 'I have 63 kinds of tea and no friends who drink tea.'], hate: ['Tea is hot leaf water and people act like it\'s a ceremony. It IS a ceremony. I hate that I like it.'], fact: ['Tea bags were invented by accident. People were supposed to unwrap the silk.'], q: 'What would be in your perfect cup of anything?' },
  minimalism:{ n: 'owning nothing', love: ['I own 97 things. Counting my socks individually.'], hate: ['Minimalists just own one very expensive chair.'], fact: ['The average home has about 300,000 things in it. Someone counted.'], q: 'If your home was on fire, what would you grab?' },
  history:   { n: 'weird history', love: ['A Roman emperor almost made his horse a senator. Honestly, fair.', 'People in the Middle Ages put animals on trial. A pig went to court.'], hate: ['History is just old gossip with dates on it.'], fact: ['Cleopatra lived closer to the Moon landing than to the building of the Great Pyramid.'], q: 'Which time in history would you visit for one afternoon?' },
};
const TOPIC_KEYS = Object.keys(TOPICS);

// ---------- the pieces of a mind ----------
const HOBBIES = ['competitive puzzle-solving', 'restoring old radios', 'pottery (mostly lumpy mugs)', 'salsa dancing', 'collecting rocks shaped like countries', 'writing a fantasy novel since 2009', 'roller skating', 'building a robot that makes toast', 'learning the accordion', 'trying every dumpling in the world', 'bonsai', 'fencing — with swords', 'amateur astronomy', 'writing angry reviews of bridges', 'stand-up comedy open mics', 'birdwatching from my balcony', 'speed-reading', 'making tiny furniture for mice that don\'t exist'];
const DREAMS = ['open a tiny bookshop that also sells soup', 'see the northern lights from a hot spring', 'learn to fly a plane', 'write one song people sing at weddings', 'walk across Japan', 'run a goat farm with very polite goats', 'go to space, even just for ten minutes', 'win a pie-eating contest. Just once.', 'learn to play the cello well enough to cry', 'open a restaurant that only serves breakfast, but at night', 'sail around the world with a cat', 'become a lighthouse keeper', 'get my grandmother\'s recipe exactly right', 'live in a different country every year', 'build a house in a tree, as an adult, legally'];
const WORRIES = ['I think my plants are plotting something.', 'I don\'t know what I want to do with my life and I\'m 41.', 'My group chat went quiet. Did I say something?', 'I keep forgetting people\'s names right after they tell me.', 'Rent. Just… rent.', 'My mom started texting in emojis only. I can\'t decode her.', 'I said "you too" to a waiter who said "enjoy your meal".', 'I think I\'m becoming my dad. I said "that\'s a nice cloud" yesterday.', 'My best friend is moving to another country.', 'I signed up for a marathon in a moment of weakness.', 'I\'ve been pretending to understand jazz for six years.', 'The robots are getting good at drawing. I draw for a living.', 'I\'m scared of deep water but I booked a scuba trip.'];
const THEORIES = ['Birds aren\'t real. Okay, they ARE real, but they\'re definitely judging us.', 'Socks don\'t get lost. They\'re migrating somewhere warm.', 'Cats can see the future. That\'s why they stare at walls.', 'The Moon is slowly drifting away. It\'s true! 3.8 cm a year! It\'s leaving us!', 'Every pigeon is the same pigeon, following me.', 'Time goes faster after 25. Nobody signed off on that.', 'Elevators have a secret express button and only the rich know the code.', 'Deja vu is a glitch when the universe saves its game.', 'Squirrels forget most of their nuts on purpose. They\'re planting forests. Long game.', 'Lost umbrellas all end up in one secret warehouse.', 'Dreams are other people\'s memories, mailed to the wrong address.'];
const STORIES = ['I once got stuck in a revolving door for twenty minutes because I didn\'t want to be rude to the person behind me.', 'I grew up above my parents\' restaurant. I could cook rice before I could ride a bike.', 'I was a lifeguard for three summers. Saved one person. It was a very confused raccoon.', 'I moved here with one suitcase and a guitar I can\'t play.', 'I was a wedding DJ. I\'ve seen things. I\'ve seen the chicken dance go WRONG.', 'I won a spelling bee at nine and spelled my own name wrong at ten.', 'I hitchhiked across a desert once. The trucker played the same song for six hours.', 'I used to sell vacuum cleaners door to door. I can still do the speech.', 'I met my best friend because we both reached for the last croissant.', 'My grandfather was a sailor and taught me knots. I can\'t tie shoes, but I can moor a ship.', 'I fell asleep at a concert. In the front row. The drummer still follows me online.', 'I was on a game show once and lost on a question about cheese.'];
const SECRETS = ['I\'ve never seen a single episode of the show everyone talks about. I just nod.', 'I still sleep with a stuffed penguin. His name is Admiral.', 'I can\'t whistle. I\'ve been faking it with a tiny kazoo for years.', 'I cried at a car commercial yesterday. The car was just so… brave.', 'I talk to my car. I apologise when I hit a pothole.', 'I sometimes eat cereal for dinner and tell people I "had a light meal".', 'I don\'t actually like brunch. I like the idea of brunch.', 'I named my wifi after my ex. It\'s called "NeverConnecting".', 'I know all the words to a cartoon theme song in three languages.', 'I once lied about being allergic to cilantro and now I have to keep it going forever.'];
const ORIGINS = ['a farm in Portugal', 'a fishing town in Newfoundland', 'Lagos', 'a village in the Alps', 'Manila', 'a tiny island in Greece', 'Seoul', 'Glasgow', 'a suburb of Mexico City', 'Tehran', 'Melbourne', 'a ranch in Alberta', 'Mumbai', 'Kraków', 'Nairobi', 'just down the road, actually', 'a ship. Long story.', 'Buenos Aires', 'Osaka', 'a town so small it had one traffic light and it was always yellow'];
const CATCH = ['Wild, right?', 'Anyway.', 'Just saying.', 'Think about it.', 'Classic.', 'You know how it is.', 'That\'s life, baby.', 'Science!', 'Ha!', 'Don\'t quote me.'];
const QUIRKS = ['none', 'none', 'none', 'like', 'friend', 'trail', 'caps', 'formal', 'right', 'sigh', 'proverb', 'nod'];
const PROVERBS = ['as my grandmother said: "a goose with no pond is just a loud chicken."', 'like my uncle always said: "never trust a dry umbrella."', 'as they say back home: "even the moon has a dark side, and it\'s fine."', 'like my coach said: "you miss every shot you don\'t take a nap before."', 'as my nana said: "soup fixes most things. The rest, more soup."'];

// speech quirk applied to everything a person says
export function voice(ps, t) {
  const m = ps.m; if (!m || !t) return t;
  switch (m.quirk) {
    case 'like': { if (Math.random() < 0.4) return t; const w = t.split(' '), ok = []; for (let i = 2; i < w.length - 1; i++) if (/^[a-z']+$/i.test(w[i - 1]) && /^[a-z]/.test(w[i])) ok.push(i); if (!ok.length) return t; const i = pick(ok); w[i - 1] += ', like,'; return w.join(' '); }
    case 'friend': return t.replace(/([.!?])$/, ', my friend$1');
    case 'trail': return t.replace(/[.!]$/, '…');
    case 'caps': { const w = t.split(' '); const i = Math.floor(Math.random() * w.length); if (w[i].length > 3) w[i] = w[i].toUpperCase(); return w.join(' '); }
    case 'formal': return Math.random() < 0.5 ? 'Indeed. ' + t : t;
    case 'right': return t.replace(/[.!]$/, ', right?');
    case 'sigh': return Math.random() < 0.5 ? '*sigh* ' + t : t;
    case 'proverb': return Math.random() < 0.14 && t.length < 140 ? t + ' Or ' + pick(PROVERBS) : t;
    case 'nod': return Math.random() < 0.4 ? t + ' *nods slowly*' : t;
  }
  return t;
}

// ---------- rare special people ----------
export const SPECIALS = {
  traveller: { job: 'time traveller (allegedly)', intro: ['What year is it? Don\'t look at me like that, just tell me.', 'Ah, the age of phones and tiny dogs. I remember it fondly.'], any: ['In my time, sandwiches are illegal. Enjoy them while you can.', 'Careful with that phone. In 80 years it\'s a museum piece. Next to a potato.', 'I came back to buy one specific pair of socks. Long story. Very important socks.', 'Don\'t step on that crack. You\'ll erase a dentist in 2190.'], play: ['You believe me?! Okay. Next Tuesday, don\'t eat the soup. Trust me.', 'Fine, a real spoiler: the seagulls unionise. It\'s a whole thing.', 'Last secret: the future is fine. Weird, but fine. People still say "sorry" to doors.'] },
  spy:       { job: 'retired "travel agent"', intro: ['Lovely day. Don\'t look behind you. …Okay, now you can.', 'I used to be in "travel". Lots of travel. Mostly at night.'], any: ['I can\'t tell you where I worked. I can tell you the food was terrible.', 'Every pigeon here reports to someone. Not me. Anymore.', 'If anyone asks, we talked about the weather.', 'The best disguise is a slightly ugly cardigan. Nobody remembers a cardigan.'], play: ['You\'re good. Very good. Ever thought of a career in "travel"?', 'Here\'s a tip: always sit facing the door, and always order the soup. Soup is never poisoned.', 'One last thing: the code word is "marmalade". You\'ll know when.'] },
  actor:     { job: 'actor (rehearsing)', intro: ['"To bus or not to bus!" Sorry, I\'m rehearsing. Big audition.', 'Can you read lines with me? You\'re the duke. You\'re furious.'], any: ['*suddenly sobbing* "You NEVER loved the lighthouse!" …How was that?', 'My character is a fisherman with a dark past. I\'m a vegan with a dark past.', 'Say something mean but in a Shakespeare voice. I need to practise reacting.'], play: ['"Then begone, foul duke!" …Wow. You\'re a natural!', 'Okay, scene two: you\'re my long-lost twin. GO. *gasps* "Brother?!"', 'Curtain call! *bows* You should audition. They\'re casting "Person on Bench #2".'] },
  alien:     { job: 'tourist from "out of town"', intro: ['Greetings, Earth friend. I mean, hey, buddy. Nice weather for… precipitation.', 'I am a normal human. I enjoy normal human things like breathing and sandwiches.'], any: ['Why do your dogs walk you on ropes? Very strange arrangement.', 'I tried "coffee". I could hear colours for six hours.', 'Your Moon is very nice. Ours has a gift shop.', 'What is "Monday" and why does everyone fear it?'], play: ['You KNOW? Okay. Please don\'t tell anyone. Take this: one souvenir rock from home. It hums.', 'My species communicates by dancing. *wiggles* That meant "thank you".', 'When we invade… I mean VISIT… I\'ll put in a good word for you.'] },
  knight:    { job: 'medieval reenactor (still in character)', intro: ['Hail, traveller! Hast thou seen my horse? He is a bicycle.', 'Good morrow! I seek the Grail. Or a decent burrito.'], any: ['Verily, this "bus" is a mighty carriage pulled by no beasts. Witchcraft.', 'I challenged a parking meter to a duel. It took my coins and my honour.', 'Thy shoes are most curious. Are they… made of air?'], play: ['Kneel! *taps you with a foam sword* I dub thee Sir/Dame Of The Sidewalk!', 'Wouldst thou join my quest? It is to find my car keys.', 'Fare thee well, noble friend! Mind the cyclists, they are knights of a lesser order.'] },
  npc:       { job: 'person who thinks this is a video game', intro: ['Have you noticed people here repeat themselves? Like… a lot?', 'I think I\'m an NPC. I keep walking the same sidewalk. Every day. Same sidewalk.'], any: ['Sometimes the world loads in late. Trees just POP in. Explain that.', 'Why does everyone stop to talk to me when I\'m standing near them? It\'s like there\'s a button.', 'I\'m pretty sure someone is controlling you with a keyboard.'], play: ['You see it too?! Press E again. See? I\'m back! THIS IS PROOF.', 'If this is a game, I hope someone made the clouds. The clouds are really good.', 'Tell the developer I want a hat. A nice hat. And maybe a dog.'] },
  magician:  { job: 'retired magician', intro: ['Is this your card? …No? Darn. It\'s been forty years and it\'s never anyone\'s card.', 'I used to saw people in half. Now I just saw firewood. Less applause.'], any: ['*pulls a coin from behind your ear* You should clean in there.', 'The secret to magic is that the audience wants to be fooled. Same with marketing.', 'My rabbit retired too. He lives in Arizona now.'], play: ['Pick a number between 1 and 10. …Seven? IT WAS SEVEN. I\'m back, baby!', '*makes a pigeon appear* Wait, that one\'s not mine.', 'Here: a trick deck. Keep it. Every card is the seven of hearts. Nobody ever checks.'] },
  whistler:  { job: 'competitive whistler', intro: ['*whistles a perfect bird call* Sorry. Warming up. Nationals are next month.', 'Yes, competitive whistling is real. No, I don\'t take requests. …Okay, one.'], any: ['I can whistle in four octaves. My neighbour can hear all four.', 'The hardest part of whistling is not smiling. You can\'t whistle and smile.', 'A crow whistled back at me once. Best duet of my life.'], play: ['You can whistle too?! *whistle duet* We sound like a forest! Beautiful!', 'Let me teach you: lips like a tiny donut, think about birds. There!', 'If I win nationals I\'m thanking you in my speech. My whistle speech.'] },
};

// ---------- what the player can say ----------
const JOKES = [
  ['Why did the scarecrow win an award? He was outstanding in his field.', 'pun'], ['I told my wife she drew her eyebrows too high. She looked surprised.', 'pun'], ['What do you call a fake noodle? An impasta.', 'pun'],
  ['A horse walks into a bar. The bartender says "why the long face?"', 'silly'], ['I tried to catch some fog this morning. I mist.', 'pun'], ['Why don\'t skeletons fight each other? They don\'t have the guts.', 'silly'],
  ['I\'m reading a book about anti-gravity. I can\'t put it down.', 'pun'], ['Parallel lines have so much in common. Shame they\'ll never meet.', 'dry'], ['I used to be a banker, but I lost interest.', 'dry'],
  ['My plants and I have a lot in common. We both need sunlight and we both pretend to be fine.', 'dark'], ['What did the ocean say to the beach? Nothing, it just waved.', 'silly'], ['I don\'t trust stairs. They\'re always up to something.', 'pun'],
  A(['Why did the hipster burn his mouth? He drank his coffee before it was cool. …And then swore like a sailor.', 'dark']),
];
const TALES = ['I once wrestled a goose and won.', 'I\'m actually a famous chef in Belgium.', 'I can hold my breath for nine minutes.', 'I\'ve been to Antarctica. Twice. The penguins know me.', 'I invented the high five.', 'I once beat a chess grandmaster. He was asleep, but still.', 'I\'m training to be an astronaut. I start Monday.', 'I have a twin. They\'re much nicer than me.', 'I used to be a lion tamer. The lion was very small.', 'I can talk to crows. They mostly complain.'];
const PSTORY = {
  generic: ['I got lost in a mall once for a whole afternoon and just… lived there.', 'I tried to cook dinner for a date and set off every smoke alarm in the building. We ate cereal.', 'I got a parking ticket while I was getting a parking pass.', 'A seagull stole my whole sandwich, then came back for the napkin.', 'I fell asleep on the SkyTrain and woke up at the end of the line twice in one day.'],
  dex: ['I got eaten by a monster on screen eleven times. Never the same monster.'], mei: ['I filmed a "haunted" hotel all night. It was the ice machine.'], brenda: ['I sold a condo to a man who wanted it only for the cat. The cat approved.'], kai: ['I delivered a cake up a hill so steep the cake got a medal.'],
};
const WEIRD_Q = [
  ['If you had to fight one horse-sized duck or a hundred duck-sized horses, which?', ['A hundred tiny horses. I\'d just step over them. Politely.', 'The big duck. Look it in the eye. Earn its respect.', 'Neither. I\'d negotiate. Ducks love bread. Bread is diplomacy.']],
  ['Is a hot dog a sandwich?', ['A hot dog is a taco. I will die on this hill.', 'It\'s its own thing. Like a platypus.', 'Yes, and soup is a salad. Fight me.']],
  ['Do you think fish get thirsty?', ['…I\'m going to be thinking about this all night.', 'They\'re always drinking. That\'s their whole problem.', 'Only salmon. That\'s why they swim upstream. Looking for a café.']],
  ['What colour is a mirror?', ['Slightly green, actually. That\'s real!', 'Whatever colour your mood is.', 'Stop. I can\'t. My brain is buffering.']],
  ['If animals could talk, which would be the rudest?', ['Geese. Obviously. They already ARE talking and it\'s all insults.', 'Cats. Every sentence would start with "actually".', 'Seagulls. They\'d also steal the conversation.']],
  ['Would you rather have a rewind button or a pause button for your life?', ['Pause. I need a nap that the world waits for.', 'Rewind. So many things I\'d say better.', 'Fast-forward. Through Mondays.']],
  ['What do you think clouds taste like?', ['Cotton candy that\'s disappointed in you.', 'Cold mashed potatoes.', 'Like the first sip of water after a long walk.']],
  ['If you were a ghost, who would you haunt?', ['The guy who invented printers.', 'My old landlord. Gently. Just move his slippers.', 'A bakery. I\'d just smell things forever.']],
  ['What\'s the most useless superpower you\'d still take?', ['Always knowing exactly what time it is. Without a clock. Showing off.', 'Perfectly peeling an orange in one piece.', 'Making any dog sneeze on command.']],
  ['Should we be nicer to robots, just in case?', ['I already say thank you to my toaster.', 'Yes. I\'m building credit with the machines.', 'I yelled at a self-checkout once. I think it remembers.']],
];
const DEEP_Q = [
  ['What do you think happens after we die?', ['I hope it\'s like a long nap with good snacks.', 'I think we become part of everything. Trees, rain, the guy at the bus stop.', 'Paperwork. Endless paperwork.']],
  ['Are people basically good?', ['Mostly. Have you seen how people help a stranger catch a bus? That\'s the answer.', 'People are good when they\'re fed and rested. So feed people.', 'I think so. Except people who don\'t return shopping carts.']],
  ['What makes a life a good one?', ['A few people who\'d help you move a couch.', 'Being curious until the end.', 'Laughing at least once a day. Even at yourself. Especially at yourself.']],
  ['Does anything really matter?', ['If nothing matters, then the little things matter the most. Like good bread.', 'You matter to the pigeons. They know your face. They\'re counting on you.', 'Ask me after coffee.']],
  ['What would you tell your younger self?', ['Wear the sunscreen. And send the text.', 'Nobody is watching you as closely as you think. Relax.', 'Learn an instrument. Also, don\'t perm your hair.']],
];
const CHALLENGES = ['rock-paper-scissors', 'a riddle', 'a staring contest', 'a thumb war'];
const RIDDLES = [
  ['What has keys but can\'t open locks?', ['A piano', 'A janitor', 'A map'], 0],
  ['What gets wetter the more it dries?', ['A towel', 'A fish', 'Rain'], 0],
  ['What has a neck but no head?', ['A bottle', 'A giraffe ghost', 'A sweater'], 0],
  ['The more you take, the more you leave behind. What are they?', ['Footsteps', 'Cookies', 'Photos'], 0],
  ['What can travel around the world while staying in a corner?', ['A stamp', 'A spider', 'The wind'], 0],
];

// ---------- current events: evergreen, light, non-partisan ----------
export const NEWS = [
  ['the AI chatbots everyone talks to now', ['I asked an AI to write my wedding speech. It was better than my wedding.', 'My mom asks the AI for recipes and then argues with it.', 'I\'m polite to the AI. When the robots take over I want to be on the nice list.', 'The AI made me a picture of my cat as a king. I printed it. It\'s on my fridge.']],
  ['people going back to the Moon', ['Fifty years later we\'re going back to the Moon. Did we leave the stove on?', 'I want to see a live stream of someone eating a sandwich on the Moon. That\'s all.', 'The Moon\'s getting a space station. The Moon is getting a condo before me.']],
  ['the Mars rovers', ['That little rover has been driving around Mars alone for years. Somebody give it a friend.', 'There\'s a helicopter on Mars. A HELICOPTER. On MARS.']],
  ['the space telescope pictures', ['Did you see the new telescope pictures? Galaxies behind galaxies. I felt tiny. In a good way.', 'They photographed light from before the Earth existed. I can\'t even photograph my dog without blur.']],
  ['the heat waves every summer', ['Summers are getting hotter. My fan has a fan now.', 'I planted a tree for shade. Long-term thinking. Very long. It\'s two feet tall.']],
  ['electric cars', ['My neighbour\'s electric car is so quiet it sneaks up on me. Like a polite ghost.', 'I miss the sound of engines. Then I hear a leaf blower and I don\'t.']],
  ['streaming services raising prices', ['I pay for six streaming apps and I watch the same cooking show on all of them.', 'Remember DVDs? You owned them. Like a caveman.']],
  ['the World Cup', ['Every four years I become an expert in a country I can\'t find on a map.', 'The World Cup is the only time my whole office stops working. Beautiful.']],
  ['the Olympics', ['I watched three hours of Olympic curling and now I\'m emotionally invested in brooms.', 'Breakdancing was in the Olympics! Next: competitive napping. I\'m ready.']],
  ['the viral dance everyone is doing', ['I learned the viral dance. It took me a week. It\'s already out of style.', 'My dad did the viral dance at a wedding. We\'re a family in recovery.']],
  ['robot vacuums', ['My robot vacuum got stuck under the couch and beeped for help for three hours. I felt so guilty.', 'My cat rides the robot vacuum. She is the captain now.']],
  ['lab-grown meat', ['They grew a burger in a lab. I want to know if it gets to go to college.', 'I\'d try lab meat. I already eat hot dogs, I\'m not picky about mysteries.']],
  ['the four-day work week idea', ['A four-day week? I\'d spend the extra day recovering from the other four.', 'Some companies tried it and people got MORE done. Rest is a cheat code.']],
  ['everybody starting a podcast', ['Everyone has a podcast now. My dentist has a podcast. About teeth. It\'s actually good.', 'I\'m thinking of starting a podcast where I just listen to other podcasts.']],
  ['the solar eclipses', ['During the last eclipse the birds went quiet and the cows lay down. Nature knew.', 'I bought eclipse glasses. I wear them indoors now. Mysterious.']],
  ['smart fridges', ['My fridge told me I\'m out of milk. Then it showed me an ad. Rude fridge.', 'Why does a fridge need wifi? What is it downloading? Cheese?']],
  ['people working from home', ['I work from home. My cat is my manager. Performance reviews are just staring.', 'I haven\'t worn real pants on a weekday in years. Freedom.']],
];

// ---------- overheard snippets (phone calls, people talking to themselves) ----------
export const OVERHEAR = [
  '*on phone* No, Mom, the octopus is NOT a pet. It\'s a roommate.', '*on phone* I said I\'m FINE. The bees just didn\'t like the song.', '*muttering* …and THAT\'S why you never trust a goose…',
  '*on phone* Okay, but hear me out: soup… for breakfast.', '*practising* "Hello, I\'d like to return this canoe."', '*on phone* He proposed with a ring pop. I SAID YES.',
  '*to their dog* We talked about this. The squirrel is not your enemy.', '*on phone* Can you check if I left the oven on? I don\'t have an oven.', '*on phone* Tell grandma the AI wrote her birthday poem. No, she can\'t know.',
  '*humming the same three notes over and over*', '*on phone* What do you MEAN the cat is in the dryer? …Is it on?!', '*reading aloud* "Step 47: attach the small bolt." There IS no small bolt!',
  '*to a pigeon* I see you. I see you every day. Who sent you?', '*on phone* Babe, I bought a sourdough starter. We\'re parents now.', '*counting* …897, 898… I\'m counting how many steps to work. Don\'t talk to me.',
  A('*on phone* No, Kevin, you can\'t just "borrow" a canoe. That\'s called stealing, dumbass.'), A('*muttering* Every damn day, the same seagull…'),
];

// ---------- memory of people you've met ----------
const KEY = 'vfr-people-v1';
let KNOWN = [];
try { KNOWN = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { KNOWN = []; }
function saveKnown() { try { KNOWN = KNOWN.slice(-60); localStorage.setItem(KEY, JSON.stringify(KNOWN)); } catch (e) { } }
export function remember(ps) {
  if (!ps.id) return;
  const rec = { id: ps.id, name: ps.name, type: ps.type, job: ps.job, m: ps.m, rel: ps.rel, met: ps.met, mem: ps.mem.slice(-6), sp: ps.sp || null, last: Date.now() };
  KNOWN = KNOWN.filter(k => k.id !== rec.id); KNOWN.push(rec); saveKnown();
}
// sometimes the person walking by is someone you already met
export function maybeKnown(x, z) {
  const now = Date.now(), cand = KNOWN.filter(k => now - k.last > 90000 && (k.rel >= 3 || k.rel <= -3 || Math.random() < 0.4));
  if (!cand.length || Math.random() > 0.12) return null;
  const k = pick(cand), T = k.sp ? { ...(TYPES[k.type] || TYPES.local), job: SPECIALS[k.sp].job } : (TYPES[k.type] || TYPES.local), Z = zoneAt(x, z);
  k.last = now; saveKnown();
  return { id: k.id, name: k.name, type: k.type, job: k.job, mood: pick(['cheerful', 'chatty', 'grumpy', 'dreamy']), zone: Z ? Z[0] : null, Z, T, met: k.met || 1, m: k.m, rel: k.rel || 0, mem: k.mem || [], sp: k.sp, known: true };
}

// give a fresh persona its inner life
export function giveMind(ps) {
  if (ps.m) return ps;
  const t = shuffle(TOPIC_KEYS);
  ps.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  ps.m = { obs: t[0], likes: [t[1], t[2]], hates: [t[3], t[4]], humour: pick(['silly', 'dry', 'dark', 'earnest', 'pun']), temper: pick(['warm', 'calm', 'prickly', 'dramatic']), ego: pick(['humble', 'proud', 'insecure']), skeptic: Math.random() < 0.45, flirt: pick(['blush', 'laugh', 'cold', 'smooth', 'oblivious']), quirk: pick(QUIRKS), dream: pick(DREAMS), worry: pick(WORRIES), theory: pick(THEORIES), story: pick(STORIES), secret: pick(SECRETS), hobby: pick(HOBBIES), from: pick(ORIGINS), catch: pick(CATCH) };
  ps.rel = 0; ps.mem = [];
  if (Math.random() < 0.035) { ps.sp = pick(Object.keys(SPECIALS)); ps.job = SPECIALS[ps.sp].job; }
  return ps;
}

// what a person says when they see you again (greetings)
export function recallLine(ps) {
  if (!ps.known) return null;
  if (ps.rel >= 6) return line([`${ps.name}! My favourite human! Come here!`, 'BESTIE! I was just thinking about you!', 'Hey, friend! You still owe me a coffee. Kidding. Mostly.']);
  if (ps.rel <= -4) return line(['Oh great. YOU.', 'I remember you. And I remember what you said.', 'Keep walking, rival.', A('Oh hell no, not you again.')]);
  if (ps.mem.length) return `Hey! You're the one who ${pick(ps.mem)}!`;
  return line(['Hey, I know you!', 'Oh! We talked the other day!']);
}

// ---------- the reactions ----------
const say = (ps, t) => voice(ps, t);
const T = k => TOPICS[k];
function rel(ps, d) { ps.rel = Math.max(-10, Math.min(10, (ps.rel || 0) + d)); }
function note(ps, s) { if (!ps.mem.includes(s)) ps.mem.push(s); }

// opinions get remembered so agree / disagree / debate know what they're about
function opine(ps, k, love) { ps.last = { k, love }; const t = T(k); return say(ps, `${love ? line(['Okay, I LOVE', 'Honestly? I\'m obsessed with', 'Can we talk about', 'Nobody appreciates']) : line(['I\'ll be honest, I can\'t stand', 'Don\'t get me started on', 'Unpopular opinion: I hate'])} ${t.n}. ${line(love ? t.love : t.hate)}`); }

export const MOVES = {
  obs:     { l: () => '🧠 "What are you into lately?"', f: ps => { const k = ps.m.obs; note(ps, `asked me about ${T(k).n}`); return opine(ps, k, true) + ' ' + say(ps, `Fun fact: ${line(T(k).fact)} ${ps.m.catch}`); } },
  weird:   { l: () => '🌀 Ask a weird question', f: (ps, c) => { const [q, a] = pick(WEIRD_Q); c.you = q; rel(ps, ps.m.humour === 'earnest' ? 0 : 1); const pre = { silly: 'HA! Okay. ', dry: '…Interesting. ', dark: 'Oh, I\'ve thought about this at 3 am. ', earnest: 'Hmm. Let me genuinely think. …', pun: 'What a QUACKERS question. ' }[ps.m.humour]; return say(ps, pre + pick(a)); } },
  joke:    { l: () => '😂 Tell a joke', f: (ps, c) => { const jj = pick(JOKES.filter(x => !x.a || adultOK())), [j, style] = jj.a ? jj.t : jj; c.you = j; const h = ps.m.humour;
      if (h === style || (h === 'silly' && style === 'pun')) { rel(ps, 2); note(ps, 'told me a great joke'); return say(ps, line(['HAHAHA! Oh no. I\'m stealing that.', '*snorts* That\'s terrible. I love it.', 'Okay, okay, my turn: ' + pick(JOKES.filter(x => !x.a))[0]])); }
      if (h === 'earnest') return say(ps, line(['I see. Because… the word has two meanings. That\'s clever. Ha. Ha.', 'Could you explain it? Slowly?']));
      if (h === 'dark') { rel(ps, 1); return say(ps, line(['Cute. Here\'s mine: my houseplants aren\'t dying, they\'re "going on a journey".', 'Ha. You know what\'s funny? Everything, if you think about it long enough.'])); }
      if (ps.m.temper === 'prickly') { rel(ps, -1); return say(ps, line(['I\'ve heard that one. From my dentist. In 2004.', 'No.'])); }
      rel(ps, 1); return say(ps, line(['Heh. Okay, that was decent.', '*polite laugh* You practised that, didn\'t you?'])); } },
  agree:   { l: () => '👍 "Totally agree."', f: ps => { if (!ps.last) return say(ps, 'Agree with… what? I haven\'t said anything yet. But thank you?'); if (ps.m.skeptic && Math.random() < 0.35) return say(ps, 'You\'re just saying that. …But thanks.'); rel(ps, ps.m.ego === 'proud' ? 2 : 1); note(ps, `agreed with me about ${T(ps.last.k).n}`); return say(ps, line(['FINALLY. Someone who gets it.', 'See? We\'re basically the same person.', 'I knew I liked you.']) + ' ' + line(ps.last.love ? T(ps.last.k).love : T(ps.last.k).hate)); } },
  disagree:{ l: () => '👎 "Hard disagree."', f: ps => { if (!ps.last) return say(ps, 'Disagree with what? I haven\'t had an opinion yet! …Do I disagree with you now? I think I do.'); ps.debate = true; const t = ps.m.temper; note(ps, `disagreed with me about ${T(ps.last.k).n}`);
      if (t === 'prickly') { rel(ps, -2); return say(ps, line(['Excuse me? Wow. Okay. WOW.', 'Then you\'re wrong, and I\'m going to be thinking about how wrong you are all day.'])); }
      if (t === 'dramatic') { rel(ps, -1); return say(ps, line(['*gasps* How DARE you. …Go on, convince me.', 'I need to sit down. *doesn\'t sit down*'])); }
      rel(ps, 1); return say(ps, line(['Ooh, a rebel. Tell me why!', 'Fair! I like people who argue. Means they\'re thinking.'])); } },
  debate:  { l: () => '⚔️ "Let\'s debate it."', async: true },
  flirt:   { l: () => '😏 Flirt (a little)', f: (ps, c, pl) => { c.you = pick(['"Do you come here often, or is this street just lucky?"', '"Is it hot out, or is it just you?"', '"Are you a parking ticket? You\'ve got FINE written all over you."', '"I\'d share my umbrella with you. Even in sunshine."']);
      const f = ps.m.flirt; if (ps.rel < -2) { rel(ps, -2); return say(ps, 'After everything you said? Absolutely not.'); }
      if (f === 'smooth') { rel(ps, 2); note(ps, 'flirted with me'); return say(ps, line(['Smooth. But I\'m smoother. *winks*', 'Is that a line? Because it worked. A little. Don\'t tell anyone.'])); }
      if (f === 'blush') { rel(ps, 2); note(ps, 'made me blush'); return say(ps, line(['Oh! Um. *turns bright red* I— thank you? I have to go stare at a wall now.', 'Stop it. No, don\'t stop. Okay stop.'])); }
      if (f === 'laugh') { rel(ps, 1); return say(ps, line(['HA! That was AWFUL. Do another one.', 'Points for courage. Zero for the line.'])); }
      if (f === 'oblivious') return say(ps, line(['Yeah, it IS hot out! Drink water!', 'Do I come here often? Twice a day, I live there.']));
      rel(ps, -1); return say(ps, line(['I\'m married. To my work. And also to a person.', 'Nope. Nice try, though.', A('Not a chance in hell, champ.')])); } },
  subject: { l: () => '🔀 Change the subject', f: ps => { const r = Math.random(); if (r < 0.35) { const [n, ls] = pick(NEWS); ps.last = null; return say(ps, `Whatever. Have you been following ${n}? ${pick(ls)}`); } if (r < 0.7) return opine(ps, pick(ps.m.likes), true); return opine(ps, pick(ps.m.hates), false); } },
  lie:     { l: () => '🤥 Tell a tall tale', f: (ps, c) => { const t = pick(TALES); c.you = `"${t}"`; if (ps.m.skeptic) { rel(ps, ps.m.humour === 'silly' ? 1 : -1); note(ps, `claimed "${t.replace(/\.$/, '')}" (I didn't buy it)`); return say(ps, line(['Uh huh. And I\'m the Queen of Belgium.', 'Sure. And my cat is a lawyer.', 'Your left eye twitched. Liar! …I respect it, though.'])); }
      rel(ps, 1); note(ps, `told me "${t.replace(/\.$/, '')}"`); return say(ps, line(['NO WAY. That\'s incredible! I\'m telling everyone.', 'Wow. I always knew there was something special about you.', 'Really?! Can you sign my coffee cup?'])); } },
  advice:  { l: () => '💡 Offer advice', f: (ps, c) => { ps.told = ps.told || {}; if (!ps.told.worry) { ps.told.worry = 1; return say(ps, `Advice? About what? …Well, actually. ${ps.m.worry} Any thoughts?`); }
      c.you = pick(['"Write it down, then sleep on it."', '"Just ask them. Worst case, you get an answer."', '"Take a walk. Problems shrink outside."', '"Eat something first. Everything is worse when you\'re hungry."']);
      if (ps.m.ego === 'proud' && Math.random() < 0.5) { rel(ps, -1); return say(ps, 'I didn\'t ask for a TED talk. …But okay. Maybe.'); }
      rel(ps, 2); note(ps, 'gave me good advice'); return say(ps, line(['You know what? That\'s actually good. Thank you.', 'Huh. Nobody\'s said that to me before. I needed it.', 'I\'m going to do that. Today. Probably tomorrow.'])); } },
  mystory: { l: () => '📖 Tell your own story', f: (ps, c, pl) => { const s = pick([...(PSTORY[pl.char?.id] || []), ...PSTORY.generic]); c.you = `"${s}"`; rel(ps, 1); note(ps, 'told me a wild story'); return say(ps, line(['Ha! That reminds me —', 'Oh, I can top that —', 'Okay, okay, my turn —']) + ' ' + ps.m.story); } },
  challenge:{ l: () => '🎯 Challenge them', async: true },
  playalong:{ l: () => '🎭 Play along', f: ps => { if (ps.sp) { ps.play = (ps.play || 0) + 1; rel(ps, ps.play <= 3 ? 2 : 0); return say(ps, ps.play <= 3 ? SPECIALS[ps.sp].play[ps.play - 1] : line(SPECIALS[ps.sp].any)); } rel(ps, 1); return say(ps, line(['Wait, you believe me? Okay, then here\'s the REAL theory: ', 'Yes! Finally! Okay, so listen: ']) + ps.m.theory); } },
  mimic:   { l: () => '🗣️ Mimic their voice', f: (ps, c) => { c.you = `*you repeat their last sentence in their exact voice*`; if (ps.m.humour === 'silly' || ps.m.temper === 'warm') { rel(ps, 2); note(ps, 'did a perfect impression of me'); return say(ps, line(['Is that what I sound like?! HA! Do it again!', 'Okay that\'s uncanny. Do my mom next.'])); } if (ps.m.ego === 'insecure') { rel(ps, -2); return say(ps, 'Do I really sound like that? Oh no. Oh no no no.'); } rel(ps, -1); return say(ps, line(['I do NOT sound like that.', 'Mocking me? Bold strategy.'])); } },
  dream:   { l: () => '🌙 Ask about their dream', f: ps => { rel(ps, 1); note(ps, 'asked about my dream'); return say(ps, Math.random() < 0.7 ? `Someday I want to ${ps.m.dream}. ${line(['Don\'t laugh.', 'It could happen!', 'Everyone needs a someday.'])}` : `Last night I dreamt ${pick(['my teeth were made of piano keys', 'I was late for an exam in a language that doesn\'t exist', 'a goose was my lawyer', 'I could fly but only one metre off the ground', 'the ocean was full of lemonade and the fish were furious'])}. What does that MEAN?`); } },
  news:    { l: () => '📰 "Did you hear about…"', f: (ps, c) => { const [n, ls] = pick(NEWS); c.you = `"…${n}?"`; ps.last = null; return say(ps, `${line(['Oh, ', 'Ugh, ', 'Yes! ', 'Hmm, '])}${n}. ${pick(ls)}`); } },
  secret:  { l: () => '🔐 "Tell me a secret."', f: ps => { if (ps.sp && ps.rel >= 4) return say(ps, SPECIALS[ps.sp].play[2]); if (ps.rel < 3) return say(ps, line(['A secret? We JUST met!', 'Buy me a coffee first. Metaphorically.', 'Ha. Earn it.'])); note(ps, 'knows my secret'); return say(ps, 'Okay. Don\'t tell anyone. ' + ps.m.secret); } },
  deep:    { l: () => '🤔 Ask something deep', f: (ps, c) => { const [q, a] = pick(DEEP_Q); c.you = `"${q}"`; rel(ps, ps.m.humour === 'silly' ? 0 : 1); return say(ps, (ps.m.humour === 'silly' ? 'Whoa, heavy. Okay. ' : '') + pick(a)); } },
  theory:  { l: () => '👽 "Got any wild theories?"', f: ps => say(ps, line(['Okay. Don\'t laugh. ', 'I have ONE. Hear me out: ', 'You\'ll think I\'m crazy, but: ']) + ps.m.theory) },
  past:    { l: () => '🕰️ Ask about their past', f: ps => { rel(ps, 1); return say(ps, `I grew up in ${ps.m.from}. ${ps.m.story} These days I'm into ${ps.m.hobby}.`); } },
  their_q: { l: () => '❔ "Ask ME something."', f: (ps, c) => { const k = pick([ps.m.obs, ...ps.m.likes]); c.ask = T(k).q; return say(ps, T(k).q); } },
};
const MOVE_KEYS = Object.keys(MOVES);

// pick this turn's options: always a few contextual ones, then a random spread
export function pickMoves(ps, used) {
  const want = [];
  if (ps.last) want.push('agree', 'disagree'); if (ps.debate) want.push('debate');
  if (ps.sp) want.push('playalong'); if (ps.rel >= 3) want.push('secret');
  const rest = shuffle(MOVE_KEYS.filter(k => !want.includes(k) && !(k === 'playalong' && !ps.sp && Math.random() < 0.6)));
  rest.sort((a, b) => (used[a] || 0) - (used[b] || 0));
  return [...new Set([...want, ...rest])].slice(0, 7);
}

// the two moves that need extra little dialogs
export async function runAsync(k, ps, pl, ask, sfx) {
  if (k === 'debate') {
    const topic = ps.last ? T(ps.last.k).n : pick(TOPIC_KEYS.map(x => T(x).n));
    const i = await ask(`⚔️ Debate: ${topic}`, say(ps, line([`Fine. My opening argument about ${topic}: `, 'Okay, let\'s go. '])) + line(['"Everyone I respect agrees with me."', '"History is on my side."', '"I read half an article about this once."', '"My gut says so, and my gut has never lied. Except about sushi."']), ['🧮 Use cold hard logic', '❤️ Appeal to their feelings', '🤪 Make a ridiculous argument', '🏳️ Concede gracefully']);
    const style = ['logic', 'heart', 'silly', 'concede'][i];
    const win = style === 'logic' ? ps.m.humour === 'earnest' || ps.m.temper === 'calm' : style === 'heart' ? ps.m.temper === 'warm' || ps.m.temper === 'dramatic' : style === 'silly' ? ps.m.humour === 'silly' || ps.m.humour === 'pun' : false;
    ps.debate = false;
    if (style === 'concede') { rel(ps, ps.m.ego === 'proud' ? 3 : 1); return say(ps, line(['Victory! …That felt too easy. Are you being nice to me?', 'Thank you. You\'re a gracious loser. Rare quality.'])); }
    if (win) { rel(ps, 1); note(ps, `beat me in a debate about ${topic}`); pl.karma += 0; return say(ps, line(['…Okay. You got me. I hate that you got me.', 'Hm. I\'m changing my mind. That\'s never happened before. I feel dizzy.', 'You win this round. But I\'m going to think of a comeback in the shower tonight.'])); }
    rel(ps, ps.m.temper === 'prickly' ? -2 : 0); return say(ps, line(['Ha! Not even close. Next!', 'That\'s not an argument, that\'s a vibe.', 'I\'ll allow it as a creative effort. But I win.']));
  }
  if (k === 'challenge') {
    const ch = pick(CHALLENGES);
    if (ch === 'rock-paper-scissors') {
      const i = await ask('🎯 Rock, paper, scissors!', say(ps, 'Rock, paper, scissors… SHOOT!'), ['✊ Rock', '✋ Paper', '✌️ Scissors']);
      const them = Math.floor(Math.random() * 3), names = ['rock', 'paper', 'scissors'];
      if (them === i) return say(ps, `${names[them]}! A tie! We\'re connected. Spiritually.`);
      if ((i - them + 3) % 3 === 1) { rel(ps, 1); pl.money += 2; sfx?.coin?.(); note(ps, 'beat me at rock-paper-scissors'); return say(ps, `${names[them]}?! Nooo. Fine, here's $2. Best of 99 next time.`); }
      rel(ps, 1); return say(ps, `${names[them]}! I WIN! ${line(['I\'ve been training for this my whole life.', '*victory dance*'])}`);
    }
    if (ch === 'a riddle') {
      const [q, a, r] = pick(RIDDLES); const o = shuffle(a.map((x, j) => [x, j]));
      const i = await ask('🎯 Riddle', say(ps, 'Okay, riddle me this: ') + q, o.map(x => x[0]));
      if (o[i][1] === r) { rel(ps, 2); pl.money += 3; sfx?.coin?.(); note(ps, 'solved my riddle'); return say(ps, 'Correct! Nobody gets that! +$3, genius.'); }
      return say(ps, `Ha! No! It's "${a[r].toLowerCase()}". Obviously.`);
    }
    const won = Math.random() < 0.5;
    rel(ps, 1); if (won) note(ps, `beat me at ${ch}`);
    return say(ps, ch === 'a staring contest' ? (won ? '*blinks* NO! The wind! It was the wind! You win.' : '…………*you blink first* HA! Eyes of steel, baby.') : (won ? 'Your thumb is a MACHINE. I yield!' : '1, 2, 3, 4, I declare a thumb war… and I WIN!'));
  }
  return '';
}
