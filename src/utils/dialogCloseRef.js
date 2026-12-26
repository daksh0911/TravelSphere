// React 19 callback ref for the close button of a conditionally mounted dialog.
export default function dialogCloseRef(button) {
  const dialog = button.closest('[role="dialog"]');
  const trigger = document.activeElement;
  button.focus({ preventScroll: true });

  function onKeyDown(event) {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      button.click();
    }
  }

  dialog.addEventListener('keydown', onKeyDown);
  return () => {
    dialog.removeEventListener('keydown', onKeyDown);
    if (dialog.contains(document.activeElement)) {
      trigger?.focus({ preventScroll: true });
    }
  };
}
