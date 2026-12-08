// About is a person, not a page: the founder's home tells the
// town's story. /about sends every visitor to his name link,
// which resolves to his home. Ruled by Myles 2026-12-07: no
// separate About page; hone the copy on /myles instead.
import { permanentRedirect } from "next/navigation";

export default function AboutPage() {
  permanentRedirect("/myles");
}
