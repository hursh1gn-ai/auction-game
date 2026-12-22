import type { ReactNode } from 'react';

const icon = (paths: ReactNode) =>
  function Icon({ className = 'size-6' }: { className?: string }) {
    return (
      <svg
        viewBox="0 0 24 24"
        className={`${className} shrink-0`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {paths}
      </svg>
    );
  };

export const HomeIcon = icon(<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />);
export const PersonIcon = icon(
  <path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-5 4-7 8-7s7 2 8 7" />,
);
export const GearIcon = icon(
  <path d="M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM10.3 3h3.4l.5 2.6 1.7 1 2.5-.9 1.7 3-2 1.7v2l2 1.7-1.7 3-2.5-.9-1.7 1-.5 2.8h-3.4l-.5-2.8-1.7-1-2.5.9-1.7-3 2-1.7v-2l-2-1.7 1.7-3 2.5.9 1.7-1z" />,
);
export const RoomsIcon = icon(
  <path d="M12 13.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM8.5 15.5a5 5 0 010-7M15.5 8.5a5 5 0 010 7M5.5 18.5a9 9 0 010-13M18.5 5.5a9 9 0 010 13" />,
);
export const GavelIcon = icon(
  <path d="M4 21h9M9 9l6 6M7.5 10.5l6-6M13.5 16.5l6-6M12 12l-7 5M12 3l9 9" />,
);
export const ArrowIcon = icon(<path d="M5 12h14M13 6l6 6-6 6" />);
export const SendIcon = icon(<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z" />);
export const CopyIcon = icon(<path d="M9 9h11v11H9zM5 15H4V4h11v1" />);
export const LinkIcon = icon(
  <path d="M10 14a4 4 0 006 0l4-4a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-4 4a4 4 0 006 6l1-1" />,
);
export const EyeIcon = icon(
  <path d="M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7zM12 15a3 3 0 100-6 3 3 0 000 6z" />,
);
export const BookIcon = icon(
  <path d="M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14" />,
);
export const WarningIcon = icon(<path d="M12 4l9.5 16h-19zM12 10v5M12 17.5v.1" />);
export const MuteIcon = icon(
  <path d="M4 4l16 16M9 5a3 3 0 016 0v6M9 9v2a3 3 0 004 2.8M6 11a6 6 0 009 5M18 11a6 6 0 01-.5 2.5M12 17v4" />,
);
export const StopIcon = icon(<path d="M12 21a9 9 0 100-18 9 9 0 000 18zM5.7 5.7l12.6 12.6" />);
export const ShieldIcon = icon(<path d="M12 3l8 3v6c0 5-3 7.5-8 9-5-1.5-8-4-8-9V6z" />);
