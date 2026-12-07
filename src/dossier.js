import JSZip from 'jszip';

export const maxDossierBytes = 48 * 1024 * 1024;
export const categories = {
  '01_Personal_Documents': 'Documents personnels',
  '02_Academic_Documents': 'Pièces académiques',
  '03_Internships': 'Stages',
  '04_Motivation': 'Lettres',
  '05_Projects': 'Projets',
};

export async function makeArchive(portfolio, docs) {
  if (!portfolio?.candidate?.name?.trim() || !portfolio.candidate.email?.trim()) {
    throw new Error('Renseignez au minimum le nom et l’adresse électronique du candidat.');
  }
  if (!docs.length) throw new Error('Ajoutez au moins un document PDF.');
  if (docs.reduce((bytes, doc) => bytes + doc.data.length, 0) > maxDossierBytes) {
    throw new Error('Le dossier dépasse 48 Mio.');
  }

  const zip = new JSZip();
  const paths = new Set();
  for (const { category, name, data } of docs) {
    if (!Object.hasOwn(categories, category) || !/^[^/\\\x00-\x1F]+\.pdf$/i.test(name)
        || new TextDecoder().decode(data.subarray(0, 5)) !== '%PDF-') {
      throw new Error(`Document PDF invalide : ${name}`);
    }
    const path = `${category}/${name}`;
    if (paths.has(path)) throw new Error(`Document déjà présent : ${path}`);
    paths.add(path);
    zip.file(path, data);
  }
  zip.file('candidate-portfolio.json', JSON.stringify({
    ...portfolio,
    documents: Array.from(paths),
  }, null, 2));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
