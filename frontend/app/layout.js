import "@fontsource-variable/mona-sans/wdth.css";
import "./globals.css";

export const metadata = {
  title: "Scooch",
  description: "Watch a video from your own laptop together with friends. Nothing is uploaded.",
};
export const viewport = { themeColor: "#0b0d12", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
