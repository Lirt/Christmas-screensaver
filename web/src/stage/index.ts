// <Stage> renderer (TECH-PLAN §4, step 4).
export { Stage, useStageFit, type StageProps, type StageMode } from './Stage';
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
