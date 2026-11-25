# Groopoo

Application de gestion des étudiants, groupes, coachs, jurys, absences et notes.

## Présentation

Groopoo aide les écoles à organiser leurs travaux de groupe, de la constitution des équipes jusqu'au choix des finalistes. Les responsables d'école préparent les listes. Les coachs suivent leurs groupes au quotidien. L'administrateur garde la vue d'ensemble.

Une **liste** regroupe les étudiants d'un projet ou d'un événement, pour une année et une école. Elle passe par les étapes suivantes.

1. **Constitution des groupes.** Groopoo génère automatiquement des groupes équilibrés selon des critères comme la classe, la filière, le niveau ou le sexe. On peut aussi importer depuis Excel des groupes déjà formés, avec leur coach, leur salle et les absences déjà connues. Une liste existante peut servir de modèle pour en créer une nouvelle.
2. **Coachs et salles.** Les coachs reçoivent des salles, au choix ou au hasard, parmi celles disponibles pour la liste. Les groupes sont répartis entre les coachs selon une norme de groupes par coach ou par salle. Un deuxième coach peut partager une salle. Un groupe peut changer de coach, et un coach peut en remplacer un autre.
3. **Suivi au quotidien.** On crée des journées de travail. Chaque coach fait l'appel de ses groupes, et Groopoo enregistre l'heure de chaque pointage. On peut aussi transférer un étudiant d'un groupe à un autre ou attribuer des thématiques aux groupes.
4. **Évaluation.** Les coachs et les jurys saisissent les notes des groupes. Groopoo calcule la note individuelle et la note finale de chaque étudiant en tenant compte de ses absences.
5. **Finalistes.** Les groupes à retenir pour la finale sont désignés selon un classement : les meilleurs au global, par coach, par thématique ou par jury. On peut aussi les choisir à la main. Un jury final évalue ensuite les finalistes.
6. **Exports.** Groopoo produit des fichiers Excel : groupes, feuilles d'émargement, résultats, répartition par classe, par salle ou par jury, finalistes. Il produit aussi des PDF.

**Base de données.** Elle contient les années, les organisations, les étages, les salles, les coachs et les thématiques. Chaque section peut être remplie par import Excel à partir d'un modèle téléchargeable.

**Comptes et sécurité.** Chaque compte a un rôle :

- administrateur ;
- responsable d'école ;
- coach ;
- visiteur.

L'administrateur règle les fonctionnalités accessibles à chaque rôle et peut accorder des exceptions à un utilisateur. Chaque compte ne voit que les données de ses écoles. La page **Monitoring** est réservée au super administrateur et retrace les actions effectuées dans l'application.

L'interface est adaptée au téléphone, car les coachs font souvent l'appel en salle.

## Dossiers

- `back/` : API Symfony 7.1, Doctrine et JWT ; base MySQL.
- `front/` : application Angular 20 utilisée avec cette API.
- `src/` et les fichiers Angular à la racine : ancienne interface Angular 16, conservée pour référence. Les commandes `npm start`, `npm run build` et `npm test` à la racine redirigent vers `front/`.

## Installation locale

Prérequis : PHP 8.2 ou supérieur avec les extensions demandées par Composer, Composer, MySQL et Node compatible avec Angular (`^20.19`, `^22.12` ou `>=24`). Le fichier `front/.nvmrc` sélectionne Node 22. Les dépendances PHP existantes émettent des dépréciations sous PHP 8.5 ; PHP 8.2 convient à la version verrouillée par Composer.

### Backend

```bash
cd back
composer install
```

Créer `back/.env.local` avec les paramètres de sa machine. Ce fichier est ignoré par Git. Exemple pour le MySQL Docker fourni :

```dotenv
APP_ENV=dev
APP_SECRET=remplacer_par_une_valeur_aleatoire
DATABASE_URL="mysql://groopoo:groopoo@127.0.0.1:3307/groopoo?serverVersion=8.4.0&charset=utf8mb4"
JWT_PASSPHRASE=remplacer_par_une_phrase_secrete
```

Pour MySQL déjà installé, adapter utilisateur, mot de passe, port et version réelle du serveur. Vérifier la version avec `SELECT VERSION()`. Encoder les caractères réservés du mot de passe dans l'URL. Générer un secret avec `php -r 'echo bin2hex(random_bytes(32)), PHP_EOL;'`.

Facultatif, pour démarrer un MySQL isolé sur le port **3307** :

```bash
docker compose up -d database
```

Puis initialiser l'application :

```bash
php bin/console doctrine:database:create --if-not-exists
php bin/console doctrine:migrations:migrate --no-interaction
php bin/console lexik:jwt:generate-keypair --skip-if-exists
php bin/console app:create-admin
php -S localhost:8000 -t public
```

`app:create-admin` demande l'identifiant, l'email et le mot de passe sans afficher ce dernier. Il ne remplace aucun compte existant. Les clés JWT restent dans `back/config/jwt/` et sont ignorées par Git ; ne pas les télécharger depuis un dossier partagé. Conserver la même `JWT_PASSPHRASE` que celle utilisée pour les clés existantes.

### Frontend

Dans un autre terminal, depuis la racine du dépôt :

