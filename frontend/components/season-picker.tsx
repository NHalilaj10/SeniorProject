import { useAppState } from '@/lib/app-state';
import { seasonLabel } from '@/lib/format';
import { Chip, ChipRow } from './ui';

type Props = {
  value: number;
  onChange: (season: number) => void;
  /** Defaults to every season the app has data for. */
  seasons?: number[];
  extra?: { label: string; active: boolean; onPress: () => void };
};

export function SeasonPicker({ value, onChange, seasons, extra }: Props) {
  const app = useAppState();
  const list = seasons ?? app.seasons;
  return (
    <ChipRow>
      {extra ? <Chip label={extra.label} active={extra.active} onPress={extra.onPress} /> : null}
      {list.map((s) => (
        <Chip key={s} label={seasonLabel(s)} active={!extra?.active && s === value} onPress={() => onChange(s)} />
      ))}
    </ChipRow>
  );
}
