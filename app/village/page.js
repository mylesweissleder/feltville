import VillageApp from "../../components/VillageApp";

// The Village page: the map in full, the Puppet Census, and
// the Directory. A link that names a home (?plot= or ?near=)
// opens the map already zoomed to that home.
export const metadata = {
  title: "The Village · Feltville",
  description:
    "The Feltville map, the Puppet Census, and the Directory of neighbors. One shared map, every home on it.",
  openGraph: {
    title: "The Village · Feltville",
    description:
      "The Feltville map, the Puppet Census, and the Directory of neighbors. One shared map, every home on it.",
    siteName: "Feltville",
    type: "website",
  },
};

export default function VillagePage() {
  return <VillageApp />;
}
