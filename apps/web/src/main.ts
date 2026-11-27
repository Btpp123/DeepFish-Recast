import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/components.css';

import { createAppShell } from './ui/shell.js';

const root = document.getElementById('app');
if (!root) {
  throw new Error('找不到 #app 挂载点');
}

createAppShell(root);
