import './style.css';
import { StarsilkApp } from './app';

const mount = document.getElementById('app');
if (!mount) {
  throw new Error('Mount node #app not found');
}

const app = new StarsilkApp(mount);

if (import.meta.hot) {
  import.meta.hot.dispose(() => app.dispose());
}
