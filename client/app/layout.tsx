import type {ReactNode} from 'react';
import '../../src/style.css';
import '../../src/classic.css';
import '../../src/editions.css';
import '../../src/launch.css';

export const metadata = {
  title: 'Worlds — Browser Restoration',
  description: 'Подорожуйте кімнатами WorldsPlayer у класичному або сучасному режимі.',
};

export default function Layout({children}: {children: ReactNode}) {
  return <html lang="uk"><body>{children}</body></html>;
}
