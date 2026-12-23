/** "{2}{R/G}" come simboli colorati. */
export function ManaCost({ cost }: { cost: string }) {
  return (
    <span className="mana">
      {cost.match(/[^{}]+/g)?.map((symbol, i) => (
        <i key={i} data-color={/[WUBRGC]/.exec(symbol)?.[0]}>{symbol}</i>
      ))}
    </span>
  );
}
