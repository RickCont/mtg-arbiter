import { type PointerEvent as ReactPointerEvent, type SyntheticEvent, useEffect, useMemo, useRef, useState } from "react";
import { type Zone, ZONES } from "../domain/board.ts";

/** Quanto tenere premuta una carta per prenderla. Sotto il mezzo secondo con cui Android apre il menu del tocco lungo. */
const HOLD_MS = 400;
/** Di quanto può muoversi il dito mentre la tiene premuta: oltre, sta scorrendo la lista. */
const SLOP = 8;
/** Quanto restare, con la carta, sopra la scheda di un giocatore per passare alle sue zone. */
const SWITCH_MS = 500;

/** Una carta già in una zona, o una carta in attesa. */
export type DragSource = { kind: "board"; id: number } | { kind: "pool"; index: number };

export interface Dragging {
  source: DragSource;
  name: string;
  x: number;
  y: number;
  /** La zona sotto il dito, che riceverà la carta. */
  over: Zone | null;
}

interface Handlers {
  onDrop: (source: DragSource, zone: Zone) => void;
  /** Il dito è rimasto sopra la scheda di un giocatore. */
  onSeat: (seat: number) => void;
}

/** Le zone e le schede dei giocatori si riconoscono dagli attributi data-zone e data-seat. */
function under(x: number, y: number): { zone: Zone | null; seat: number | null } {
  const element = document.elementFromPoint(x, y);
  const zone = element?.closest<HTMLElement>("[data-zone]")?.dataset.zone;
  const seat = element?.closest<HTMLElement>("[data-seat]")?.dataset.seat;
  return { zone: ZONES.find((z) => z === zone) ?? null, seat: seat === undefined ? null : Number(seat) };
}

/**
 * Trascinare una carta tenendola premuta, fino alla zona dove spostarla. Il tocco breve resta quello di sempre, e
 * lo scorrimento delle liste pure: si prende la carta solo se il dito resta fermo. Le stesse cose si fanno anche a
 * tocchi, con Sposta e con le carte in attesa.
 */
export function useCardDrag(handlers: Handlers) {
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const press = useRef<{ pointerId: number; x: number; y: number; timer: number; element: HTMLElement } | null>(null);
  const active = useRef<Dragging | null>(null);
  /** Mentre si trascina, il dito non fa scorrere la pagina né le liste. */
  const blockScroll = useMemo(() => (event: TouchEvent) => {
    if (active.current) event.preventDefault();
  }, []);
  /** Dopo un trascinamento il click che il browser manda alla carta non deve aprirla. */
  const dragged = useRef(false);
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    let hover: { seat: number; timer: number } | null = null;
    const stopHover = () => {
      if (hover) clearTimeout(hover.timer);
      hover = null;
    };
    const end = () => {
      if (press.current) {
        clearTimeout(press.current.timer);
        press.current.element.removeEventListener("touchmove", blockScroll);
      }
      press.current = null;
      active.current = null;
      stopHover();
      setDragging(null);
    };
    const move = (event: PointerEvent) => {
      const held = press.current;
      if (!held || event.pointerId !== held.pointerId) return;
      if (!active.current) {
        if (Math.hypot(event.clientX - held.x, event.clientY - held.y) > SLOP) end();
        return;
      }
      const { zone, seat } = under(event.clientX, event.clientY);
      if (seat === null) stopHover();
      else if (hover?.seat !== seat) {
        stopHover();
        hover = { seat, timer: window.setTimeout(() => latest.current.onSeat(seat), SWITCH_MS) };
      }
      active.current = { ...active.current, x: event.clientX, y: event.clientY, over: zone };
      setDragging(active.current);
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== press.current?.pointerId) return;
      const drag = active.current;
      if (drag) {
        dragged.current = true;
        if (drag.over) latest.current.onDrop(drag.source, drag.over);
      }
      end();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    // Sul documento, perché il browser sappia già dal primo tocco che può dover rinunciare allo scorrimento.
    document.addEventListener("touchmove", blockScroll, { passive: false });
    return () => {
      end();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      document.removeEventListener("touchmove", blockScroll);
    };
  }, [blockScroll]);

  /** Le proprietà da dare al pulsante di una carta perché si possa trascinare. */
  function draggable(source: DragSource, name: string) {
    return {
      onPointerDown(event: ReactPointerEvent) {
        if (event.button !== 0) return;
        dragged.current = false;
        const { clientX: x, clientY: y, pointerId } = event;
        // Anche sulla carta: il browser le manda i movimenti del dito anche dopo che è sparita, passando a un altro
        // giocatore, e da lì non arrivano più al documento.
        const element = event.currentTarget as HTMLElement;
        element.addEventListener("touchmove", blockScroll, { passive: false });
        const timer = window.setTimeout(() => {
          active.current = { source, name, x, y, over: under(x, y).zone };
          setDragging(active.current);
          navigator.vibrate?.(15);
        }, HOLD_MS);
        press.current = { pointerId, x, y, timer, element };
      },
      onClickCapture(event: SyntheticEvent) {
        if (!dragged.current) return;
        dragged.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
      // Il tocco lungo non apre il menu del browser.
      onContextMenu: (event: SyntheticEvent) => event.preventDefault(),
    };
  }

  return { dragging, draggable };
}