```bash
cd front
# Si nvm est installé : nvm install && nvm use
npm ci
npm start
```

Ouvrir http://localhost:4200. Le serveur frontend transmet les requêtes `/api` à http://localhost:8000 grâce à `front/proxy.conf.json`. Garder les deux serveurs actifs.

## Comptes et autorisations

La connexion accepte le nom d'utilisateur ou l'email. L'API exige un JWT, vérifie les rôles et limite les ressources aux écoles du compte. Seuls les administrateurs créent ou administrent les comptes et les référentiels globaux. Les responsables d'école gèrent leurs écoles. Les coachs peuvent saisir les notes et absences des groupes qui leur sont attribués, ou qu'ils évaluent dans un jury.

Dans **Utilisateurs > Rôles & permissions**, l'administrateur choisit un compte et coche les fonctionnalités à lui octroyer (générer ou importer des groupes, gérer les listes, modifier les groupes, journées, appel, notes, coachs et jurys, thématiques, jury final). Sans personnalisation, un compte reçoit les droits de son rôle : tout pour un responsable d'école ; appel, notes et jury final pour un coach ; rien pour un visiteur. « Rétablir les droits du rôle » annule la personnalisation. Les administrateurs ont toujours tous les droits. Le serveur applique les changements immédiatement (`App\EventSubscriber\PermissionSubscriber`) ; les menus de l'utilisateur sont mis à jour à sa prochaine connexion. Une permission ne donne jamais accès aux données d'une autre école. La liste des fonctionnalités se trouve dans `App\Enums\Permission`. En local, exécuter `php bin/console doctrine:migrations:migrate`. En production o2switch, ne pas lancer cette commande (la première migration crée toutes les tables) : exécuter dans phpMyAdmin `ALTER TABLE user ADD permissions JSON DEFAULT NULL;` avant de déployer le backend, puis le frontend.

La création d'un utilisateur affiche à l'administrateur un mot de passe initial individuel, à transmettre à l'intéressé. La modification de son compte exige le mot de passe actuel. Aucun identifiant par défaut n'est installé automatiquement.

Les anciennes URL GET de modification ne sont plus acceptées : les services Angular utilisent POST, PATCH ou DELETE. Les paramètres d'URL des opérations PATCH/DELETE existantes sont conservés. Les écritures API sont transactionnelles : une réponse d'erreur annule l'ensemble de l'opération.

## Vérifications

```bash
cd back
php vendor/bin/phpunit
php bin/console lint:container
php bin/console lint:yaml config
php bin/console doctrine:schema:validate
```

```bash
cd front
npm test -- --watch=false --browsers=ChromeHeadless
npm run build
```

Les tests backend utilisent des mocks et ne nécessitent pas de base de données. Les tests frontend requièrent Chrome/Chromium.

## Déploiement

Les prochaines mises à jour du frontend peuvent être transférées avec `npm run deploy`
par FTPS, sans modifier les accès SSH existants. Commencer par `npm run deploy:check`
et suivre [les instructions FTPS](deploy/o2switch/FTPS.md).
Pour le code PHP, utiliser `npm run deploy:back:preview` puis `npm run deploy:back`.
Les dépendances et entités Doctrine sont comparées au serveur avant ce transfert ;
les changements de dépendances ou de base demandent une procédure distincte.
Quand une entité change, `npm run deploy:back:preview -- --schema-applique` affiche le SQL
des nouvelles migrations. Après sauvegarde de la base, exécuter ce SQL dans phpMyAdmin,
puis lancer `npm run deploy:back -- --schema-applique` et confirmer en tapant `OUI`.
Déployer ensuite le frontend.

Pour o2switch et l'installation existante `groopoo.megaoctetsolution.com`, suivre
[le guide de mise à jour](deploy/o2switch/LIRE-AVANT-INSTALLATION.md).
Le dossier `deploy/o2switch/` fournit les règles Apache, le point d'entrée de l'API
et un outil de préparation de l'archive. Installer les dépendances PHP de production
dans un dossier temporaire séparé (`composer install --no-dev --no-scripts`), compiler
le frontend, puis lancer `python3 deploy/o2switch/prepare.py --vendor /chemin/vers/vendor`.
L'archive se trouve dans `dist/o2switch/`. Elle ne contient ni secrets locaux ni base SQL.

Le build frontend produit une application navigateur dans `front/dist/groopoo/browser`. Le serveur doit renvoyer `index.html` pour les routes Angular et transmettre `/api` au backend Symfony (`back/public/index.php`). L'environnement de production utilise `/api`, sans adresse localhost. Le rendu serveur Angular est désactivé pour cette interface authentifiée.

Configurer `APP_ENV=prod`, `APP_DEBUG=0`, les secrets, la base et les clés dans l'environnement du serveur. Pour des domaines frontend/API différents, adapter `environment.ts` et les origines CORS. Les mots de passe Docker fournis servent au développement ; configurer ceux du déploiement séparément.

La mise à niveau de Symfony et des dépendances existantes doit être réalisée séparément, avec vérification des compatibilités. Le succès des tests locaux ne remplace pas les essais avec les données métier et l'infrastructure de production.
