import { Composition, staticFile } from 'remotion';
import { Video } from './Video';
import type { Timeline } from './types';

export const Root: React.FC = () => (
  <Composition
    id="Tantal"
    component={Video}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={300}
    defaultProps={{ timeline: null as Timeline | null }}
    calculateMetadata={async ({ props }) => {
      const timeline: Timeline =
        props.timeline ?? (await fetch(staticFile('generated/timeline.json')).then((r) => r.json()));
      return {
        durationInFrames: timeline.durationInFrames,
        fps: timeline.fps,
        width: timeline.width,
        height: timeline.height,
        props: { timeline },
      };
    }}
  />
);
