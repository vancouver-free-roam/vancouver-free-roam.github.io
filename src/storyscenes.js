// The story's scenes and phone calls (see STORY.md). Missions call playScene(id, part) and afterChapter(id).
import { player } from './player.js';
import { walkY } from './city.js';
import { cutscene, flag, setFlag, addFlag, choose, registerCalls, queueCall, A } from './story.js';
import { ui } from './ui.js';

// ---------- the cast ----------
export const LOOKS = {
  skye:   { skin: '#7a4a2e', hair: '#141414', shirt: '#2c7a7b', pants: '#2d3748', afro: '#141414', lips: '#6b3a2e', eyes: '#3a2a1a' },
  chadS:  { skin: '#f0c8a8', hair: '#e8c86a', shirt: '#e53e3e', pants: '#111111', hat: '#ffffff', glasses: '#111111', shin: '#f0c8a8' },
  tyler:  { skin: '#e8b896', hair: '#8a5a2a', shirt: '#f6e05e', pants: '#4a5568', hood: '#f6e05e', beard: '#8a5a2a' },
  jeanluc:{ skin: '#eac2a0', hair: '#cccccc', shirt: '#ffffff', pants: '#2d3748', beard: '#cccccc', hat: '#ffffff' },
  hiro:   { skin: '#d9a77c', hair: '#555555', shirt: '#2b6cb0', pants: '#2d3748', glasses: '#222222', vest: '#1a365d' },
  noor:   { skin: '#7a4a2e', hair: '#141414', shirt: '#ffffff', pants: '#ffffff', skirt: '#ffffff', long: '#141414', lips: '#8a3a3a' },
  kid:    { skin: '#c68c5e', hair: '#222222', shirt: '#ed8936', pants: '#2b6cb0' },
  dmitri: { skin: '#f2d2b6', hair: '#2a2a2a', shirt: '#1a202c', pants: '#1a202c', glasses: '#111111', fringe: '#2a2a2a' },
  chadH:  { skin: '#f0c0a0', hair: '#5a3a1a', shirt: '#2b6cb0', pants: '#1a202c', vest: '#2a4a8a' },
  gary:   { skin: '#e2b48a', hair: '#141414', shirt: '#48bb78', pants: '#718096', glasses: '#333333', bag: '#4a5568' },
  skyler: { skin: '#f5d6bd', hair: '#a0a0a0', shirt: '#cbd5e0', pants: '#1a202c', vest: '#2d3748' },
  zoe:    { skin: '#f5d6bd', hair: '#6b46c1', shirt: '#38a169', pants: '#2d3748', bob: '#6b46c1', beanie: '#c53030', lips: '#c0505a' },
  lars:   { skin: '#f5dcc8', hair: '#f0e0b0', shirt: '#1a1a1a', pants: '#1a1a1a', scarf: '#e53e3e', glasses: '#111111', beard: '#f0e0b0' },
  brock:  { skin: '#e8b48e', hair: '#3a2a1a', shirt: '#ffffff', pants: '#2b6cb0', glasses: '#111111' },
  harjit: { skin: '#b07850', hair: '#222222', shirt: '#d53f8c', pants: '#d53f8c', scarf: '#f6ad55', bun: '#222222', lips: '#8a4040' },
  valentina:{ skin: '#d8a880', hair: '#2a1a10', shirt: '#c53030', pants: '#c53030', skirt: '#c53030', long: '#2a1a10', glasses: '#111111', lips: '#a02020' },
  pap:    { skin: '#e8c0a0', hair: '#444444', shirt: '#718096', pants: '#2d3748', hat: '#2d3748', bag: '#222222' },
  jonah:  { skin: '#e8c09a', hair: '#111111', shirt: '#ecc94b', pants: '#2d3748', backpack: '#2d3748', beanie: '#2b6cb0' },
  popo:   { skin: '#f0d0b0', hair: '#dddddd', shirt: '#9b2c2c', pants: '#2d3748', bun: '#dddddd', glasses: '#333333' },
  todd:   { skin: '#f0c8a8', hair: '#c8a060', shirt: '#d4a017', pants: '#2d3748', fringe: '#c8a060' },
  doug:   { skin: '#e0b090', hair: '#bbbbbb', shirt: '#dd6b20', pants: '#4a5568', beard: '#bbbbbb', hat: '#ecc94b' },
  attendant:{ skin: '#c89070', hair: '#1a1a1a', shirt: '#1f4e8c', pants: '#1f4e8c', skirt: '#1f4e8c', bun: '#1a1a1a' },
  broz:   { skin: '#f0c8a8', hair: '#111111', shirt: '#38a169', pants: '#111111', hat: '#38a169' },
};
const ME_NAME = () => ({ kai: 'Kai', brenda: 'Brenda', dex: 'Dex', mei: 'Mei' }[player.char?.id] || 'You');

