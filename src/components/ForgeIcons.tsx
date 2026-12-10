import React from "react";

export interface ForgeIconProps {
  className?: string;
}

/** Exact 20x20 vector icons from Figma node `38:5544` (`Forge / Ícones de navegação`) */

export const ForgeIconOverview: React.FC<ForgeIconProps> = ({
  className = "w-[20px] h-[20px]",
}) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M3.75 2.5H7.08333C7.77369 2.5 8.33333 3.05964 8.33333 3.75V7.08333C8.33333 7.77369 7.77369 8.33333 7.08333 8.33333H3.75C3.05964 8.33333 2.5 7.77369 2.5 7.08333V3.75C2.5 3.05964 3.05964 2.5 3.75 2.5Z"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M12.917 2.5H16.2503C16.9407 2.5 17.5003 3.05964 17.5003 3.75V7.08333C17.5003 7.77369 16.9407 8.33333 16.2503 8.33333H12.917C12.2266 8.33333 11.667 7.77369 11.667 7.08333V3.75C11.667 3.05964 12.2266 2.5 12.917 2.5Z"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M3.75 11.6667H7.08333C7.77369 11.6667 8.33333 12.2263 8.33333 12.9167V16.25C8.33333 16.9404 7.77369 17.5 7.08333 17.5H3.75C3.05964 17.5 2.5 16.9404 2.5 16.25V12.9167C2.5 12.2263 3.05964 11.6667 3.75 11.6667Z"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M12.917 11.6667H16.2503C16.9407 11.6667 17.5003 12.2263 17.5003 12.9167V16.25C17.5003 16.9404 16.9407 17.5 16.2503 17.5H12.917C12.2266 17.5 11.667 16.9404 11.667 16.25V12.9167C11.667 12.2263 12.2266 11.6667 12.917 11.6667Z"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ForgeIconCode: React.FC<ForgeIconProps> = ({
  className = "w-[20px] h-[20px]",
}) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M6.66667 5.83331L2.5 9.99998L6.66667 14.1666M13.3333 5.83331L17.5 9.99998L13.3333 14.1666M11.6667 3.33331L8.33333 16.6666"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ForgeIconEngine: React.FC<ForgeIconProps> = ({
  className = "w-[20px] h-[20px]",
}) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M2.5 5.83335V14.1667L10 18.3334L17.5 14.1667V5.83335L10 1.66669L2.5 5.83335ZM17.5 5.83335L10 10M10 18.3334V10M2.5 5.83335L10 10"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ForgeIconBell: React.FC<ForgeIconProps> = ({
  className = "w-[20px] h-[20px]",
}) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M5 7.5C5 4.73858 7.23858 2.5 10 2.5C12.7614 2.5 15 4.73858 15 7.5V10.8333L16.6667 14.1667H3.33333L5 10.8333V7.5ZM8.33333 16.6667C8.67658 17.1726 9.30049 17.5 10 17.5C10.6995 17.5 11.3234 17.1726 11.6667 16.6667"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ForgeIconHistory: React.FC<ForgeIconProps> = ({
  className = "w-[20px] h-[20px]",
}) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M17.5 10C17.5 14.1421 14.1421 17.5 10 17.5C5.85786 17.5 2.5 14.1421 2.5 10C2.5 5.85786 5.85786 2.5 10 2.5C14.1421 2.5 17.5 5.85786 17.5 10Z"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M10 5V10L13.3333 11.6667"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ForgeIconAutomation: React.FC<ForgeIconProps> = ({
  className = "w-[20px] h-[20px]",
}) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M3.33333 5H11.6667M3.33333 10H9.16667M3.33333 15H7.5"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M17.5 13.3333C17.5 15.6345 15.6345 17.5 13.3333 17.5C11.0321 17.5 9.16667 15.6345 9.16667 13.3333C9.16667 11.0321 11.0321 9.16667 13.3333 9.16667C15.6345 9.16667 17.5 11.0321 17.5 13.3333Z"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M13.3333 11.6667V13.3333L14.5833 14.1667"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ForgeIconSettings: React.FC<ForgeIconProps> = ({
  className = "w-[20px] h-[20px]",
}) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M12.5 10C12.5 11.3807 11.3807 12.5 10 12.5C8.61929 12.5 7.5 11.3807 7.5 10C7.5 8.61929 8.61929 7.5 10 7.5C11.3807 7.5 12.5 8.61929 12.5 10Z"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M7.5 2.5H12.5L13.3333 5L15.8333 5.83333L17.5 10L15.8333 14.1667L13.3333 15L12.5 17.5H7.5L6.66667 15L4.16667 14.1667L2.5 10L4.16667 5.83333L6.66667 5L7.5 2.5Z"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ForgeIconCollapse: React.FC<
  ForgeIconProps & { collapsed?: boolean }
> = ({ className = "w-[20px] h-[20px]", collapsed = false }) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M4.16667 3.33331H15.8333C16.7538 3.33331 17.5 4.07951 17.5 4.99998V15C17.5 15.9205 16.7538 16.6666 15.8333 16.6666H4.16667C3.24619 16.6666 2.5 15.9205 2.5 15V4.99998C2.5 4.07951 3.24619 3.33331 4.16667 3.33331Z"
      stroke="currentColor"
      strokeWidth="1.45833"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {collapsed ? (
      <path
        d="M7.5 3.33331V16.6666M10.8333 7.49998L13.3333 9.99998L10.8333 12.5"
        stroke="currentColor"
        strokeWidth="1.45833"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ) : (
      <path
        d="M7.5 3.33331V16.6666M13.3333 7.49998L10.8333 9.99998L13.3333 12.5"
        stroke="currentColor"
        strokeWidth="1.45833"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
  </svg>
);

export const ForgeIconSearch: React.FC<ForgeIconProps> = ({
  className = "w-[18px] h-[18px]",
}) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M14.1668 8.74999C14.1668 11.7415 11.7417 14.1667 8.75016 14.1667C5.75862 14.1667 3.3335 11.7415 3.3335 8.74999C3.3335 5.75845 5.75862 3.33333 8.75016 3.33333C11.7417 3.33333 14.1668 5.75845 14.1668 8.74999Z"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <path
      d="M13.3335 13.3333L16.6668 16.6667"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);
