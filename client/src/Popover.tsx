import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';

interface Props {
  name: string; // class and id. What opens is called `${name}-list`
  className?: string;
  label?: string; // if the button shows no words
  face: ReactNode;
  onOpen?: () => void;
  children: ReactNode;
}

/** A button in the bar with something below it. It closes once someone picks something, goes elsewhere or presses Escape. */
export function Popover({ name, className = '', label, face, onOpen, children }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const leave = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', leave);
    document.addEventListener('focusin', leave);
    return () => {
      document.removeEventListener('pointerdown', leave);
      document.removeEventListener('focusin', leave);
    };
  }, [open]);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const toggle = () => {
    if (!open) onOpen?.();
    setOpen(!open);
  };
  const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && open) close(); };
  const picked = (e: MouseEvent) => { if ((e.target as Element).closest('a, button')) close(); };
  return (
    <div className={`${name} ${className}`.trim()} ref={box} onKeyDown={escape}>
      <button type="button" className="link ink" ref={button} aria-label={label} title={label} aria-expanded={open} aria-controls={name} onClick={toggle}>{face}</button>
      {open && <div id={name} className={`${name}-list`} onClick={picked}>{children}</div>}
    </div>
  );
}
