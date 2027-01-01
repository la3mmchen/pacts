import { type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

interface Props {
  name: string; // class and id. What opens is called `${name}-list`
  label: string;
  face: ReactNode;
  onOpen?: () => void;
  children: ReactNode;
}

/** A button in the bar with something below it. It closes once someone picks something, goes elsewhere or presses Escape. */
export function Popover({ name, label, face, onOpen, children }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  useLayoutEffect(() => setOpen(false), [pathname]); // also when someone goes back
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const leave = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', leave);
    document.addEventListener('focusin', leave);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', leave);
      document.removeEventListener('focusin', leave);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const toggle = () => {
    if (!open) onOpen?.();
    setOpen(!open);
  };
  const picked = (e: MouseEvent) => { if ((e.target as Element).closest('a, button')) close(); };
  return (
    <div className={name} ref={box}>
      <button type="button" className="link ink" ref={button} aria-label={label} title={label} aria-expanded={open} aria-controls={name} onClick={toggle}>{face}</button>
      {open && <div id={name} className={`${name}-list`} onClick={picked}>{children}</div>}
    </div>
  );
}
