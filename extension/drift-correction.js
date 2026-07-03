export function computeDriftCorrection(localTime, remoteTime, thresholdSeconds = 2) {
  if (!Number.isFinite(localTime) || !Number.isFinite(remoteTime)) {
    throw new TypeError('localTime and remoteTime must be numbers');
  }
  const drift = Math.abs(localTime - remoteTime);
  if (drift <= thresholdSeconds) {
    return null;
  }
  return remoteTime;
}
