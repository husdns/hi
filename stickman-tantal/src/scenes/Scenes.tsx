import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import type { SceneProps } from '../types';
import { Defs, Sky, Stars, Moon, PalmRow, Palm, Ground, Fog, Vignette, Motes, W, H } from '../draw/World';
import { Stickman, poses, mix, type Pose } from '../draw/Stickman';
import { Tantal, Eyes } from '../draw/Tantal';
import { BigPhone, BatteryBadge, Cafe, Footprints } from '../draw/Props';
import { ramp, lerp, clamp, n1, tremble } from '../draw/math';

const GROUND = 1180;
const WALK_SPEED = 7; // px per frame of background scroll at "mid" depth
const ink = '#f4f1ea';

/** Night grove with parallax layers. scroll = mid-layer offset in px. */
const Night: React.FC<{ scroll: number; ground?: number; dark?: number; children?: React.ReactNode; moon?: boolean }> = ({ scroll, ground = GROUND, dark = 0, children, moon = true }) => (
  <>
    <Sky kind="night" />
    <Stars />
    {moon && <Moon />}
    <PalmRow y={ground - 30} h={460} color="#16264f" gap={250} scroll={scroll * 0.35} seed="far" count={7} />
    <PalmRow y={ground + 10} h={760} color="#0b1531" gap={420} scroll={scroll * 0.7} seed="mid" count={5} />
    <Ground y={ground} color="#060b18" path="#101a33" />
    {children}
    {dark > 0 && <rect width={W} height={H} fill="#000" opacity={dark} />}
  </>
);

/** Camera wrapper: zoom around a focus point plus offset and shake. */
const Cam: React.FC<{ zoom?: number; fx?: number; fy?: number; dx?: number; dy?: number; shake?: number; children: React.ReactNode }> = ({ zoom = 1, fx = 540, fy = 960, dx = 0, dy = 0, shake = 0, children }) => {
  const f = useCurrentFrame();
  const sx = shake ? n1('cx', f / 1.6) * shake * 26 : 0;
  const sy = shake ? n1('cy', f / 1.6) * shake * 26 : 0;
  return <g transform={`translate(${540 + dx + sx},${960 + dy + sy}) scale(${zoom}) translate(${-fx},${-fy})`}>{children}</g>;
};

const Frame: React.FC<{ children: React.ReactNode; fog?: number; vignette?: number; motes?: boolean; filter?: string; html?: React.ReactNode }> = ({ children, fog = 0.6, vignette = 0.75, motes = true, filter, html }) => (
  <AbsoluteFill style={{ backgroundColor: '#000', filter }}>
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute' }}>
      <Defs />
      {children}
      {motes && <Motes />}
    </svg>
    {fog > 0 && <Fog amount={fog} />}
    <Vignette strength={vignette} />
    {html}
  </AbsoluteFill>
);

const walkWithPhone = (f: number, amp = 1): Pose => ({ ...poses.walk(f / 5.2, amp), armR: 62, foreR: 78 });
const standWithPhone = (f: number): Pose => ({ ...poses.stand(f), armR: 62, foreR: 78 });

// ───────────────────────── 01 — intro ─────────────────────────
export const S01: React.FC<SceneProps> = ({ p, dur }) => {
  const f = useCurrentFrame();
  const show = ramp(f, p(4), p(4) + 30);
  const flash = f >= p(5) && f < p(5) + 4 ? 0.5 : 0;
  const title = Math.min(ramp(f, 4, 40), 1 - ramp(f, p(2) - 10, p(2) + 15));
  return (
    <Frame
      fog={0.9}
      html={
        <AbsoluteFill style={{ alignItems: 'center', paddingTop: 250, direction: 'rtl', opacity: title }}>
          <div style={{ fontFamily: '"Reem Kufi"', fontWeight: 700, fontSize: 118, color: '#efe6d2', textShadow: '0 0 30px rgba(120,180,255,0.6), 0 8px 20px #000' }}>حمودي والطنطل</div>
          <div style={{ fontFamily: 'Cairo', fontWeight: 700, fontSize: 40, color: '#cfd8ee', marginTop: 10, textShadow: '0 3px 10px #000' }}>حكاية شعبية من البصرة</div>
        </AbsoluteFill>
      }
    >
      <Cam zoom={lerp(1, 1.12, f / dur)} fy={1000}>
        <Night scroll={f * 0.8}>
          <Palm x={820} y={GROUND + 5} h={520} color="#0b1531" seed="s01p" />
          <Tantal x={700} y={GROUND} height={lerp(700, 760, ramp(f, p(5), p(5) + 40))} opacity={show * 0.9} eyes={show} glitch={f >= p(5) && f < p(5) + 10 ? 1 : 0} />
          <Stickman x={260} y={GROUND} pose={standWithPhone(f)} facing={1} scale={0.85} outfit="red" phone={{ light: 0.55 }} opacity={0.9} />
        </Night>
      </Cam>
      <rect width={W} height={H} fill="#fff" opacity={flash} />
    </Frame>
  );
};

