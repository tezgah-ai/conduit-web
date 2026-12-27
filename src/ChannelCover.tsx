import { ART_COLUMNS, ART_ROWS, channelArt, TILE } from './channelArt';

// Süs amaçlı kanal deseni; renkleri `--cb`, `--cp` ve `--ch` değişkenlerinden alır.
export function ChannelCover({ seed }: { seed: string }) {
  const { all, longest } = channelArt(seed);

  return (
    <div className="cover" aria-hidden="true">
      <svg
        viewBox={`0 0 ${ART_COLUMNS * TILE} ${ART_ROWS * TILE}`}
        preserveAspectRatio="xMidYMid slice"
      >
        <path className="channel" d={all} />
        <path className="channel-gap" d={all} />
        <path className="channel-highlight" d={longest} />
      </svg>
    </div>
  );
}
