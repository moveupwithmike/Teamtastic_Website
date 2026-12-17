export const HOSTED_PRICING = {
  corePerPerson: 35,
  premiumPerPerson: 58,
  minimum: 350,
  minimumGroupSize: 10,
  deposit: 200,
};

export const STARTER_GAME_SHOW = {
  name: "Teamtastic Game Show",
  path: "/game-show",
  packageInterest: "starter-game-show",
  price: 249,
  minutes: 60,
  maxPlayers: 20,
  format: "Four live-hosted game rounds, an optional Lightning Round, and an Olympic-style podium reveal.",
};

export function hostedStartingPriceCopy() {
  return `Custom live-hosted Teamtastic events start at $${HOSTED_PRICING.corePerPerson} per person, with a $${HOSTED_PRICING.minimum} minimum for groups up to ${HOSTED_PRICING.minimumGroupSize}.`;
}

export function starterGameShowSummary() {
  return `$${STARTER_GAME_SHOW.price} per group · ${STARTER_GAME_SHOW.minutes} minutes · Up to ${STARTER_GAME_SHOW.maxPlayers} players`;
}

export function isStarterGameShowPlayerCount(value) {
  return /^[1-9]\d*$/.test(value) && Number(value) <= STARTER_GAME_SHOW.maxPlayers;
}