// ───────────────────────── 02 — the bet (café) ─────────────────────────
export const S02: React.FC<SceneProps> = ({ p, dur }) => {
  const f = useCurrentFrame();
  const y = 1240;
  const pointing = f >= p(2) && f < p(4);
  const laughing = f >= p(4) && f < p(5);
  const bragging = f >= p(5);
  const hPose = laughing ? poses.laugh(f) : bragging ? poses.thumbsChest(f) : mix(poses.handsOnHips(f), poses.stand(f), ramp(f, p(1), p(1) + 10) * 0.3);
  return (
    <Frame fog={0} vignette={0.6} motes={false}>
      <Cam zoom={lerp(1.05, 1.15, f / dur)} fy={1000}>
        <Sky kind="cafe" />
        <rect x={-800} y={y} width={W + 1600} height={H - y + 1600} fill="#1d120c" />
        <Cafe y={y} />
        <Stickman x={130} y={y - 70} pose={poses.sit(f, 0)} facing={1} scale={1.05} outfit="bw" face={laughing ? 'happy' : 'normal'} mouth={laughing ? 'grin' : 'smile'} />
        <Stickman
          x={330} y={y - 70}
          pose={pointing ? { ...poses.sit(f, 0), armR: 80, foreR: 88 + Math.sin(f / 4) * 6 } : poses.sitTalk(f * (laughing ? 2 : 0.4), 0)}
          facing={1} scale={1.05} outfit="bw" face={laughing ? 'happy' : pointing ? 'angry' : 'normal'} mouth={pointing ? 'smile' : laughing ? 'grin' : 'flat'}
        />
        <Stickman x={820} y={y} pose={hPose} facing={-1} scale={1.15} outfit="red" face={laughing ? 'happy' : 'normal'} mouth={laughing ? 'grin' : 'smile'} />
      </Cam>
    </Frame>
  );
};

// ───────────────────────── 03 — into the grove ─────────────────────────
export const S03: React.FC<SceneProps> = ({ p, dur }) => {
  const f = useCurrentFrame();
  const light = ramp(f, p(0), p(0) + 12);
  const badge = ramp(f, p(4), p(4) + 10);
  return (
    <Frame fog={0.8} vignette={0.85}>
      <Cam zoom={lerp(1.0, 1.08, f / dur)}>
        <Night scroll={f * WALK_SPEED}>
          <Stickman x={420} y={GROUND} pose={walkWithPhone(f)} facing={1} scale={1.3} outfit="red" phone={{ light }} face="normal" mouth="flat" />
        </Night>
      </Cam>
      <BatteryBadge x={540} y={330} percent={20} opacity={badge} />
    </Frame>
  );
};

// ───────────────────────── 04 — footsteps behind ─────────────────────────
export const S04: React.FC<SceneProps> = ({ p, dur }) => {
  const f = useCurrentFrame();
  const stop = p(2);
  const walking = f < stop;
  const turned = f >= p(3);
  const scroll = Math.min(f, stop) * WALK_SPEED;
  const nervous = f >= p(5);
  const pose = walking ? walkWithPhone(f) : nervous ? { ...poses.laugh(f), armR: 50, foreR: 70 } : standWithPhone(f);
  const beamSweep = turned ? ramp(f, p(3), p(3) + 8) : 0;
  return (
    <Frame fog={0.8} vignette={0.88}>
      <Cam zoom={lerp(1.0, 1.15, ramp(f, p(2), p(4)))} fx={turned ? 480 : 540} shake={nervous ? 0.08 : 0}>
        <Night scroll={scroll}>
          <Stickman
            x={540 + (nervous ? tremble(f, 4) : 0)} y={GROUND} pose={pose} facing={turned ? -1 : 1} scale={1.3} outfit="red"
            phone={{ light: 1 }} face={nervous ? 'worried' : turned ? 'wide' : 'normal'} mouth={nervous ? 'grin' : turned ? 'o' : 'flat'} sweat={nervous} look={beamSweep}
          />
        </Night>
      </Cam>
    </Frame>
  );
};

