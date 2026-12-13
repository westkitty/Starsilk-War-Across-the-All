import { CineExperience } from './CineExperience';

const mount = document.getElementById('app');
if (!mount) {
  throw new Error('Mount node #app not found');
}

const experience = new CineExperience(mount);

if (import.meta.hot) {
  import.meta.hot.dispose(() => experience.dispose());
}
