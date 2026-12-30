import React from "react";

interface IconProps {
  className?: string;
}

/** Duotone Sparkle / Room Launch icon */
export const CreateRoomIcon: React.FC<IconProps> = ({ className = "h-5 w-5" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.5L14.3 9.2L21 11.5L14.3 13.8L12 20.5L9.7 13.8L3 11.5L9.7 9.2L12 2.5Z"
      fill="currentColor"
      fillOpacity="0.25"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path
      d="M19 3.5V6.5M17.5 5H20.5"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

/** Duotone Link / Join Room icon */
export const JoinRoomIcon: React.FC<IconProps> = ({ className = "h-5 w-5" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="2.5"
      y="7.5"
      width="9"
      height="9"
      rx="4.5"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <rect
      x="12.5"
      y="7.5"
      width="9"
      height="9"
      rx="4.5"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <path
      d="M8.5 12H15.5"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
  </svg>
);

/** Duotone Lightning Bolt — Zero Cloud Bottleneck */
export const SpeedBoltIcon: React.FC<IconProps> = ({ className = "h-5 w-5" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M13.5 2.5L4.5 13.5H11.5L10.5 21.5L19.5 10.5H12.5L13.5 2.5Z"
      fill="currentColor"
      fillOpacity="0.24"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
  </svg>
);

/** Duotone NVMe / Direct Disk Stream icon */
export const DiskStreamIcon: React.FC<IconProps> = ({ className = "h-5 w-5" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M4 13.5L6.2 5.5C6.5 4.6 7.3 4 8.2 4H15.8C16.7 4 17.5 4.6 17.8 5.5L20 13.5"
      fill="currentColor"
      fillOpacity="0.14"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <rect
      x="3.5"
      y="13.5"
      width="17"
      height="6.5"
      rx="2"
      fill="currentColor"
      fillOpacity="0.26"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <circle cx="16.5" cy="16.75" r="1" fill="currentColor" />
    <path
      d="M7 16.75H11.5"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

/** Duotone Backpressure / Flow Control Chip icon */
export const BackpressureChipIcon: React.FC<IconProps> = ({
  className = "h-5 w-5",
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="6"
      y="6"
      width="12"
      height="12"
      rx="2.5"
      fill="currentColor"
      fillOpacity="0.22"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <rect
      x="9.5"
      y="9.5"
      width="5"
      height="5"
      rx="1"
      fill="currentColor"
      fillOpacity="0.45"
    />
    <path
      d="M9.5 3V6M14.5 3V6M9.5 18V21M14.5 18V21M3 9.5H6M3 14.5H6M18 9.5H21M18 14.5H21"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

/** Duotone Encrypted Shield Lock icon */
export const ShieldLockIcon: React.FC<IconProps> = ({ className = "h-5 w-5" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7.5 10V7.5C7.5 5.015 9.515 3 12 3C14.485 3 16.5 5.015 16.5 7.5V10"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <rect
      x="4.5"
      y="10"
      width="15"
      height="11"
      rx="3"
      fill="currentColor"
      fillOpacity="0.24"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <circle cx="12" cy="15.2" r="1.4" fill="currentColor" />
  </svg>
);
