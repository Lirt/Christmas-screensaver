// <Stage> renderer (docs/spec/architecture.md).
export { Stage, DEFAULT_ORBIT, ORBIT_YAW_MAX, ORBIT_PITCH_MAX, ORBIT_ZOOM_MIN, ORBIT_ZOOM_MAX, type Orbit3d } from './Stage';
export { computeFit, smoothPath, type ViewTransform } from './geometry';
export { hasTilt, tiltCss, itemBounds } from './tilt';
