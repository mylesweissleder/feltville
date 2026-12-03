import "./globals.css";

const PITCH =
  "Feltville is a global village of puppets. Upload your photo, become a puppet, claim your home, and live next to your people.";

export const metadata = {
  manifest: "/manifest.webmanifest",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://feltville.com"),
  title: "Feltville, a global village of puppets",
  description:
    "The internet lost its neighborhoods. Here's yours. Build your puppet for free and claim your home on one shared map. Put your message to the world on your sign.",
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
      <head>
        {/* Fredoka, the rounded display face the headlines wear
            (app/globals.css, the display block at the end). Loaded
            from Google Fonts because binary font files cannot
            ride the repo; the CSS stack falls back to rounded
            system faces when the load is slow or blocked. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
