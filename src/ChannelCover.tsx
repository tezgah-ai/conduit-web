import { channelPaths } from './kanal';

// Süs amaçlı kanal deseni; renkleri `--cb`, `--cp` ve `--ch` değişkenlerinden alır.
export function ChannelCover({ seed }: { seed: string }) {
  const { all, longest } = channelPaths(seed);

  return (
    <div className="cover" aria-hidden="true">
      <svg viewBox="0 0 400 280" preserveAspectRatio="xMidYMid slice">
        <path className="channel" d={all} />
        <path className="channel-gap" d={all} />
        <path className="channel-highlight" d={longest} />
      </svg>
    </div>
  );
}
