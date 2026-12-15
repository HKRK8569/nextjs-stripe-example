import "./globals.css";
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="min-h-screen">
      <body className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-14">
        {children}
      </body>
    </html>
  );
}
