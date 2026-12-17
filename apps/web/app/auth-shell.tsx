import Image from 'next/image';
import { Brand } from './design';

export function AuthShell({ title, description, children }: {
  title: string; description: string; children: React.ReactNode;
}) {
  return (
    <main className="entry">
      <Brand />
      <section className="entry-content" aria-labelledby="entry-title">
        <h1 id="entry-title">{title}</h1>
        <p>{description}</p>
        {children}
      </section>
      <div className="entry-photo">
        <Image src="/runners.webp" alt="" fill priority unoptimized />
      </div>
    </main>
  );
}
