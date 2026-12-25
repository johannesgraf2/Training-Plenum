export async function request(apiBase, path, method = 'GET', body) {
  const response = await fetch(`${apiBase}${path}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || data.message || `Anfrage fehlgeschlagen (${response.status}).`), { status: response.status, data });
  return data;
}
