# Mises à jour de l'interface avec FTPS

Depuis le Terminal du Mac, dans `/Users/mac/Groopoo` :

```sh
npm run deploy:check
```

Saisir le mot de passe du compte FTP créé dans cPanel. Il reste masqué et n'est
enregistré ni dans Git ni dans un fichier. Cette commande vérifie la connexion et
le dossier de destination, sans écriture distante.

Pour voir ce qui sera transféré, sans modifier le site :

```sh
npm run deploy:preview
```

Pour compiler et publier la nouvelle interface :

```sh
npm run deploy
```

Le script utilise uniquement Python 3 et la bibliothèque standard. Node et les
dépendances frontend doivent être installés sur le Mac pour compiler Angular.
Le transfert passe par FTPS **explicite sur le port 21**, avec vérification du
certificat et chiffrement du canal de données. Aucun passage en FTP non chiffré.
Les autorisations SSH existantes ne sont pas modifiées.

Les deux scripts utilisent TLS 1.2 et proposent la session TLS authentifiée du
canal de commande pour chaque connexion de données (lectures, listes et envois).
Cela évite de négocier une session indépendante pour chaque fichier. Python ne
prend pas en charge TLS 1.3 avec son API `SSLSession` :
https://docs.python.org/3/library/ssl.html#tls-1-3.
La validation du certificat et du nom d'hôte reste obligatoire. Aucun échec TLS
n'est ignoré et aucun transfert en clair n'est autorisé.

## Deux demandes de mot de passe et diagnostic

`npm run deploy:back` et `npm run deploy` sont deux commandes distinctes :
chacune demande une fois le même mot de passe du compte FTP dédié. La seconde
demande n'est donc pas nécessairement un refus de la première.

Le script affiche `Authentification FTP réussie.` dès que le serveur accepte les
identifiants. Une erreur TLS indique maintenant son étape et un code SSL ; une
réponse FTP 530 est signalée séparément comme un refus d'authentification.
Les réponses brutes du serveur et le mot de passe ne sont pas affichés.

En cas d'échec, lancer d'abord `npm run deploy:check` : cette commande n'effectue
aucune écriture et ne recompile pas Angular. Conserver les dernières lignes du
message d'erreur pour le diagnostic, sans communiquer le mot de passe.

## Configuration

`ftps.json` contient l'utilisateur FTP dédié et le chemin `/`, car ce compte est
déjà limité à `/home2/irwc6611/groopoo.megaoctetsolution.com` dans cPanel.
Ne pas ajouter de mot de passe dans ce fichier.

Le nom fourni par cPanel, `ftp.irwc6611.odns.fr`, pointe vers le même serveur,
mais son certificat est émis pour `tasse.o2switch.net`. Ce dernier est donc utilisé
pour vérifier correctement le nom du serveur. Le service FTP ne fournissant pas
sa chaîne complète au moment de la préparation, les certificats intermédiaires
publics de Let's Encrypt sont inclus pour compléter la chaîne jusqu'à la racine
de confiance du système. Aucun certificat de serveur n'est accepté sans validation.

Sources des certificats publics, récupérés le 10 novembre 2026 :

- https://letsencrypt.org/certs/gen-y/int-yr1.pem
- https://letsencrypt.org/certs/gen-y/int-yr2.pem
- https://letsencrypt.org/certs/gen-y/root-yr-by-x1.pem
- Description des chaînes : https://letsencrypt.org/certificates/

Si une future rotation de certificats provoque une erreur TLS, mettre à jour ces
intermédiaires depuis la source officielle ou demander à o2switch de servir la
chaîne complète ; ne pas désactiver la vérification TLS.

## Sauvegarde et activation

Les fichiers publics qui vont être remplacés sont téléchargés avant toute
écriture et sauvegardés dans `dist/o2switch/sauvegardes-ftps/<date>/` sur le Mac.
Les nouveaux fichiers sont envoyés sous un nom temporaire, relus et comparés
avec SHA-256 avant renommage. `index.html` est activé en dernier. Les anciens
fichiers publics restent en place pour les navigateurs encore sur l'ancien build.
Le mot de passe, les fichiers `.env`, les clés JWT, le backend et les bases de
données ne font pas partie du transfert.

Si le transfert échoue, le script tente de restaurer les fichiers publics écrasés.
En cas de coupure réseau, une restauration peut demander une nouvelle connexion.
Pour restaurer une sauvegarde après vérification de son contenu :

```sh
npm run deploy -- --rollback dist/o2switch/sauvegardes-ftps/DATE-DE-LA-SAUVEGARDE
```

Le script vérifie les données transférées via FTP, mais ne contourne pas la
protection Tiger Protect de l'hébergement. Vérifier la page dans le navigateur
après publication. Aucun test distant authentifié n'a lieu sans saisie du mot de
passe FTP dans le Terminal de l'utilisateur.

## Mises à jour du backend PHP

Vérifier le transfert prévu sans modifier le serveur :

```sh
npm run deploy:back:preview
```

Publier les modifications du code PHP :

```sh
npm run deploy:back
```

Le script vérifie la syntaxe PHP, le YAML et le conteneur Symfony localement.
Il réutilise les dépendances de production déjà installées dans
`_groopoo_api/vendor`. Il compare donc les fichiers Composer du Mac à ceux du
serveur et s'arrête s'ils diffèrent. Les entités Doctrine doivent aussi être
identiques à celles de la version active ; une modification demande une revue
de migration et n'est pas publiée par ce raccourci.

Chaque transfert crée un nouveau dossier privé `_groopoo_releases/<version>/`.
Sa protection `.htaccess` est en place avant la copie du code. Son cache Symfony
est neuf et sera créé au premier appel, sans commande shell distante. Le point
d'entrée `api.php` est remplacé en dernier par renommage, après transfert vérifié
de tous les fichiers. Une sauvegarde du point d'entrée précédent reste sur le Mac
dans `dist/o2switch/sauvegardes-backend/<date>/`.

La configuration et les clés sont lues directement depuis `_groopoo_api` par le
nouveau code : elles ne sont ni téléchargées sur le Mac, ni transférées ou remplacées.
Conserver le dossier `_groopoo_api` : il sert maintenant de configuration et de
dépendances partagées entre les versions. Les anciennes versions restent sur le
serveur pour permettre un retour arrière. Un déploiement échoué peut laisser un
dossier privé incomplet ; il n'est pas activé si la copie du code échoue.

Après le transfert, tester une connexion, une lecture de liste et un export dans
le navigateur. Le contrôle automatisé HTTP reste limité par Tiger Protect.
Pour réactiver la version précédente en cas de problème :

```sh
npm run deploy:back -- --rollback dist/o2switch/sauvegardes-backend/DATE-DE-LA-SAUVEGARDE
```

Le script refuse cette restauration si une autre mise à jour est intervenue
depuis. Un verrou `_groopoo_releases/.deploy-lock` empêche deux publications PHP
simultanées. Si le Terminal a été arrêté brutalement ou le réseau coupé, vérifier
qu'aucun transfert n'est encore en cours avant de retirer ce dossier vide depuis
cPanel. Le script ne supprime aucune ancienne version et ne lance aucune migration SQL.

**Dépendances PHP et structure SQL** : elles restent une intervention distincte,
après sauvegarde, avec le Terminal cPanel. Un nouveau `composer install` dans le
dossier partagé affecterait les anciennes versions ; planifier ce changement avec
ses contrôles de compatibilité. FTPS ne permet pas d'exécuter des commandes shell.

Tests du script :

```sh
python3 -m unittest discover -s deploy/o2switch -p 'test_deploy_*.py'
```
