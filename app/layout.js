import "./globals.css";

const PITCH =
  "Feltville is a global village of puppets. Upload your photo, become a puppet, claim your plot, and live next to your people.";

export const metadata = {
  manifest: "/manifest.webmanifest",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://feltville.com"),
  title: "Feltville, a global village of puppets",
  description:
    "The internet lost its neighborhoods. Here's yours. Build your puppet for free, claim your plot on one shared map, and put your message to the world on your sign.",
  openGraph: {
    siteName: "Feltville",
    title: "Feltville, a global village of puppets",
    description: PITCH,
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Feltville, a global village of puppets",
    description: PITCH,
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
