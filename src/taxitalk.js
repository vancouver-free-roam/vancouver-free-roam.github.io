// Taxi drivers with a life: every driver has a home town, a past career, a philosophy and a quirk, and a big pool of
// stories (old jobs, passengers, home, advice, current events). During a ride they talk every ~12 s (toasts); every
// third line is a question you can answer (a small dialog), and they react. Drivers are kept in localStorage
// 'vfr-taxi-v1': about a third of rides you get a driver you've met before, who remembers you (rides, what you said).
import { pick, R } from './core.js';
import { ui } from './ui.js';
import { line } from './voices.js';
import { NEWS } from './minds.js';

const A = t => ({ t, a: true });
const NAMES = ['Gurpreet', 'Abdi', 'Marisol', 'Tomasz', 'Yusuf', 'Lena', 'Hamid', 'Bongani', 'Esperanza', 'Ravi', 'Olga', 'Kwame', 'Fernando', 'Mei-Ling', 'Dariush', 'Siobhan', 'Arturo', 'Nkechi', 'Viktor', 'Paulo'];
const HOMES = ['Punjab', 'Mogadishu', 'Guadalajara', 'Gdańsk', 'Istanbul', 'Odesa', 'Kabul', 'Durban', 'Lima', 'Chennai', 'Tbilisi', 'Accra', 'Porto', 'Taipei', 'Shiraz', 'Cork', 'Havana', 'Lagos', 'Sofia', 'Manila'];
const CAREERS = [
  ['a heart surgeon', ['"Back home I was a heart surgeon. Here, I fix hearts a different way: I listen."', '"You know what\'s harder than surgery? Merging onto a highway at rush hour."']],
  ['an opera singer', ['"I sang opera for twelve years. *hums a high note* …The windows used to shake. Now only the dashboard."', '"Every passenger is an audience. Most of them just don\'t clap."']],
  ['a chess champion', ['"I was national junior chess champion. Driving is chess. Every car is a pawn. Buses are rooks."', '"I can see three moves ahead in traffic. That one? Will brake. Watch. …See?"']],
  ['a ship\'s cook', ['"I cooked on cargo ships for ten years. Storms, forty-foot waves, and I still made perfect rice."', '"On a ship, the cook is more important than the captain. Ask anybody. Not the captain."']],
  ['a math teacher', ['"I taught math for twenty years. The meter is the only maths people pay attention to now."', '"Fun fact: the shortest route is rarely the fastest. That\'s calculus AND life."']],
  ['a circus juggler', ['"I juggled in a circus. Seven clubs. Now I juggle three phones and a GPS. Same skill."', '"The lion trainer was my best friend. The lion was not."']],
  ['a pilot', ['"I flew small planes for a mail company. Taxis are like planes. Except the clouds are made of brake lights."', '"Turbulence? Wait till we hit that pothole on the next block."']],
  ['a lawyer', ['"I was a lawyer. I argued for a living. Now I argue with GPS. The GPS always wins."', '"Objection! …Sorry. Old habit. That cyclist cut me off."']],
  ['a farmer', ['"I grew apricots. Best apricots in the valley. My father, his father, his father."', '"City people think food comes from the store. Food comes from somebody\'s back hurting."']],
  ['a radio DJ', ['"I was a late-night radio DJ. People called in to cry. I played them love songs. Same as this taxi, really."', '"Request line is open! What do you want to hear? …Too late, it\'s smooth jazz."']],
  ['a professional footballer', ['"I played football in the second division. One season. I scored one goal. I still dream about it."', '"My knee says it will rain tomorrow. My knee is never wrong."']],
  ['an engineer who built bridges', ['"I built bridges. Real ones. Every bridge I drive over, I check the bolts with my eyes."', '"A good bridge is invisible. You only notice the bad ones."']],
  ['a wedding photographer', ['"I photographed four hundred weddings. I can tell which ones lasted from the first dance."', '"Always the uncle. There is always one uncle who ruins the photo."']],
  ['a zookeeper', ['"I was a zookeeper. Elephants remember you. Penguins do not care. Passengers are mostly penguins."', '"A giraffe once stole my hat. Kept it for a week."']],
  ['a poet', ['"I am a poet. Published three books. Sold maybe nine copies. Eight to my mother."', '"Rain on a windshield is a poem. Wipers are the editor."']],
  ['a soldier', ['"I was in the army. I learned two things: always eat when you can, and always be kind when you can."', '"I don\'t talk about it much. But I sleep well now. That\'s enough."']],
];
const PASSENGERS = [
  '"Last week a woman got in with a live goose in a laundry basket. Said it was for her lawyer. I didn\'t ask."',
  '"Once a man asked me to follow that car. Like in a movie! It was his wife. Going to buy him a birthday present. He cried."',
  '"I drove a magician once. He paid with a coin from behind my ear. I still don\'t know how."',
  '"A guy proposed in the back seat. I had to pull over and be the witness. They named their dog after me."',
  '"Somebody left a full drum kit in my trunk. I waited three days. Nobody came. I play drums now."',
  '"I drove a woman to the hospital who was in labour. Baby came at a red light. I always stop at red lights now. Extra carefully."',
  '"A little old lady got in, asked me to drive anywhere, she wanted to see the city one last time before moving to her daughter\'s. Two hours. No meter. Best ride of my life."',
  '"Three guys dressed as hot dogs. Bachelor party. One of them was the groom. He was the ketchup."',
  '"A guy argued with me for twenty minutes that the Moon is a hologram. Then he tipped forty percent. I\'ll take it."',
  '"A famous chef got in. I won\'t say who. He ate my lunch. He said it was good. I framed the container."',
  '"Someone left a parrot. The parrot speaks only Portuguese and swears. I kept him. His name is Captain."',
  '"A kid got in alone with a twenty-dollar bill and said: take me to the ocean. His mom was right behind him, running. We all went to the ocean."',
  '"A woman did her whole job interview on video in my back seat. I held the phone steady at the lights. She got the job."',
  '"A man in a full astronaut suit. No explanation. Tipped in chocolate coins."',
  '"Two strangers shared my cab in a storm. Now they\'re married. I get a Christmas card every year."',
  A('"A drunk guy tried to pay me with a frozen pizza. Pepperoni, too. Damn it, I took it."'),
];
const HOME_TALK = [
  h => `"In ${h} my mother makes a soup that could bring someone back from the dead. I call her every Sunday just to hear her describe it."`,
  h => `"You ever been to ${h}? The markets at night… the smell of grilled corn, the music. I miss the noise. Here is so quiet."`,
  h => `"My brother still lives in ${h}. He thinks I'm rich because I live here. I let him think it."`,
  h => `"In ${h} we drive with the horn. Here, people drive with apologies."`,
  h => `"When I first came from ${h} I didn't know what snow was. I tried to taste it. Everybody laughed. It tasted like nothing!"`,
  h => `"My grandfather in ${h} used to say: the road teaches you everything, if you drive slow enough to listen."`,
];
const PHIL = [
  '"Life is a meter. It keeps running whether you enjoy the ride or not. So enjoy the ride."',
  '"Everybody is in a hurry. Nobody knows where they\'re going. Me? I always know. It\'s on the screen."',
  '"Be kind to everybody. You never know who is going to write you a five-star review."',
  '"The red lights are the universe telling you to breathe."',
  '"Money comes, money goes. Good stories stay."',
  '"I don\'t believe in luck. I believe in leaving ten minutes early."',
  '"Every person who gets in my car is a whole novel. I only get to read one chapter."',
  '"People say the city is cold. The city is shy. Talk first, it warms up."',
  '"A good day is: no flat tyre, one good laugh, and dinner with family. Two out of three is still good."',
  '"Never argue with a seagull or a GPS. Both think they\'re right, both are loud."',
];
const ADVICE = [
  '"Advice? Call your mother. Whatever you are doing, call her after."',
  '"Learn to cook one dish perfectly. Just one. You\'ll never be lonely."',
  '"Don\'t buy the expensive coffee every day. Buy it on Fridays. Then Friday means something."',
  '"If you\'re nervous, pretend you\'re the driver of your own taxi. Calm hands, eyes on the road."',
  '"Always keep a spare umbrella and a spare apology. Both get used."',
  '"Never trust a mechanic who says \'it should be fine\'."',
  '"Find a job where the bad days still have a good story."',
  '"Sleep on big decisions. Small decisions, decide fast, nobody remembers."',
];
const QUESTIONS = [
  ['"So what do YOU do for work?"', [['😎 Tell the truth', 'An honest person! Rare in this back seat.', 1], ['🕵️ "I\'m a secret agent."', 'Ha! Then you\'re paying with the government\'s money. Big tip!', 1], ['🤐 "I\'d rather not say."', 'Mysterious. I respect mysterious. Very cool.', 0]]],
  ['"If you could live anywhere in the world, where?"', [['🏝️ A tropical island', 'Me too. Every winter I dream of it. Then I wake up, it\'s raining.', 1], ['🏔️ A cabin in the mountains', 'With a dog and a fireplace. You have good taste.', 1], ['🚕 "Right here in this taxi."', 'HA! You want my job? It comes with a sore back. Free.', 2]]],
  ['"Do you believe in destiny?"', [['✨ "Yes, everything happens for a reason."', 'Then destiny put you in MY cab. Lucky you.', 1], ['🎲 "No, it\'s all random."', 'Random, huh? Then this pothole is random too. *bump* See?', 0], ['🤔 "I believe in good timing."', 'Good timing. That\'s what a driver believes. You\'d be a good driver.', 2]]],
  ['"What\'s the best meal you\'ve ever eaten?"', [['🍜 Grandma\'s cooking', 'Always the grandmother. Every passenger says it. Grandmothers are the real chefs.', 2], ['🌮 Something from a street cart', 'Street food is the truth. Restaurants are the story.', 1], ['🥣 "Cereal at 3 am."', 'Ha! I respect it. Cereal at 3 am is a meal for kings.', 1]]],
  ['"You mind if I put on my music?"', [['🎶 "Go for it!"', '*plays an accordion polka at full volume* …My favourite!', 1], ['🙉 "Silence, please."', 'Okay okay. *hums quietly anyway*', -1], ['🎤 "Only if we sing along."', '*sings loudly* Okay, you know the words?! You don\'t. Neither do I!', 2]]],
  ['"Are you a morning person or a night person?"', [['🌅 Morning', 'Morning people are suspicious. But okay.', 0], ['🌙 Night', 'Night people! The city is honest at night.', 1], ['☕ "I\'m a coffee person."', 'The only correct answer.', 2]]],
  ['"Who was the most interesting person you ever met?"', [['🧓 My grandparent', 'Grandparents have the best stories. Like taxi drivers. We are the same species.', 2], ['🎭 A famous person', 'Famous people are boring. The guy who fixes shoes? THAT is interesting.', 0], ['🚕 "You, probably."', 'Flattery! It works. Ten percent off… no, the meter is computer. Sorry.', 2]]],
  ['"What would you do with a million dollars?"', [['🏠 Buy a house', 'In this city? A million buys you a nice garage.', 1], ['🌍 Travel the world', 'Go to my home town! Tell my mother I eat well.', 2], ['💸 Give it away', 'You are a good person. I knew it when you got in.', 2]]],
  ['"You think the robots will drive taxis soon?"', [['🤖 "Probably."', 'Then who will tell you these stories? The robot will just say "turn left".', 0], ['🙅 "Never, people need people."', 'Exactly! A robot can\'t give advice about your love life.', 2], ['😏 "Maybe they\'ll be better drivers."', 'Ha! They can try. Let\'s see a robot handle that intersection.', 0]]],
];