// ───────────────────────── 05 — the tall man between the palms ─────────────────────────
export const S05: React.FC<SceneProps> = ({ p, dur }) => {
  const f = useCurrentFrame();
  const stop = p(2);
  const scroll = Math.min(f, stop) * WALK_SPEED;
  const reveal = ramp(f, p(2), p(3) + 10);
  const grow = ramp(f, p(4), p(5) + 20);
  return (
    <Frame fog={0.85} vignette={0.85}>
      <Cam zoom={lerp(1, 1.35, reveal)} fx={lerp(540, 760, reveal)} fy={lerp(960, 900, reveal)}>
        <Night scroll={scroll}>
          <Palm x={690} y={GROUND - 40} h={430} color="#0d1938" seed="small" />
          <Tantal x={830} y={GROUND - 40} height={lerp(560, 640, grow)} opacity={0.95 * ramp(f, p(2) - 5, p(3))} eyes={ramp(f, p(3), p(3) + 20)} />
          <Stickman
            x={300} y={GROUND} pose={f < stop ? walkWithPhone(f) : { ...standWithPhone(f), armR: 70 + tremble(f, 3), foreR: 85 }}
            facing={1} scale={1.25} outfit="red" phone={{ light: 1 }} face={f < stop ? 'normal' : 'wide'} mouth={f < stop ? 'flat' : 'o'} look={1}
          />
        </Night>
      </Cam>
    </Frame>
  );
};

// ───────────────────────── 06 — it is in front of him ─────────────────────────
export const S06: React.FC<SceneProps> = ({ p, dur }) => {
  const f = useCurrentFrame();
  const hitF = p(2);
  const before = f < hitF;
  const scroll = Math.min(f, hitF) * WALK_SPEED;
  const flash = interpolate(f, [hitF, hitF + 2, hitF + 10], [0, 0.85, 0], clamp);
  const jump = ramp(f, hitF, hitF + 8);
  const tilt = ramp(f, p(3), p(5) + 20);
  return (
    <Frame fog={0.7} vignette={0.9}>
      <Cam zoom={before ? 1.05 : lerp(1.1, 1.0, tilt)} dy={before ? 0 : lerp(0, 380, tilt)} shake={f >= hitF && f < hitF + 25 ? 1 : 0.05}>
        <Night scroll={scroll}>
          {!before && <Tantal x={790} y={GROUND} height={1180} eyes={1} reach={0.15} facing={-1} />}
          <Stickman
            x={430 - jump * 90 + (before ? 0 : tremble(f, 5))} y={GROUND - Math.sin(jump * Math.PI) * 60}
            pose={before ? { ...walkWithPhone(f), armR: 50, foreR: 60 } : poses.scared(f)} facing={1} scale={1.3} outfit="red"
            phone={before ? { light: 1 } : { light: 0.8 }} face={before ? 'normal' : 'wide'} mouth={before ? 'smile' : 'o'} sweat={!before} look={1}
          />
        </Night>
      </Cam>
      <rect width={W} height={H} fill="#fff" opacity={flash} />
    </Frame>
  );
};

