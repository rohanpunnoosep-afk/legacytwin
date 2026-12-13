import './styles.css'
export const metadata = {
  title: 'Relay · Digital twin',
  description: 'Digital twin workspace for ERP records and operations',
  robots: { index: false, follow: false },
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
