import { Group } from 'three/webgpu';

// Stone cells, cliffs and building meshes have fixed local matrices between
// origin shifts. Their geometry and instance data still update independently.
// The scene forces a recursive matrix update on each render, even when only
// the camera moved. Visit these children only when a transform can change.
export class FixedGroup extends Group {
  constructor() {
    super();
    this.matrixAutoUpdate = false;
    this.placed = false;
    this.addEventListener('childadded', () => { this.placed = false; });
  }

  updateMatrixWorld() {
    // This group is an identity transform directly under the scene.
    if (this.placed && this.parent && this.matrixWorld.equals(this.parent.matrixWorld)) return;
    super.updateMatrixWorld(true);
    this.placed = true;
  }
}
