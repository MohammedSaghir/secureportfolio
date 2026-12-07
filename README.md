# SecurePortfolio

DApp de démonstration pour l’atelier Blockchain de l’ENIAD. Le candidat publie sur IPFS une archive chiffrée de ses justificatifs. Le contrat Solidity référence le CID et le Keccak-256 du fichier et enregistre les autorisations sur Ethereum Sepolia.

- [Contrat SecurePortfolio sur Sepolia](https://sepolia.etherscan.io/address/0xC23eB0DA47361D85a971873474835B3ECd2EcC3B)
- [Transaction de déploiement](https://sepolia.etherscan.io/tx/0x8f2cf435045df814be6bd02d86f8f4a67af4327d965885f409d152d9047db26f)
- [Archive chiffrée du dossier fictif](https://indigo-broad-lark-414.mypinata.cloud/ipfs/bafkreibi73fpxbydzcjusbvmotxpn2gagil56tkn3utunx2ivtwqdx3poe)

L’énoncé cible ZKsync Era Sepolia (300). Cette réalisation utilise Ethereum Sepolia (11155111) pour les transactions publiques.

## Reproduire la démonstration

Prérequis : Node.js 22.12+ ou 24, npm, MetaMask et un compte Ethereum Sepolia de test approvisionné pour les écritures.

```sh
npm ci
npm run compile
npm test
npm run demo:dossier
npm run dev
```

Dans **Candidat**, importer le dossier fictif `Candidate_Dossier`, chiffrer les 13 pièces PDF et sauvegarder séparément l’archive et la clé. Épingler l’archive chiffrée dans l’onglet public de Pinata, ou utiliser une [URL d’envoi signée](https://docs.pinata.cloud/files/uploading-files). Reporter le CID dans la DApp et publier la référence. Si la version 1 existe, utiliser **Publier une nouvelle version** après un nouveau chiffrement.

Pour le transfert de clé, le recruteur génère une clé publique RSA signée avec MetaMask. Il communique le JSON public au candidat. Le candidat vérifie l’adresse du recruteur, l’autorise et exporte une enveloppe contenant la clé AES chiffrée pour lui. Le recruteur garde ouvert l’onglet qui détient sa clé privée RSA de session, sélectionne l’enveloppe, puis vérifie et ouvre le ZIP. Une clé AES déjà transmise par un canal privé peut aussi être importée localement par fichier.

L’espace **Vérification** compare l’empreinte de l’archive téléchargée ou importée à celle de la version courante. L’appel en lecture ne consomme pas d’ETH. L’action facultative de journalisation émet l’événement `PortfolioVerified` dans une transaction.

### Scripts Node.js

```sh
node scripts/encrypt.js Candidate_Dossier demo
node scripts/hash-file.js demo/candidate-dossier.enc
node scripts/decrypt.js demo/candidate-dossier.enc demo/candidate-key.hex demo/candidate-dossier-decrypted.zip
```

Le fichier utilise le format `SPG1 | IV (12 octets) | ciphertext | tag (16 octets)`. La clé est générée par Web Crypto et sauvegardée hors du dépôt avec des permissions locales restrictives. Le JWT Pinata reste dans l’environnement du terminal si `scripts/create-upload-url.js` est utilisé.

### Rejouer sans Sepolia

1. Démarrer `npm run demo:rpc` et `npm run demo:ipfs` dans deux terminaux.
2. Exécuter `npm run demo:deploy`, puis `npm run dev` dans un troisième terminal.
3. Ajouter Ganache dans un portefeuille de test (RPC `http://127.0.0.1:8545`, réseau `1337`) et utiliser les comptes de développement annoncés par Ganache.
4. L’envoi conserve les blocs UnixFS en mémoire dans le processus local. L’arrêt du processus efface les blocs.

## Organisation

- `contracts/SecurePortfolio.sol` — création, versionnement, demandes d’accès, autorisation, révocation et vérification.
- `src/secureportfolio-abi.json` et `src/deployment.json` — ABI et déploiement public.
- `index.html`, `src/app.js`, `src/style.css` — interface Candidat, Recruteur et Vérification.
- `src/dossier.js`, `src/crypto.js`, `src/ipfs.js` — ZIP, cryptographie et transport des octets chiffrés.
- `scripts/workflow.test.js` — scénario d’intégration avec trois comptes, contrôle positif et négatif, déchiffrement et révocation.

## Limites de la démonstration

Un CID public permet à quiconque de récupérer le fichier chiffré. Le journal et l’état Ethereum sont publics, et l’identité déclarée par `from` dans un `eth_call` n’est pas une preuve cryptographique. La confidentialité dépend de la clé AES. Une révocation empêche les lectures normales de l’interface contractuelle, mais une copie du fichier et de sa clé déjà conservée reste utilisable. Une nouvelle version nécessite une nouvelle clé, distribuée aux seuls destinataires encore autorisés. Le hash garantit l’intégrité des octets ancrés. L’attestation de l’émetteur du diplôme demanderait un mécanisme distinct.
