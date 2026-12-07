import { mkdir, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { finished } from 'node:stream/promises';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';

const folder = process.argv[2] ?? 'Candidate_Dossier';
const portfolio = {
  candidate: { name: 'Nour El Amrani', email: 'nour.elamrani@example.com', phone: '+212 600 000 000', city: 'Berkane', headline: 'Élève ingénieure en réseaux et sécurité' },
  education: [{ programme: 'Ingénierie réseaux et sécurité informatique', institution: 'Établissement de démonstration', level: 'S9', period: '2024–2027' }],
  experience: [{ role: 'Stagiaire en sécurité des systèmes', organisation: 'Organisation de démonstration', period: 'Été 2026', summary: 'Inventaire des services et suivi des correctifs.' }],
  skills: ['Linux', 'Réseaux', 'Solidity', 'Analyse de journaux'],
  projects: ['Supervision IoT', 'Laboratoire cloud', 'SecurePortfolio'],
  fictional: true,
};
const documents = {
  '01_Personal_Documents': {
    CV: ['Élève ingénieure en réseaux et sécurité à Berkane.', 'Compétences : Linux, réseaux, Solidity et analyse de journaux.'],
    Identity_Document: ['Nom de démonstration : Nour El Amrani.', 'Référence fictive : DEMO-SP-001.'],
  },
  '02_Academic_Documents': {
    Baccalaureate: ['Exemple de diplôme en sciences expérimentales.', 'Promotion de démonstration : 2023.'],
    Enrollment_Certificate: ['Inscription fictive en ingénierie réseaux et sécurité informatique.', 'Semestre de démonstration : S9.'],
    Transcript_S5: ['Semestre S5 : réseaux 15/20, systèmes 16/20.'],
    Transcript_S6: ['Semestre S6 : cryptographie 16/20, administration 15/20.'],
    Transcript_S7: ['Semestre S7 : sécurité applicative 17/20, cloud 16/20.'],
  },
  '03_Internships': {
    Internship_Certificate: ['Stage fictif en sécurité des systèmes, été 2026.', 'Activités : inventaire des services et suivi des correctifs.'],
  },
  '04_Motivation': {
    Cover_Letter: ['Je souhaite mettre mes compétences en sécurité des systèmes au service de votre équipe.'],
    Motivation_Letter: ['Ce dossier illustre mon intérêt pour la sécurité applicative et les architectures distribuées.'],
  },
  '05_Projects': {
    IoT_Project: ['Supervision fictive de capteurs IoT et suivi des alertes de disponibilité.'],
    Cloud_Project: ['Laboratoire fictif de segmentation réseau et d’infrastructure déclarative.'],
    Blockchain_Project: ['Démonstration d’un dossier chiffré, indexé sur IPFS et référencé par un smart contract.'],
  },
};

await mkdir(folder, { recursive: true });
await writeFile(join(folder, 'candidate-portfolio.json'), JSON.stringify(portfolio, null, 2) + '\n');
for (const [category, entries] of Object.entries(documents)) {
  await mkdir(join(folder, category), { recursive: true });
  for (const [name, lines] of Object.entries(entries)) {
    const pdf = new PDFDocument({ size: 'A4', margin: 54, info: { Title: name, Author: 'SecurePortfolio — Démonstration' } });
    const output = createWriteStream(join(folder, category, name + '.pdf'));
    pdf.pipe(output);
    pdf.fillColor('#234E50').font('Helvetica-Bold').fontSize(12).text('SECUREPORTFOLIO', { characterSpacing: 1 });
    pdf.moveDown().fontSize(24).text(name.replaceAll('_', ' '));
    pdf.moveDown().font('Helvetica').fontSize(13).fillColor('#283444');
    pdf.text('Nour El Amrani — dossier fictif');
    for (const line of lines) pdf.moveDown().text(line);
    pdf.moveDown(3).fillColor('#8A3C22').text('SPÉCIMEN PÉDAGOGIQUE — AUCUNE VALEUR ADMINISTRATIVE');
    pdf.end();
    await finished(output);
  }
}
console.log(`${folder} : candidate-portfolio.json et 13 PDF fictifs.`);
