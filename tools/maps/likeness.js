// The view of Split Crown from the place its picture was painted from, as the game draws it,
// with every tree left out. For likeness.py:
//   npm run build && MAP=kingdom node tools/check.mjs views .cache/likeness 1672x1302 tools/maps/likeness.js 3
(() => {
  const { walker, stage, valley, game } = __magus, { portrait: Q } = valley.V.layout; globalThis.__views = {};
  __views.bare = async () => {
    const [x, y, z] = Q.eye, a = Q.yaw * Math.PI / 180, yaw = -a; await walker.travel(x - 6 * Math.cos(a) + 9 * Math.sin(a), z - 6 * Math.sin(a) - 9 * Math.cos(a), yaw, 0); document.getElementById('hands').hidden = true;
    valley.trees.show = () => {}; stage.scene.traverse((o) => { if (/winter|leaves|wood|trees|shade|mist|falling snow|stones|cliff/.test(o.name)) { o.visible = false; Object.defineProperty(o, 'visible', { get: () => false, set() {} }); } });
    const c = stage.camera, p = valley.here(x, z); c.fov = 2 * Math.atan(651 / Q.f) * 180 / Math.PI; c.updateProjectionMatrix(); c.position.set(p.x, y, p.z); c.rotation.set(0, yaw, 0, 'YXZ'); c.updateMatrixWorld(true); valley.update(0, true); game.send(); return { eye: [x, y, z] };
  };
})()
