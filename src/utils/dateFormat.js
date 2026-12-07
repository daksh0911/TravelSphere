export function formatDate(dateInput) {
  if (dateInput == null || dateInput === '') return '';

  const value = String(dateInput).trim();
  if (!value) return '';

  if (value.includes(' to ')) {
    return value.split(' to ').map(part => formatDate(part)).join(' to ');
  }

  const alreadyFormatted = value.match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (alreadyFormatted) return value;

  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);
  if (Number.isNaN(d.getTime())) return value;

  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}
