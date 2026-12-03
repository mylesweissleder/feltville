import BuildApp from "../../components/BuildApp";

// The Build page: the Builder's own page. Make your puppet
// from your photo, then pick your home on the map below it
// and claim it. Proof letters point here now (the old
// /?render=<id>#build address lands here too, by way of the
// Home page's legacy redirect).
export const metadata = {
  title: "Build your puppet · Feltville",
  description:
    "Make your felt puppet from your photo, free, then pick your home in Feltville and claim it.",
  openGraph: {
    title: "Build your puppet · Feltville",
    description:
      "Make your felt puppet from your photo, free, then pick your home in Feltville and claim it.",
    siteName: "Feltville",
    type: "website",
  },
};

export default function BuildPage() {
  return <BuildApp />;
}