// ---------- a talking scene from data ----------
// spec: { ch: 'Chapter 1', title, cast: [[name, lookKey, ahead, side]], lines: [[speaker | 'ME', text | fn, gesture?]], est?: true, outro?: (S, actors) }
async function convo(spec) {
  return cutscene(async S => {
    const me = ME_NAME(); const actors = {};
    for (const [n, lk, ahead, side] of spec.cast || []) { const p = S.rel(ahead, side); const a = S.actor(LOOKS[lk], p.x, p.z, 0, n); a.face(S.me); a.yaw = a.faceT; actors[n] = a; }
    const first = Object.values(actors)[0];
    if (first) S.me.face(first);
    if (spec.title) {
      S.shot({ orbit: { x: player.x, z: player.z, y: player.y }, r: 26, h: 11, lh: 1.5, a: player.yaw + 2.4, w: 0.12 });
      await S.fade(0, 0.01); await S.title(spec.ch || '', spec.title, 2.8);
    }
    for (const [who, txt, g] of spec.lines) {
      const text = typeof txt === 'function' ? txt() : txt; if (!text) continue;
      const isMe = who === 'ME', a = actors[who];
      if (isMe && first) S.shot({ two: [first, S.me], side: -1 });
      else if (a) { S.shot({ two: [S.me, a] }); if (g) a.gesture(g, 2.5); }
      else S.shot({ close: { x: player.x, z: player.z, y: player.y, yaw: player.yaw }, d: 2.3, side: 0.6 });
      await S.say(isMe ? me : who, text);
    }
    if (spec.outro) await spec.outro(S, actors);
  });
}
// a mid-mission moment: a quick close-up line or two, no title card
const beat = (lines, cast) => convo({ cast, lines });

