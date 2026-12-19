import "./globals.css";
import { AccountMenu } from "./components/AccountMenu";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="min-h-screen">
      <body>
        <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-14">
          <header className="mb-4 flex min-h-9 items-center justify-end gap-3">
            <AccountMenu
              googleEnabled={Boolean(
                process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
              )}
            />
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
