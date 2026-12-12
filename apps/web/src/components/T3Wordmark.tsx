import type { SVGProps } from "react";

// This fork's purple, darkened in light mode so it keeps text contrast.
export const BRAND_ACCENT_CLASS = "text-[#7C4DDB] dark:text-[#A970FF]";

// This fork's "0_" mark (assets/code-zero/mark.svg); the component keeps T3's name to ease merges.
export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 339 277" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M0 73a73 73 0 0 1 146 0v91a73 73 0 0 1-146 0ZM37 70a36 36 0 0 1 72 0v96a36 36 0 0 1-72 0ZM52.5 118a20.5 20.5 0 1 0 41 0a20.5 20.5 0 1 0-41 0ZM187 242h152v35H187Z"
        fill="currentColor"
        fillRule="evenodd"
      />
    </svg>
  );
}
