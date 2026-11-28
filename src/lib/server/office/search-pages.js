import { POSTS } from "@/lib/blog-posts";

export const searchKnownPaths = [
  "/", "/virtual-team-building", "/virtual-holiday-party", "/virtual-year-end-team-celebration",
  "/virtual-family-game-show", "/virtual-family-reunion-game-show", "/virtual-birthday-game-show",
  "/long-distance-family-game-night", "/pricing", "/games",
  ...POSTS.map((post) => "/blog/" + post.slug),
];