// ---------- scenes ----------
const heart = () => flag('kai.heart', 0), honest = () => flag('bre.honest', 0);
export const SCENES = {
  // ===== KAI =====
  kai1: {
    intro: () => convo({ ch: 'Kai · Chapter 1', title: 'Oat Milk Emergency', cast: [['Tyler', 'tyler', 3.2, 0.8]], lines: [
      ['Tyler', 'Bro. Your phone has been buzzing for ten minutes. I didn\'t answer it. I did eat your leftovers though.'],
      ['ME', 'That was my dinner for three days, Tyler.'],
      ['Skye (on the phone)', 'KAI. Bean There is out of oat milk. A man in a Lululemony vest just cried into a dairy latte.'],
      ['Skye (on the phone)', 'Granville Island Market, one carton, back to Gastown in eight minutes. I\'ll owe you. Again.'],
      ['ME', 'Eight minutes? Easy. I could do it in seven if the Burrard Bridge loves me today.'],
      ['Tyler', A('Dude, you literally never stop moving. It\'s exhausting to watch. I\'m gonna nap about it.', 'Dude, you never stop moving. I\'m gonna nap about it.'), 'wave'],
    ] }),
    end: () => convo({ cast: [['Skye', 'skye', 2.6, 0]], lines: [
      ['Skye', () => flag('kai.arlo') ? 'You\'re late. Arlo\'s mom came in and told me why. You walked a lost kid to the info booth?' : 'Seven minutes fifty. Show-off. The man in the vest is crying again, but happier.'],
      ['ME', () => flag('kai.arlo') ? 'He had a dinosaur backpack. I couldn\'t just leave him.' : 'Speed is my love language.'],
      ['Skye', 'Your dad called the café again, by the way. He says call him. He says it like a haiku. A sad haiku.'],
    ] }),
  },
  kai2: {
    intro: () => convo({ ch: 'Kai · Chapter 2', title: 'Seawall Sprint', cast: [['Chad Spokes', 'chadS', 3.4, 0.6]], lines: [
      ['Chad Spokes', 'Kai. My guy. My competitor. My content. I\'m filming this for my 40k followers.', 'wave'],
      ['ME', 'You have 40k followers?'],
      ['Chad Spokes', 'Bought half of them. The other half are real and they LOVE me. Seawall loop. Loser buys kombucha.'],
      ['ME', 'You\'re on. Try not to cry on camera this time.'],
    ] }),
    mid: () => beat([['Chad Spokes', 'AAAH! My chain! My $9,000 chain! Kai — wait — I think I scraped my ego!']], [['Chad Spokes', 'chadS', 4, -1]]),
    end: () => convo({ cast: [['Chad Spokes', 'chadS', 3, 0.5]], lines: [
      ['Chad Spokes', () => flag('kai.chad') === 'helped' ? 'You stopped. For ME. Nobody stops for me, bro. I\'m… not crying. It\'s sweat. From my eyes.' : 'You left me in the bushes. Respect. Brutal. I\'m posting it as a "lesson in humility".'],
      ['ME', () => flag('kai.chad') === 'helped' ? 'Kombucha\'s on you anyway.' : 'Kombucha\'s on you, Chad.'],
    ] }),
  },
  kai3: {
    intro: () => convo({ ch: 'Kai · Chapter 3', title: 'Goose Diplomacy', lines: [
      ['ME', 'Picnic by Lost Lagoon. Vegan banh mi. One minute of peace before Dad calls again.'],
      ['ME', 'And a goose just took it. Out of my hand. While looking me in the eye.'],
      ['ME', 'You know what? This is personal now.'],
    ] }),
  },
  kai4: {
    intro: () => convo({ ch: 'Kai · Chapter 4', title: 'Valley Trail Dash', cast: [['Jean-Luc', 'jeanluc', 3, 0.4]], lines: [
      ['Jean-Luc', 'Kai! You came all the way to Whistler for my bread? Non — you came because I asked. That is better.', 'wave'],
      ['Jean-Luc', 'I rode the Tour de France for six years, you know. Never won. Pulled other men up the mountains. Domestique.'],
      ['ME', 'So you just… helped other people win?'],
      ['Jean-Luc', 'I helped my team arrive. That is a very different thing. Now, the sourdough. Green Lake. Allez!'],
    ] }),
    end: () => convo({ cast: [['Jean-Luc', 'jeanluc', 2.8, 0]], lines: [
      ['Jean-Luc', 'The pilot ate half a loaf. Good sign. Listen, Kai — I need a partner at the bakery. Early mornings. Bread. Mountains.'],
      ['Jean-Luc', 'Think about it. And call your father. Bakers know a man who is avoiding his family. We knead it out of them.'],
    ] }),
  },
  kai5: {
    intro: () => convo({ ch: 'Kai · Chapter 5', title: 'Passport Panic', lines: [
      ['Tyler (calling from YVR)', 'Bro. Bro bro bro. I left my passport on the couch. Cancún boards in nine minutes.'],
      ['ME', 'Tyler, you ate my dinner, my lunch, AND my emergency granola bar.'],
      ['Tyler (calling from YVR)', 'And I am deeply sorry about the granola bar. Please. You\'re the fastest guy I know. You\'re the ONLY guy I know.'],
    ] }),
    mid: () => beat([['ME', 'Hey! That scooter guy just grabbed the passport out of my bag!']]),
  },
  kai6: {
    intro: () => convo({ ch: 'Kai · Finale', title: 'The Wedding Cake', cast: [['Skye', 'skye', 3, -0.8], ['Noor', 'noor', 3.4, 1]], lines: [
      ['Noor', 'Kai. The baker\'s van died on the Granville Bridge. Five tiers. Lemon-lavender. The ceremony is in seven minutes.'],
      ['Skye', 'You\'re the only person I\'d trust with my sister\'s cake. Also the only person with a cargo rack.'],
      ['ME', () => heart() >= 3 ? 'I\'ll get it there. And Skye — I called my dad. He\'s coming. He\'s bringing fish and chips. For two hundred people.' : 'I\'ll get it there. Gently. I can do gently. Probably.'],
      ['Noor', 'Do NOT bump into anything. If this cake falls, I will haunt you. While alive.'],
    ] }),
    end: () => convo({ cast: [['Noor', 'noor', 3, 0.9], ['Skye', 'skye', 2.6, -0.8], ...(heart() >= 3 ? [['Hiro', 'hiro', 4.2, 0]] : [])], lines: [
      ['Noor', 'It\'s PERFECT. Not a crumb out of place. Sit at table 9. My uncle will tell you about crypto. I\'m sorry in advance.', 'wave'],
      ['Skye', 'You actually arrived somewhere and stayed. Who are you?'],
      ['Hiro', () => heart() >= 3 ? 'Kenji. …I mean, Kai. You were always fast. Today you were careful. I am proud of both.' : ''],
      ['ME', () => heart() >= 3 ? 'Dad. Save me some chips. I\'ll do the Saturday shift at the shop. Just the Saturdays.' : 'Dad texted. He says "good cake". Maybe I\'ll ride out to Steveston this weekend.'],
    ], outro: async (S, a) => { a['Noor']?.gesture('dance', 4); a['Skye']?.gesture('dance', 4); await S.title('Kai\'s story', 'Arrived.', 3); } }),
  },
  // ===== BRENDA =====
  bre1: {
    intro: () => convo({ ch: 'Brenda · Chapter 1', title: 'Open House Blitz', cast: [['Dmitri', 'dmitri', 3, 0.5]], lines: [
      ['Dmitri', 'Brenda\'s world, Dmitri speaking. Oh, it\'s you. In person. Four listings, four open houses, 2 pm.'],
      ['ME', '"Charming" means tiny. "Character" means it leaks. "Steps to transit" means a bus stops in the bedroom.'],
      ['Dmitri', 'Also, your daughter Zoe called. She said, quote, "tell my mother she\'s the housing crisis." Unquote.'],
      ['ME', 'Zoe\'s nineteen. Everybody\'s the housing crisis at nineteen. Signs, Dmitri. Let\'s sell some dreams.'],
    ] }),
    mid: () => beat([['Dmitri (on the phone)', 'Chad Huckster is putting HIS signs over yours. He wrote "TOO SMALL FOR A CAT" on one. Which is… accurate.']]),
  },
  bre2: {
    intro: () => convo({ ch: 'Brenda · Chapter 2', title: 'The 380 sq ft Dream', cast: [['Gary', 'gary', 3, 0.4]], lines: [
      ['Gary', 'Hi Brenda! I saved for eleven years. Budget\'s $1.4 million. Three bedrooms, a yard, close to downtown?', 'wave'],
      ['ME', 'Gary. Sweet, sweet Gary. Get in the car.'],
      ['Gary', 'My mom says you\'re on her bus bench. She says you have "trustworthy teeth".'],
    ] }),
  },
  bre3: {
    intro: () => convo({ ch: 'Brenda · Chapter 3', title: 'SOLD: Grouse Mountain', cast: [['Dmitri', 'dmitri', 3, -0.5]], lines: [
      ['Dmitri', 'Skyler Voss wants "the top of Grouse Mountain". I told him it\'s not for sale. He said "everything is for sale, Dmitri."'],
      ['ME', 'He\'s not wrong. He\'s gross, but he\'s not wrong. Get me the heliport.'],
      ['Dmitri', 'Also Zoe\'s co-op got a demolition notice. Just… thought you should know. I\'m going to go stare at a wall.'],
    ] }),
    mid: () => beat([['ME', 'That\'s… a grizzly. Two grizzlies. This is a wildlife refuge. You can\'t sell a refuge. Can you?']]),
  },
  bre4: {
    intro: () => convo({ ch: 'Brenda · Chapter 4', title: 'The $14 Million Chalet', cast: [['Skyler Voss', 'skyler', 3.2, 0.6]], lines: [
      ['Skyler Voss', 'Brenda. Let\'s synergize. I need a chalet. Modest. Nine bedrooms, a hot tub, and a hot tub for the hot tub.'],
      ['ME', 'Alta Lake. Lakefront. Very… disruptive.'],
      ['Skyler Voss', A('I love disruption. I disrupted my own marriage. Twice.', 'I love disruption. I disrupt everything.'), 'wave'],
    ] }),
  },
  bre5: {
    intro: () => convo({ ch: 'Brenda · Chapter 5', title: 'Sky-High Listings', lines: [
      ['ME', 'A client who only buys houses she can see from a Cessna. Normal. Totally normal. I love this city.'],
      ['ME', 'Three British Properties mansions. One of them used to be a co-op. Like the one I grew up in.'],
    ] }),
    mid: () => beat([['Zoe (on the phone)', 'Mom. MOM. That last "listing" is my co-op. They\'re knocking it down to build one of your glass boxes. Did you know?']]),
  },
  bre6: {
    intro: () => convo({ ch: 'Brenda · Finale', title: 'Contract Chase', cast: [['Chad Huckster', 'chadH', 6, 1.5]], lines: [
      ['Chad Huckster', 'Thanks for the paperwork, Brenda! $9 million penthouse, signed and sealed. My face goes on bench five hundred!', 'wave'],
      ['ME', 'That\'s MY contract, Chad.'],
      ['Chad Huckster', 'Was. Now it\'s in my Lambor-ghee-ni. It\'s a kit car. Don\'t tell anyone. BYE!'],
    ], outro: async (S, a) => { a['Chad Huckster'].walkTo(player.x + 30, player.z + 30, 5); await S.wait(1.2); } }),
    end: () => convo({ cast: [...(honest() >= 2 ? [['Zoe', 'zoe', 3, 0.6]] : [['Dmitri', 'dmitri', 3, 0.6]])], lines: [
      ['Zoe', () => honest() >= 2 ? 'Dmitri told me what you did. The honest stuff. Gary. The chalet. Mom… who ARE you?' : ''],
      ['Dmitri', () => honest() < 2 ? 'Contract recovered. Skyler wants the penthouse AND the one next to it. Zoe still isn\'t answering. Shall I order the 500th bench?' : ''],
      ['ME', () => honest() >= 2 ? 'Someone who grew up in a co-op, sweetheart. Same as you.' : 'Order it, Dmitri. And… order a coffee for Zoe\'s co-op meeting. Anonymously.'],
    ] }),
  },
  // ===== DEX =====
  dex1: {
    intro: () => convo({ ch: 'Dex · Chapter 1', title: 'Craft Services Run', cast: [['Lars', 'lars', 3, 0.5]], lines: [
      ['Lars', 'Dex, darling! Your character died in the cold open. Tragic. Beautiful. Now — donuts. Six. Four minutes.', 'wave'],
      ['ME', 'Lars, I trained at a very real acting school. In Surrey. Above a sweet shop.'],
      ['Lars', 'And THAT is why I trust you with donuts. Go! Run like you are being eaten again!'],
    ] }),
    end: () => convo({ cast: [['Lars', 'lars', 2.8, 0]], lines: [
      ['Lars', 'Mmf. Darling. Who organised this miracle?'],
      ['ME', () => flag('dex.credit') ? 'The whole crew pitched in. Rosa from lighting found the maple bar. Credit them.' : 'Me. All me. Every sprinkle.'],
      ['Lars', () => flag('dex.credit') ? 'A man who shares credit. Rare in this business. I am writing your name in my little book.' : 'Hm. Ambitious. I like ambitious. I also like humble. We will see.'],
    ] }),
  },
  dex2: {
    intro: () => convo({ ch: 'Dex · Chapter 2', title: 'The Aerial Shot', cast: [['Lars', 'lars', 3, -0.5]], lines: [
      ['Lars', 'Our helicopter pilot quit. Something about "safety" and "laws". You will fly. You have a licence, yes?'],
      ['ME', 'I played a pilot once. For four seconds. Before the shark.'],
      ['Lars', 'Perfect. Circle BC Place, then UNDER the Lions Gate Bridge. Cinema demands it. Lawyers do not need to know.'],
    ] }),
  },
  dex3: {
    intro: () => convo({ ch: 'Dex · Chapter 3', title: 'Paparazzi Panic', cast: [['Paparazzo', 'pap', 5, 1.2]], lines: [
      ['Paparazzo', 'BROCK! BROCK CHISELTON! Over here! Is it true you bathe in kombucha?!', 'wave'],
      ['ME', 'They think I\'m Brock. I have his jacket on. Wardrobe gave me his jacket.'],
      ['ME', 'English Bay. Red sports car. Two and a half minutes. Do NOT let them get a clear shot.'],
    ] }),
    end: () => beat([['Paparazzo', 'Final question! Are you Brock Chiselton or not?!']], [['Paparazzo', 'pap', 4, 0.8]]),
  },
  dex4: {
    intro: () => convo({ ch: 'Dex · Chapter 4', title: 'Powder Stunt Double', cast: [['Brock Chiselton', 'brock', 3.2, 0.7]], lines: [
      ['Brock Chiselton', A('Dude, I can\'t ski. I\'ve never skied. I\'m from Florida. I\'ve been in the hot tub since Tuesday.', 'Dude, I can\'t ski. I\'m from Florida. I\'ve been in the hot tub since Tuesday.')],
      ['ME', 'You\'re Brock Chiselton. You did your own stunts in "Jawline 3".'],
      ['Brock Chiselton', 'That was CGI and a very brave man named Gord. Please. Three hundred metres of vertical. I\'ll owe you forever.'],
    ] }),
  },
  dex5: {
    intro: () => convo({ ch: 'Dex · Chapter 5', title: 'Red Carpet Arrival', cast: [['Valentina Cruz', 'valentina', 3, 0.5]], lines: [
      ['Valentina Cruz', 'Darling. Eleven minutes to the Orpheum. Is this your car? It smells like donuts and ambition.'],
      ['ME', 'It\'s craft services, ma\'am. And a little bit of fear.'],
      ['Valentina Cruz', 'Fear is good. I was terrified on my first carpet. Now I\'m only terrified of carbs. Drive.'],
    ] }),
    mid: () => beat([['Valentina Cruz', 'STOP. I need a Japadog. I have not eaten since Milan. It\'s non-negotiable, darling.']]),
  },
  dex6: {
    intro: () => convo({ ch: 'Dex · Finale', title: 'The Poster Shoot', cast: [['Lars', 'lars', 3, 0.5]], lines: [
      ['Lars', 'Dex. Darling. You got the LEAD. Brock vouched for you. Said you "skied like a man with nothing to lose".', 'wave'],
      ['ME', 'I… I had a lot to lose. Mostly teeth.'],
      ['Lars', 'The poster needs Vancouver: Lions Gate, Science World, Canada Place, Harbour Centre. Then the premiere. Fifteen minutes!'],
    ] }),
    end: () => convo({ cast: [['Lars', 'lars', 3.2, -0.8], ['Harjit', 'harjit', 3.4, 1]], lines: [
      ['Lars', () => `Ladies and gentlemen… starring… ${flag('dex.name') === 'real' ? 'DEVINDER SANDHU!' : 'DEX STERLING!'}`, 'wave'],
      ['Harjit', () => flag('dex.name') === 'real' ? 'That\'s my son\'s name. On a POSTER. Everyone at the gurdwara will see. I am never letting them forget it.' : 'Dex Sterling. Hmph. It\'s a nice name. Your real one is nicer. But I\'m proud, beta.'],
      ['ME', 'You came all the way from Surrey, Mom?'],
      ['Harjit', 'I brought ladoos for the whole crew. Lars already ate nine. Now — are you eating enough? You look thin on the poster.'],
    ], outro: async (S) => { await S.title('Dex\'s story', flag('dex.name') === 'real' ? 'Devinder Sandhu, Leading Man.' : 'Dex Sterling, Leading Man.', 3); } }),
  },
  // ===== MEI =====
  mei1: {
    intro: () => convo({ ch: 'Mei · Chapter 1', title: 'Something\'s Off at Playland', cast: [['Jonah', 'jonah', 3, 0.7]], lines: [
      ['ME', 'Hey besties, it\'s Mei! Three hundred and twelve of you. Hi Mom. Tonight: Playland\'s Fright Nights.'],
      ['Jonah', 'Mei, I have the camera, a spare battery, and an extremely full bladder. Can we please not go in the scary maze.'],
      ['ME', 'People say the zombie actors don\'t clock out. Jonah, we\'re going in the scary maze.'],
      ['Jonah', 'I want it on the record that I said no. On camera. Hi chat. Help me.', 'wave'],
    ] }),
    end: () => beat([['Jonah', 'Mei… that last "actor" was a teenager crying for his mom. Do we really post that one?']], [['Jonah', 'jonah', 3, 0.5]]),
  },
  mei2: {
    intro: () => convo({ ch: 'Mei · Chapter 2', title: 'Hockey Stick Justice', cast: [['Jonah', 'jonah', 3, -0.6]], lines: [
      ['Jonah', 'They\'re REAL, Mei. That one bit a churro. The churro is now ALSO a zombie, I think.'],
      ['Po Po (on the phone)', 'Mei-Mei. Your grandfather always said: when the dead walk, you carry a stick and you call your grandmother. Did you eat?'],
      ['ME', 'I\'m eating soon, Po Po! Jonah — stick. Now. Go Canucks.'],
    ] }),
    mid: () => beat([['GhostBroz guy', 'BROS! HELP! My energy drink is attracting them! Why does it say "UNDEAD RED" on the can?!']]),
  },
  mei3: {
    intro: () => convo({ ch: 'Mei · Chapter 3', title: 'Patient Zero', cast: [['Jonah', 'jonah', 3, 0.6]], lines: [
      ['Jonah', 'The GhostBroz can. UNDEAD RED. "Taste the afterlife." Mei, every zombie we\'ve seen had one.'],
      ['ME', 'And the guy sending the free samples is calling himself the Zombie King. By the Ferris wheel.'],
      ['Jonah', 'That\'s either a cult leader or a marketing guy. Which is worse? Don\'t answer that.'],
    ] }),
  },
  mei4: {
    intro: () => convo({ ch: 'Mei · Chapter 4', title: 'Ghosts of Britannia Mine', cast: [['Doug', 'doug', 3, 0.6]], lines: [
      ['Doug', 'You the YouTuber? Listen. The miners down there worked hard and some never came up. Be respectful.', 'wave'],
      ['ME', 'Respectful. Totally. Chat, put your respect in the comments. Is that… groaning?'],
      ['Doug', 'That\'s the zombie walk. Fundraiser. That\'s definitely all it is. Mostly.'],
    ] }),
  },
  mei5: {
    intro: () => convo({ ch: 'Mei · Chapter 5', title: 'Flight 1313', cast: [['Jonah', 'jonah', 3, 0.5]], lines: [
      ['Jonah', 'A plane landed at YVR with no passengers. Just groaning. And a drinks cart.'],
      ['ME', 'Let me guess what\'s on the drinks cart.'],
      ['Jonah', 'Rhymes with "dead bed". Starts with "UN". Mei, I want to go home and watch baking shows.'],
    ] }),
  },
  mei6: {
    intro: () => convo({ ch: 'Mei · Finale', title: 'The Last Stream', cast: [['Jonah', 'jonah', 3, -0.6], ['Po Po', 'popo', 3.6, 0.9]], lines: [
      ['Po Po', 'I closed the shop. First time in forty years. Don\'t tell the aunties.', 'wave'],
      ['Jonah', 'Two million people are watching. My hands are shaking. Is that the camera or me?'],
      ['ME', () => flag('mei.expose') ? 'They know about UNDEAD RED now. Todd\'s recall is on every news channel. Now we just have to clean up.' : 'Nobody knows where they come from. Maybe tonight they will.'],
      ['Po Po', 'Your grandfather would have loved this. He would also say: stop talking, start swinging.'],
    ] }),
    end: () => convo({ cast: [['Po Po', 'popo', 3, 0.6], ['Jonah', 'jonah', 3.2, -0.8]], lines: [
      ['Jonah', 'We… we did it. Chat is going absolutely feral. 10 million subscribers. TEN MILLION.', 'dance'],
      ['Po Po', () => flag('mei.donate') ? 'You gave the stream money to the Playland staff and the food bank? Good girl. Your grandfather is smiling.' : 'Ten million. Hm. Buy your grandmother a new rice cooker. A good one.'],
      ['ME', 'Thanks, besties. And thanks, Po Po. I think I finally believe in ghosts. The nice kind.'],
    ], outro: async (S) => { await S.title('Mei\'s story', 'Signing off. 💜', 3); } }),
  },
};

