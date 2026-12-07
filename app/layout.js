import './globals.css';

export const metadata = {
  title: 'Assessment Portal',
  description: 'Proctored online assessments for interview screening',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
