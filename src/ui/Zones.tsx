import { type Player, ZONES } from "../domain/board.ts";
import { ZONE_NAMES } from "./labels.ts";

export function Zones({ player }: { player: Player }) {
  return (
    <div className="zones">
      {ZONES.map((zone) => (
        <section key={zone} className={zone} aria-label={ZONE_NAMES[zone]}>
          <h2>{ZONE_NAMES[zone]} <span>{player.zones[zone].length}</span></h2>
          <ul>
            {player.zones[zone].map((card, i) => (
              <li key={i}>{card.name}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
