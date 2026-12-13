import './styles.css'
export const metadata = {
  title: 'Relay · Operations',
  description: 'Order, inventory and replacement operations',
  robots: { index: false, follow: false },
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