// ───────────────────────── 07 — grandma's warning (flashback) ─────────────────────────
export const S07: React.FC<SceneProps> = ({ p, pe, dur }) => {
  const f = useCurrentFrame();
  const bubble = ramp(f, p(3) - 5, p(3) + 12) * (1 - ramp(f, p(4) + 5, p(4) + 20));
  const stretch = 0.5 + 0.5 * Math.sin((f - p(3)) / 9);
  const wag = f >= p(5) && f < p(7);
  const nod = f >= p(7) ? Math.sin(f / 4) * 10 : 0;
  const flicker = 0.95 + n1('film', f / 1.5) * 0.05;
  return (
    <Frame fog={0} vignette={0.9} motes={false} filter={`sepia(0.75) brightness(${flicker})`}>
      <Cam zoom={lerp(1.05, 1.12, f / dur)} fy={1000}>
        <Sky kind="sepia" />
        <rect x={-800} y={1260} width={W + 1600} height={H} fill="#2b1a0d" />
        <rect x={140} y={1240} width={800} height={30} rx={12} fill="#7a2f22" />
        <circle cx={540} cy={1050} r={420} fill="url(#warm)" opacity={0.7} />
        <rect x={510} y={980} width={60} height={90} rx={10} fill="#c48a2c" />
        <circle cx={540} cy={1010} r={18} fill="#ffe7a8" />
        <Stickman x={760} y={1250} pose={wag ? poses.wag(f) : poses.granny(f)} facing={-1} scale={1.2} outfit="granny" cane face="normal" mouth={f >= p(2) && f < pe(7) ? (Math.floor(f / 5) % 2 ? 'o' : 'flat') : 'smile'} />
        <g transform={`rotate(${nod * 0.2} 320 1250)`}>
          <Stickman x={320} y={1250} pose={{ ...poses.floorSit(f), head: nod }} facing={1} scale={0.75} outfit="kid" face={bubble > 0.5 ? 'wide' : 'normal'} mouth={bubble > 0.5 ? 'o' : 'flat'} />
        </g>
        {bubble > 0 && (
          <g opacity={bubble}>
            <circle cx={360} cy={860} r={14} fill="#f3e2c2" />
            <circle cx={400} cy={790} r={22} fill="#f3e2c2" />
            <ellipse cx={540} cy={540} rx={300} ry={260} fill="#f3e2c2" />
            <g transform="translate(540,760)">
              <Tantal x={0} y={0} height={lerp(180, 420, stretch)} eyes={0.6} />
            </g>
          </g>
        )}
      </Cam>
    </Frame>
  );
};

// ───────────────────────── 08 — the voice from above ─────────────────────────
export const S08: React.FC<SceneProps> = ({ p, dur }) => {
  const f = useCurrentFrame();
  const up = ramp(f, p(1), p(2)) * (1 - ramp(f, p(4), p(4) + 25));
  const eyes = ramp(f, p(2) - 10, p(2) + 10);
  const mom = ramp(f, p(5), p(5) + 20) * (1 - ramp(f, p(5) + 50, p(5) + 80));
  const morph = ramp(f, p(5) + 45, p(5) + 80);
  return (
    <Frame fog={0.7} vignette={0.9}>
      <Cam zoom={1.05} dy={up * 900}>
        <Night scroll={0} moon={false}>
          <Palm x={600} y={GROUND + 10} h={1500} color="#08102a" seed="tall" sway={0.6} />
          <g transform={`translate(0,${-up * 0})`}>
            <Eyes x={610} y={GROUND - 1420} size={1.6} opacity={eyes} />
          </g>
          {mom > 0 && (
            <g opacity={mom * 0.7} filter="url(#blur2)">
              <path d="M860,1180 L860,880 Q860,800 900,790 Q940,800 940,880 L940,1180 Z" fill="none" stroke="#e8f0ff" strokeWidth={6} />
              <circle cx={900} cy={760} r={36} fill="none" stroke="#e8f0ff" strokeWidth={6} />
              <path d="M858,770 Q860,705 900,700 Q940,705 942,770 L952,860 L848,860 Z" fill="none" stroke="#e8f0ff" strokeWidth={5} />
            </g>
          )}
          {morph > 0 && <Tantal x={900} y={GROUND} height={760} opacity={morph * 0.9} eyes={morph} />}
          <Stickman x={330} y={GROUND} pose={poses.lookUp(f)} facing={1} scale={1.25} outfit="red" phone={{ light: 0.9 }} face="wide" mouth="o" sweat={f > p(3)} look={1} />
        </Night>
      </Cam>
    </Frame>
  );
};

