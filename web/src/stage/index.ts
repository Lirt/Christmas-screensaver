// <Stage> renderer (docs/spec/architecture.md).
export {
  Stage,
  useStageFit,
  DEFAULT_ORBIT,
  ORBIT_YAW_MAX,
  ORBIT_PITCH_MAX,
  ORBIT_ZOOM_MIN,
  ORBIT_ZOOM_MAX,
  type StageProps,
  type StageMode,
  type Orbit3d,
} from './Stage';
export { ItemView, defaultSvgSrc, type ItemViewProps } from './ItemView';
export { CodeCanvas, type CodeCanvasProps } from './CodeCanvas';
export {
  computeFit,
  clientToStage,
  stageToClient,
  clientToStageEl,
  smoothPath,
  samplePolyline,
  type ViewTransform,
  type StageFit,
} from './geometry';
export { hasTilt, tiltCss, tiltPerspective, itemTransform, itemQuad, itemBounds } from './tilt';
