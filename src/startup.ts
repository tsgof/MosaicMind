import './styles.css';

// Keep this entry independent of application modules so an import failure stays visible.
void import('./main').catch((error: unknown) => {
  console.error('MosaicMind startup failed', error);
  const root = document.getElementById('root');
  if (!root) return;
  const panel = document.createElement('div');
  panel.className = 'boot-screen';
  panel.setAttribute('role', 'alert');
  const heading = document.createElement('h1');
  heading.textContent = 'MosaicMind 启动失败';
  const message = document.createElement('p');
  message.textContent = '请重试。若仍无法打开，请安装最新版本。';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = '重新加载';
  retry.addEventListener('click', () => window.location.reload());
  panel.append(heading, message, retry);
  root.replaceChildren(panel);
});
