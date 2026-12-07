const token = process.env.PINATA_JWT;
if (!token) throw new Error('Définissez PINATA_JWT dans l’environnement du terminal.');
const response = await fetch('https://uploads.pinata.cloud/v3/files/sign', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ date: Math.floor(Date.now() / 1000), expires: 300, max_file_size: 50 * 1024 * 1024 }),
});
if (!response.ok) throw new Error(`Création de l’URL refusée par Pinata (HTTP ${response.status}).`);
console.log((await response.json()).data);
