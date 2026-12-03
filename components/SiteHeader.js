import Link from "next/link";

// The front doors, the same on every page of the split village:
// the lockup home, and three plain doors named for where they
// go. Home is the story, Build is where a puppet is made and a
// home is claimed, and The Village is the map, the Census, and
// the Directory. No state, no hooks: the header is the same
// server or client, so every page wears the identical one.
export default function SiteHeader() {
  return (
    <header className="siteHeader">
      <Link href="/" className="brandHome" aria-label="Feltville home">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="brandLockup" src="/brand/feltville-lockup-horizontal.svg" alt="Feltville" width="144" height="40" />
      </Link>
      <nav>
        <Link href="/">Home</Link>
        <Link href="/build">Build your puppet</Link>
        <Link href="/village">The Village</Link>
      </nav>
    </header>
  );
}
