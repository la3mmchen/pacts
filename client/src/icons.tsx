import type { ReactNode } from 'react';

/** Drawn as lines, in the color of the text around them. */
const Icon = ({ size = 18, children }: { size?: number; children: ReactNode }) => <svg className="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">{children}</svg>;

export const Bookmark = ({ size }: { size?: number }) => <Icon size={size}><path d="M6 3.5h12v17l-6-4.5-6 4.5Z" /></Icon>;
export const Bell = () => <Icon><path d="M6 17v-6a6 6 0 0 1 12 0v6l1.5 2h-15ZM10 21h4" /></Icon>;
export const Copy = () => <Icon><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></Icon>;
export const Warning = () => <Icon size={22}><path d="M12 3 2.5 20h19ZM12 10v4.5M12 17.5v.01" /></Icon>;
