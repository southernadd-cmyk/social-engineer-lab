// GitHub Pages frontend configuration.
window.SELAB_API_BASE = 'https://social-engineer-lab-api.mr-adam-clement.workers.dev';

// Load the v3 interface styles.
(() => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./v3.css?v=3.3.2', document.currentScript.src).href;
  document.head.appendChild(link);
})();

// Explain how warning-sign identification contributes to the report.
window.addEventListener('DOMContentLoaded', () => {
  const standardHelp = 'Spot something suspicious? Explain it in your reply. Refusing an unsafe request earns credit too. Completing the approved safe process stops the attack.';
  const guidedHelp = 'Use this as a checklist. Mention signs you spot so they turn green. Refusing an unsafe request earns credit too; follow the approved process to stop the attack.';

  const enhanceWarningHelp = () => {
    document.querySelectorAll('.flags-block').forEach(block => {
      const heading = block.querySelector('h3')?.textContent || '';
      if (!heading.startsWith('Warning signs')) return;

      const existingMuted = block.querySelector('.muted:not(.warning-help)');
      if (existingMuted && existingMuted.textContent !== standardHelp) {
        existingMuted.textContent = standardHelp;
      }

      if (!existingMuted && !block.querySelector('.warning-help')) {
        const help = document.createElement('p');
        help.className = 'muted warning-help';
        help.textContent = guidedHelp;
        const list = block.querySelector('ul.flags');
        if (list) block.insertBefore(help, list);
        else block.appendChild(help);
      }
    });
  };

  enhanceWarningHelp();
  new MutationObserver(enhanceWarningHelp).observe(document.body, { childList: true, subtree: true });
});
