import "./globals.css";

export const metadata = {
  title: "Feltville, a global village of puppets",
  description:
    "The internet lost its neighborhoods. Here's yours. Build your puppet for free, claim your plot on one shared map, and put your message to the world on your sign.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
