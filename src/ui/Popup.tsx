import { type ReactNode, useId, useLayoutEffect, useRef } from "react";

const MARGIN = 6;

interface Props {
  title: string;
  /** L'elemento a cui affiancarsi, senza coprirlo. Se manca, il riquadro sta al centro. */
  anchor?: Element;
  /** Se manca, si chiude solo con i comandi che contiene: un tocco di troppo non lo fa sparire. */
  onClose?: () => void;
  children: ReactNode;
}

/** Un riquadro sopra la pagina. Di solito si chiude con ✕, con Esc o toccando fuori. */
export function Popup({ title, anchor, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    if (!anchor) return;
    const from = anchor.getBoundingClientRect();
    const { width, height } = element.getBoundingClientRect();
    const right = from.right + MARGIN;
    const left = right + width + MARGIN <= innerWidth ? right : Math.max(MARGIN, from.left - MARGIN - width);
    const top = Math.max(MARGIN, Math.min(from.top, innerHeight - height - MARGIN));
    Object.assign(element.style, { margin: "0", left: `${left}px`, top: `${top}px` });
  }, [anchor]);

  return (
    <dialog ref={dialog} aria-labelledby={titleId} onCancel={onClose ?? ((event) => event.preventDefault())}
      onClick={(event) => event.target === dialog.current && onClose?.()}>
      <div className="popup">
        <header>
          <h2 id={titleId}>{title}</h2>
          {onClose && <button type="button" aria-label="Chiudi" onClick={onClose}>✕</button>}
        </header>
        {children}
      </div>
    </dialog>
  );
}