const KEY = 'vfr-taxi-v1';
let DRV = [];
try { DRV = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { DRV = []; }
const save = () => { try { DRV = DRV.slice(-14); localStorage.setItem(KEY, JSON.stringify(DRV)); } catch (e) { } };

function newDriver() {
  const i = Math.floor(Math.random() * NAMES.length);
  return { id: Date.now().toString(36), name: NAMES[i], home: pick(HOMES), career: Math.floor(Math.random() * CAREERS.length), rides: 0, rel: 0, said: [], told: [] };
}
const fresh = (D, pool, tag) => { const ok = pool.map((x, i) => i).filter(i => !D.told.includes(tag + i)); const i = ok.length ? pick(ok) : Math.floor(Math.random() * pool.length); D.told.push(tag + i); D.told = D.told.slice(-40); return pool[i]; };

// called every frame during a taxi ride
export function taxiTalk(ride, dt, pl, discover) {
  if (!ride.drv) {
    const old = DRV.length && Math.random() < 0.35 ? pick(DRV) : null;
    const D = ride.drv = old || newDriver(); if (!old) DRV.push(D);
    D.rides++; ride.say = 0; ride.chat = 5;
    const intro = old ? (D.said.length ? `"Hey! It's you again! You're the one who ${pick(D.said)}. Get in, get in!"` : `"Hey, I remember you! Ride number ${D.rides}. You're a regular now!"`)
      : `"Hi, I'm ${D.name}. From ${D.home}, originally. Where are we going? …Right, the screen says. Sit back, relax."`;
    ui.toast(`🚕 ${D.name}`, intro, 4200);
    if (old && D.rides >= 3) discover?.('cabregular');
    save(); return;
  }
  const D = ride.drv;
  ride.chat -= dt; if (ride.chat > 0 || ride.busy) return;
  ride.chat = R(11, 15); ride.say++;
  if (ride.say % 3 === 0) { askQuestion(D, ride); return; }
  const c = CAREERS[D.career], r = Math.random();
  let t;
  if (r < 0.2) t = pick(c[1]);
  else if (r < 0.42) t = line([fresh(D, PASSENGERS, 'p')]);
  else if (r < 0.55) t = fresh(D, HOME_TALK, 'h')(D.home);
  else if (r < 0.68) t = fresh(D, PHIL, 'f');
  else if (r < 0.78) t = fresh(D, ADVICE, 'a');
  else if (r < 0.9) { const [n, ls] = pick(NEWS); t = `"You hear about ${n}? ${pick(ls)}"`; }
  else t = pick(['"*honks* Sorry, that was a friendly honk. I know that guy. I don\'t know that guy."', '"Look at that sunset. …Okay, it\'s a traffic light. Still beautiful."', `"Did I tell you I used to be ${c[0]}? Long time ago. Different life."`, '"Every day I see one thing I\'ve never seen before. Today: a man walking a cat on a skateboard."']);
  ui.toast(`🚕 ${D.name}`, t, 4500);
}

async function askQuestion(D, ride) {
  const [q, opts] = fresh(D, QUESTIONS, 'q');
  ride.busy = true;
  const i = await ui.dialog(`🚕 ${D.name} (driver · from ${D.home})`, q + (D.rides > 1 ? `<br><small>Ride #${D.rides} together · ${D.rel >= 4 ? 'old friends' : D.rel <= -2 ? 'a bit frosty' : 'getting to know you'}</small>` : ''), [...opts.map(o => o[0]), '🤫 Stay quiet']);
  ride.busy = false; ride.chat = R(8, 12);
  const o = opts[i];
  if (!o) { D.rel -= 0.5; ui.toast(`🚕 ${D.name}`, pick(['"Quiet type. That\'s okay. I talk enough for two."', '"*nods* The silent ones are thinking. I like thinkers."']), 3500); save(); return; }
  D.rel += o[2]; if (o[2] >= 2 && D.said.length < 6) D.said.push(`said "${o[0].replace(/^\S+ /, '').replace(/"/g, '')}" when I asked ${q.replace(/"/g, '').toLowerCase().replace(/\?$/, '')}`);
  ui.toast(`🚕 ${D.name}`, '"' + o[1].replace(/^"|"$/g, '') + '"', 4200);
  if (D.rel >= 6 && !D.gift) { D.gift = 1; setTimeout(() => ui.toast(`🚕 ${D.name} hands you something`, pick(['A homemade samosa wrapped in foil. "From my wife. She insists."', 'A tiny keychain from home. "For luck. You need it, you\'re a passenger in this city."', 'A business card: "Call me directly next time. Friends don\'t use the app."']), 4500), 2500); }
  save();
}
