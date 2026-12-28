import type {ReactNode} from 'react';
import '../../src/style.css';
import '../../src/classic.css';
import '../../src/editions.css';
import '../../src/launch.css';

export default function Layout({children}: {children: ReactNode}) {
  return <html lang="uk"><head><link rel="stylesheet" href="/site.css"/></head><body>{children}</body></html>;
}
