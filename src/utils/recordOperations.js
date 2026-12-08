export function removeRecordById(records, id) {
  if (!Array.isArray(records)) {
    throw new TypeError('Records must be an array.');
  }

  if (id == null || String(id).trim() === '') {
    throw new Error('A record ID is required for deletion.');
  }

  const targetId = String(id);
  let removed = false;

  return records.filter(record => {
    if (!removed && record?.id != null && String(record.id) === targetId) {
      removed = true;
      return false;
    }
    return true;
  });
}
