// owns: standalone brush lab composition and boot wiring only
// edit for: shared session and startup order
const lab$ = id => document.getElementById(id);
const labSession = {data: brushLabModel.create(), brush: 0, elapsed: 0, paused: matchMedia('(prefers-reduced-motion: reduce)').matches};

labStage.init();
labEditor.init();
