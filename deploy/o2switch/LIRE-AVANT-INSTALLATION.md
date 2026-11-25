# Mise à jour Groopoo sur o2switch

Destination observée : `groopoo.megaoctetsolution.com`.
Cette archive fournit Angular compilé et Symfony avec ses dépendances de production.
Node et Composer ne sont pas nécessaires sur le serveur pour transférer ces fichiers.
L'archive ne contient aucune base de données, clé JWT ni configuration secrète locale.

## 1. Sauvegarder l'installation actuelle

Dans le gestionnaire de fichiers cPanel, activer l'affichage des fichiers cachés.
Compresser le dossier complet du site et télécharger la sauvegarde. Conserver aussi
une copie hors du dossier public du site : une archive de sauvegarde ne doit pas être
accessible par son URL. Dans phpMyAdmin, exporter la base utilisée par l'ancien Groopoo.
Ne pas importer la base du Mac : les utilisateurs et données du serveur restent en place.

Noter la racine réelle du domaine dans cPanel > Domaines. La capture montre le dossier
`groopoo.megaoctetsolution.com` ; confirmer qu'il s'agit bien de sa racine publique.
Vérifier PHP 8.2 ou 8.3 dans le sélecteur PHP. Les extensions requises par les
dépendances incluent notamment pdo_mysql, ctype, iconv, dom, fileinfo, gd, mbstring,
simplexml, xml, xmlreader, xmlwriter, zip et openssl. Si PHP affiche une extension
manquante, l'activer avant de poursuivre.

## 2. Extraire hors du site en ligne

Charger `groopoo-o2switch.zip` dans le dossier personnel de l'hébergement, au même
niveau que le dossier du domaine, et l'extraire à cet endroit.
On obtient `groopoo-mise-a-jour/site/`. Ne pas extraire directement par-dessus l'ancien site.

## 3. Reprendre la configuration du serveur

Dans l'ancien dossier `back`, repérer la configuration réellement utilisée :
`.env`, `.env.local`, `.env.prod.local`, ou des variables définies dans cPanel.
Ne pas envoyer ces secrets dans une conversation.

Dans le nouveau `site/_groopoo_api/`, créer `.env.local` avec les valeurs de production
du serveur pour APP_SECRET, DATABASE_URL et JWT_PASSPHRASE. Les valeurs de `.env`
dans l'archive sont des exemples et ne suffisent pas à se connecter.
Définir APP_ENV=prod et APP_DEBUG=0. Garder la vraie version MySQL/MariaDB si elle
est déjà précisée dans DATABASE_URL ; ne pas reprendre la version de la base du Mac.
Encoder les caractères réservés du mot de passe dans l'URL.

Copier les fichiers existants `back/config/jwt/private.pem` et `public.pem` dans
`site/_groopoo_api/config/jwt/` et conserver leur JWT_PASSPHRASE correspondante.
Si les clés n'existent pas, arrêter cette étape et utiliser le Terminal cPanel pour
les générer avec Lexik ; ne pas utiliser les clés du Mac.

Le serveur doit pouvoir écrire dans `_groopoo_api/var/`. Ne pas donner les droits 777.
Les fichiers cachés `.htaccess` doivent être présents, y compris celui qui interdit
l'accès direct à `_groopoo_api/`.

## 4. Basculer vers la nouvelle version

Prévoir une courte interruption. Ne pas effectuer cette étape avant d'avoir une
sauvegarde et la configuration du nouveau backend prête.

Dans la racine publique du domaine :

1. Copier le nouveau dossier `_groopoo_api` depuis `site/`.
2. Copier les nouveaux fichiers JS/CSS, favicon et assets depuis `site/`.
3. Copier `api.php` et `index.html` depuis `site/`.
4. Remplacer le `.htaccess` de la racine par celui de `site/`. Si l'ancien contient
   un bloc PHP généré par cPanel, conserver ce bloc dans le nouveau `.htaccess`.

L'ancien dossier `back`, `media`, `.well-known` et les données serveur restent en place.
Ne pas supprimer les anciens fichiers JS/CSS pendant la bascule : des navigateurs
peuvent encore afficher l'ancienne version quelques instants.

Le nouveau `.htaccess` transmet `/api/...` à `api.php`, lequel charge le nouveau
backend. Les autres routes applicatives reviennent à Angular. L'accès HTTP aux
sources des backends est interdit. Le frontend et l'API partagent le même domaine.

## 5. Valider

- Ouvrir le domaine en navigation privée et vérifier la nouvelle page de connexion.
- Se connecter avec un compte du serveur, pas automatiquement `admin / passer` du Mac.
- Vérifier les listes et étudiants existants, les organisations et années.
- Ouvrir une URL interne puis actualiser la page pour vérifier les routes Angular.
- Vérifier que `/api/ecole`, sans connexion, renvoie du JSON avec un statut 401.
- Vérifier que `/_groopoo_api/.env` et `/back/.env` ne sont pas accessibles.
- Faire un essai métier contrôlé d'import, d'émargement et d'export avant de rouvrir
  l'accès à tous les utilisateurs.

L'archive ne lance aucune migration et ne change pas le schéma de la base.
Si l'application signale une colonne manquante, examiner le schéma de production
avant toute modification. La migration du dépôt crée toutes les tables : ne pas
l'exécuter aveuglément sur une base existante.

Si le Terminal est disponible, depuis le nouveau dossier `_groopoo_api` :

```sh
php -v
php vendor/composer/platform_check.php
php bin/console cache:clear --env=prod --no-debug
php bin/console doctrine:schema:validate --env=prod --no-debug
```

Si les clés manquent, après configuration de JWT_PASSPHRASE :

```sh
php bin/console lexik:jwt:generate-keypair --skip-if-exists --env=prod --no-debug
```

## Retour arrière

Remettre les anciens `.htaccess`, `index.html`, fichiers frontend et tout fichier
d'entrée API modifié à partir de la sauvegarde. L'ancien `back` n'a pas été remplacé.
La mise à jour n'ayant pas migré la base, ne pas restaurer une sauvegarde SQL sans
vérifier les éventuelles saisies intervenues depuis la bascule.

Documentation : https://faq.o2switch.fr/guides/php/heberger-application-symfony/