export async function playScene(id, part = 'intro') { const s = SCENES[id]?.[part]; if (s) await s(); }

// ---------- phone calls between chapters ----------
const me = id => () => player.char?.id === id;
registerCalls({
  hiro1: { from: 'Dad (Hiro)', when: me('kai'), preview: 'Nakamura Fish & Chips, Steveston', async run() {
    const i = await choose('📱 Dad', 'Kenji. …Kai. The shop is busy. Saturday is very busy. I am not asking. I am telling you it is busy.', [
      { t: '"I\'ll come help Saturday, Dad."', add: { 'kai.heart': 1 }, say: ['💙 Dad', '"…Good. Bring your bike. The fish don\'t deliver themselves."'] },
      { t: '"I\'m slammed with deliveries, sorry."', say: ['📱 Dad', '"Okay." (He says it like a door closing.)'] }]);
    return i; } },
  tyler1: { from: 'Tyler', when: me('kai'), async run() {
    await ui.dialog('📱 Tyler', A('Bro, the goose thing is on TikTok. 400k views. You look like a wizard running from a dragon. Also I used your toothbrush. On purpose.', 'Bro, the goose thing is on TikTok. 400k views. Also I ate your cereal.'), ['TYLER.']); } },
  jeanluc1: { from: 'Jean-Luc', when: me('kai'), async run() {
    await choose('📱 Jean-Luc', 'Have you thought about my offer, mon ami? The bakery. The mountains. 4 am starts.', [
      { t: '"My dad needs me in Steveston first."', add: { 'kai.heart': 1 }, set: { 'kai.jeanluc': 'dad' }, say: ['🥖 Jean-Luc', '"Good answer. The bread will wait. Fathers do not."'] },
      { t: '"Maybe. Can I sleep in sometimes?"', set: { 'kai.jeanluc': 'maybe' }, say: ['🥖 Jean-Luc', '"Non."'] }]); } },
  zoe1: { from: 'Zoe', when: me('brenda'), async run() {
    await choose('📱 Zoe', 'Mom. Gary Pham is my TA. He says you were honest with him. Was that a glitch?', [
      { t: '"It\'s called integrity, sweetheart."', set: { 'bre.zoeTalk': 1 }, say: ['📱 Zoe', '"…Huh. Okay. That\'s new."'] },
      { t: '"Gary is a very confused man."', say: ['📱 Zoe', '"Yeah. That\'s what I thought." *click*'] }]); } },
  dmitri1: { from: 'Dmitri', when: me('brenda'), async run() {
    await ui.dialog('📱 Dmitri', A('Brenda\'s world, Dmitri speaking. Skyler wants to know if the grizzlies are "included". I said yes. I am tired, Brenda.', 'Skyler wants to know if the grizzlies come with the mountain. I said yes. I am tired, Brenda.'), ['Thanks, Dmitri.']); } },
  mom1: { from: 'Mom (Harjit)', when: me('dex'), async run() {
    await choose('📱 Mom', 'Beta! Mrs. Gill says you were on TV. As a dead man. Is that a big part? Are you eating? Are you a dentist yet?', [
      { t: '"Mom, I\'m an extra. But I\'m working on it."', add: { 'dex.truth': 1 }, say: ['📱 Mom', '"An extra! Extra means more! I\'m telling everyone."'] },
      { t: '"It\'s basically the lead, Mom."', say: ['📱 Mom', '"The LEAD! I\'m sending ladoos to the set."'] }]); } },
  marnie1: { from: 'Marnie Feld (agent)', when: me('dex'), async run() {
    await ui.dialog('📱 Voicemail: Marnie Feld', 'Dex, babe, Marnie. Saw the paparazzi thing. Love it. Hate it. Love it. Can\'t talk, I\'m in a sensory deprivation tank. Ciao.', ['…Okay.']); } },
  mom2: { from: 'Mom (Harjit)', when: me('dex'), async run() {
    await choose('📱 Mom', 'Beta, the aunties ask why your poster name isn\'t Sandhu. I tell them it\'s a "stage" name. What stage? Whose stage?', [
      { t: '"Maybe it should be my real name, Mom."', add: { 'dex.truth': 1 }, say: ['📱 Mom', '"…Devinder. I\'m going to cry into the jalebi."'] },
      { t: '"Dex Sterling sells tickets, Mom."', say: ['📱 Mom', '"Hmph. Sandhu sells sweets. Also good."'] }]); } },
  popo1: { from: 'Po Po', when: me('mei'), async run() {
    await choose('📱 Po Po', 'Mei-Mei. You went to the scary place again. Your grandfather also went to scary places. Then he came home and ate soup. Come home.', [
      { t: '"Coming home for soup, Po Po."', add: { 'mei.kind': 1 }, say: ['🍲 Po Po', '"Good. Bring Jonah. He is too thin and too scared."'] },
      { t: '"After one more video!"', say: ['📱 Po Po', '"There is always one more video."'] }]); } },
  jonah1: { from: 'Jonah', when: me('mei'), async run() {   // reads the flag when it rings
    await ui.dialog('📱 Jonah', flag('mei.expose') ? 'Mei!! Your Todd video has 3 million views. Playland recalled every can of UNDEAD RED. The GhostBroz are SO mad. Best day of my life.' : 'Mei… Todd sent us a gift basket. Says thanks for keeping quiet. There\'s a can of UNDEAD RED in it. I\'m putting it in the freezer. Forever.', ['😬']); } },
  popo2: { from: 'Po Po', when: me('mei'), async run() {
    await ui.dialog('📱 Po Po', 'Mei-Mei, the aunties drank the red drink at mahjong. Auntie Lin bit a tile. I gave her ginger tea. She is fine now. Tell your Todd to stop selling it.', ['Ginger tea cures zombies?!']);
    ui.toast('🫖 Po Po\'s ginger tea', 'Remember this. (It also cures colds.)', 3500); } },
});

const AFTER = { kai1: 'hiro1', kai3: 'tyler1', kai4: 'jeanluc1', bre2: 'zoe1', bre3: 'dmitri1', dex1: 'mom1', dex3: 'marnie1', dex5: 'mom2', mei1: 'popo1', mei3: 'jonah1', mei5: 'popo2' };
export function afterChapter(id) { if (AFTER[id]) queueCall(AFTER[id], 35); }
export { setFlag, addFlag, flag };