// ───────────────────────── 09 — 1% battery ─────────────────────────
export const S09: React.FC<SceneProps> = ({ p, dur }) => {
  const f = useCurrentFrame();
  const pct = Math.round(interpolate(f, [p(0), p(2)], [6, 1], clamp));
  const off = f >= p(3, 0.8);
  const black = ramp(f, p(3, 0.8), p(3, 0.8) + 4);
  return (
    <Frame fog={0.3} vignette={0.95} motes={false}>
      <Night scroll={0} dark={0.55} moon={false} />
      <Cam zoom={lerp(1.0, 1.08, f / dur)}>
        <path d={`M1180,1900 L${700 + tremble(f, 6)},${1180 + tremble(f, 6, 'q')}`} stroke={ink} strokeWidth={22} strokeLinecap="round" />
        <BigPhone x={540} y={820} mode={off ? 'off' : 'battery'} percent={pct} shake={1} />
        <path d={`M${330 + tremble(f, 6)},${1060} q-40,-30 -10,-80 M${750 + tremble(f, 6)},${700} q40,30 10,80`} stroke={ink} strokeWidth={18} strokeLinecap="round" fill="none" />
      </Cam>
      <rect width={W} height={H} fill="#000" opacity={black} />
    </Frame>
  );
};

// ───────────────────────── 10 — darkness, "بسم الله" ─────────────────────────
export const S10: React.FC<SceneProps> = ({ p, dur }) => {
  const f = useCurrentFrame();
  const bend = ramp(f, p(1), p(2) + 30) * (1 - ramp(f, p(6), p(7) + 20));
  const aura = ramp(f, p(6) - 5, p(7) + 10);
  const gone = f >= p(8, 0.45);
  const flash = interpolate(f, [p(8, 0.4), p(8, 0.45), p(8, 0.9)], [0, 1, 0], clamp);
  const closed = f >= p(3);
  return (
    <Frame fog={0.25} vignette={0.95} motes={false}>
      <Sky kind="deep" />
      <Cam zoom={lerp(1.0, 1.1, f / dur)} shake={!gone && f > p(1) ? 0.06 : 0}>
        {!gone && aura > 0 && (
          <g>
            {[1, 0.7, 0.45].map((k, i) => (
              <circle key={i} cx={540} cy={1150} r={(200 + i * 140) * aura * (1 + Math.sin(f / 8 + i) * 0.03)} fill="url(#warm)" opacity={0.45 * k * aura} />
            ))}
          </g>
        )}
        {!gone && (
          <Tantal x={760} y={1300} height={1500} bend={bend} reach={0.45 * bend} facing={-1} eyes={ramp(f, 10, 40)} opacity={(1 - aura * 0.85) * ramp(f, 0, 20)} glitch={aura > 0.3 ? aura : 0} />
        )}
        <Stickman x={540} y={1300} pose={poses.crouch(f)} facing={1} scale={1.15} outfit="red" color="#9fb0c8" opacity={gone ? 0.5 : 0.85} face={closed ? 'closed' : 'wide'} mouth={f >= p(6) && f < p(8) ? (Math.floor(f / 6) % 2 ? 'o' : 'flat') : 'flat'} />
      </Cam>
      <rect width={W} height={H} fill="#fff" opacity={flash} />
    </Frame>
  );
};

// ───────────────────────── 11 — dawn, the footprints ─────────────────────────
export const S11: React.FC<SceneProps> = ({ p, dur }) => {
  const f = useCurrentFrame();
  const down = ramp(f, p(2), p(3));
  const prints = interpolate(f, [p(3), p(5)], [0, 1], clamp);
  const push = ramp(f, p(5), p(5) + 30);
  const friendsX = lerp(-120, 230, ramp(f, p(1), p(1) + 70, (t) => t));
  const friendsWalking = f >= p(1) && f < p(1) + 70;
  const dark = '#1a1420';
  const head = '#f6e7d2';
  return (
    <Frame fog={0.4} vignette={0.6} motes={false}>
      <Cam zoom={lerp(1, 1.18, down) + push * 0.25} dy={-down * 520} fx={lerp(540, 300, push)}>
        <Sky kind="dawn" />
        <circle cx={540} cy={1180} r={160} fill="#fff1c9" opacity={0.85} />
        <PalmRow y={1190} h={520} color="#3a2a48" gap={260} seed="dfar" count={7} />
        <PalmRow y={1210} h={820} color="#24182e" gap={430} seed="dmid" count={5} />
        <Ground y={1200} color="#4a3428" path="#5c4232" />
        <Footprints progress={prints} y={1560} />
        <Stickman x={720} y={1260} pose={poses.floorSit(f)} facing={-1} scale={1.1} outfit="red" color={dark} fill={head} face="worried" mouth="flat" />
        <Stickman x={friendsX} y={1250} pose={friendsWalking ? poses.walk(f / 5) : poses.stand(f)} facing={1} scale={1.05} outfit="bw" color={dark} fill={head} face={f > p(3) ? 'wide' : 'normal'} mouth={f > p(3) ? 'o' : 'flat'} />
        <Stickman x={friendsX - 150} y={1250} pose={friendsWalking ? poses.walk(f / 5 + 1) : poses.point(f)} facing={1} scale={1.0} outfit="plain" color={dark} fill={head} face={f > p(3) ? 'wide' : 'normal'} mouth="flat" />
      </Cam>
    </Frame>
  );
};

