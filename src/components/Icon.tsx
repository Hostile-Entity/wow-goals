// 24 x 24 outlines, drawn for this app.
const gear = Array.from({ length: 8 }, (_, i) => {
  const angle = i * Math.PI / 4;
  const point = (radius: number, offset: number) =>
    `${(12 + radius * Math.cos(angle + offset)).toFixed(2)} ${(12 + radius * Math.sin(angle + offset)).toFixed(2)}`;
  return `${i ? "L" : "M"}${point(6.9, -.3)}L${point(9.4, -.2)}L${point(9.4, .2)}L${point(6.9, .3)}`;
}).join("") + "Z";

const paths = {
  notes: "M3 6h18v13H3ZM3.3 6.5 10 12M20.7 6.5 14 12M12 10.5l3 3-3 3-3-3Z",
  library: "M6.5 3.5H19v17H6.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2ZM4.5 18.5a2 2 0 0 1 2-2H19M12 6.5l2.3 3-2.3 3-2.3-3Z",
  tasks: "M20.5 3.5l-.8 4.3L10.5 17 7 13.5l9.2-9.2ZM4.8 12l7.2 7.2M8.2 15.8 3.8 20.2",
  projects: "M11.5 3.5l9 9-3.7 3.7-9-9ZM12 11.5l-7.8 7.8 1.8 1.8 7.8-7.8",
  more: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6.5l1.4 4.1 4.1 1.4-4.1 1.4L12 17.5l-1.4-4.1L6.5 12l4.1-1.4Z",
  goal: "M6 21V4M6 4.5h13l-3.5 4 3.5 4H6",
  search: "M15.3 15.3 21 21M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  settings: `${gear}M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0`,
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  down: "M6 9.5l6 6 6-6",
  left: "M14.5 6l-6 6 6 6",
  right: "M9.5 6l6 6-6 6",
  check: "M5 12.5l4.5 4.5L19 7.5",
  copy: "M9 9h11v11H9ZM15 5.5V4H4v11h1.5",
  archive: "M3.5 4.5h17v4.5h-17ZM5 9v11h14V9M10 13h4",
  unarchive: "M3.5 4.5h17v4.5h-17ZM5 9v11h14V9M12 17.5V12M9.5 14.5 12 12l2.5 2.5",
  pin: "M9 3.5h6l-1 6 3.5 3.5h-11L10 9.5ZM12 13v7.5",
  download: "M12 3.5v12M7 10.5l5 5 5-5M4 16v4.5h16V16",
  upload: "M12 15.5v-12M7 8.5l5-5 5 5M4 16v4.5h16V16",
  history: "M4 4.5V9h4.5M4.3 9a8.5 8.5 0 1 1-.6 5M12 7.5V12l3 2",
  refresh: "M20 4.5V9h-4.5M19.7 9a8.5 8.5 0 1 0 .6 5",
  log: "M5.5 3.5h13v17h-13ZM9 8.5h6M9 12h6M9 15.5h3.5",
  tool: "M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  trash: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13",
};

export type IconName = keyof typeof paths;

/** Always decorative: the control around it needs its own name. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none"
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

/** Uses the --topic-color of the topic around it. */
export function Ribbon() {
  return <span className="ribbon" aria-hidden="true" />;
}
