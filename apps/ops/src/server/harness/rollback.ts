import type { PlannedPointerUpdate, ReleasePointer } from "./release";

export function planRollback(current: ReleasePointer): PlannedPointerUpdate {
  const previous = current.previousRollout;
  const restore = previous != null && previous.runId === current.previousRunId &&
    current.previousCandidateId !== "baseline" && !!current.previousArtifactSha256;
  // Rollback is an audit action. A restored candidate must remain monitored.
  return {
    state: restore ? previous.state : "rolled_back",
    canaryPercent: restore ? previous.canaryPercent : 0,
    activeCandidateId: restore ? current.previousCandidateId : "baseline",
    activeRunId: restore ? current.previousRunId : null,
    activeArtifactSha256: restore ? current.previousArtifactSha256 : null,
    previousCandidateId: "baseline",
    previousRunId: null,
    previousArtifactSha256: null,
    previousRollout: null,
    thresholds: restore ? previous.thresholds : current.thresholds,
  };
}
