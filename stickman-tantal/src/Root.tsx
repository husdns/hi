import { Composition, staticFile } from 'remotion';
import { Main } from './Main';
import type { Timeline } from './types';

export const Root: React.FC = () => (
  <Composition
    id="Stickman"
    component={Main}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={300}
    defaultProps={{ tl: null as Timeline | null }}
    calculateMetadata={async ({ props }) => {
      const tl: Timeline = props.tl ?? (await fetch(staticFile('timeline.json')).then((r) => r.json()));
      return { durationInFrames: Math.round(tl.duration * 30), props: { tl } };
    }}
  />
);