// ───────────────────────── 12 — the voice message ─────────────────────────
export const S12: React.FC<SceneProps> = ({ p, s, dur }) => {
  const f = useCurrentFrame();
  const y = 1240;
  const zoom = ramp(f, p(4), p(5));
  const phoneUp = ramp(f, p(5, 0.5), p(6));
  const msg = f >= p(6);
  const playEnd = p(7) + Math.round((s.phrases[7].end - s.phrases[7].start) * 30) + 20;
  const play = interpolate(f, [p(7), playEnd], [0, 1], clamp);
  const endHit = p(7, 1.25);
  const blackout = ramp(f, endHit, endHit + 2);
  const title = ramp(f, endHit + 20, endHit + 50);
  const talking = f >= p(2) && f < p(4);
  return (
    <Frame
      fog={0}
      vignette={0.75}
      motes={false}
      html={
        <AbsoluteFill style={{ background: `rgba(0,0,0,${blackout})`, alignItems: 'center', justifyContent: 'center', direction: 'rtl' }}>
          <div style={{ opacity: title, textAlign: 'center' }}>
            <div style={{ fontFamily: '"Reem Kufi"', fontWeight: 700, fontSize: 118, color: '#efe6d2', textShadow: '0 0 30px rgba(120,255,190,0.45), 0 8px 20px #000' }}>حمودي والطنطل</div>
            <div style={{ fontFamily: 'Cairo', fontWeight: 700, fontSize: 42, color: '#cfd8ee', marginTop: 16 }}>حكاية شعبية من البصرة</div>
          </div>
        </AbsoluteFill>
      }
    >
      <Cam zoom={lerp(1.05, 2.6, zoom)} fx={lerp(540, 600, zoom)} fy={lerp(1000, y - 135, zoom)}>
        <Sky kind="cafe" />
        <rect x={-800} y={y} width={W + 1600} height={H - y + 1600} fill="#1d120c" />
        <Cafe y={y} lamp={0.8} />
        <rect x={576} y={y - 134} width={48} height={14} rx={4} fill="#111" stroke="#444" strokeWidth={2} />
        {msg && <rect x={580} y={y - 133} width={40} height={10} rx={3} fill="#9effc4" opacity={0.9} />}
        <Stickman x={130} y={y - 70} pose={poses.sit(f, 0)} facing={1} scale={1.05} outfit="bw" face="worried" mouth="flat" />
        <Stickman x={330} y={y - 70} pose={talking ? poses.sitTalk(f, 0) : poses.sit(f, 0)} facing={1} scale={1.05} outfit="red" face={talking ? 'worried' : 'normal'} mouth={talking ? (Math.floor(f / 5) % 2 ? 'o' : 'flat') : 'flat'} />
        <Stickman x={850} y={y} pose={poses.stand(f)} facing={-1} scale={1.15} outfit="plain" face="wide" mouth="flat" />
      </Cam>
      {phoneUp > 0 && (
        <g opacity={phoneUp} transform={`translate(0,${(1 - phoneUp) * 200})`}>
          <rect width={W} height={H} fill="#000" opacity={0.6} />
          <BigPhone x={540} y={860} mode={msg ? 'message' : 'lock'} play={play} shake={play > 0 ? 0.6 : 0} />
          {play > 0 && <Eyes x={540} y={560} size={2.2} opacity={play * 0.5} />}
        </g>
      )}
    </Frame>
  );
};

export const SCENES: Record<string, React.FC<SceneProps>> = {
  '01': S01, '02': S02, '03': S03, '04': S04, '05': S05, '06': S06,
  '07': S07, '08': S08, '09': S09, '10': S10, '11': S11, '12': S12,
};
