// Approved community posts shown in the game (community.js). Filled from the "Community Board" artifact's approved
// posts: ask Claude to "sync the community posts". Fields: id, title, kind (event, concert, workshop, meetup, popup,
// sport, market, lost, sale, other), date/end (YYYY-MM-DD, optional), time, place, lat, lon, text, link (https only),
// price, by, sponsored, example. Posts past their end date hide themselves.
export const POSTS = [
  { id: 'ex-welcome', kind: 'other', title: 'Post YOUR event here!', place: 'Central Library', lat: 49.2797, lon: -123.1152, text: 'Concerts, workshops, meetups, pop-ups, garage sales, lost pets… Community posts are free. Every post is checked before it goes up.', by: 'Vancouver Free Roam', example: true },
  { id: 'ex-pottery', kind: 'workshop', title: 'Example: beginner pottery night', place: 'Mount Pleasant', lat: 49.2632, lon: -123.1010, time: 'Thursdays 7 pm', price: 'Example only', text: 'This is what a workshop post looks like: a short description, a time, and a link button to book.', by: 'Vancouver Free Roam', example: true },
  { id: 'ex-run', kind: 'sport', title: 'Example: Saturday seawall run club', place: 'English Bay', lat: 49.2867, lon: -123.1430, time: 'Saturdays 9 am', text: 'Example post: a free meetup. Walk up to a poster and press E to read it, get a waypoint, or copy a share link.', by: 'Vancouver Free Roam', example: true },
];

// Ads the game's admin approved for everyone's billboards, LED screens and bus-stop panels (max 8).
// { brand, tagline, small, bg, fg, accent, icon } or { img: 'ads/name.jpg' } (a picture in the site's src/ads folder).
export const APPROVED_ADS = [];
