// The way back to the list, for every game in this folder. A game adds one line to its page:
//   <script src="../juegos.js" data-on="#title:not([hidden])" defer></script>
// data-on     its first screen, as a CSS selector: the button is there while that screen shows, never while playing
// data-class  the game's own button style, if it has one that fits better than this
// The button only exists when the game was opened from the list: a game installed on its own has nowhere to go back to.
(() => {
  const { src, dataset } = document.currentScript;
  try { if (!sessionStorage.getItem('claude-games')) return; } catch { return; }
  const button = document.createElement('button'), style = document.createElement('style');
  button.id = 'otros-juegos'; button.type = 'button'; button.className = dataset.class || 'otros-juegos'; button.textContent = '‹ Juegos';
  button.setAttribute('aria-label', 'Volver a la lista de juegos'); button.onclick = () => location.replace(new URL('./', src));
  style.textContent = `
    #otros-juegos { position: fixed; z-index: 25; display: none; left: max(16px, env(safe-area-inset-left)); top: max(14px, env(safe-area-inset-top)); }
    body:has(${dataset.on}) #otros-juegos { display: block; }
    .otros-juegos { min-height: 44px; padding: 8px 16px 9px 13px; border: 1px solid rgb(255 255 255 / .16); border-radius: 14px; background: rgb(21 25 54 / .88); color: #fff; font: 700 15px/1.2 ui-rounded, "SF Pro Rounded", system-ui, sans-serif; cursor: pointer; }
    .otros-juegos:focus-visible { outline: 3px solid #ffd23f; outline-offset: 2px; }`;
  document.head.append(style); document.body.append(button);
})();
