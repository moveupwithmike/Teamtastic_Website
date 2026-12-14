// Server component — exports static metadata for the /games catalog page.
// The interactive catalog itself lives in GamesCatalog (client component).
import GamesCatalog from "@/components/GamesCatalog";
import games from "@/lib/gamesData.json";

export const metadata = {
  title: "Virtual Team Building Games & Activities | Teamtastic",
  description:
    `Browse ${games.length} virtual team building games and activities, including live trivia, buzzer games, escape rooms, music rounds, and collaborative puzzles.`,
  alternates: { canonical: "https://www.teamtastic.events/games" },
  openGraph: {
    title: "Virtual Team Building Games & Activities | Teamtastic",
    description:
      `Explore ${games.length} virtual games and activities for remote teams, from high-energy trivia to escape rooms and collaborative puzzles.`,
    url: "https://www.teamtastic.events/games",
  },
};

export default function GamesPage() {
  return <GamesCatalog />;
}
