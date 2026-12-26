/**
 * Poses for the parts of a video that are not racing: the optional introduction
 * and the podium. Pure functions of time, used by both presentation timelines.
 */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { INTRO } from '@shared/ceremony.ts';
import { podiumCamera, podiumPose, stagePoint, type PodiumSite } from './Podium.ts';

export type Stage = 'intro' | 'race' | 'podium';
interface Posed { position: Vector3; quaternion: Quaternion }
interface Shown { fov: number; camera: Posed; marbles: Posed[] }

const UP = new Vector3(0, 1, 0);
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
const smooth = (t: number): number => { const u = clamp01(t); return u * u * (3 - 2 * u); };
/** Shoots a little past its mark and settles. */
const settle = (t: number): number => { const u = clamp01(t) - 1; return 1 + 2.4 * u * u * u + 1.4 * u * u; };

export interface IntroLayout {
  /** Where each marble waits, in the camera's own space. */
  seats: Vector3[];
  /** Centre of the title, same space. */
  title: Vector3;
  /** Width available for the title and for each name. */
  titleWidth: number; nameWidth: number; nameDrop: number;
}
/** Wide screens get rows of four, tall ones rows of two. Everything fits whatever the shape. */
export function introLayout(count: number, aspect: number, fov: number): IntroLayout {
  const half = Math.tan(fov * Math.PI / 360), tall = aspect < 1, columns = tall ? 2 : 4, rows = Math.ceil(count / columns);
  const across = tall ? 1.42 : 1.5, down = tall ? 1.13 : 1.24;
  // Far enough for the whole block and its title, in both directions.
  const wide = columns * across + (tall ? .2 : 1.4), high = rows * down + (tall ? 1.55 : 1.2), depth = Math.max(wide / 2 / (half * aspect), high / 2 / half);
  const top = high / 2 - (tall ? 1.72 : 1.42);
  const seats = Array.from({ length: count }, (_, i) => { const row = Math.floor(i / columns), left = row === rows - 1 ? count - row * columns : columns; return new Vector3((i % columns - (left - 1) / 2) * across, top - row * down, -depth); });
  return { seats, title: new Vector3(0, high / 2 - (tall ? .66 : .42), -depth), titleWidth: Math.min(columns * across * .96 + .12, 4.6), nameWidth: across * .9, nameDrop: .5 };
}

/** `out` arrives posed on the grid, at the first instant of the countdown, and leaves posed for the introduction. */
export function poseIntro(age: number, aspect: number, out: Shown): void {
  const { camera, marbles } = out, { seats } = introLayout(marbles.length, aspect, out.fov), away = 1 - smooth(age / INTRO.seconds);
  const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  camera.position.addScaledVector(right, .7 * away).addScaledVector(up, .45 * away);
  const seat = new Vector3(), turn = new Quaternion(), flight = INTRO.seconds - INTRO.leave - INTRO.leaveEach * marbles.length;
  marbles.forEach((marble, i) => {
    const arrived = age - INTRO.arrive - i * INTRO.arriveEach, hop = (age - INTRO.hop - i * INTRO.hopEach) / .5, leaving = smooth((age - INTRO.leave - i * INTRO.leaveEach) / flight);
    seat.copy(seats[i]); seat.y -= (1 - settle(arrived / INTRO.arriveTime)) * 5; if (hop > 0 && hop < 1) seat.y += Math.sin(hop * Math.PI) * .17;
    seat.applyQuaternion(camera.quaternion).add(camera.position);
    // Spins in, then shows its emblem, with one full turn when it hops.
    const spin = (1 - clamp01(arrived / .9)) ** 2 * -9 + smooth(hop / 1.7) * Math.PI * 2 + Math.sin(age * 1.6 + i) * .28;
    turn.setFromAxisAngle(UP, spin).premultiply(camera.quaternion);
    marble.position.lerpVectors(seat, marble.position, leaving).addScaledVector(up, Math.sin(leaving * Math.PI) * 1.1);
    marble.quaternion.copy(turn.slerp(marble.quaternion, leaving));
  });
}

const lens = new PerspectiveCamera(), yaw = new Quaternion();
/** `places[row]` is the finishing place, from 1, of the marble in that row. */
export function posePodium(age: number, aspect: number, site: PodiumSite, places: readonly number[], out: Shown): void {
  yaw.setFromAxisAngle(UP, site.turn);
  out.marbles.forEach((marble, row) => { podiumPose(places[row], out.marbles.length, age, marble.position, marble.quaternion); stagePoint(site, marble.position); marble.quaternion.premultiply(yaw); });
  podiumCamera(age, aspect, lens); out.fov = lens.fov;
  out.camera.position.copy(stagePoint(site, lens.position)); out.camera.quaternion.copy(lens.quaternion).premultiply(yaw);
}
