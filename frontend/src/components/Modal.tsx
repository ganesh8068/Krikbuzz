import { useEffect, useRef, type ReactNode } from "react";
export function Modal({
  children,
  onClose,
  id,
  label,
}: {
  children: ReactNode;
  onClose: () => void;
  id: string;
  label: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog id={id} ref={ref} aria-label={label} onCancel={onClose}>
      {children}
    </dialog>
  );
}
