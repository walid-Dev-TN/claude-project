# Évaluation des formations – Poste Tunisienne

Application en ligne **multi-utilisateurs** pour évaluer les sessions de formation avec des **émojis** (😡 🙁 😐 🙂 😍), en **français et en arabe**.

- **Formés** : scannent le QR code de la session (ou saisissent le code à 6 caractères), répondent à 13 questions simples réparties en 5 thèmes : contenu, formateur, moyens pédagogiques, conditions, satisfaction globale. Réponses anonymes, une seule par appareil et par session.
- **Administrateurs** (`/admin`) : créent les sessions (QR code + affiche A4 imprimable), suivent en temps réel les résultats (note, % satisfaits, participation, détail par question, commentaires), exportent en CSV (Excel), clôturent/rouvrent, gèrent les comptes (Administrateur / Consultation).

## Démarrage (serveur)
```bash
npm install
ADMIN_PASSWORD='MotDePasseFort' PUBLIC_URL='https://evaluation.votre-domaine.tn' npm start
```
Node ≥ 22.13 requis. Sans `ADMIN_PASSWORD`, un mot de passe aléatoire s'affiche dans la console au premier lancement (identifiant : `admin`).
Variables : `PORT`, `DATA_DIR` (dossier de la base SQLite — à sauvegarder), `PUBLIC_URL` (URL publique HTTPS écrite dans les QR codes), `SECRET`.
Docker : `docker build -t poste-eval . && docker run -p 3000:3000 -v eval-data:/data -e ADMIN_PASSWORD=... -e PUBLIC_URL=https://... poste-eval`

**Important** : hébergez derrière HTTPS (nécessaire pour la caméra et pour l'APK).

## Logo officiel
Déposez le logo de La Poste Tunisienne dans `public/logo.png` : il remplace automatiquement le pictogramme provisoire (application et tableau de bord).

## Générer l'APK
L'APK est une enveloppe Android (Capacitor) qui ouvre l'application en ligne ; toute mise à jour du serveur est donc immédiate sans réinstaller l'APK.
- **Option A – GitHub Actions** : poussez ce dossier dans un dépôt GitHub, onglet *Actions* → « Construire l'APK » → *Run workflow* avec l'URL du serveur → téléchargez l'APK.
- **Option B – en local** (JDK 17 + Android SDK) : `./android-wrapper/build-apk.sh https://evaluation.votre-domaine.tn` → `dist/Evaluation-Formation-Poste.apk`.

L'APK produit est un APK de test (debug) installable directement. Pour le Play Store ou une distribution officielle, signez-le (`assembleRelease` + keystore).
Les formés peuvent aussi simplement scanner le QR avec l'appareil photo : la page s'ouvre dans le navigateur et peut être « ajoutée à l'écran d'accueil » (PWA), sans APK.
