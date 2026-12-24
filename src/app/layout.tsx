import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Thiru Foods", template: "%s · Thiru Foods" },
  description: "Raw materials, production and finished stock in one place.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f3faf1" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Toaster position="top-center" richColors closeButton toastOptions={{ duration: 4500, style: { fontFamily: "inherit", borderRadius: "var(--radius-control)" } }} />
      </body>
    </html>
  );
}
