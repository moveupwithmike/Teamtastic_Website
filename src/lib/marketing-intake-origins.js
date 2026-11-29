export function allowedMarketingOrigin(origin) {
  return ["https://teamtastic.games", "https://www.teamtastic.games"].includes(origin)
    || (process.env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin || ""));
}
