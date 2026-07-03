export function createEchoSuppressor(windowMs = 500, now = () => Date.now()) {
  const appliedAt = new Map();

  return {
    markApplied(type) {
      appliedAt.set(type, now());
    },
    shouldSuppress(type) {
      const timestamp = appliedAt.get(type);
      if (timestamp === undefined) return false;
      const withinWindow = now() - timestamp < windowMs;
      appliedAt.delete(type);
      return withinWindow;
    },
  };
}
