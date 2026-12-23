const icon = (path: string) => () => (
  <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
    <path d={path} />
  </svg>
);

export const HeartIcon = icon("M8 14.2S1.8 10.4 1.8 6.1A3.4 3.4 0 0 1 8 4.2a3.4 3.4 0 0 1 6.2 1.9c0 4.3-6.2 8.1-6.2 8.1z");
export const CardIcon = icon("M4.5 1.5h7A1.5 1.5 0 0 1 13 3v10a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13V3a1.5 1.5 0 0 1 1.5-1.5z");
