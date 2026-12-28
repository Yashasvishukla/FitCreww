const paths = {
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3 M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2 M12 14v3',
  envelope: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2 M3 7l9 7 9-7',
  people: 'M15 20v-1.5A4.5 4.5 0 0 0 10.5 14h-4A4.5 4.5 0 0 0 2 18.5V20 M12 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0 M16 4.2a3.5 3.5 0 0 1 0 6.6 M18 14.3a4.5 4.5 0 0 1 4 4.5V20',
  person: 'M20 21a8 7 0 0 0-16 0 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  building: 'M2 21h20 M4 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17 M15 10h5v11 M8 7h3 M8 11h3 M8 15h3',
  dumbbell: 'M2 12h2 M7 12h10 M20 12h2 M4 7h3v10H4z M17 7h3v10h-3z M2 9v6 M22 9v6',
  food: 'M4 3v5a3.5 3.5 0 0 0 7 0V3 M7.5 3v18 M20 21V3c-3 1-5 5-5 11h5',
  wallet: 'M20 8V7a1 1 0 0 0-1-1H5a2 2 0 0 1 0-4h12 M3 4v14a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3 M21 10h-5a2.5 2.5 0 0 0 0 5h5z',
  revenue: 'M3 17l6-6 4 4 8-9 M14 6h7v7',
  payout: 'M3 9h18L12 3z M5 12v5 M10 12v5 M14 12v5 M19 12v5 M3 21h18',
  calendar: 'M7 3v4 M17 3v4 M3 10h18 M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2 M8 15l2.5 2.5 5-5',
  clock: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0 M12 6.5V12l3 2',
  clipboard: 'M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3 M9 3h6v4H9z M8 14l2.5 2.5L16 11',
  check: 'M4 12l5 5L20 6',
  arrow: 'M4 12h16 M13 5l7 7-7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  plus: 'M12 4v16 M4 12h16',
  close: 'M6 6l12 12 M18 6 6 18',
  more: 'M5 12h.1 M12 12h.1 M19 12h.1',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',
  logout: 'M10 3H5q-2 0-2 2v14q0 2 2 2h5 M9 12h12 M16 7l5 5-5 5',
  eye: 'M2 12Q6 5 12 5t10 7q-4 7-10 7T2 12 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  hidden: 'M3 3l18 18 M9 5.5Q17 3 22 12l-2.4 3.2 M6 7q-2.4 2-4 5 5 9 14 6 M10 10a3 3 0 0 0 4 4',
};

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name === 'more' ? 3.5 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} transform={name === 'dumbbell' ? 'rotate(-35 12 12)' : undefined} />
  </svg>;
}

export function Brand() {
  return <span className="brand">
    <svg width="36" height="32" viewBox="0 0 36 32" aria-hidden="true" fill="currentColor">
      <path d="M9 7.5A7 7 0 0 1 15.57 3H36l-2 5.5a3 3 0 0 1-2.82 2H8zM7 13.5h19l-1.8 5a3 3 0 0 1-2.82 2H13L10 29H1.4z"/>
    </svg>FitCrew
  </span>;
}

export function Initials({ name }: { name: string }) {
  const letters = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return <span className="initials" aria-hidden="true">{letters || 'FC'}</span>;
}
