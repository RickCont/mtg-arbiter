const icon = (path: string) => () => (
  <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
    <path d={path} />
  </svg>
);

export const HeartIcon = icon("M8 14.2S1.8 10.4 1.8 6.1A3.4 3.4 0 0 1 8 4.2a3.4 3.4 0 0 1 6.2 1.9c0 4.3-6.2 8.1-6.2 8.1z");
export const CardIcon = icon("M4.5 1.5h7A1.5 1.5 0 0 1 13 3v10a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13V3a1.5 1.5 0 0 1 1.5-1.5z");
export const CrownIcon = icon("M1.5 4.5 5 8l3-5 3 5 3.5-3.5L13 13H3z");
export const TapIcon = icon("M8 3V0l4.5 4L8 8V5a3.6 3.6 0 1 0 3.6 3.6h2A5.6 5.6 0 1 1 8 3z");
export const SickIcon = icon("M2 3h6v1.6L4.6 8.4H8V10H2V8.4l3.4-3.8H2zM9 8h5v1.4l-2.7 3.2H14V14H9v-1.4l2.7-3.2H9z");
/** Un telefono in verticale e la freccia che lo gira. */
export const RotateIcon = () => (
  <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M2 3A1.5 1.5 0 0 1 3.5 1.5h4A1.5 1.5 0 0 1 9 3v10a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 2 13zm1.5 0v10h4V3z" />
    <path d="M11 2.5a4 4 0 0 1 3.4 4.3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M12.6 6.4h3.6L14.4 9z" />
  </svg>
);

export const CameraIcon = icon("M5.5 2h5l1.2 2H14a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 14 14H2a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 2 4h2.3zM8 5.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8zm0 1.6a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z");
